import { z } from "zod";
import type { PlanningSnapshot, StudySession } from "@/domain/planning";

export const llmScheduleInputSchema = z.object({
  courses: z
    .array(
      z.object({
        courseId: z.string().min(1),
        name: z.string().min(1),
        credits: z.number().int().min(1).max(12),
        priorityScore: z.number().min(0).max(1),
        knowledgeGap: z.number().min(0).max(1),
        difficulty: z.number().min(0).max(1),
        urgency: z.number().min(0).max(1),
      }),
    )
    .min(1),
  habits: z.object({
    focusPeriods: z.array(z.enum(["Pagi", "Siang", "Sore", "Malam"])),
    focusDuration: z.number().int().min(15).max(180),
    activityDensity: z.string(),
    procrastination: z.string(),
  }),
  upcomingEvents: z.array(
    z.object({
      courseId: z.string(),
      type: z.string(),
      title: z.string(),
      date: z.string(),
      importance: z.number().int().min(1).max(5),
    }),
  ),
  constraints: z.object({
    weeklyCapacityMinutes: z.number().int().nonnegative(),
    dailyMaximumMinutes: z.number().int().positive(),
    maxSessionsPerWeek: z.number().int().nonnegative(),
  }),
  availableSlots: z
    .array(
      z.object({
        slotId: z.string().min(1),
        week: z.number().int().min(1).max(4),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        day: z.string().min(1),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        duration: z.number().int().min(15).max(180),
        period: z.enum(["Pagi", "Siang", "Sore", "Malam"]),
      }),
    )
    .min(1),
  adaptationNote: z.string().optional(),
  focusCourseId: z.string().optional(),
  // Jumlah sesi mendatang per mata kuliah pada jadwal sebelum evaluasi
  previousSessionCounts: z.record(z.string(), z.number().int().nonnegative()).optional(),
});

export type LlmScheduleInput = z.infer<typeof llmScheduleInputSchema>;

export const llmScheduledSlotSchema = z.object({
  slotId: z.string().min(1).max(30),
  courseId: z.string().min(1).max(120),
  studyMethod: z.string().min(1).max(80),
  goal: z.string().min(1).max(360),
  explanation: z.string().max(420).optional(),
});

export const llmScheduleResultSchema = z.object({
  sessions: z.array(llmScheduledSlotSchema).min(1),
});

export type LlmScheduleResult = z.infer<typeof llmScheduleResultSchema>;

const ENGLISH_WORDS =
  /\b(the|and|or|study|learn|learning|goal|method|because|you|your|this|with|from)\b/i;

// Nama mata kuliah dan judul agenda boleh berbahasa Inggris, jadi tidak ikut diperiksa
function removeKnownNames(value: string, names: string[]) {
  return names.reduce(
    (text, name) => text.toLowerCase().split(name.trim().toLowerCase()).join(" "),
    value,
  );
}

/**
 * Memeriksa apakah pembagian sesi mengikuti urutan skor SAW dan evaluasi mingguan.
 * Hanya membandingkan jumlah sesi, tidak menghitung skor atau kuota baru.
 */
export function findPriorityProblems(input: LlmScheduleInput, sessions: StudySession[]): string[] {
  const problems: string[] = [];
  const totals = input.courses
    .map((course) => ({
      id: course.courseId,
      name: course.name,
      score: course.priorityScore,
      total: sessions.filter((session) => session.courseId === course.courseId).length,
    }))
    .sort((a, b) => b.score - a.score);
  const focus = totals.find((course) => course.id === input.focusCourseId);
  const ranked = totals.filter((course) => course !== focus);
  const [first, second] = ranked;

  // 1. Skor lebih tinggi tidak boleh mendapat sesi lebih sedikit
  for (const [index, higher] of ranked.entries()) {
    const lower = ranked
      .slice(index + 1)
      .find((course) => course.score < higher.score && course.total > higher.total);
    if (lower) {
      problems.push(
        `"${higher.name}" mendapat ${higher.total} sesi, padahal "${lower.name}" yang prioritasnya lebih rendah mendapat ${lower.total} sesi.`,
      );
    }
  }

  // 2. Prioritas tertinggi harus paling banyak
  if (
    first &&
    second &&
    first.score > second.score &&
    first.total === second.total &&
    sessions.length > input.courses.length
  ) {
    problems.push(
      `"${first.name}" adalah prioritas tertinggi, tetapi jumlah sesinya sama dengan "${second.name}".`,
    );
  }

  // 3. Mata kuliah yang ingin lebih diperhatikan minimal setara prioritas kedua,
  //    tetapi tidak melebihi prioritas tertinggi
  if (focus && first && sessions.length > input.courses.length) {
    const target = focus.score >= first.score ? first : (second ?? first);
    if (focus.total < target.total) {
      problems.push(
        `"${focus.name}" ingin lebih diperhatikan, tetapi hanya mendapat ${focus.total} sesi. Jumlahnya minimal sama dengan "${target.name}", yaitu ${target.total} sesi.`,
      );
    } else if (focus.score < first.score && focus.total > first.total) {
      problems.push(
        `"${focus.name}" mendapat ${focus.total} sesi, melebihi prioritas tertinggi "${first.name}" yang mendapat ${first.total} sesi. Kurangi "${focus.name}" dan tambah "${first.name}".`,
      );
    }
  }

  // 4. Saat jadwal dikurangi, kurangi dulu mata kuliah yang prioritasnya lebih rendah
  const previous = input.previousSessionCounts;
  if (previous && first) {
    const previousTotal = Object.values(previous).reduce((sum, total) => sum + total, 0);
    const before = (id: string) => previous[id] ?? 0;
    if (sessions.length < previousTotal && first.total < before(first.id)) {
      const untouched = ranked.find(
        (course) =>
          course.score < first.score && course.total > 1 && course.total >= before(course.id),
      );
      if (untouched) {
        problems.push(
          `Jadwal dikurangi dengan memotong "${first.name}" dari ${before(first.id)} menjadi ${first.total} sesi, padahal "${untouched.name}" yang prioritasnya lebih rendah tidak dikurangi.`,
        );
      }
    }
  }

  return problems;
}

