"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { DAYS, type TimeRange } from "@/domain/schedule";
import { validateTimeRange } from "@/features/onboarding/validation";

type TimeRangeEditorProps = {
  ranges: TimeRange[];
  onChange: (ranges: TimeRange[]) => void;
  emptyLabel?: string;
};

export default function TimeRangeEditor({
  ranges,
  onChange,
  emptyLabel = "Belum ada waktu",
}: TimeRangeEditorProps) {
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {ranges.length === 0 && (
        <p className="rounded-xl border border-dashed border-ink/20 p-4 text-sm text-ink/50">
          {emptyLabel}
        </p>
      )}
      {ranges.map((range) => {
        const problem = validateTimeRange(range);
        const showProblem = Boolean(problem) && editingId !== range.id;
        return (
          <div
            key={range.id}
            onFocus={() => setEditingId(range.id)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setEditingId((current) => (current === range.id ? null : current));
              }
            }}
            className={`grid gap-2 rounded-xl border bg-cream/70 p-3 sm:grid-cols-[1fr_.8fr_.8fr_auto] sm:items-end ${
              showProblem ? "border-coral" : "border-ink/10"
            }`}
          >
            <label className="text-xs font-semibold text-ink/60">
              Hari
              <select
                value={range.day}
                onChange={(event) =>
                  onChange(
                    ranges.map((item) =>
                      item.id === range.id ? { ...item, day: event.target.value } : item,
                    ),
                  )
                }
                className="mt-1 h-11 w-full rounded-lg border border-ink/15 bg-white px-3 text-sm"
              >
                <option value="">Pilih hari</option>
                {DAYS.map((day) => (
                  <option key={day}>{day}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-ink/60">
              Mulai
              <input
                type="time"
                value={range.start}
                onChange={(event) =>
                  onChange(
                    ranges.map((item) =>
                      item.id === range.id ? { ...item, start: event.target.value } : item,
                    ),
                  )
                }
                className="mt-1 h-11 w-full rounded-lg border border-ink/15 bg-white px-3 text-sm"
              />
            </label>
            <label className="text-xs font-semibold text-ink/60">
              Selesai
              <input
                type="time"
                value={range.end}
                onChange={(event) =>
                  onChange(
                    ranges.map((item) =>
                      item.id === range.id ? { ...item, end: event.target.value } : item,
                    ),
                  )
                }
                className="mt-1 h-11 w-full rounded-lg border border-ink/15 bg-white px-3 text-sm"
              />
            </label>
            <button
              type="button"
              onClick={() => onChange(ranges.filter((item) => item.id !== range.id))}
              aria-label="Hapus waktu"
              className="grid h-11 w-11 place-items-center rounded-lg text-ink/40 hover:bg-coral/10 hover:text-coral"
            >
              <Trash2 size={16} />
            </button>
            {showProblem && (
              <p role="alert" className="text-xs font-semibold text-coral sm:col-span-4">
                {problem}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
