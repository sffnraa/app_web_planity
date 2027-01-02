import assert from "node:assert/strict";
import test from "node:test";
import type { AcademicEvent } from "@/domain/evaluation";
import {
  findClassConflicts,
  validateAcademicEvent,
  validateCourse,
  validateEvaluations,
  validateSchedule,
  validateTimeRange,
} from "./validation";

const TODAY = "2027-01-01";
const courses = [
  { id: "a", name: "Skripsi", credits: 5 },
  { id: "b", name: "Bahasa Indonesia", credits: 2 },
];
const range = (day: string, start: string, end: string) => ({ id: day + start, day, start, end });
const event = (patch: Partial<AcademicEvent> = {}): AcademicEvent => ({
  id: "e",
  courseId: "a",
  type: "UTS",
  title: "UTS bab 1",
  date: "2027-01-08",
  importance: 5,
  notes: "",
  ...patch,
});

test("mata kuliah kosong, dobel, atau SKS tidak wajar ditolak", () => {
  assert.match(validateCourse({ id: "x", name: " ", credits: 3 }, courses) ?? "", /wajib diisi/);
  assert.match(
    validateCourse({ id: "x", name: "  skripsi ", credits: 3 }, courses) ?? "",
    /sudah ada/,
  );
  for (const credits of [99, 0, -3, 2.5, Number.NaN])
    assert.match(validateCourse({ id: "x", name: "Basis Data", credits }, courses) ?? "", /SKS/);
  assert.equal(validateCourse({ id: "x", name: "Basis Data", credits: 3 }, courses), null);
  assert.equal(validateCourse({ ...courses[0], credits: 6 }, courses), null);
});

test("jam terbalik ditolak dan kuliah bentrok terdeteksi", () => {
  assert.match(validateTimeRange(range("Senin", "10:00", "08:00")) ?? "", /setelah/);
  assert.equal(validateSchedule({}, [range("Senin", "19:00", "21:00")]), null);
  assert.ok(
    validateSchedule({ a: [range("", "08:00", "10:00")] }, [range("Senin", "19:00", "21:00")]),
  );
  const schedules = {
    a: [range("Senin", "08:00", "10:00")],
    b: [range("Senin", "09:00", "11:00")],
  };
  assert.equal(findClassConflicts(courses, schedules).length, 1);
  assert.equal(
    findClassConflicts(courses, { ...schedules, b: [range("Senin", "10:00", "11:00")] }).length,
    0,
  );
});

test("agenda lewat ditolak dan judul agenda bersifat opsional", () => {
  assert.ok(validateAcademicEvent(event({ date: "2020-01-01" }), TODAY).date);
  assert.deepEqual(validateAcademicEvent(event({ title: "" }), TODAY), {});
  assert.deepEqual(validateAcademicEvent(event({ date: TODAY }), TODAY), {});
});

test("matkul yang belum dinilai disebutkan namanya", () => {
  const done = { understanding: 3, difficulty: 3 };
  assert.match(
    validateEvaluations(courses, { a: done, b: { understanding: 5 } }, [], TODAY) ?? "",
    /Bahasa Indonesia/,
  );
  assert.equal(validateEvaluations(courses, { a: done, b: done }, [event()], TODAY), null);
});
