"use client";

import { CalendarDays, Clock3, Plus } from "lucide-react";
import TimeRangeEditor from "@/components/TimeRangeEditor";
import type { Course } from "@/domain/course";
import type { TimeRange } from "@/domain/schedule";
import { removeClassConflicts } from "@/features/planning/scheduling";
import { formatMinutesId, minutesBetween } from "@/lib/date";
import { uid } from "@/lib/utils";
import { findClassConflicts, validateTimeRange } from "../validation";

function makeRange(day: string, start = "19:00", end = "20:30"): TimeRange {
  return { id: uid("range"), day, start, end };
}

type ScheduleStepProps = {
  courses: Course[];
  classSchedules: Record<string, TimeRange[]>;
  availability: TimeRange[];
  onChangeClassSchedules: (next: Record<string, TimeRange[]>) => void;
  onChangeAvailability: (next: TimeRange[]) => void;
};

export default function ScheduleStep({
  courses,
  classSchedules,
  availability,
  onChangeClassSchedules,
  onChangeAvailability,
}: ScheduleStepProps) {
  const applyPreset = (preset: "malam" | "akhir-pekan") => {
    onChangeAvailability(
      preset === "malam"
        ? [
            makeRange("Senin", "19:00", "21:00"),
            makeRange("Selasa", "19:00", "21:00"),
            makeRange("Rabu", "19:00", "21:00"),
            makeRange("Kamis", "19:00", "21:00"),
            makeRange("Jumat", "19:00", "21:00"),
          ]
        : [makeRange("Sabtu", "09:00", "12:00"), makeRange("Minggu", "09:00", "12:00")],
    );
  };

  const updateClass = (courseId: string, ranges: TimeRange[]) => {
    onChangeClassSchedules({ ...classSchedules, [courseId]: ranges });
  };

  const sumMinutes = (ranges: TimeRange[]) =>
    ranges.reduce((sum, range) => sum + minutesBetween(range.start, range.end), 0);
  const validAvailability = availability.filter((range) => validateTimeRange(range) === null);
  const usableMinutes = sumMinutes(removeClassConflicts(validAvailability, classSchedules));
  const blockedMinutes = sumMinutes(removeClassConflicts(validAvailability, {})) - usableMinutes;
  const classConflicts = findClassConflicts(courses, classSchedules);

  return (
    <div className="max-w-5xl">
      <p className="max-w-xl text-base leading-7 text-ink/65">
        Jadwal kuliah dan waktu belajar dapat diubah kapan pun.
      </p>

      <div className="mt-3 grid gap-6 lg:grid-cols-2">
        {/* Kiri: Jadwal Kuliah */}
        <section className="rounded-[1.75rem] border border-ink/15 bg-white/70 p-5 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-[-0.03em]">Jadwal Kuliah</h2>
              <p className="mt-2 text-sm leading-6 text-ink/60">
                Masukkan jadwal perkuliahanmu pada semester ini.
              </p>
            </div>
            <CalendarDays className="text-coral" size={24} />
          </div>

          {classConflicts.length > 0 && (
            <div role="status" className="mt-5 rounded-xl bg-coral/10 p-3 text-sm leading-6">
              <p className="font-semibold text-coral">Ada jadwal kuliah yang bentrok:</p>
              <ul className="list-disc pl-5">
                {classConflicts.map((conflict, index) => (
                  <li key={`${conflict}-${index}`}>{conflict}</li>
                ))}
              </ul>
              <p className="mt-1">Periksa lagi hari dan jamnya.</p>
            </div>
          )}

          <div className="mt-6 space-y-4">
            {courses.map((course) => (
              <div key={course.id} className="rounded-2xl border border-ink/10 bg-cream/70 p-4">
                <p className="mb-2 font-semibold">{course.name}</p>
                <TimeRangeEditor
                  ranges={classSchedules[course.id] ?? []}
                  onChange={(ranges) => updateClass(course.id, ranges)}
                  emptyLabel="Belum ditambahkan"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateClass(course.id, [
                      ...(classSchedules[course.id] ?? []),
                      makeRange("Senin", "08:00", "10:00"),
                    ])
                  }
                  className="mt-3 flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-moss hover:bg-sage/50"
                >
                  <Plus size={16} />
                  Tambah Jadwal
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Kanan: Waktu Belajar Tersedia */}
        <section className="rounded-[1.75rem] border border-ink/15 bg-white/70 p-5 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-[-0.03em]">Waktu Belajar</h2>
              <p className="mt-2 text-sm leading-6 text-ink/60">
                Pilih waktu kosongmu yang dapat digunakan untuk belajar.
              </p>
            </div>
            <Clock3 className="text-coral" size={24} />
          </div>

          <div className="mb-3 mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyPreset("malam")}
              className="rounded-full border border-ink/15 px-3 py-2 text-xs font-semibold hover:border-moss hover:bg-sage/50"
            >
              Malam Hari Kerja
            </button>
            <button
              type="button"
              onClick={() => applyPreset("akhir-pekan")}
              className="rounded-full border border-ink/15 px-3 py-2 text-xs font-semibold hover:border-moss hover:bg-sage/50"
            >
              Pagi Akhir Pekan
            </button>
            <button
              type="button"
              onClick={() => onChangeAvailability([])}
              className="rounded-full border border-ink/15 px-3 py-2 text-xs font-semibold hover:border-moss hover:bg-sage/50"
            >
              Atur Sendiri
            </button>
          </div>

          <TimeRangeEditor
            ranges={availability}
            onChange={onChangeAvailability}
            emptyLabel="Belum ada waktu belajar"
          />

          <button
            type="button"
            onClick={() => onChangeAvailability([...availability, makeRange("Senin")])}
            className="mt-3 flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-moss hover:bg-sage/50"
          >
            <Plus size={16} />
            Tambah Waktu
          </button>

          <div className="mt-6 rounded-2xl bg-sage/50 p-4 text-sm text-ink/70">
            <p className="font-semibold text-moss">Waktu yang kamu pilih</p>
            <p className="mt-1">{formatMinutesId(usableMinutes)} per minggu tersedia untuk diatur.</p>
            {blockedMinutes > 0 && (
              <p className="mt-1 text-ink/60">
                {formatMinutesId(blockedMinutes)} tidak dihitung karena bentrok dengan jadwal
                kuliah.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}