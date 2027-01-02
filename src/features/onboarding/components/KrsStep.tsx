"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { Check, FileCheck2, FileUp, ImagePlus, Upload } from "lucide-react";
import type { Course, KrsExtractionMetadata } from "@/domain/course";
import { ALLOWED_KRS_FILE_TYPES, MAX_KRS_FILE_SIZE } from "@/features/krs/constants";
import {
  KrsExtractionService,
  type ExtractionProgress,
} from "@/features/krs/extraction";
import { storeKrsDocument } from "@/features/krs/storage";
import type { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type BrowserSupabase = ReturnType<typeof createSupabaseBrowserClient>;

type SelectedFileInfo = {
  name: string;
  size: number;
  type: string;
};

type KrsCompletedPayload = {
  file: SelectedFileInfo;
  courses: Course[];
  semester?: string;
  krsExtraction: KrsExtractionMetadata;
  krsStoragePath?: string;
  krsDocumentId?: string;
};

type KrsStepProps = {
  supabase: BrowserSupabase;
  semesterId?: string;
  onCompleted: (payload: KrsCompletedPayload) => void;
  onRejected?: () => void;
};

const EXTRACTION_STAGES = [
  ["Dokumen siap diperiksa", "Berkas dibuka"],
  ["Menyiapkan hasil", "Data siap kamu periksa"],
] as const;

export default function KrsStep({ supabase, semesterId, onCompleted, onRejected }: KrsStepProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<SelectedFileInfo | null>(null);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [processing, setProcessing] = useState(false);
  const [stage, setStage] = useState(0); 

  const extractionService = useMemo(() => new KrsExtractionService(), []);

  async function handleSelectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";

    if (!ALLOWED_KRS_FILE_TYPES.includes(file.type)) {
      setError("Gunakan PDF, JPG, JPEG, atau PNG.");
      return;
    }
    if (file.size > MAX_KRS_FILE_SIZE) {
      setError("Ukuran berkas maksimal 10 MB.");
      return;
    }

    const fileInfo: SelectedFileInfo = {
      name: file.name,
      size: file.size,
      type: file.type,
    };

    setError("");
    setWarning("");
    setSelectedFile(fileInfo);
    setProcessing(true);
    setStage(1);

    try {
      const extraction = await extractionService.extract(file, {
        onProgress: (progress: ExtractionProgress) => {
          setStage(progress.progress >= 0.9 ? 3 : progress.progress >= 0.45 ? 2 : 1);
        },
      });

      if (!extraction.isLikelyKrs) {
        setStage(0);
        setSelectedFile(null);
        onRejected?.();
        setError(
          extraction.rawTextLength < 20
            ? "Berkas belum terbaca sebagai KRS. Harap unggah file KRS yang benar dan jelas."
            : "File ini sepertinya bukan KRS. Harap unggah file yang benar.",
        );
        return;
      }

      const courses: Course[] = extraction.candidates.map((candidate, index) => ({
        id:
          candidate.id ||
          `course-${candidate.name.toLocaleLowerCase("id-ID").replace(/[^a-z0-9]+/gi, "-")}-${candidate.credits}-${index}`,
        name: candidate.name,
        credits: candidate.credits,
        confidence: candidate.confidence,
        needsVerification: candidate.needsVerification,
      }));

      const storage = await storeKrsDocument(supabase, file, extraction, semesterId);
      setStage(3);

      if (storage.warning) {
        setWarning(storage.warning);
      }

      onCompleted({
        file: fileInfo,
        courses,
        semester: extraction.academicPeriod,
        krsExtraction: {
          source: extraction.source,
          status: "completed",
          confidence: extraction.confidence,
          ocrConfidence: extraction.ocrConfidence,
          needsVerification: extraction.needsVerification,
          academicPeriod: extraction.academicPeriod,
          totalCourses: extraction.totalCourses,
          totalCredits: extraction.totalCredits,
          pageCount: extraction.pageCount,
          rawTextLength: extraction.rawTextLength,
          conflicts: extraction.conflicts,
        },
        krsStoragePath: storage.path,
        krsDocumentId: storage.documentId,
      });
    } catch {
      setStage(0);
      setSelectedFile(null);
      onRejected?.();
      setError("KRS belum berhasil dibaca. Coba unggah berkas yang lebih jelas.");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1.12fr_.88fr] lg:items-start">
      <div>
        <p className="mt-2 max-w-l text-2xl leading-tight tracking-[-0.03em] text-moss sm:text-3xl">
          KRS digunakan untuk mengetahui mata kuliah dan beban studi yang diambil pada semester
          ini.{" "}
        </p>

        <div className="mt-5 rounded-[1.20rem] border border-ink/15 bg-white/70 p-5 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="mt-2 text-sm leading-6 text-ink/60">
                Unggah KRS pada semester yang sedang ditempuh
              </p>
            </div>
            <FileCheck2 className="text-coral" size={24} />
          </div>

          <input
            ref={inputRef}
            onChange={handleSelectFile}
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            className="sr-only"
            id="krs-file"
          />

          <div className="mt-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-moss px-5 font-semibold text-cream transition hover:bg-dark_b"
            >
              <Upload size={18} />
              Unggah KRS
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 text-xs text-ink/55">
            <span className="rounded-full bg-sage/60 px-3 py-1.5">PDF, JPG, atau PNG · maksimal 10 MB</span>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-coral/10 p-3 text-sm text-coral">
              {error}
            </p>
          )}
          {warning && (
            <p role="status" className="mt-4 rounded-xl bg-sand p-3 text-sm text-ink">
              {warning}
            </p>
          )}

          {selectedFile && (
            <div className="mt-6 border-t border-ink/10 pt-5">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-sage">
                  <FileUp size={18} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{selectedFile.name}</p>
                  <p className="text-xs text-ink/55">
                    {selectedFile.size
                      ? `${(selectedFile.size / 1024).toFixed(0)} KB`
                      : "Berkas KRS"}{" "}
                    · {processing ? "sedang diproses..." : "hasil baca siap diperiksa"}
                  </p>
                </div>
                {!processing && <Check className="ml-auto text-moss" size={18} />}
              </div>

              <div
                className="mt-5 flex flex-col gap-2 text-sm sm:flex-row"
                role="list"
                aria-label="Tahapan pembacaan KRS"
                aria-live="polite"
              >
                {EXTRACTION_STAGES.map(([label, detail], index) => {
                  const completed = stage > index;
                  const current = processing && stage === index + 1;
                  return (
                    <div
                      key={label}
                      role="listitem"
                      aria-current={current ? "step" : undefined}
                      className={`min-w-0 flex-1 rounded-xl border p-3 ${
                        completed
                          ? "border-moss/30 bg-sage/40 text-moss"
                          : current
                            ? "border-coral/40 bg-coral/5 text-ink"
                            : "border-ink/10 bg-cream/60 text-ink/40"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {completed ? (
                          <Check size={16} />
                        ) : current ? (
                          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-coral border-t-transparent" />
                        ) : (
                          <span className="h-4 w-4 rounded-full border border-ink/20" />
                        )}
                        <span className="font-semibold">{label}</span>
                      </div>
                      <p className="mt-2 pl-7 text-xs opacity-75">
                        {completed ? "Selesai" : current ? "Sedang berlangsung" : detail}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="relative overflow-hidden rounded-[2rem] bg-moss p-7 text-cream shadow-soft sm:p-9">
        <div className="absolute -right-14 -top-16 h-48 w-48 rounded-full border-[18px] border-sage/20" />
        <div className="absolute bottom-8 right-8 h-28 w-28 rounded-full bg-coral/20 blur-2xl" />
        <div className="relative">
          <p className="text-sm font-semibold text-sage">Catatan:</p>
          <h2 className="mt-5 max-w-md text-2xl font-bold leading-tight tracking-[-0.04em] sm:text-3xl">
            Unduh file KRS di website Oasis v2 UTB
          </h2>
          <p className="mt-6 max-w-sm text-sm leading-6 text-cream/70">
            Kamu bisa memeriksa hasil KRS dengan mengedit, menghapus, atau menambahkan mata kuliah
            yang terlewat.
          </p>
          <div className="mt-10 flex items-center gap-3 text-sm text-cream/70">
            <div className="grid h-10 w-10 place-items-center rounded-full bg-cream/10">
              <ImagePlus size={18} />
            </div>
            <span>PDF, JPG, JPEG, PNG</span>
          </div>
        </div>
      </div>
    </div>
  );
}