// Memvalidasi pilihan LLM dan mengubahnya menjadi StudySession[] yang aman
export function validateAndBuildSessions(
  input: LlmScheduleInput,
  result: LlmScheduleResult,
  snapshot: PlanningSnapshot,
): { ok: true; sessions: StudySession[] } | { ok: false; reason: string } {
  const slotById = new Map(input.availableSlots.map((slot) => [slot.slotId, slot]));
  const courseById = new Map(input.courses.map((course) => [course.courseId, course]));
  const factorByCourse = new Map(snapshot.courseFactors.map((factor) => [factor.courseId, factor]));

  const knownNames = [
    ...input.courses.map((course) => course.name),
    ...input.upcomingEvents.map((event) => event.title),
  ].filter((name) => name.trim().length > 0);

  const usedSlots = new Set<string>();
  const weeklyMinutes = new Map<number, number>();
  const dailyMinutes = new Map<string, number>();
  const sessions: StudySession[] = [];

  for (const item of result.sessions) {
    const slot = slotById.get(item.slotId);
    if (!slot) return { ok: false, reason: `Slot ${item.slotId} tidak ada di daftar valid.` };
    if (usedSlots.has(item.slotId))
      return { ok: false, reason: `Slot ${item.slotId} dipakai lebih dari satu kali.` };

    const course = courseById.get(item.courseId);
    const factor = factorByCourse.get(item.courseId);
    if (!course || !factor)
      return { ok: false, reason: `Mata kuliah ${item.courseId} tidak dikenal.` };

    const nextWeekTotal = (weeklyMinutes.get(slot.week) ?? 0) + slot.duration;
    if (nextWeekTotal > input.constraints.weeklyCapacityMinutes) {
    // Lewati slot berlebih di minggu ini tanpa membatalkan seluruh hasil LLM
      continue;
    }

    const nextDayTotal = (dailyMinutes.get(slot.date) ?? 0) + slot.duration;
    if (nextDayTotal > input.constraints.dailyMaximumMinutes) {
      continue;
    }

    usedSlots.add(item.slotId);
    weeklyMinutes.set(slot.week, nextWeekTotal);
    dailyMinutes.set(slot.date, nextDayTotal);

    const sessionKey = `session-${slot.date}-${slot.startTime.replace(":", "")}-${course.courseId}`;
    const session: StudySession = {
      id: sessionKey,
      sessionKey,
      courseId: course.courseId,
      courseName: course.name,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      duration: slot.duration,
      status: "planned",
      prioritySnapshot: { ...factor.factors, score: factor.score },
      studyMethod: item.studyMethod.trim(),
      studyGoal: item.goal.trim(),
      ...(item.explanation?.trim() ? { explanation: item.explanation.trim() } : {}),
    };

    // Teks berbahasa Inggris cukup diganti di sesi itu, jadwal dari LLM tetap dipakai
    const isIndonesian = [item.studyMethod, item.goal, item.explanation ?? ""].every(
      (text) => !ENGLISH_WORDS.test(removeKnownNames(text, knownNames)),
    );
    sessions.push(
      isIndonesian
        ? session
        : { ...applyFallbackEnrichments([session])[0], explanation: undefined },
    );
  }

  if (sessions.length === 0) 
    return { ok: false, reason: "Tidak ada sesi valid setelah penyaringan kapasitas." };

    // Cek 1: Jika jumlah sesi cukup, pastikan semua mata kuliah minimal mendapat 1 sesi
  if (input.courses.length > 1 && sessions.length >= input.courses.length) {
    const coveredCourses = new Set(sessions.map((s) => s.courseId));
    const missing = input.courses.find((c) => !coveredCourses.has(c.courseId));
    if (missing) {
      return {
        ok: false,
        reason: `Mata kuliah "${missing.name}" belum kebagian jadwal sama sekali.`,
      };
    }
  }

  // Cek 2: Jika slot tersedia tersebar di >= 3 hari, jadwal tidak boleh menumpuk di 1-2 hari saja
  const availableDatesCount = new Set(input.availableSlots.map((s) => s.date)).size;
  const usedDatesCount = new Set(sessions.map((s) => s.date)).size;
  if (availableDatesCount >= 4 && sessions.length >= 4 && usedDatesCount < Math.ceil(availableDatesCount * 0.5)) {
    return {
      ok: false,
      reason: `Jadwal terlalu menumpuk (${usedDatesCount} hari dari ${availableDatesCount} hari tersedia).`,
    };
  }

  sessions.sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  return { ok: true, sessions };
}

// Pengisi teks otomatis kalau nanti terpaksa jatuh ke fallback deterministik
export function applyFallbackEnrichments(sessions: StudySession[]): StudySession[] {
  return sessions.map((session) => {
    const { knowledgeGap, difficulty } = session.prioritySnapshot;
    const studyMethod =
      knowledgeGap >= 0.7
        ? "Mengingat Aktif"
        : difficulty >= 0.7
          ? "Latihan Konsep"
          : "Membuat Ringkasan";
    const studyGoal =
      knowledgeGap >= 0.7
        ? `Tinjau materi ${session.courseName}, lalu jelaskan kembali gagasan utamanya tanpa melihat catatan.`
        : `Pelajari satu bagian ${session.courseName} dan tuliskan tiga hal penting yang kamu pahami.`;

    return { ...session, studyMethod, studyGoal };
  });
}