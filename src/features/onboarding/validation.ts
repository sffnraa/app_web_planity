import type { Course } from "@/domain/course";
import type { AcademicEvent, CourseEvaluation } from "@/domain/evaluation";
import type { TimeRange } from "@/domain/schedule";

export const MAX_COURSE_CREDITS = 12;

/** Jawaban evaluasi yang mungkin baru terisi sebagian. */
export type DraftEvaluations = Record<string, Partial<CourseEvaluation>>;

const normalizeName = (value: string) =>
  value.trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");

/** Mengembalikan pesan kesalahan, atau null jika mata kuliah boleh disimpan. */
export function validateCourse(course: Course, others: Course[]): string | null {
  if (!course.name.trim()) return "Nama mata kuliah wajib diisi.";
  if (
    !Number.isInteger(course.credits) ||
    course.credits < 1 ||
    course.credits > MAX_COURSE_CREDITS
  )
    return `SKS harus berupa angka bulat 1 sampai ${MAX_COURSE_CREDITS}.`;
  const name = normalizeName(course.name);
  if (others.some((item) => item.id !== course.id && normalizeName(item.name) === name))
    return `"${course.name.trim()}" sudah ada di daftar.`;
  return null;
}

export function validateCourses(courses: Course[]): string | null {
  if (courses.length === 0) return "Tambahkan minimal satu mata kuliah.";
  for (const course of courses) {
    const problem = validateCourse(course, courses);
    if (problem) return course.name.trim() ? `${course.name}: ${problem}` : problem;
  }
  return null;
}

// Jam "HH:MM" dua digit bisa dibandingkan langsung sebagai teks
export function validateTimeRange(range: TimeRange): string | null {
  if (!range.day) return "Pilih harinya dulu.";
  if (!range.start || !range.end) return "Isi jam mulai dan jam selesai.";
  if (range.start >= range.end) return "Jam selesai harus setelah jam mulai.";
  return null;
}

export function validateSchedule(
  classSchedules: Record<string, TimeRange[]>,
  availability: TimeRange[],
): string | null {
  if (availability.length === 0) return "";
  const invalid = [...Object.values(classSchedules).flat(), ...availability].some(
    (range) => validateTimeRange(range) !== null,
  );
  return invalid ? "Perbaiki dulu jam yang ditandai merah." : null;
}

const overlaps = (a: TimeRange, b: TimeRange) =>
  a.day === b.day && a.start < b.end && b.start < a.end;

/** Mencari pasangan jadwal kuliah yang jamnya bertabrakan. */
export function findClassConflicts(
  courses: Course[],
  classSchedules: Record<string, TimeRange[]>,
): string[] {
  const entries = courses.flatMap((course) =>
    (classSchedules[course.id] ?? [])
      .filter((range) => validateTimeRange(range) === null)
      .map((range) => ({ name: course.name, range })),
  );
  const conflicts: string[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      if (overlaps(entries[i].range, entries[j].range)) {
        conflicts.push(`${entries[i].name} dan ${entries[j].name} (${entries[i].range.day})`);
      }
    }
  }
  return conflicts;
}

export function validateAcademicEvent(
  event: AcademicEvent,
  today: string,
): { date?: string } {
  return {
    ...(!event.date
      ? { date: "Tanggal wajib diisi." }
      : event.date < today
        ? { date: "Tanggal agenda sudah lewat." }
        : {}),
  };
}

export const isAcademicEventValid = (event: AcademicEvent, today: string) =>
  Object.keys(validateAcademicEvent(event, today)).length === 0;

export const isEvaluationComplete = (
  evaluation: Partial<CourseEvaluation> | undefined,
): evaluation is CourseEvaluation =>
  evaluation?.understanding !== undefined && evaluation.difficulty !== undefined;

export function validateEvaluations(
  courses: Course[],
  evaluations: DraftEvaluations,
  events: AcademicEvent[],
  today: string,
): string | null {
  const missing = courses.filter((course) => !isEvaluationComplete(evaluations[course.id]));
  if (missing.length > 0)
    return `Belum dinilai: ${missing.map((course) => course.name).join(", ")}.`;
  const invalid = events.find((event) => !isAcademicEventValid(event, today));
  if (invalid) {
    const name = courses.find((course) => course.id === invalid.courseId)?.name;
    return `Lengkapi agenda${name ? ` di ${name}` : ""} dulu, atau hapus.`;
  }
  return null;
}
