"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import CoursesView from "./CoursesView"
import { MainLoading, PageFrame, type MainView } from "./PageFrame";
import TodayView from "./TodayView";
import { loadMainData, type MainData } from "@/features/main/data";
import { persistAdaptedPlan, saveWeeklyEvaluation } from "@/app/actions/adaption";
import {
  adaptStudyPlan,
  describePlanChange,
  type WeeklyEvaluation,
} from "@/features/planning/adaption";
import { dateInTimeZone, weekStart } from "@/lib/date";
import PlanView from "./PlanView";
import ProfileView from "@/features/profile/ProfileView";

export default function MainExperience({ view }: { view: MainView }) {
  const [data, setData] = useState<MainData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void loadMainData()
      .then((result) => {
        if (cancelled) return;
        if (!result) {
          window.location.replace("/");
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) window.location.replace("/");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading || !data) return <MainLoading view={view} />;

  const activeData = data;

  async function adaptPlan(evaluation: WeeklyEvaluation) {
    const currentPlan = activeData.setup.studyPlan;
    const today = dateInTimeZone(new Date(), activeData.setup.timezone);

    const evalResult = await saveWeeklyEvaluation({
      ...evaluation,
      weekStart: weekStart(today),
    });
    if (!evalResult.ok) return evalResult;

    const loadFactor =
      evaluation.perceivedLoad >= 4 || evaluation.realism === "Tidak"
        ? 0.8
        : evaluation.perceivedLoad === 1 && evaluation.realism === "Ya"
          ? 1.05
          : 1;

    const courseFocus = activeData.setup.courses.find((c) => c.id === evaluation.courseId)?.name;
    const adaptationNote = [
      `Evaluasi mingguan: beban dirasakan ${evaluation.perceivedLoad}/5, realisme "${evaluation.realism}".`,
      courseFocus ? `Mahasiswa ingin lebih memperhatikan mata kuliah "${courseFocus}".` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const historical = currentPlan.sessions.filter(
      (s) => s.date < today || s.status !== "planned",
    );

    const previousSessionCounts = Object.fromEntries(
      activeData.setup.courses.map((course) => [
        course.id,
        currentPlan.sessions.filter(
          (s) => s.courseId === course.id && s.date >= today && s.status === "planned",
        ).length,
      ]),
    );

    let nextPlan = currentPlan;
    let sourceLabel = "AI";

    try {
      const res = await fetch("/api/ai/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          today,
          courses: activeData.setup.courses,
          availability: activeData.setup.availability,
          classSchedules: activeData.setup.classSchedules,
          habits: {
            focusPeriods: activeData.setup.focusPeriods,
            focusDuration: activeData.setup.focusDuration,
            activityDensity: activeData.setup.activityDensity,
            procrastination: activeData.setup.procrastination,
          },
          evaluations: activeData.setup.evaluations,
          academicEvents: activeData.setup.academicEvents,
          preservedSessions: historical,
          capacityMultiplier: loadFactor,
          adaptationNote,
          previousSessionCounts,
          ...(evaluation.courseId ? { focusCourseId: evaluation.courseId } : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error("API gagal");

      if (body.source !== "llm") sourceLabel = "sistem cadangan";
      nextPlan = {
        ...body.plan,
        id: `plan-${today}-evaluasi`,
        sourcePlanId: activeData.remotePlanId,
        adaptationReason: `Jadwal disesuaikan oleh ${sourceLabel} berdasarkan evaluasi mingguanmu.`,
        changeSummary: (body.plan.sessions as typeof currentPlan.sessions)
          .filter((s) => s.date >= today)
          .slice(0, 6)
          .map((s) => ({
            sessionKey: s.sessionKey,
            courseId: s.courseId,
            courseName: s.courseName,
            reason: s.explanation || "Penyesuaian dari evaluasi mingguan.",
          })),
      };
    } catch {
      const fallback = adaptStudyPlan({
        data: activeData.setup,
        plan: currentPlan,
        today,
        evaluation,
      });
      nextPlan = fallback.plan;
      sourceLabel = "sistem cadangan";
    }

    const persisted = await persistAdaptedPlan({
      sourcePlanId: activeData.remotePlanId,
      plan: nextPlan,
    });
    if (!persisted.ok) return persisted;

    nextPlan.remoteId = persisted.remotePlanId;
    setData({
      ...activeData,
      remotePlanId: persisted.remotePlanId ?? activeData.remotePlanId,
      setup: { ...activeData.setup, studyPlan: nextPlan, planOutdated: false },
    });

    return {
      ok: true,
      message: [
        `Jadwalmu diperbarui oleh ${sourceLabel}.`,
        describePlanChange(currentPlan.sessions, nextPlan.sessions, activeData.setup.courses, today),
      ].join(" "),
    };
  }

  function logout() {
    const supabase = createSupabaseBrowserClient();
    void supabase?.auth.signOut().finally(() => window.location.replace("/"));
  }

  if (view === "mata-kuliah") {
    return <CoursesView data={data} onLogout={logout} />;
  }

  if (view === "jadwal-belajar") {
    return <PlanView data={activeData} onLogout={logout} onAdapt={adaptPlan} />;
  }

  if (view === "profil") {
     return (
       <PageFrame view={view} onLogout={logout}>
         <ProfileView
           data={activeData}
           onLogout={logout}
           onSetupUpdated={(nextSetup, nextPlanId) =>
           setData({
              ...activeData,
              setup: nextSetup,
              remotePlanId: nextPlanId ?? activeData.remotePlanId,
           })
          }
        />
      </PageFrame>
     );
   }

  return <TodayView data={data} onLogout={logout} />;
}