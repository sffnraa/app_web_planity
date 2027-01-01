"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveSourceSessionId, weeklyEvaluationSchema } from "@/features/planning/adaption";
import { getActiveSemesterContext } from "@/server/auth";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/);

const factorsSchema = z.object({
  academicLoad: z.number(),
  knowledgeGap: z.number(),
  difficulty: z.number(),
  urgency: z.number(),
  score: z.number(),
});

const snapshotSchema = z.object({
  reason: z.enum(["initial", "adaptation"]),
  generatedAt: z.string(),
  planningPeriod: z.object({ start: dateSchema, end: dateSchema }),
  weights: z.object({
    academicLoad: z.number(),
    knowledgeGap: z.number(),
    difficulty: z.number(),
    urgency: z.number(),
  }),
  courseFactors: z.array(
    z.object({
      courseId: z.string(),
      name: z.string(),
      factors: factorsSchema.omit({ score: true }),
      score: z.number(),
    }),
  ),
  availability: z.array(
    z.object({ id: z.string(), day: z.string(), start: timeSchema, end: timeSchema }),
  ),
});

const sessionSchema = z.object({
  id: z.string().min(1),
  sessionKey: z.string().min(1),
  courseId: z.string().min(1),
  courseName: z.string().min(1),
  date: dateSchema,
  startTime: timeSchema,
  endTime: timeSchema,
  duration: z.number().int().min(15).max(180),
  status: z.enum(["planned", "completed", "partial", "missed"]),
  prioritySnapshot: factorsSchema,
  studyMethod: z.string().optional(),
  studyGoal: z.string().optional(),
  explanation: z.string().optional(),
  completedAt: z.string().optional(),
  sourceSessionId: z.string().optional(),
  changeReason: z.string().optional(),
});

const adaptationPlanSchema = z.object({
  id: z.string().min(1),
  remoteId: z.string().uuid().optional(),
  sourcePlanId: z.string().uuid(),
  adaptationReason: z.string().min(1).max(500),
  changeSummary: z
    .array(
      z.object({
        sessionKey: z.string().min(1),
        courseId: z.string().min(1),
        courseName: z.string().min(1),
        reason: z.string().min(1).max(300),
        sourceSessionId: z.string().optional(),
      }),
    )
    .max(200),
  generatedAt: z.string(),
  planningPeriod: z.object({ start: dateSchema, end: dateSchema }),
  weeklyCapacityMinutes: z.number().int().nonnegative(),
  capacityPolicy: z.object({
    capacityFactor: z.number().min(0).max(1),
    densityFactor: z.number().min(0).max(1),
    dailyMaximumMinutes: z.number().int().positive(),
    maximumSessionDuration: z.number().int().positive(),
    minimumBreakMinutes: z.number().int().nonnegative(),
  }),
  prioritySnapshot: snapshotSchema,
  sessions: z.array(sessionSchema).max(500),
});

const evaluationInputSchema = weeklyEvaluationSchema.extend({ weekStart: dateSchema });
type ActionResult = { ok: boolean; message: string; remotePlanId?: string };

export async function saveWeeklyEvaluation(input: unknown): Promise<ActionResult> {
  const parsed = evaluationInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Evaluasi mingguan belum lengkap atau belum valid." };
  }

  const { supabase, user, semester } = await getActiveSemesterContext();
  if (!supabase) return { ok: false, message: "Layanan akun belum tersedia." };
  if (!user) return { ok: false, message: "Kamu perlu masuk terlebih dahulu." };
  if (!semester?.id) return { ok: false, message: "Semester aktif belum tersedia." };

  const setup = (semester.setup_payload ?? {}) as {
    planActive?: boolean;
    courses?: Array<{ id: string }>;
  };
  if (!setup.planActive) return { ok: false, message: "Jadwal belajar aktif belum tersedia." };

  if (
    parsed.data.courseId &&
    !(setup.courses ?? []).some((course) => course.id === parsed.data.courseId)
  ) {
    return { ok: false, message: "Mata kuliah evaluasi tidak dikenali." };
  }

  const result = await supabase.from("weekly_evaluations").upsert(
    {
      user_id: user.id,
      semester_id: semester.id,
      week_start: parsed.data.weekStart,
      perceived_load: parsed.data.perceivedLoad,
      realism: parsed.data.realism,
      course_key: parsed.data.courseId ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,semester_id,week_start" },
  );

  if (result.error) return { ok: false, message: "Evaluasi mingguan belum berhasil disimpan." };
  return { ok: true, message: "Evaluasi mingguan tersimpan." };
}

