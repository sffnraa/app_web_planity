import type { Course } from "@/domain/course";
import type { AcademicEvent, CourseEvaluation } from "@/domain/evaluation";
import type { PlanningSnapshot, StudyPlan, StudySession, StudySessionStatus } from "@/domain/planning";
import type { ActivityDensity, FocusPeriod, Procrastination } from "@/domain/preferences";
import type { TimeRange } from "@/domain/schedule";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { dateInTimeZone } from "@/lib/date";

export type MainSetup = {
  semesterId: string;
  semester: string;
  timezone: string;
  courses: Course[];
  classSchedules: Record<string, TimeRange[]>;
  availability: TimeRange[];
  focusPeriods: FocusPeriod[];
  focusDuration: number;
  activityDensity: ActivityDensity;
  procrastination: Procrastination;
  evaluations: Record<string, CourseEvaluation>;
  academicEvents: AcademicEvent[];
  studyPlan: StudyPlan;
  planOutdated: boolean;
};

export type MainData = {
  setup: MainSetup;
  semesterId: string;
  remotePlanId: string;
};

export async function loadMainData(
  supabase = createSupabaseBrowserClient(),
): Promise<MainData | null> {
  if (!supabase) return null;

  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return null;

  // 1. Ambil semester aktif
  const { data: semester } = await supabase
    .from("semesters")
    .select("id, name, setup_payload")
    .eq("user_id", authData.user.id)
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!semester?.id || !semester.setup_payload || typeof semester.setup_payload !== "object") {
    return null;
  }

  const raw = semester.setup_payload as Record<string, unknown>;
  if (!raw.planActive) return null;

  // 2. Ambil rencana belajar aktif yang sudah dikonfirmasi (preview_acknowledged_at tidak null)
  const { data: remotePlan } = await supabase
    .from("study_plans")
    .select(
      "id, semester_id, planning_period_start, planning_period_end, weekly_capacity_minutes, capacity_policy, priority_snapshot, generated_at, source_plan_id, adaptation_reason, change_summary, preview_acknowledged_at",
    )
    .eq("user_id", authData.user.id)
    .eq("semester_id", semester.id)
    .eq("status", "active")
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!remotePlan?.id || (!remotePlan.preview_acknowledged_at && !raw.previewAcknowledgedAt)) {
  return null;
  }

  // 3. Ambil seluruh sesi dari tabel study_sessions
  const { data: remoteSessions, error: sessionsError } = await supabase
    .from("study_sessions")
    .select(
      "id, session_key, course_key, course_name, session_date, start_time, end_time, duration_minutes, status, priority_snapshot, study_method, study_goal, explanation, completed_at, source_session_id, change_reason",
    )
    .eq("study_plan_id", remotePlan.id)
    .eq("semester_id", semester.id)
    .eq("user_id", authData.user.id)
    .order("session_date", { ascending: true })
    .order("start_time", { ascending: true });

  if (sessionsError || !remoteSessions) return null;

  const sessions: StudySession[] = remoteSessions.map((row) => ({
    id: row.session_key,
    sessionKey: row.session_key,
    courseId: row.course_key,
    courseName: row.course_name,
    date: row.session_date,
    startTime: String(row.start_time).slice(0, 5),
    endTime: String(row.end_time).slice(0, 5),
    duration: row.duration_minutes,
    status: row.status as StudySessionStatus,
    prioritySnapshot: row.priority_snapshot as StudySession["prioritySnapshot"],
    studyMethod: row.study_method ?? undefined,
    studyGoal: row.study_goal ?? undefined,
    explanation: row.explanation ?? undefined,
    completedAt: row.completed_at ?? undefined,
    sourceSessionId: row.source_session_id ?? undefined,
    changeReason: row.change_reason ?? undefined,
  }));

  const studyPlan: StudyPlan = {
    id: remotePlan.id,
    remoteId: remotePlan.id,
    generatedAt: remotePlan.generated_at,
    planningPeriod: {
      start: remotePlan.planning_period_start,
      end: remotePlan.planning_period_end,
    },
    weeklyCapacityMinutes: remotePlan.weekly_capacity_minutes,
    capacityPolicy: remotePlan.capacity_policy as StudyPlan["capacityPolicy"],
    prioritySnapshot: remotePlan.priority_snapshot as PlanningSnapshot,
    sourcePlanId: remotePlan.source_plan_id ?? undefined,
    adaptationReason: remotePlan.adaptation_reason ?? undefined,
    changeSummary: Array.isArray(remotePlan.change_summary)
      ? (remotePlan.change_summary as StudyPlan["changeSummary"])
      : undefined,
    sessions,
  };

  const timezone =
  (raw.timezone as string) || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const today = dateInTimeZone(new Date(), timezone);
const rawEvents = (raw.academicEvents as AcademicEvent[]) ?? [];
const activeEvents = rawEvents.filter((event) => !event.date || event.date >= today);

// Jika ada agenda yang tanggalnya sudah lewat, otomatis bersihkan di database
if (activeEvents.length !== rawEvents.length) {
  void supabase
    .from("semesters")
    .update({
      setup_payload: { ...raw, academicEvents: activeEvents },
      updated_at: new Date().toISOString(),
    })
    .eq("id", semester.id)
    .eq("user_id", authData.user.id);
}

  return {
    semesterId: semester.id,
    remotePlanId: remotePlan.id,
    setup: {
      semesterId: semester.id,
      semester: (raw.semester as string) || semester.name,
      timezone,
      courses: (raw.courses as Course[]) ?? [],
      classSchedules: (raw.classSchedules as Record<string, TimeRange[]>) ?? {},
      availability: (raw.availability as TimeRange[]) ?? [],
      focusPeriods: (raw.focusPeriods as FocusPeriod[]) ?? ["Malam"],
      focusDuration: (raw.focusDuration as number) ?? 45,
      activityDensity: (raw.activityDensity as ActivityDensity) ?? "Seimbang",
      procrastination: (raw.procrastination as Procrastination) ?? "Kadang-kadang",
      evaluations: (raw.evaluations as Record<string, CourseEvaluation>) ?? {},
      academicEvents: activeEvents,
      studyPlan,
      planOutdated: raw.planOutdated === true,
    },
  };
}