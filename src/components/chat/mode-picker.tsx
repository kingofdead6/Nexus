"use client";

import { BookOpen, Code2, MessageSquare, Telescope } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/** AI modes (spec §31). Same pipeline, different prompts and retrieval width. */

export type Mode = "ASK" | "RESEARCH" | "CODE" | "STUDY";

const MODES: Array<{
  value: Mode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}> = [
  { value: "ASK", label: "Ask", icon: MessageSquare, hint: "Direct answers" },
  { value: "RESEARCH", label: "Research", icon: Telescope, hint: "Synthesise across more sources" },
  { value: "CODE", label: "Code", icon: Code2, hint: "Prioritise repositories" },
  { value: "STUDY", label: "Study", icon: BookOpen, hint: "Explain, quiz, summarise" },
];

export function ModePicker({
  value,
  onChange,
  disabled,
}: {
  value: Mode;
  onChange: (mode: Mode) => void;
  disabled?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-[var(--radius)] border border-[var(--border)] bg-bg-subtle p-0.5">
      {MODES.map((mode) => {
        const Icon = mode.icon;
        const active = value === mode.value;
        return (
          <button
            key={mode.value}
            type="button"
            title={mode.hint}
            disabled={disabled}
            onClick={() => onChange(mode.value)}
            aria-pressed={active}
            className={cn(
              "flex h-6 items-center gap-1.5 rounded px-2 text-[12px] transition-colors disabled:opacity-50",
              active
                ? "bg-bg-elevated font-medium text-fg shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                : "text-fg-muted hover:text-fg",
            )}
          >
            <Icon className={cn("h-3 w-3", active && "text-accent")} aria-hidden="true" />
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}
