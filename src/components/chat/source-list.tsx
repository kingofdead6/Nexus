"use client";

import { FileText, FolderGit2, HardDriveDownload, Link2 } from "lucide-react";
import type { CitationSource } from "@/lib/rag/citations";

/**
 * The sources used for an answer, rendered above it.
 *
 * Shown before generation begins, so the reader can see what the answer will
 * be based on while it is still streaming (spec §15).
 */

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  UPLOAD: FileText,
  GITHUB: FolderGit2,
  GOOGLE_DRIVE: HardDriveDownload,
  URL: Link2,
};

export function SourceList({
  sources,
  onSelect,
}: {
  sources: CitationSource[];
  onSelect: (source: CitationSource) => void;
}) {
  if (sources.length === 0) return null;

  return (
    <div className="mb-4 flex flex-wrap gap-1.5">
      {sources.map((source) => {
        const Icon = ICONS[source.sourceType] ?? FileText;
        return (
          <button
            key={`${source.index}-${source.chunkId}`}
            type="button"
            onClick={() => onSelect(source)}
            title={source.location}
            className="group flex max-w-[280px] items-center gap-1.5 rounded-full border border-[var(--border)] bg-bg-subtle py-1 pl-1.5 pr-2.5 transition-colors hover:border-accent hover:bg-bg-elevated"
          >
            <span className="flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full bg-accent-subtle text-[9.5px] font-semibold tabular-nums text-accent">
              {source.index}
            </span>
            <Icon className="h-3 w-3 shrink-0 text-fg-subtle" aria-hidden="true" />
            <span className="truncate text-[12px] text-fg-muted group-hover:text-fg">
              {source.documentTitle}
            </span>
          </button>
        );
      })}
    </div>
  );
}
