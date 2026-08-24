"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * Knowledge filters (spec §17).
 *
 * Filter state lives in the URL rather than component state, so a filtered
 * view is linkable and survives a refresh.
 */

const SOURCE_LABELS: Record<string, string> = {
  UPLOAD: "Uploads",
  GITHUB: "GitHub",
  GOOGLE_DRIVE: "Drive",
  URL: "URLs",
};

const STATUSES = [
  { value: "INDEXED", label: "Indexed" },
  { value: "FAILED", label: "Failed" },
  { value: "SKIPPED", label: "Skipped" },
];

export function KnowledgeFilters({
  counts,
  sourceTypes,
}: {
  counts: Record<string, number>;
  sourceTypes: Array<{ value: string; count: number }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");

  const activeStatus = searchParams.get("status");
  const activeSource = searchParams.get("sourceType");
  const activeSort = searchParams.get("sort") ?? "recent";

  function update(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    // Any filter change invalidates the current page offset.
    next.delete("page");
    router.push(`/knowledge?${next.toString()}`);
  }

  // Debounce search so typing does not push a history entry per keystroke.
  useEffect(() => {
    const current = searchParams.get("q") ?? "";
    if (query === current) return;

    const timer = setTimeout(() => update({ q: query || null }), 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const hasFilters = Boolean(activeStatus || activeSource || query);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle"
          aria-hidden="true"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search titles and paths…"
          aria-label="Search documents"
          className="h-9 w-full rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated pl-9 pr-9 text-[13.5px] outline-none transition-colors placeholder:text-fg-subtle focus:border-accent"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-fg-subtle hover:text-fg"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {STATUSES.filter((status) => (counts[status.value] ?? 0) > 0).map(
          (status) => (
            <Chip
              key={status.value}
              active={activeStatus === status.value}
              onClick={() =>
                update({
                  status: activeStatus === status.value ? null : status.value,
                })
              }
            >
              {status.label}
              <span className="ml-1 tabular-nums opacity-60">
                {counts[status.value]}
              </span>
            </Chip>
          ),
        )}

        {sourceTypes.length > 1
          ? sourceTypes.map((source) => (
              <Chip
                key={source.value}
                active={activeSource === source.value}
                onClick={() =>
                  update({
                    sourceType:
                      activeSource === source.value ? null : source.value,
                  })
                }
              >
                {SOURCE_LABELS[source.value] ?? source.value}
                <span className="ml-1 tabular-nums opacity-60">
                  {source.count}
                </span>
              </Chip>
            ))
          : null}

        <div className="ml-auto flex items-center gap-1.5">
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                router.push("/knowledge");
              }}
              className="text-[12.5px] text-fg-muted transition-colors hover:text-fg"
            >
              Clear
            </button>
          ) : null}
          <select
            value={activeSort}
            onChange={(event) => update({ sort: event.target.value })}
            aria-label="Sort documents"
            className="h-7 rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-2 text-[12.5px] outline-none focus:border-accent"
          >
            <option value="recent">Recent</option>
            <option value="title">Title</option>
          </select>
        </div>
      </div>
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-2.5 py-1 text-[12px] transition-colors",
        active
          ? "border-accent bg-accent-subtle text-accent"
          : "border-[var(--border)] text-fg-muted hover:bg-bg-subtle hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
