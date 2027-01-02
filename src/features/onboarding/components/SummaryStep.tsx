"use client";

import { Pencil, Sparkles } from "lucide-react";
import type { Course } from "@/domain/course";
import type { AcademicEvent, CourseEvaluation } from "@/domain/evaluation";
import type { StudyPreferences } from "@/domain/preferences";
import type { TimeRange } from "@/domain/schedule";
import { calculateSawPriorities } from "@/features/planning/priority";
import { removeClassConflicts } from "@/features/planning/scheduling";
import { dateInTimeZone, formatDateId, formatMinutesId, minutesBetween } from "@/lib/date";

function SummaryCard({
  title,
  value,
  onEdit,
  className,
}: {
  title: string;
  value: string;
  onEdit: () => void;
  className?: string;
}) {
  return (
    <div className={`rounded-[1.5rem] border border-ink/15 bg-white/70 p-5 ${className ?? ""}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-ink/55">{title}</p>
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Ubah ${title}`}
          className="text-moss hover:text-coral"
        >
          <Pencil size={15} />
        </button>
      </div>
      <p className="mt-5 text-lg font-bold tracking-[-0.02em]">{value}</p>
    </div>
  );
}

type SummaryStepProps = {
  semester: string;
  timezone: string;
  courses: Course[];
  classSchedules: Record<string, TimeRange[]>;
  availability: TimeRange[];
  preferences: StudyPreferences;
  evaluations: Record<string, CourseEvaluation>;
  academicEvents: AcademicEvent[];
  error?: string;
  onEdit: (step: number) => void;
  onGenerate: () => void;
};

export default function SummaryStep({
  semester,
  timezone,
  courses,
  classSchedules,
  availability,
  preferences,
  evaluations,
  academicEvents,
  error,
  onEdit,
  onGenerate,
}: SummaryStepProps) {
  const totalCredits = courses.reduce((sum, course) => sum + course.credits, 0);
  const availabilityMinutes = removeClassConflicts(availability, classSchedules).reduce(
    (sum, range) => sum + minutesBetween(range.start, range.end),
    0,
  );

  const today = dateInTimeZone(new Date(), timezone);
  const attention = calculateSawPriorities(
    courses.map((course) => ({
          courseId: course.id,
          name: course.name,
          credits: course.credits,
          understanding: evaluations[course.id]?.understanding,
          difficulty: evaluations[course.id]?.difficulty,
          events: academicEvents
            .filter((event) => event.courseId === course.id)
            .map((event) => ({ date: event.date, importance: event.importance })),
        })),
        { today },
    ).slice(0, 3);

  const nearestEvent = academicEvents
    .filter((event) => event.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  return (
    <div className="max-w-5xl">
      <p className="mt-4 max-w-xl text-base leading-7 text-ink/65">
        Periksa kembali semua data yang akan digunakan. Kamu dapat mengubah kembali apabila
        diperlukan.
      </p>

      <div className="mt-8 grid grid-flow-dense grid-cols-1 gap-4 sm:grid-cols-6">
        <SummaryCard
          title="Semester"
          className="sm:col-span-3"
          value={semester}
          onEdit={() => onEdit(0)}
        />
        <SummaryCard
          title="Mata Kuliah"
          className="sm:col-span-3"
          value={`${courses.length} mata kuliah · ${totalCredits} SKS`}
          onEdit={() => onEdit(1)}
        />
        <SummaryCard
          title="Waktu Fokus"
          className="sm:col-span-2"
          value={preferences.focusPeriods.join(", ")}
          onEdit={() => onEdit(3)}
        />
        <SummaryCard
          title="Durasi Fokus"
          className="sm:col-span-2"
          value={`${preferences.focusDuration} menit`}
          onEdit={() => onEdit(3)}
        />
        <SummaryCard
          title="Waktu Belajar"
          className="sm:col-span-2"
          value={`${formatMinutesId(availabilityMinutes)} per minggu`}
          onEdit={() => onEdit(2)}
        />

        <div className="rounded-[1.5rem] border border-ink/15 bg-moss p-5 text-cream sm:col-span-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-sage">Mata Kuliah Prioritas</p>
              <ol className="mt-4 space-y-2 text-lg font-semibold">
                {attention.map((course) => (
                  <li key={course.courseId}>{course.name}</li>
                ))}
              </ol>
            </div>
            <button
              type="button"
              onClick={() => onEdit(4)}
              className="flex items-center gap-1 text-sm font-semibold text-cream/75 hover:text-cream"
            >
              <Pencil size={14} />
              Ubah
            </button>
          </div>
        </div>

        <div className="rounded-[1.5rem] border border-ink/15 bg-sand p-5 sm:col-span-2">
          <p className="text-sm font-semibold text-moss">Agenda terdekat</p>
          {nearestEvent ? (
            <>
              <p className="mt-4 font-semibold">
                {nearestEvent.type} {nearestEvent.title && `· ${nearestEvent.title}`}
              </p>
              <p className="mt-2 text-sm text-ink/65">
                {formatDateId(nearestEvent.date, timezone, { day: "numeric", month: "long" })}
              </p>
            </>
          ) : (
            <p className="mt-4 text-sm leading-6 text-ink/65">Belum ada agenda tambahan.</p>
          )}
          <button
            type="button"
            onClick={() => onEdit(4)}
            className="mt-5 flex items-center gap-1 text-sm font-semibold text-moss"
          >
            <Pencil size={14} />
            Ubah
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-6 rounded-xl bg-coral/10 p-4 text-sm font-semibold text-coral">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col items-stretch justify-between gap-4 rounded-[1.5rem] bg-coral p-5 text-white sm:flex-row sm:items-center sm:p-6">
        <div>
          <p className="text-xl font-bold tracking-[-0.03em]">Siap membuat jadwal belajar?</p>
          <p className="mt-1 text-sm text-white/75">
            Jadwal empat minggu akan disusun berdasarkan data yang telah didapatkan.
          </p>
        </div>
        <button
          type="button"
          onClick={onGenerate}
          className="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 font-bold text-ink transition hover:bg-cream"
        >
          <Sparkles size={17} />
          Buat Jadwal Belajar
        </button>
      </div>
    </div>
  );
}