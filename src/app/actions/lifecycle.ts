"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  ACTIVITY_DENSITIES,
  FOCUS_PERIODS,
  PROCRASTINATION_LEVELS,
  type StudyPreferences,
} from "@/domain/preferences";
import { createNewSemesterPayload, nextSemesterName } from "@/features/semester/lifecycle";
import { getActiveSemesterContext, getAuthenticatedContext } from "@/server/auth";

const timeRangeSchema = z.object({
  id: z.string(),
  day: z.string(),
  start: z.string(),
  end: z.string(),
});

const preferencesPayloadSchema = z.object({
  availability: z.array(timeRangeSchema),
  classSchedules: z.record(z.string(),z.array(timeRangeSchema)),
  focusPeriods: z.array(z.enum(FOCUS_PERIODS)).min(1),
  focusDuration: z.number().int().min(15).max(180),
  activityDensity: z.enum(ACTIVITY_DENSITIES),
  procrastination: z.enum(PROCRASTINATION_LEVELS),
  academicEvents: z.array(
    z.object({
      id: z.string(),
      courseId: z.string(),
      type: z.enum(["Tugas", "Kuis", "UTS", "UAS", "Presentasi", "Proyek", "Lainnya"]),
      title: z.string(),
      date: z.string(),
      importance: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
      notes: z.string(),
    }),
  ).optional(),
  // true jika preferensi sudah berubah tetapi jadwalnya belum disesuaikan
  planOutdated: z.boolean().optional(),
});

export async function savePreferences(input: unknown) {
  const parsed = preferencesPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, message: "Preferensi belum lengkap atau belum valid." };
  }

  const { supabase, user, semester } = await getActiveSemesterContext();
  if (!supabase || !user) return { ok: false as const, message: "Kamu perlu masuk terlebih dahulu." };
  if (!semester?.id) return { ok: false as const, message: "Semester aktif belum tersedia." };

  const currentPayload =
    semester.setup_payload && typeof semester.setup_payload === "object"
      ? (semester.setup_payload as Record<string, unknown>)
      : {};

  const saved = await supabase
    .from("semesters")
    .update({
      setup_payload: { ...currentPayload, ...parsed.data },
      updated_at: new Date().toISOString(),
    })
    .eq("id", semester.id)
    .eq("user_id", user.id);

  if (saved.error) return { ok: false as const, message: "Preferensi belum berhasil disimpan." };
  revalidatePath("/profil");
  return { ok: true as const, message: "Preferensi tersimpan." };
}

export async function startNewSemester(reusePreferences = true) {
  const { supabase, user } = await getAuthenticatedContext();
  if (!supabase || !user) {
    return { ok: false as const, message: "Masuk ke akun untuk memulai semester baru." };
  }

  const [{ data: active }, { data: semesters }] = await Promise.all([
    supabase
      .from("semesters")
      .select("id, name, setup_payload")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("semesters").select("name").eq("user_id", user.id),
  ]);

  const previous = (active?.setup_payload ?? {}) as Partial<StudyPreferences> & {
    timezone?: string;
  };
  const name = nextSemesterName(
    active?.name,
    (semesters ?? []).map((row) => row.name),
    new Date().getFullYear(),
  );
  const fresh = createNewSemesterPayload(previous, reusePreferences, name);

  const created = await supabase.rpc("start_new_semester", {
    p_name: name,
    p_setup_payload: fresh,
  });

  if (created.error || !created.data) {
    return { ok: false as const, message: "Semester baru belum berhasil dibuat." };
  }

  revalidatePath("/");
  revalidatePath("/profil");
  return { ok: true as const };
}