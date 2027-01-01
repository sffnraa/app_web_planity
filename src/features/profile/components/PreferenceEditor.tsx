"use client";

import { useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { persistAdaptedPlan } from "@/app/actions/adaption";
import { savePreferences } from "@/app/actions/lifecycle";
import TimeRangeEditor from "@/components/TimeRangeEditor";
import type { StudyPlan } from "@/domain/planning";
import {
  ACTIVITY_DENSITIES,
  FOCUS_DURATIONS,
  FOCUS_PERIODS,
  PROCRASTINATION_LEVELS,
  type ActivityDensity,
  type FocusPeriod,
  type Procrastination,
} from "@/domain/preferences";
import type { TimeRange } from "@/domain/schedule";
import type { MainData, MainSetup } from "@/features/main/data";
import { adaptStudyPlan } from "@/features/planning/adaption";
import { isAcademicEventValid, validateSchedule } from "@/features/onboarding/validation";
import { dateInTimeZone } from "@/lib/date";
import { uid } from "@/lib/utils";
import AgendaEditor from "./AgendaEditor";

function samePreferences(a: MainSetup, b: MainSetup) {
  const pick = (s: MainSetup) =>
    JSON.stringify({
      availability: s.availability,
      classSchedules: s.classSchedules,
      focusPeriods: s.focusPeriods,
      focusDuration: s.focusDuration,
      activityDensity: s.activityDensity,
      procrastination: s.procrastination,
      academicEvents: s.academicEvents,
    });
  return pick(a) === pick(b);
}

function toPayload(setup: MainSetup, planOutdated: boolean) {
  return {
    availability: setup.availability,
    classSchedules: setup.classSchedules,
    focusPeriods: setup.focusPeriods,
    focusDuration: setup.focusDuration,
    activityDensity: setup.activityDensity,
    procrastination: setup.procrastination,
    academicEvents: setup.academicEvents,
    planOutdated,
  };
}

export default function PreferenceEditor({
  data,
  onUpdated,
}: {
  data: MainData;
  onUpdated: (nextSetup: MainSetup, nextPlanId?: string) => void;
}) {
  const [draft, setDraft] = useState<MainSetup>(data.setup);
  const [message, setMessage] = useState("");
  const [busyMode, setBusyMode] = useState<"idle" | "saving" | "replan" | "new-period">("idle");
  const [choice, setChoice] = useState(data.setup.planOutdated);

  const today = dateInTimeZone(new Date(), draft.timezone);
  const planEnded = today > data.setup.studyPlan.planningPeriod.end;
  const isBusy = busyMode !== "idle";

  const update = (patch: Partial<MainSetup>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const updateClass = (courseId: string, ranges: TimeRange[]) =>
    update({ classSchedules: { ...draft.classSchedules, [courseId]: ranges } });

  async function save() {
    const problem =
      validateSchedule(draft.classSchedules, draft.availability) ??
      (draft.academicEvents.every((event) => isAcademicEventValid(event, today))
        ? null
        : "Lengkapi judul dan tanggal agenda dulu. Tanggalnya tidak boleh sudah lewat.");
    if (problem) {
      setMessage(problem);
      return;
    }
    const changed = !samePreferences(data.setup, draft);
    setBusyMode("saving");
    const planOutdated = changed || data.setup.planOutdated;
    const result = await savePreferences(toPayload(draft, planOutdated));
    setBusyMode("idle");
    setMessage(result.message);
    if (!result.ok) return;

    const nextSetup = { ...draft, planOutdated };
    setDraft(nextSetup);
    onUpdated(nextSetup);
    if (planOutdated || planEnded) setChoice(true);
  }

  // Simpan pilihan "pertahankan jadwal" supaya tidak ditanyakan lagi saat halaman dibuka ulang
  async function keepCurrentPlan() {
    setChoice(false);
    if (!data.setup.planOutdated) {
      setMessage("Jadwal saat ini dipertahankan.");
      return;
    }
    setBusyMode("saving");
    const result = await savePreferences(toPayload(data.setup, false));
    setBusyMode("idle");
    if (!result.ok) {
      setChoice(true);
      setMessage(result.message);
      return;
    }
    setDraft((current) => ({ ...current, planOutdated: false }));
    onUpdated({ ...data.setup, planOutdated: false });
    setMessage("Jadwal saat ini dipertahankan.");
  }

  async function applyPlanUpdate(mode: "replan" | "new-period") {
    if (mode === "new-period" && !planEnded) return;
    setChoice(false);
    setBusyMode(mode);

    const historical =
      mode === "replan"
        ? data.setup.studyPlan.sessions.filter((s) => s.date < today || s.status !== "planned")
        : [];

    let nextPlan: StudyPlan;
    let sourceLabel = "AI";

    try {
      const res = await fetch("/api/ai/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          today,
          courses: draft.courses,
          availability: draft.availability,
          classSchedules: draft.classSchedules,
          habits: {
            focusPeriods: draft.focusPeriods,
            focusDuration: draft.focusDuration,
            activityDensity: draft.activityDensity,
            procrastination: draft.procrastination,
          },
          evaluations: draft.evaluations,
          academicEvents: draft.academicEvents,
          preservedSessions: historical,
          adaptationNote:
            mode === "new-period"
              ? "Periode 4 minggu sebelumnya telah berakhir. Susun jadwal 4 minggu baru mulai hari ini."
              : "Preferensi, waktu luang, atau agenda akademik mahasiswa berubah. Susun ulang jadwal mulai hari ini.",
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error("API gagal");

      if (body.source !== "llm") sourceLabel = "sistem cadangan";
      nextPlan = {
        ...body.plan,
        id: `plan-${today}-${mode}`,
        sourcePlanId: data.remotePlanId,
        adaptationReason:
          mode === "new-period"
            ? `Jadwal 4 minggu baru disusun oleh ${sourceLabel}.`
            : `Jadwal disesuaikan ulang oleh ${sourceLabel} mengikuti perubahan di Profil.`,
        changeSummary: [],
      };
    } catch {
      const fallback = adaptStudyPlan({
        data: draft,
        plan: data.setup.studyPlan,
        today,
        evaluation: { perceivedLoad: 3, realism: "Ya" },
        replanFuture: true,
      });
      nextPlan = { ...fallback.plan, changeSummary: [] };
      sourceLabel = "sistem cadangan";
    }

    const persisted = await persistAdaptedPlan({
      sourcePlanId: data.remotePlanId,
      plan: nextPlan,
    });

    setBusyMode("idle");
    if (!persisted.ok) {
      setChoice(true);
      setMessage(persisted.message);
      return;
    }

    nextPlan.remoteId = persisted.remotePlanId;
    const nextSetup: MainSetup = { ...draft, studyPlan: nextPlan, planOutdated: false };
    setDraft(nextSetup);
    onUpdated(nextSetup, persisted.remotePlanId);
    setMessage(
      mode === "new-period"
        ? `Jadwal 4 minggu baru berhasil disusun oleh ${sourceLabel}.`
        : `Jadwal berhasil disesuaikan oleh ${sourceLabel}.`,
    );
  }

  return (
    <section className="mt-10 rounded-[1.75rem] border border-ink/10 bg-white/80 p-6 sm:p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-moss">Preferensi Belajar</p>
          <h2 className="mt-2 text-3l tracking-[-0.05em]">
            Preferensi dapat diedit apabila ada perubahan kondisi atau ingin membuat periode jadwal baru dengan mata kuliah yang sama.
          </h2>
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold">Waktu belajar tersedia</h3>
            <button
              type="button"
              onClick={() =>
                update({
                  availability: [
                    ...draft.availability,
                    { id: uid("availability"), day: "Senin", start: "19:00", end: "20:00" },
                  ],
                })
              }
              className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-sage px-3 text-xs font-semibold text-moss"
            >
              <Plus size={14} /> Tambah waktu
            </button>
          </div>
          <TimeRangeEditor
            ranges={draft.availability}
            onChange={(ranges) => update({ availability: ranges })}
            emptyLabel="Belum ada waktu belajar. Tambahkan slot yang realistis."
          />
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold">Jadwal kuliah</h3>
            <span className="text-xs text-ink/50">Per semester</span>
          </div>
          <div className="space-y-3">
            {draft.courses.map((course) => (
              <details key={course.id} className="rounded-xl border border-ink/10 bg-cream p-3">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold">
                  {course.name}
                  <ChevronDown size={15} />
                </summary>
                <div className="mt-3 space-y-2">
                  <TimeRangeEditor
                    ranges={draft.classSchedules[course.id] ?? []}
                    onChange={(ranges) => updateClass(course.id, ranges)}
                    emptyLabel="Belum ada jadwal kuliah"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateClass(course.id, [
                        ...(draft.classSchedules[course.id] ?? []),
                        { id: uid("class"), day: "Senin", start: "09:00", end: "10:00" },
                      ])
                    }
                    className="text-xs font-semibold text-moss"
                  >
                    + Tambah jadwal
                  </button>
                </div>
              </details>
            ))}
          </div>
        </div>
      </div>

      <AgendaEditor
        courses={draft.courses}
        events={draft.academicEvents}
        timezone={draft.timezone}
        onChange={(academicEvents) => update({ academicEvents })}
      />

      <div className="mt-8 grid gap-4 border-t border-ink/10 pt-6 sm:grid-cols-2 lg:grid-cols-4">
        <fieldset className="text-sm font-semibold">
          <legend>Waktu fokus</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {FOCUS_PERIODS.map((period: FocusPeriod) => {
              const selected = draft.focusPeriods.includes(period);
              return (
                <button
                  key={period}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    if (selected && draft.focusPeriods.length === 1) {
                      setMessage("Pilih setidaknya satu waktu fokus.");
                      return;
                    }
                    update({
                      focusPeriods: selected
                        ? draft.focusPeriods.filter((item) => item !== period)
                        : [...draft.focusPeriods, period],
                    });
                  }}
                  className={`min-h-11 rounded-xl border px-3 text-sm font-normal ${
                    selected
                      ? "border-moss bg-moss text-cream"
                      : "border-ink/15 bg-cream hover:bg-sage/40"
                  }`}
                >
                  {period}
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="text-sm font-semibold">
          Durasi sesi
          <select
            value={draft.focusDuration}
            onChange={(event) => update({ focusDuration: Number(event.target.value) })}
            className="mt-2 min-h-11 w-full rounded-xl border border-ink/15 bg-cream px-3 text-sm font-normal"
          >
            {FOCUS_DURATIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} menit
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm font-semibold">
          Kepadatan
          <select
            value={draft.activityDensity}
            onChange={(event) => update({ activityDensity: event.target.value as ActivityDensity })}
            className="mt-2 min-h-11 w-full rounded-xl border border-ink/15 bg-cream px-3 text-sm font-normal"
          >
            {ACTIVITY_DENSITIES.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>

        <label className="text-sm font-semibold">
          Kebiasaan menunda
          <select
            value={draft.procrastination}
            onChange={(event) => update({ procrastination: event.target.value as Procrastination })}
            className="mt-2 min-h-11 w-full rounded-xl border border-ink/15 bg-cream px-3 text-sm font-normal"
          >
            {PROCRASTINATION_LEVELS.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => void save()}
          disabled={isBusy}
          className="min-h-12 rounded-xl bg-moss px-5 font-semibold text-cream hover:bg-dark_b disabled:opacity-50"
        >
          {busyMode === "saving" ? "Menyimpan..." : "Simpan Preferensi"}
        </button>
        {message && (
          <p role="status" className="text-sm text-ink/65">
            {message}
          </p>
        )}
      </div>

      {choice && (
        <div
          className="relative mt-5 rounded-2xl border border-coral/25 bg-coral/5 p-5 pr-12"
          role="dialog"
          aria-labelledby="preference-choice"
        >
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void keepCurrentPlan()}
            aria-label="Pertahankan jadwal saat ini dan tutup"
            className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full text-ink/50 transition hover:bg-ink/10 hover:text-ink"
          >
            <X size={16} />
          </button>

          <h3 id="preference-choice" className="font-bold">
            {planEnded ? "Periode jadwal 4 minggu telah selesai" : "Preferensi belajarmu berubah"}
          </h3>
          <p className="mt-2 text-sm leading-6 text-ink/65">
            {planEnded
              ? "Preferensi tersimpan. Kamu bisa menyusun jadwal 4 minggu baru menggunakan KRS semester ini."
              : "Perubahan ini dapat memengaruhi jadwal belajar yang belum dijalankan."}
          </p>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              disabled={planEnded || isBusy}
              onClick={() => void applyPlanUpdate("replan")}
              className="min-h-11 rounded-xl bg-moss px-4 text-sm font-semibold text-cream hover:bg-dark_b disabled:opacity-50"
            >
              {busyMode === "replan" ? "Menyesuaikan..." : "Sesuaikan Jadwal"}
            </button>
            <button
              type="button"
              disabled={!planEnded || isBusy}
              title={
                planEnded
                  ? "Susun jadwal 4 minggu baru menggunakan preferensi terkini"
                  : `Tersedia setelah periode saat ini berakhir (${data.setup.studyPlan.planningPeriod.end})`
              }
              onClick={() => void applyPlanUpdate("new-period")}
              className="min-h-11 rounded-xl border border-ink/35 bg-white px-4 text-sm font-semibold text-ink hover:bg-sage/60 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busyMode === "new-period" ? "Menyusun jadwal baru..." : "Buat Jadwal Baru"}
            </button>
          </div>

          {!planEnded && (
            <p className="mt-3 text-xs text-ink/50">
              &ldquo;Buat Jadwal Baru&rdquo; aktif setelah periode berakhir pada{" "}
              {data.setup.studyPlan.planningPeriod.end}. Klik tanda &times; untuk mempertahankan
              jadwal saat ini.
            </p>
          )}
        </div>
      )}
    </section>
  );
}