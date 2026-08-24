"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  FileText,
  FolderGit2,
  HardDriveDownload,
  Link2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { SourceViewer } from "@/components/chat/source-viewer";
import type { CitationSource } from "@/lib/rag/citations";
import { cn } from "@/lib/utils/cn";

/** One row in the knowledge explorer, with its real per-document actions. */

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  UPLOAD: FileText,
  GITHUB: FolderGit2,
  GOOGLE_DRIVE: HardDriveDownload,
  URL: Link2,
};

interface DocumentSummary {
  id: string;
  title: string;
  status: string;
  sourceType: string;
  error: string | null;
  updatedAt: Date;
  language: string | null;
  _count: { chunks: number };
  dataSourceItem: {
    path: string | null;
    sizeBytes: number | null;
    webUrl: string | null;
  } | null;
}

function formatBytes(bytes: number | null): string | null {
  if (bytes == null) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function DocumentRow({ document }: { document: DocumentSummary }) {
  const [busy, setBusy] = useState<"delete" | "reindex" | null>(null);
  const [viewing, setViewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const Icon = ICONS[document.sourceType] ?? FileText;
  const size = formatBytes(document.dataSourceItem?.sizeBytes ?? null);

  async function remove() {
    setBusy("delete");
    setError(null);
    try {
      const response = await fetch(`/api/documents/${document.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not delete.");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete.");
      setBusy(null);
    }
  }

  async function reindex() {
    setBusy("reindex");
    setError(null);
    try {
      const response = await fetch(`/api/documents/${document.id}/reindex`, {
        method: "POST",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not re-index.");
      }
      // Give the detached job a moment to move the status off INDEXED.
      setTimeout(() => {
        router.refresh();
        setBusy(null);
      }, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not re-index.");
      setBusy(null);
    }
  }

  // A citation-shaped object lets the source viewer be reused as a document
  // preview without a second, near-identical component.
  const asSource: CitationSource = {
    index: 0,
    chunkId: "",
    documentId: document.id,
    documentTitle: document.title,
    sourceType: document.sourceType,
    location: document.dataSourceItem?.path ?? document.title,
    path: document.dataSourceItem?.path ?? null,
    startLine: null,
    endLine: null,
    pageNumber: null,
    section: null,
    symbol: null,
    webUrl: document.dataSourceItem?.webUrl ?? null,
    excerpt: "",
  };

  return (
    <>
      <li
        className={cn(
          "group flex items-center gap-3 bg-bg-elevated px-4 py-3 transition-colors hover:bg-bg-subtle",
          busy && "opacity-60",
        )}
      >
        <Icon className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setViewing(true)}
          className="min-w-0 flex-1 text-left"
        >
          <span className="block truncate text-[13.5px] font-medium">
            {document.title}
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-fg-subtle">
            {document.dataSourceItem?.path &&
            document.dataSourceItem.path !== document.title
              ? `${document.dataSourceItem.path} · `
              : ""}
            {document._count.chunks} chunks
            {size ? ` · ${size}` : ""}
          </span>
          {error ? (
            <span className="mt-1 block text-[12px] text-danger">{error}</span>
          ) : document.error ? (
            <span
              className={cn(
                "mt-1 block truncate text-[12px]",
                document.status === "SKIPPED" ? "text-warning" : "text-danger",
              )}
            >
              {document.error}
            </span>
          ) : null}
        </button>

        <StatusChip status={document.status} />

        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <button
            type="button"
            onClick={reindex}
            disabled={busy !== null}
            aria-label={`Re-index ${document.title}`}
            title="Re-index"
            className="flex h-7 w-7 items-center justify-center rounded text-fg-subtle transition-colors hover:bg-bg-inset hover:text-fg disabled:opacity-40"
          >
            {busy === "reindex" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={busy !== null}
            aria-label={`Delete ${document.title}`}
            title="Delete"
            className="flex h-7 w-7 items-center justify-center rounded text-fg-subtle transition-colors hover:bg-danger-subtle hover:text-danger disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </li>

      {viewing ? (
        <SourceViewer source={asSource} onClose={() => setViewing(false)} />
      ) : null}
    </>
  );
}

function StatusChip({ status }: { status: string }) {
  if (status === "INDEXED") {
    return (
      <span className="shrink-0 text-[11.5px] text-success">Indexed</span>
    );
  }
  if (status === "FAILED") {
    return (
      <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-danger">
        <CircleAlert className="h-3 w-3" aria-hidden="true" />
        Failed
      </span>
    );
  }
  if (status === "SKIPPED") {
    return (
      <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-warning">
        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
        Skipped
      </span>
    );
  }
  return (
    <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-accent">
      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  );
}
