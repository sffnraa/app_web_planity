"use client";

import { ArrowRight, Check, RotateCcw, Sparkles } from "lucide-react";
import type { Course } from "@/domain/course";
import type { StudyPlan } from "@/domain/planning";
import CalendarView from "@/features/calendar/CalendarView";
import { calendarRangeForPlan, combineCalendarEvents } from "@/features/calendar/transform";
import type { AcademicEvent } from "@/domain/evaluation";
import type { TimeRange } from "@/domain/schedule";

export function PlanGenerating() {
  return (
    <div className="mx-auto max-w-2xl rounded-[2rem] border border-ink/15 bg-white/80 p-6 shadow-soft sm:p-10">
      <div className="grid h-16 w-16 place-items-center rounded-3xl bg-coral text-white">
        <Sparkles size={28} />
      </div>
      <h1 className="mt-3 text-3xl font-semibold leading-[0.98] tracking-[-0.06em] sm:text-4xl">
        Menyiapkan jadwal belajar selama 4 minggu...
      </h1>
      <div className="mt-8 space-y-3 rounded-2xl bg-cream p-5">
        <p className="flex items-center gap-3 text-sm text-ink/50">
          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-coral border-t-transparent" />
          Menyusun rekomendasi sesi belajar dengan AI
        </p>
      </div>
    </div>
  );
}

type PlanReadyProps = {
  courses: Course[];
  classSchedules: Record<string, TimeRange[]>;
  academicEvents: AcademicEvent[];
  plan: StudyPlan;
  source?: "llm" | "fallback" | null;
  warning?: string;
  canAcknowledge: boolean;
  onReview: () => void;
  onAcknowledge: () => void;
};

export function PlanReady({
  courses,
  classSchedules,
  academicEvents,
  plan,
  source,
  warning,
  canAcknowledge,
  onReview,
  onAcknowledge,
}: PlanReadyProps) {
  const totalCredits = courses.reduce((sum, course) => sum + course.credits, 0);
  const upcoming = plan.sessions.filter((session) => session.status === "planned");
  const totalMinutes = upcoming.reduce((sum, session) => sum + session.duration, 0);
  const nextSession = upcoming[0];

  return (
    <div className="mx-auto max-w-6xl rounded-[2rem] border border-ink/15 bg-white/80 p-6 shadow-soft sm:p-10">
      <div className="flex items-center justify-between gap-4">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-sage text-moss">
          <Sparkles size={30} />
        </div>
        {source && (
          <span className="rounded-full bg-sage/70 px-3 py-1 text-xs font-semibold text-moss">
            {source === "llm" ? "Disusun oleh AI" : "Disusun oleh sistem cadangan"}
          </span>
        )}
      </div>

      <h1 className="mt-4 max-w-5xl text-2xl font-bold leading-[0.98] tracking-[-0.06em] sm:text-4xl">
        Jadwal Belajarmu Sudah Siap
      </h1>
      <p className="mt-6 max-w-xl text-base leading-7 text-ink/65">
        Empat minggu ke depan sudah disiapkan berdasarkan jadwal, kondisi, dan prioritas belajarmu.
      </p>

      {warning && (
        <p role="status" className="mt-5 rounded-xl bg-sand p-3 text-sm leading-6 text-ink">
          {warning}
        </p>
      )}

      {/* 4 Kartu Statistik */}
      <div className="mt-8 grid grid-flow-dense grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl bg-moss p-5 text-cream">
          <p className="text-sm text-cream/65">Mata kuliah</p>
          <p className="mt-2 text-3xl font-bold">{courses.length}</p>
        </div>
        <div className="rounded-2xl bg-sage p-5">
          <p className="text-sm text-ink/60">SKS</p>
          <p className="mt-2 text-3xl font-bold">{totalCredits}</p>
        </div>
        <div className="rounded-2xl bg-coral/10 p-5">
          <p className="text-sm text-ink/60">Sesi</p>
          <p className="mt-2 text-3xl font-bold">{upcoming.length}</p>
        </div>
        <div className="rounded-2xl bg-cream p-5">
          <p className="text-sm text-ink/60">Waktu terjadwal</p>
          <p className="mt-2 text-2xl font-bold">
            {Math.floor(totalMinutes / 60)} jam{" "}
            {totalMinutes % 60 ? `${totalMinutes % 60} menit` : ""}
          </p>
        </div>
      </div>

      {/* Prioritas Utama */}
      <section className="mt-8 rounded-2xl bg-cream p-5">
        <p className="text-sm font-semibold text-moss">Prioritas Utama</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[...plan.prioritySnapshot.courseFactors]
            .sort((a, b) => b.score - a.score)
            .slice(0, 3)
            .map((factor, index) => (
              <div key={factor.courseId} className="rounded-xl bg-white/70 p-3">
                <p className="text-xs text-ink/50">{index + 1}</p>
                <p className="mt-1 text-sm font-bold">{factor.name}</p>
              </div>
            ))}
        </div>
      </section>

      {/* Sesi Pertama */}
      {nextSession && (
        <div className="mt-5 rounded-2xl border border-coral/20 bg-coral/5 p-5">
          <p className="text-sm font-semibold text-coral">Sesi berikutnya</p>
          <p className="mt-2 text-lg font-bold">{nextSession.courseName}</p>
          <p className="mt-1 text-sm text-ink/65">
            {new Intl.DateTimeFormat("id-ID", {
              weekday: "long",
              day: "numeric",
              month: "long",
            }).format(new Date(`${nextSession.date}T00:00:00`))}
            {" · "}
            {nextSession.startTime} · {nextSession.duration} menit
          </p>
          {nextSession.studyMethod && (
            <p className="mt-3 text-sm font-semibold text-moss">{nextSession.studyMethod}</p>
          )}
          {nextSession.studyGoal && (
            <p className="mt-1 text-sm leading-6 text-ink/65">{nextSession.studyGoal}</p>
          )}
        </div>
      )}

      {/* Preview Daftar Semua Sesi (sementara sebelum CalendarView dibuat) */}
       <div className="mt-8">
        <CalendarView
          events={combineCalendarEvents(
            {
              courses,
              classSchedules,
              sessions: plan.sessions,
              academicEvents,
            },
            calendarRangeForPlan(plan.planningPeriod.start, plan.planningPeriod),
          )}
          initialDate={plan.planningPeriod.start}
          range={calendarRangeForPlan(plan.planningPeriod.start, plan.planningPeriod)}
        />
      </div>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onAcknowledge}
          disabled={!canAcknowledge}
          className="flex min-h-13 flex-1 items-center justify-center gap-2 rounded-xl bg-moss px-5 py-3 font-semibold text-cream transition hover:bg-dark_b disabled:cursor-not-allowed disabled:opacity-50"
        >
          {canAcknowledge ? "Gunakan Jadwal Belajar" : "Menunggu penyimpanan..."}
          <ArrowRight size={17} />
        </button>
        <button
          type="button"
          onClick={onReview}
          className="flex min-h-13 items-center justify-center gap-2 rounded-xl border border-ink/15 px-5 py-3 font-semibold hover:bg-sage/40"
        >
          <RotateCcw size={16} />
          Tinjau Lagi
        </button>
      </div>
    </div>
  );
}