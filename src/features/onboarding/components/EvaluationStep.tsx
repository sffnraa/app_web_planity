"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import type { Course } from "@/domain/course";
import { ACADEMIC_EVENT_TYPES, type AcademicEvent } from "@/domain/evaluation";
import { uid } from "@/lib/utils";
import { isEvaluationComplete, validateAcademicEvent, type DraftEvaluations } from "../validation";

type EvaluationStepProps = {
  courses: Course[];
  today: string;
  evaluations: DraftEvaluations;
  academicEvents: AcademicEvent[];
  onChangeEvaluations: (next: DraftEvaluations) => void;
  onChangeAcademicEvents: (next: AcademicEvent[]) => void;
};

export default function EvaluationStep({
  courses,
  today,
  evaluations,
  academicEvents,
  onChangeEvaluations,
  onChangeAcademicEvents,
}: EvaluationStepProps) {
  const [courseIndex, setCourseIndex] = useState(0);
  const [removedFrom, setRemovedFrom] = useState<string | null>(null);

  const course = courses[courseIndex];
  const evaluation = course ? evaluations[course.id] : undefined;

  function updateEvaluation(key: "understanding" | "difficulty", value: number) {
    if (!course) return;
    onChangeEvaluations({
      ...evaluations,
      [course.id]: { ...evaluation, [key]: value },
    });
  }

  function addEvent() {
    if (!course) return;
    const event: AcademicEvent = {
      id: uid("event"),
      courseId: course.id,
      type: "Tugas",
      title: "",
      date: today,
      importance: 3,
      notes: "",
    };
    onChangeAcademicEvents([...academicEvents, event]);
    setRemovedFrom(null);
  }

  function updateEvent(id: string, patch: Partial<AcademicEvent>) {
    onChangeAcademicEvents(
      academicEvents.map((event) => (event.id === id ? { ...event, ...patch } : event)),
    );
  }

  const courseEvents = course ? academicEvents.filter((event) => event.courseId === course.id) : [];

  return (
    <div className="max-w-5xl">
      <p className="mt-2 max-w-xl text-base leading-7 text-ink/65">
        Isi kondisi terkini dari masing-masing mata kuliah.
      </p>

      {course && (
        <div className="mt-4 grid gap-6 lg:grid-cols-[.92fr_1.08fr]">
          {/* Kiri: Kartu Mata Kuliah Aktif */}
          <div className="rounded-[1.75rem] bg-moss p-6 text-cream sm:p-8">
            <div className="flex items-center justify-between text-sm text-cream/60">
              <span>
                {courseIndex + 1} dari {courses.length} Mata Kuliah
              </span>
              <span>{course.credits} SKS</span>
            </div>
            <h2 className="mt-12 text-3xl font-bold leading-tight tracking-[-0.05em]">
              {course.name}
            </h2>
            <div className="mt-12 flex items-center justify-between gap-2">
              {courses.map((item, index) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setCourseIndex(index)}
                  aria-label={`Buka evaluasi ${item.name}`}
                  className={`h-2 flex-1 rounded-full ${
                    index === courseIndex
                      ? "bg-coral"
                      : isEvaluationComplete(evaluations[item.id])
                        ? "bg-cream/60"
                        : "bg-cream/20"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Kanan: Rating & Agenda */}
          <div className="space-y-5">
            <section className="rounded-[1.5rem] border border-ink/15 bg-white/70 p-5 sm:p-7">
              <h2 className="text-lg font-bold">
                Seberapa paham kamu dengan materi mata kuliah ini?
              </h2>
              <div className="mt-3 flex justify-between text-xs text-ink/50">
                <span>Sangat tidak paham</span>
                <span>Sangat paham</span>
              </div>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    type="button"
                    key={value}
                    onClick={() => updateEvaluation("understanding", value)}
                    aria-pressed={evaluation?.understanding === value}
                    className={`h-12 rounded-xl border text-sm font-bold ${
                      evaluation?.understanding === value
                        ? "border-moss bg-moss text-white"
                        : "border-ink/15 bg-cream hover:border-moss"
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </section>

            <section className="rounded-[1.5rem] border border-ink/15 bg-white/70 p-5 sm:p-7">
              <h2 className="text-lg font-bold">
                Menurutmu, seberapa sulit materi pada mata kuliah ini?
              </h2>
              <div className="mt-3 flex justify-between text-xs text-ink/50">
                <span>Sangat mudah</span>
                <span>Sangat sulit</span>
              </div>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    type="button"
                    key={value}
                    onClick={() => updateEvaluation("difficulty", value)}
                    aria-pressed={evaluation?.difficulty === value}
                    className={`h-12 rounded-xl border text-sm font-bold ${
                      evaluation?.difficulty === value
                        ? "border-moss bg-moss text-white"
                        : "border-ink/15 bg-cream hover:border-moss"
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </section>

            <section className="rounded-[1.5rem] border border-ink/15 bg-white/70 p-5 sm:p-7">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold">Adakah agenda pada mata kuliah ini?</h2>
                <button
                  type="button"
                  onClick={addEvent}
                  className="flex h-10 shrink-0 items-center gap-1 rounded-lg bg-sage px-3 text-sm font-semibold text-moss"
                >
                  <Plus size={15} />
                  Tambah
                </button>
              </div>

              {courseEvents.map((event) => {
                const problems = validateAcademicEvent(event, today);
                return (
                  <div
                    key={event.id}
                    className="mt-4 grid gap-2 rounded-xl border border-ink/10 bg-cream/70 p-3 sm:grid-cols-2"
                  >
                    <label className="text-xs font-semibold text-ink/60">
                      Jenis
                      <select
                        value={event.type}
                        onChange={(e) =>
                          updateEvent(event.id, {
                            type: e.target.value as AcademicEvent["type"],
                          })
                        }
                        className="mt-1 h-10 w-full rounded-lg border border-ink/15 bg-white px-2 text-sm"
                      >
                        {ACADEMIC_EVENT_TYPES.map((type) => (
                          <option key={type}>{type}</option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs font-semibold text-ink/60">
                      Judul
                      <input
                        value={event.title}
                        onChange={(e) => updateEvent(event.id, { title: e.target.value })}
                        placeholder="Contoh: UTS bab 1–4"
                        className="mt-1 h-10 w-full rounded-lg border border-ink/15 bg-white px-2 text-sm"
                      />
                    </label>

                    <label className="text-xs font-semibold text-ink/60">
                      Tanggal
                      <input
                        type="date"
                        min={today}
                        value={event.date}
                        onChange={(e) => updateEvent(event.id, { date: e.target.value })}
                        aria-invalid={Boolean(problems.date)}
                        className="mt-1 h-10 w-full rounded-lg border border-ink/15 bg-white px-2 text-sm"
                      />
                      {problems.date && (
                        <span className="mt-1 block text-coral">{problems.date}</span>
                      )}
                    </label>

                    <label className="text-xs font-semibold text-ink/60">
                      Tingkat kepentingan
                      <select
                        value={event.importance}
                        onChange={(e) =>
                          updateEvent(event.id, {
                            importance: Number(e.target.value) as AcademicEvent["importance"],
                          })
                        }
                        className="mt-1 h-10 w-full rounded-lg border border-ink/15 bg-white px-2 text-sm"
                      >
                        {[1, 2, 3, 4, 5].map((value) => (
                          <option key={value} value={value}>
                            {value} dari 5
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        onChangeAcademicEvents(
                          academicEvents.filter((item) => item.id !== event.id),
                        );
                        setRemovedFrom(course.id);
                      }}
                      className="flex h-9 items-center gap-2 text-xs font-semibold text-coral sm:col-span-2"
                    >
                      <Trash2 size={14} />
                      Hapus agenda
                    </button>
                  </div>
                );
              })}

              {removedFrom === course.id && courseEvents.length === 0 && (
                <p className="mt-2 text-sm text-ink/50">Agenda dihapus.</p>
              )}
            </section>

            {/* Navigasi Antar Mata Kuliah */}
            <div className="flex items-center justify-between gap-3">
              {courseIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setCourseIndex((index) => index - 1)}
                  className="flex min-h-11 items-center gap-2 rounded-xl border border-ink/15 px-4 text-sm font-semibold"
                >
                  <ArrowLeft size={16} />
                  Sebelumnya
                </button>
              )}
              {courseIndex < courses.length - 1 && (
                <button
                  type="button"
                  onClick={() => setCourseIndex((index) => index + 1)}
                  className="ml-auto flex min-h-11 items-center gap-2 rounded-xl bg-moss px-4 text-sm font-semibold text-cream"
                >
                  Berikutnya
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
