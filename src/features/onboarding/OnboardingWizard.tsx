"use client";

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Course, KrsExtractionMetadata } from "@/domain/course";
import type { AcademicEvent, CourseEvaluation } from "@/domain/evaluation";
import type { StudyPlan } from "@/domain/planning";
import { defaultStudyPreferences, type StudyPreferences } from "@/domain/preferences";
import type { TimeRange } from "@/domain/schedule";
import {
  acknowledgeStudyPlan,
  saveGeneratedPlanToDatabase,
} from "@/features/planning/persistence";
import { updateSemesterSetupPayload } from "@/features/semester/bootstrap";
import { addDays, dateInTimeZone } from "@/lib/date";
import CoursesStep from "./components/CoursesStep";
import EvaluationStep from "./components/EvaluationStep";
import HabitsStep from "./components/HabitsStep";
import KrsStep from "./components/KrsStep";
import OnboardingShell from "./components/OnboardingShell";
import { PlanGenerating, PlanReady } from "./components/PlanReview";
import ScheduleStep from "./components/ScheduleStep";
import SummaryStep from "./components/SummaryStep";
import {
  validateCourses,
  validateEvaluations,
  validateSchedule,
  type DraftEvaluations,
} from "./validation";

type KrsMeta = {
  krsFileName: string;
  krsFileType: string;
  krsFileSize: number;
  semester?: string;
  krsExtraction: KrsExtractionMetadata;
  krsStoragePath?: string;
  krsDocumentId?: string;
};

type OnboardingWizardProps = {
  supabase: SupabaseClient | null;
  userId: string;
  semesterId: string;
  onLogout: () => void;
};

