"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Filter } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * Retrieval scope (spec §16).
 *
 * Restricting a question to one repository is an explicitly required
 * capability, so scope is a first-class control rather than a settings toggle.
 */

export type Scope =
  | { kind: "all" }
  | { kind: "sourceType"; sourceType: string; label: string }
  | { kind: "source"; sourceId: string; label: string };

const SOURCE_TYPES = [
  { value: "UPLOAD", label: "Uploads" },
  { value: "GITHUB", label: "GitHub" },
  { value: "GOOGLE_DRIVE", label: "Google Drive" },
  { value: "URL", label: "URLs" },
];

export function ScopePicker({
  value,
  onChange,
  sources,
  disabled,
}: {
  value: Scope;
  onChange: (scope: Scope) => void;
  sources: Array<{ id: string; name: string; type: string }>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = value.kind === "all" ? "All knowledge" : value.label;
  // Only offer source types the workspace actually has content for.
  const availableTypes = SOURCE_TYPES.filter((t) =>
    sources.some((s) => s.type === t.value),
  );

  function pick(scope: Scope) {
    onChange(scope);
    setOpen(false);
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "flex h-7 items-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)]",
          "bg-bg-subtle px-2.5 text-[12px] transition-colors hover:bg-bg-inset disabled:opacity-50",
          value.kind !== "all" && "border-accent text-accent",
        )}
      >
        <Filter className="h-3 w-3" aria-hidden="true" />
        {label}
        <ChevronDown className="h-3 w-3 opacity-60" aria-hidden="true" />
      </button>

      {open ? (
        <div className="absolute bottom-full left-0 z-30 mb-1 w-60 overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated shadow-lg">
          <div className="max-h-72 overflow-y-auto py-1">
            <Option
              label="All knowledge"
              selected={value.kind === "all"}
              onClick={() => pick({ kind: "all" })}
            />

            {availableTypes.length > 0 ? (
              <>
                <Divider label="By type" />
                {availableTypes.map((type) => (
                  <Option
                    key={type.value}
                    label={type.label}
                    selected={
                      value.kind === "sourceType" && value.sourceType === type.value
                    }
                    onClick={() =>
                      pick({
                        kind: "sourceType",
                        sourceType: type.value,
                        label: type.label,
                      })
                    }
                  />
                ))}
              </>
            ) : null}

            {sources.length > 0 ? (
              <>
                <Divider label="By source" />
                {sources.map((source) => (
                  <Option
                    key={source.id}
                    label={source.name}
                    selected={value.kind === "source" && value.sourceId === source.id}
                    onClick={() =>
                      pick({ kind: "source", sourceId: source.id, label: source.name })
                    }
                  />
                ))}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Option({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-bg-subtle"
    >
      <span className="truncate">{label}</span>
      {selected ? (
        <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
      ) : null}
    </button>
  );
}

function Divider({ label }: { label: string }) {
  return (
    <p className="mt-1 border-t border-[var(--border)] px-2.5 pb-1 pt-2 text-[10.5px] font-medium uppercase tracking-wider text-fg-subtle">
      {label}
    </p>
  );
}
