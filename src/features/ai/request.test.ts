import assert from "node:assert/strict";
import test from "node:test";
import { buildPlanningSnapshot } from "@/features/planning/priority";
import type { LlmScheduleInput, LlmScheduleResult } from "./provider";
import { requestValidSchedule } from "./request";

const courses = [
  { id: "pra", name: "Pra Skripsi", credits: 3 },
  { id: "ml", name: "Analysis and Design", credits: 3 },
  { id: "bi", name: "Bahasa Indonesia", credits: 2 },
];
const snapshot = buildPlanningSnapshot(
  {
    courses,
    evaluations: {
      pra: { understanding: 1, difficulty: 5 },
      ml: { understanding: 3, difficulty: 3 },
      bi: { understanding: 5, difficulty: 1 },
    },
    academicEvents: [],
    availability: [],
  },
  { today: "2027-01-02" },
);
const input: LlmScheduleInput = {
  courses: snapshot.courseFactors.map((factor) => ({
    courseId: factor.courseId,
    name: factor.name,
    credits: 3,
    priorityScore: Number(factor.score.toFixed(3)),
    knowledgeGap: factor.factors.knowledgeGap,
    difficulty: factor.factors.difficulty,
    urgency: factor.factors.urgency,
  })),
  habits: {
    focusPeriods: ["Malam"],
    focusDuration: 45,
    activityDensity: "Seimbang",
    procrastination: "Jarang",
  },
  upcomingEvents: [],
  constraints: { weeklyCapacityMinutes: 270, dailyMaximumMinutes: 180, maxSessionsPerWeek: 6 },
  availableSlots: Array.from({ length: 6 }, (_, index) => ({
    slotId: `S${index + 1}`,
    week: 1,
    date: `2027-01-0${index + 3}`,
    day: "Senin",
    startTime: "19:00",
    endTime: "19:45",
    duration: 45,
    period: "Malam" as const,
  })),
};
const answer = (ids: string[], goal = "Mengulang catatan"): LlmScheduleResult => ({
  sessions: ids.map((courseId, index) => ({
    slotId: `S${index + 1}`,
    courseId,
    studyMethod: "Tinjau Ulang",
    goal,
  })),
});
const GOOD = ["pra", "pra", "pra", "ml", "ml", "bi"];
const FLAT = ["pra", "pra", "ml", "ml", "bi", "bi"];

function run(steps: Array<LlmScheduleResult | Error>, patch: Partial<LlmScheduleInput> = {}) {
  const corrections: Array<string | undefined> = [];
  const waits: number[] = [];
  let clock = 0;
  return requestValidSchedule({
    input: { ...input, ...patch },
    snapshot,
    now: () => clock,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
    call: async ({ correction }) => {
      corrections.push(correction);
      clock += 10_000;
      const step = steps.shift();
      if (!step) throw new Error("Panggilan berlebih");
      if (step instanceof Error) throw step;
      return step;
    },
  }).then((result) => ({ result, corrections, waits }));
}
const count = (value: Awaited<ReturnType<typeof run>>, id: string) =>
  value.result.ok ? value.result.sessions.filter((item) => item.courseId === id).length : -1;
const httpError = (status: number, retryAfter?: string) =>
  Object.assign(new Error(`HTTP ${status}`), {
    status,
    headers: new Headers(retryAfter ? { "retry-after": retryAfter } : {}),
  });

test("jawaban yang sesuai prioritas langsung dipakai", async () => {
  const value = await run([answer(GOOD)]);
  assert.equal(count(value, "pra"), 3);
  assert.equal(value.corrections.length, 1);
});

test("jadwal yang dibagi rata diminta ulang sekali", async () => {
  const value = await run([answer(FLAT), answer(GOOD)]);
  assert.equal(count(value, "pra"), 3);
  assert.match(value.corrections[1] ?? "", /Pra Skripsi/);
});

test("jika percobaan kedua gagal, jadwal AI pertama tetap dipakai", async () => {
  assert.equal(count(await run([answer(FLAT), answer(FLAT)]), "pra"), 2);
  assert.equal(count(await run([answer(FLAT), httpError(500)]), "pra"), 2);
});

test("mata kuliah pilihan boleh melebihi urutan SAW, tetapi tidak melebihi prioritas tertinggi", async () => {
  const value = await run(
    [
      answer(["bi", "bi", "bi", "pra", "pra", "ml"]),
      answer(["pra", "pra", "pra", "bi", "bi", "ml"]),
    ],
    { focusCourseId: "bi" },
  );
  assert.equal(count(value, "pra"), 3);
  assert.equal(count(value, "bi"), 2);
  assert.match(value.corrections[1] ?? "", /melebihi prioritas tertinggi/);
});

test("batas pemakaian: menunggu sesuai retry-after, atau berhenti jika terlalu lama", async () => {
  const short = await run([httpError(429, "7"), answer(GOOD)]);
  assert.equal(short.result.ok, true);
  assert.deepEqual(short.waits, [7000]);
  const long = await run([httpError(429, "600")]);
  assert.equal(long.result.ok, false);
  assert.deepEqual(long.waits, []);
  assert.equal((await run([httpError(401)])).result.ok, false);
});

test("nama matkul berbahasa Inggris aman, kalimat Inggris hanya diganti teksnya", async () => {
  const named = await run([answer(GOOD, "Merangkum materi Analysis and Design")]);
  assert.ok(named.result.ok);
  assert.equal(named.result.sessions[0].studyGoal, "Merangkum materi Analysis and Design");
  const english = await run([answer(GOOD, "Review the notes and study")]);
  assert.ok(english.result.ok);
  assert.equal(english.corrections.length, 1);
  assert.doesNotMatch(english.result.sessions[0].studyGoal ?? "", /review the/i);
});

test("matkul yang ingin diperhatikan minimal setara prioritas kedua", async () => {
  const value = await run(
    [
      answer(["pra", "pra", "pra", "ml", "ml", "bi"]),
      answer(["pra", "pra", "pra", "bi", "bi", "ml"]),
    ],
    { focusCourseId: "bi" },
  );
  assert.equal(count(value, "bi"), 2);
  assert.match(value.corrections[1] ?? "", /Bahasa Indonesia/);
});

test("saat jadwal dikurangi, prioritas tertinggi bukan yang pertama dipotong", async () => {
  const previousSessionCounts = { pra: 5, ml: 2, bi: 2 };
  const value = await run(
    [
      answer(["pra", "pra", "pra", "ml", "ml", "bi"]),
      answer(["pra", "pra", "pra", "pra", "ml", "bi"]),
    ],
    {
      previousSessionCounts,
    },
  );
  assert.equal(count(value, "pra"), 4);
  assert.match(value.corrections[1] ?? "", /dari 5 menjadi 3/);
  const cutLowFirst = await run([answer(["pra", "pra", "pra", "pra", "ml", "bi"])], {
    previousSessionCounts,
  });
  assert.equal(cutLowFirst.corrections.length, 1);
});

test("dari dua jawaban yang belum sempurna, dipilih yang masalahnya lebih sedikit", async () => {
  const value = await run([answer(FLAT), answer(["bi", "bi", "bi", "ml", "ml", "pra"])]);
  assert.equal(count(value, "pra"), 2);
});
