import Groq from "groq-sdk";
import {
  llmScheduleInputSchema,
  llmScheduleResultSchema,
  type LlmScheduleInput,
  type LlmScheduleResult,
} from "@/features/ai/provider";

const DEFAULT_MODEL = "openai/gpt-oss-120b";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sessions"],
  properties: {
    sessions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["slotId", "courseId", "studyMethod", "goal"],
        properties: {
          slotId: { type: "string" },
          courseId: { type: "string" },
          studyMethod: { type: "string" },
          goal: { type: "string" },
        },
      },
    },
  },
} as const;

function getReasoningEffort() {
  const value = process.env.GROQ_REASONING_EFFORT ?? "medium";
  return ["low", "medium", "high"].includes(value) ? value : "medium";
}

export class GroqAiProvider {
  private readonly client: Groq;

  constructor() {
    if (!process.env.GROQ_API_KEY) {
      throw new Error("GROQ_API_KEY belum tersedia di server.");
    }
    // Percobaan ulang diatur di requestValidSchedule supaya tidak melewati batas waktu server
    this.client = new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 0 });
  }

  async scheduleStudySessions(
    input: LlmScheduleInput,
    options: { correction?: string; timeout?: number } = {},
  ): Promise<LlmScheduleResult> {
    const safeInput = llmScheduleInputSchema.parse(input);
    const model = process.env.GROQ_MODEL || DEFAULT_MODEL;
    const isReasoningModel = model.includes("gpt-oss") || model.includes("qwen");

    // Kirim hanya data slot yang dibutuhkan untuk memilih, supaya hemat token
    const compactInput = {
      ...safeInput,
      availableSlots: safeInput.availableSlots.map(
        ({ slotId, week, date, startTime, duration, period }) => ({
          slotId,
          week,
          date,
          startTime,
          duration,
          period,
        }),
      ),
    };

    const requestPayload: Record<string, unknown> = {
      model,
      messages: [
        {
          role: "system",
          content:
            "Kamu adalah asisten perencana studi mahasiswa. Tugasmu menyusun jadwal belajar 4 minggu berdasarkan data KRS, skor prioritas SAW, kebiasaan belajar, dan agenda akademik.\n" +
            "ATURAN WAJIB:\n" +
            "1. Pilih HANYA slotId dari daftar availableSlots dan courseId dari daftar courses.\n" +
            "2. Setiap slotId hanya boleh dipakai maksimal SATU kali (tidak boleh dobel).\n" +
            "3. BATAS KERAS PER MINGGU: Untuk SETIAP minggu (week 1, 2, 3, dan 4 masing-masing secara terpisah), jumlah slotId yang kamu pilih TIDAK BOLEH melebihi maxSessionsPerWeek, dan total menit per tanggal tidak boleh melebihi dailyMaximumMinutes.\n" +
            "4. PEMBAGIAN SLOT MENGIKUTI PRIORITAS SAW: saat mengisi slot setiap hari, dahulukan mata kuliah dengan priorityScore lebih tinggi. Dihitung selama 4 minggu, mata kuliah ber-priorityScore lebih tinggi harus mendapat sesi lebih banyak, dan mata kuliah ber-priorityScore paling rendah mendapat sesi paling sedikit. Mata kuliah ber-priorityScore tertinggi harus memiliki jumlah sesi paling banyak. DILARANG membagi sesi sama rata jika priorityScore-nya berbeda. Sebelum menjawab, hitung jumlah sesi tiap mata kuliah dan pastikan urutannya sesuai priorityScore. Setiap mata kuliah tetap mendapat minimal 1 sesi dalam 4 minggu, tetapi TIDAK wajib muncul setiap minggu. Jika sebuah mata kuliah memiliki upcomingEvents, utamakan mata kuliah itu pada slot sebelum tanggal agendanya.\n" +
            "5. SEBARKAN sesi secara merata ke seluruh hari berbeda yang ada di availableSlots (jangan menumpuk di 1-2 hari awal minggu saja). Jika jumlah sesi minggu itu lebih sedikit daripada slotnya, isi dulu satu slot di setiap hari sebelum memakai slot kedua di hari yang sama. Jika ada upcomingEvents pada minggu itu, jangan kosongkan hari belajar terakhir sebelum agenda dan isi dengan mata kuliah agenda tersebut. Selain itu, utamakan slot yang period-nya cocok dengan focusPeriods, dan perhatikan activityDensity serta procrastination dalam mengatur kepadatan ritme.\n" +
            "6. Tulis studyMethod dan goal sepenuhnya dalam Bahasa Indonesia yang alami. DILARANG memakai kata bahasa Inggris (seperti review, practice, active recall, study, learn, session, goal, method, and, or, the, with, for). Gunakan padanan Indonesia seperti 'Mengingat Aktif', 'Latihan Soal', 'Tinjau Ulang', 'Membuat Ringkasan'. Pengecualian: nama mata kuliah dan judul agenda ditulis persis seperti di data, walaupun berbahasa Inggris.\n" +
            "7. ATURAN TUJUAN (goal): Buat goal yang bersifat GLOBAL/UMUM, netral, dan aplikatif sesuai metode belajarnya (contoh: 'Mengulang catatan pertemuan terakhir dan merangkum poin intinya' atau 'Mengerjakan latihan soal mandiri untuk menguji pemahaman materi'). DILARANG mengarang topik, bab, atau submateri spesifik dari nama mata kuliah. Hanya boleh menyebut agenda dari upcomingEvents jika tanggal sesi (date pada slotId) berada pada atau sebelum tanggal agenda tersebut (date <= event.date); jika agenda sudah lewat untuk tanggal sesi itu, JANGAN disebut.\n" +
            "8. Jika ada adaptationNote, ikuti isinya: mata kuliah yang ingin lebih diperhatikan (focusCourseId) diperlakukan seperti mata kuliah prioritas teratas. Jumlah sesinya minimal sama dengan mata kuliah ber-priorityScore tertinggi kedua, tetapi TIDAK BOLEH melebihi mata kuliah ber-priorityScore tertinggi, dengan mengurangi mata kuliah lain yang priorityScore-nya rendah. Jumlah sesi per minggu tetap tidak boleh melebihi maxSessionsPerWeek.\n" +
            "9. Jika ada previousSessionCounts (jumlah sesi per courseId pada jadwal sebelumnya) dan total sesi baru lebih sedikit, kurangi dulu mata kuliah ber-priorityScore rendah. Mata kuliah ber-priorityScore tertinggi dikurangi paling akhir. Setiap mata kuliah tetap mendapat minimal 1 sesi dalam 4 minggu.",
        },
        {
          role: "user",
          content: JSON.stringify(compactInput),
        },
        ...(options.correction
          ? [
              {
                role: "user",
                content: `Jawabanmu sebelumnya belum sesuai: ${options.correction} Susun ulang seluruh jadwal dan perbaiki masalah itu.`,
              },
            ]
          : []),
      ],
      temperature: 0.2,
      max_completion_tokens: Math.min(
        16000,
        // Termasuk token untuk proses berpikir model, jadi batas bawahnya dilonggarkan
        Math.max(8000, safeInput.constraints.maxSessionsPerWeek * 4 * 220),
      ),
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "schedule_study_plan",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
    };

    if (isReasoningModel) {
      requestPayload.reasoning_effort = getReasoningEffort();
      requestPayload.reasoning_format = "hidden";
    }

    const response = (await this.client.chat.completions.create(
      requestPayload as unknown as Parameters<typeof this.client.chat.completions.create>[0],
      options.timeout ? { timeout: options.timeout } : undefined,
    )) as {
      choices?: Array<{ finish_reason?: string; message?: { content?: string | null } }>;
    };

    if (response.choices?.[0]?.finish_reason === "length") {
      throw new Error("Jawaban LLM terpotong karena batas token.");
    }

    const content = response.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new Error("Respons Groq tidak berisi JSON terstruktur.");
    }

    return llmScheduleResultSchema.parse(JSON.parse(content));
  }
}