export async function persistAdaptedPlan(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({ sourcePlanId: z.string().uuid(), plan: adaptationPlanSchema })
    .safeParse(input);
  if (!parsed.success || parsed.data.plan.sourcePlanId !== parsed.data.sourcePlanId) {
    return { ok: false, message: "Perubahan jadwal belum lolos validasi." };
  }

  const { supabase, user, semester } = await getActiveSemesterContext();
  if (!supabase) return { ok: false, message: "Layanan akun belum tersedia." };
  if (!user) return { ok: false, message: "Kamu perlu masuk terlebih dahulu." };
  if (!semester?.id) return { ok: false, message: "Semester aktif belum tersedia." };

  const setup = (semester.setup_payload ?? {}) as {
    planActive?: boolean;
    courses?: Array<{ id: string }>;
    previewAcknowledgedAt?: string | null;
  };
  if (!setup.planActive) return { ok: false, message: "Jadwal belajar aktif belum tersedia." };

  const { data: source } = await supabase
    .from("study_plans")
    .select("id")
    .eq("id", parsed.data.sourcePlanId)
    .eq("user_id", user.id)
    .eq("semester_id", semester.id)
    .eq("status", "active")
    .maybeSingle();
  if (!source) return { ok: false, message: "Jadwal aktif tidak ditemukan." };

  const activeCourseIds = new Set((setup.courses ?? []).map((c) => c.id));
  if (parsed.data.plan.sessions.some((s) => !activeCourseIds.has(s.courseId))) {
    return { ok: false, message: "Perubahan jadwal memuat mata kuliah di luar semester aktif." };
  }

  const { data: sourceSessions } = await supabase
    .from("study_sessions")
    .select("id, session_key")
    .eq("study_plan_id", source.id)
    .eq("semester_id", semester.id)
    .eq("user_id", user.id);

  const persistedPlan = {
    ...parsed.data.plan,
    sessions: parsed.data.plan.sessions.map((session) => ({
      ...session,
      sourceSessionId:
        resolveSourceSessionId(sourceSessions ?? [], session.sourceSessionId, session.sessionKey) ??
        undefined,
    })),
  };

  const stored = await supabase.rpc("replace_active_study_plan", {
    p_semester_id: semester.id,
    p_plan: persistedPlan,
    p_setup_payload: {
      ...setup,
      planningSnapshot: persistedPlan.prioritySnapshot,
      studyPlan: persistedPlan,
      planActive: true,
      planOutdated: false,
    },
    p_source_plan_id: source.id,
  });

  if (stored.error || !stored.data) {
    return { ok: false, message: "Perubahan jadwal belum berhasil disimpan secara utuh." };
  }

  const newPlanId = String(stored.data);
  const acknowledgedAt = setup.previewAcknowledgedAt || new Date().toISOString();
  await supabase
    .from("study_plans")
    .update({ preview_acknowledged_at: acknowledgedAt })
    .eq("id", newPlanId)
    .eq("user_id", user.id);

  revalidatePath("/hari-ini");
  revalidatePath("/jadwal-belajar");
  revalidatePath("/mata-kuliah");
  return { ok: true, message: "Jadwalmu diperbarui.", remotePlanId: newPlanId };
}