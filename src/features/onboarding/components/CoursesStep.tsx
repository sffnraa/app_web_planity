"use client";

import { useState } from "react";
import { BookOpen, Pencil, Plus, Trash2, X } from "lucide-react";
import type { Course, KrsExtractionMetadata } from "@/domain/course";
import { uid } from "@/lib/utils";
import { MAX_COURSE_CREDITS, validateCourse } from "../validation";

function CourseForm({
  course,
  courses,
  onSave,
  onCancel,
}: {
  course?: Course;
  courses: Course[];
  onSave: (course: Course) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Course>(
    course ?? {
      id: uid("course"),
      name: "",
      credits: 3,
    },
  );
  const [credits, setCredits] = useState(String(draft.credits));
  const [error, setError] = useState<string | null>(null);

  function save() {
    const next: Course = {
      ...draft,
      name: draft.name.trim(),
      credits: Number(credits),
      needsVerification: false,
    };
    const problem = validateCourse(next, courses);
    setError(problem);
    if (!problem) onSave(next);
  }

  return (
    <div className="rounded-2xl border border-coral/30 bg-coral/5 p-4">
      <div className="grid gap-3 sm:grid-cols-[1.4fr_.5fr_auto]">
        <label className="text-xs font-semibold text-ink/65">
          Nama mata kuliah
          <input
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            className="mt-1 h-11 w-full rounded-lg border border-ink/15 bg-white px-3 text-sm"
          />
        </label>
        <label className="text-xs font-semibold text-ink/65">
          SKS
          <input
            min={1}
            max={MAX_COURSE_CREDITS}
            type="number"
            value={credits}
            onChange={(event) => setCredits(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-ink/15 bg-white px-3 text-sm"
          />
        </label>
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={save}
            className="h-11 rounded-lg bg-moss px-4 text-sm font-semibold text-cream"
          >
            Simpan
          </button>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Batalkan perubahan"
            className="grid h-11 w-11 place-items-center rounded-lg border border-ink/15"
          >
            <X size={17} />
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-coral">
          {error}
        </p>
      )}
    </div>
  );
}

type CoursesStepProps = {
  courses: Course[];
  krsExtraction?: KrsExtractionMetadata;
  onChangeCourses: (courses: Course[]) => void;
};

export default function CoursesStep({
  courses,
  krsExtraction,
  onChangeCourses,
}: CoursesStepProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const totalCredits = courses.reduce((sum, course) => sum + course.credits, 0);

  function saveCourse(course: Course) {
    const next = courses.some((item) => item.id === course.id)
      ? courses.map((item) => (item.id === course.id ? course : item))
      : [...courses, course];
    onChangeCourses(next);
    setEditing(null);
    setAdding(false);
  }

  function removeCourse(course: Course) {
    onChangeCourses(courses.filter((item) => item.id !== course.id));
  }

  return (
    <div className="max-w-4xl">
      <p className="max-w-lg text-base leading-7 text-ink/65">
        Pastikan data mata kuliah berikut sudah benar sebelum lanjut.
      </p>

      {krsExtraction?.needsVerification && (
        <p
          role="status"
          className="mt-5 rounded-xl border border-coral/30 bg-coral/5 p-3 text-sm leading-6 text-ink"
        >
          Beberapa hasil baca perlu kamu periksa lebih teliti sebelum melanjutkan.
          {krsExtraction.conflicts.length > 0 &&
            ` Ada ${krsExtraction.conflicts.length} perbedaan data yang ditandai.`}
        </p>
      )}

      <div className="mt-3 divide-y divide-ink/10 rounded-[1.75rem] border border-ink/15 bg-white/70">
        {courses.map((course) => (
          <div
            key={course.id}
            className={`p-5 sm:p-6 ${course.needsVerification ? "bg-coral/5" : ""}`}
          >
            {editing === course.id ? (
              <CourseForm
                course={course}
                courses={courses}
                onSave={saveCourse}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <div className="flex items-center gap-4">
                <div
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sage font-bold text-moss"
                  aria-hidden="true"
                >
                  <BookOpen size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{course.name}</p>
                  <p className="mt-1 text-xs text-ink/50">{course.credits} SKS</p>
                  {course.needsVerification && (
                    <p className="mt-1 text-xs font-semibold text-coral">Perlu diperiksa</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(course.id)}
                  className="flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-moss hover:bg-sage/50"
                >
                  <Pencil size={15} />
                  Ubah
                </button>
                <button
                  type="button"
                  onClick={() => removeCourse(course)}
                  aria-label={`Hapus ${course.name}`}
                  className="grid h-10 w-10 place-items-center rounded-lg text-ink/40 hover:bg-coral/10 hover:text-coral"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </div>
        ))}

        {adding && (
          <div className="p-5">
            <CourseForm courses={courses} onSave={saveCourse} onCancel={() => setAdding(false)} />
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-moss p-5 text-cream">
        <p className="font-semibold">
          {courses.length} Mata Kuliah{" "}
          <span className="font-normal text-cream/60">· {totalCredits} SKS</span>
        </p>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex h-11 items-center gap-2 rounded-xl bg-cream px-4 text-sm font-semibold text-ink hover:bg-sage"
        >
          <Plus size={17} />
          Tambah Mata Kuliah
        </button>
      </div>
    </div>
  );
}