export default function OnboardingWizard({
  supabase,
  userId,
  semesterId,
  onLogout,
}: OnboardingWizardProps) {
  const [step, setStep] = useState(0);
  const [courses, setCourses] = useState<Course[]>([]);
  const [krsMeta, setKrsMeta] = useState<KrsMeta | null>(null);
  const [classSchedules, setClassSchedules] = useState<Record<string, TimeRange[]>>({});
  const [availability, setAvailability] = useState<TimeRange[]>([]);
  const [preferences, setPreferences] = useState<StudyPreferences>(defaultStudyPreferences);
  const [evaluations, setEvaluation] = useState<DraftEvaluations>({});
  const [academicEvents, setAcademicEvents] = useState<AcademicEvent[]>([]);
  const [genStatus, setGenStatus] = useState<"idle" | "processing" | "ready">("idle");
  const [generatedPlan, setGeneratedPlan] = useState<StudyPlan | null>(null);
  const [planSource, setPlanSource] = useState<"llm" | "fallback" | null>(null);
  const [planWarning, setPlanWarning] = useState("");
  const [persisted, setPersisted] = useState(false);
  const [generateError, setGenerateError] = useState("");
  const today = dateInTimeZone(
    new Date(),
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  );

  // Alasan tombol "Lanjutkan" belum aktif, null berarti langkah ini sudah lengkap
  const stepProblem =
    step === 0
      ? courses.length > 0 && krsMeta?.krsExtraction.status === "completed"
        ? null
        : ""
      : step === 1
        ? validateCourses(courses)
        : step === 2
          ? validateSchedule(classSchedules, availability)
          : step === 3
            ? preferences.focusPeriods.length > 0 && preferences.focusDuration > 0
              ? null
              : "Pilih minimal satu waktu fokus."
            : step === 4
              ? validateEvaluations(courses, evaluations, academicEvents, today)
              : null;
  const canMove = stepProblem === null;

  // Buang jadwal, evaluasi, dan agenda milik mata kuliah yang sudah dihapus dari daftar
  function dropRemovedCourseData() {
    const ids = new Set(courses.map((course) => course.id));
    const keep = <T,>(record: Record<string, T>) =>
      Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(id)));
    setClassSchedules(keep);
    setEvaluation(keep);
    setAcademicEvents((events) => events.filter((event) => ids.has(event.courseId)));
  }

  async function handleNext() {
    if (step === 0) {
      setStep(1);
      return;
    }

    if (!supabase || !semesterId || !userId) return;

    if (step === 1) {
      dropRemovedCourseData();
      await updateSemesterSetupPayload(supabase, semesterId, userId, {
        step: 2,
        courses,
        ...krsMeta,
      });
      setStep(2);
      return;
    }

    if (step === 2) {
      await updateSemesterSetupPayload(supabase, semesterId, userId, {
        step: 3,
        classSchedules,
        availability,
      });
      setStep(3);
      return;
    }

    if (step === 3) {
      await updateSemesterSetupPayload(supabase, semesterId, userId, {
        step: 4,
        ...preferences,
      });
      setStep(4);
      return;
    }

    if (step === 4) {
      await updateSemesterSetupPayload(supabase, semesterId, userId, {
        step: 5,
        evaluations,
        academicEvents,
      });
      setStep(5);
      return;
    }
  }

  async function handleGeneratePlan() {
    if (!supabase || !semesterId || !userId) return;
    const problem =
      validateCourses(courses) ??
      validateSchedule(classSchedules, availability) ??
      validateEvaluations(courses, evaluations, academicEvents, today);
    if (problem) {
      setGenerateError(problem);
      return;
    }
    setGenStatus("processing");
    setGenerateError("");
    setPlanWarning("");
    setPersisted(false);

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const planningStart = addDays(today, 1);

    try {
      const response = await fetch("/api/ai/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          today: planningStart,
          courses,
          availability,
          classSchedules,
          habits: preferences,
          evaluations,
          academicEvents,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.ok) {
        setGenStatus("idle");
        setGenerateError(data.message || "Jadwal belajar belum berhasil disusun. Coba lagi.");
        return;
      }

      const plan: StudyPlan = data.plan;
      const snapshot = data.snapshot;
      setPlanSource(data.source);

      if (data.source === "fallback") {
        setPlanWarning("Jadwal disusun oleh sistem cadangan karena AI belum memberi hasil.");
      }

      const setupPayload = {
        step: 5,
        timezone,
        semester: krsMeta?.semester || "Ganjil 2026/2027",
        courses,
        classSchedules,
        availability,
        ...preferences,
        evaluations,
        academicEvents,
        ...krsMeta,
        planActive: true,
        previewAcknowledgedAt: null,
      };

      const saved = await saveGeneratedPlanToDatabase(supabase, {
        semesterId,
        userId,
        snapshot,
        plan,
        setupPayload,
      });

      if (!saved.ok) {
        setPlanWarning(saved.message);
        setGeneratedPlan(plan);
        setGenStatus("ready");
        return;
      }

      setGeneratedPlan({ ...plan, remoteId: saved.remotePlanId });
      setPersisted(true);
      setGenStatus("ready");
    } catch {
      setGenStatus("idle");
      setGenerateError("Terjadi gangguan koneksi saat menyusun jadwal belajar. Coba lagi.");
    }
  }

  async function handleAcknowledge() {
    if (!supabase || !semesterId || !userId || !generatedPlan?.remoteId) return;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

    const res = await acknowledgeStudyPlan(supabase, {
      semesterId,
      userId,
      planId: generatedPlan.remoteId,
      setupPayload: {
        step: 5,
        timezone,
        semester: krsMeta?.semester || "Ganjil 2026/2027",
        courses,
        classSchedules,
        availability,
        ...preferences,
        evaluations,
        academicEvents,
        ...krsMeta,
        planActive: true,
        planningSnapshot: generatedPlan.prioritySnapshot,
        studyPlan: generatedPlan,
      },
    });

    if (!res.ok) {
      setPlanWarning(res.message);
      return;
    }

    window.location.replace("/hari-ini");
  }

  if (genStatus === "processing") {
    return (
      <main className="grain min-h-screen px-5 py-12">
        <PlanGenerating />
      </main>
    );
  }

  if (genStatus === "ready" && generatedPlan) {
    return (
      <main className="grain min-h-screen px-5 py-12">
        <PlanReady
          courses={courses}
          classSchedules={classSchedules}
          academicEvents={academicEvents}
          plan={generatedPlan}
          source={planSource}
          warning={planWarning}
          canAcknowledge={persisted}
          onReview={() => {
            setGenStatus("idle");
            setStep(5);
          }}
          onAcknowledge={() => void handleAcknowledge()}
        />
      </main>
    );
  }

  return (
    <OnboardingShell
      step={step}
      canMove={canMove}
      hint={step === 4 && stepProblem?.startsWith("Belum dinilai:") ? null : stepProblem}
      onBack={() => setStep((s) => Math.max(0, s - 1))}
      onNext={() => void handleNext()}
      onLogout={onLogout}
    >
      {step === 0 && (
        <KrsStep
          supabase={supabase}
          semesterId={semesterId}
          onCompleted={(payload) => {
            setCourses(payload.courses);
            setKrsMeta({
              krsFileName: payload.file.name,
              krsFileType: payload.file.type,
              krsFileSize: payload.file.size,
              semester: payload.semester,
              krsExtraction: payload.krsExtraction,
              krsStoragePath: payload.krsStoragePath,
              krsDocumentId: payload.krsDocumentId,
            });
          }}
          onRejected={() => {
            setCourses([]);
            setKrsMeta(null);
          }}
        />
      )}

      {step === 1 && (
        <CoursesStep
          courses={courses}
          krsExtraction={krsMeta?.krsExtraction}
          onChangeCourses={setCourses}
        />
      )}

      {step === 2 && (
        <ScheduleStep
          courses={courses}
          classSchedules={classSchedules}
          availability={availability}
          onChangeClassSchedules={setClassSchedules}
          onChangeAvailability={setAvailability}
        />
      )}

      {step === 3 && (
        <HabitsStep
          value={preferences}
          onChange={(patch) => setPreferences((current) => ({ ...current, ...patch }))}
        />
      )}

      {step === 4 && (
        <EvaluationStep
          courses={courses}
          today={today}
          evaluations={evaluations}
          academicEvents={academicEvents}
          onChangeEvaluations={setEvaluation}
          onChangeAcademicEvents={setAcademicEvents}
        />
      )}

      {step === 5 && (
        <SummaryStep
          semester={krsMeta?.semester || "Ganjil 2026/2027"}
          timezone={Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"}
          courses={courses}
          classSchedules={classSchedules}
          availability={availability}
          preferences={preferences}
          evaluations={evaluations as Record<string, CourseEvaluation>}
          academicEvents={academicEvents}
          error={generateError}
          onEdit={(targetStep) => setStep(targetStep)}
          onGenerate={() => void handleGeneratePlan()}
        />
      )}
    </OnboardingShell>
  );
}