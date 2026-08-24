"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, CloudUpload, ShieldAlert } from "lucide-react";
import { Progress } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/**
 * Drag-and-drop upload with real ingestion progress (spec §5).
 *
 * Progress comes from polling the job and document status, so the bar tracks
 * actual pipeline stages rather than an animation (spec §47).
 */

interface TrackedDocument {
  id: string;
  title: string;
  status: string;
  error?: string | null;
}

const STAGE_LABEL: Record<string, string> = {
  PENDING: "Queued",
  EXTRACTING: "Extracting text",
  CHUNKING: "Generating chunks",
  EMBEDDING: "Generating embeddings",
  INDEXED: "Indexed",
  FAILED: "Failed",
  SKIPPED: "Skipped",
};

const STAGE_PROGRESS: Record<string, number> = {
  PENDING: 5,
  EXTRACTING: 30,
  CHUNKING: 55,
  EMBEDDING: 80,
  INDEXED: 100,
  FAILED: 100,
  SKIPPED: 100,
};

/** Statuses after which a document needs no further polling. */
const TERMINAL = ["INDEXED", "FAILED", "SKIPPED"];

const ACCEPTED =
  ".pdf,.docx,.txt,.md,.mdx,.json,.csv,.tsv,.ts,.tsx,.js,.jsx,.py,.java,.go,.rs,.c,.h,.cpp,.cs,.rb,.php,.sql,.sh,.css,.scss,.html,.yml,.yaml,.toml,.xml";

export function UploadZone({ workspaceId }: { workspaceId: string }) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [tracked, setTracked] = useState<TrackedDocument[]>([]);
  const [rejected, setRejected] = useState<Array<{ name: string; reason: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const upload = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      setUploading(true);
      setError(null);
      setRejected([]);

      const formData = new FormData();
      formData.append("workspaceId", workspaceId);
      for (const file of files) formData.append("files", file);

      try {
        const response = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const body = await response.json();

        if (!response.ok) {
          throw new Error(body?.error?.message ?? "Upload failed.");
        }

        setTracked(body.data.documents);
        setRejected(body.data.rejected ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed.");
      } finally {
        setUploading(false);
      }
    },
    [workspaceId],
  );

  // Poll while anything is still processing. Stops as soon as everything
  // reaches a terminal state, so an idle page makes no requests.
  useEffect(() => {
    const active = tracked.filter((d) => !TERMINAL.includes(d.status));
    if (active.length === 0) return;

    const timer = setInterval(async () => {
      try {
        const results = await Promise.all(
          active.map(async (doc) => {
            const response = await fetch(`/api/documents/${doc.id}`);
            if (!response.ok) return null;
            const body = await response.json();
            return body.data.document as TrackedDocument;
          }),
        );

        // Compare against the values this tick fetched rather than mutating a
        // flag inside the updater — React may invoke an updater more than
        // once, so side effects do not belong there.
        const settled = results.some(
          (update) =>
            update !== null &&
            TERMINAL.includes(update.status) &&
            active.some(
              (doc) => doc.id === update.id && doc.status !== update.status,
            ),
        );

        setTracked((prev) =>
          prev.map((doc) => {
            const update = results.find((r) => r?.id === doc.id);
            return update
              ? { ...doc, status: update.status, error: update.error }
              : doc;
          }),
        );

        // Refresh server components so counts elsewhere reflect the new state.
        if (settled) router.refresh();
      } catch {
        // A transient failure should not stop tracking; the next tick retries.
      }
    }, 1200);

    return () => clearInterval(timer);
  }, [tracked, router]);

  return (
    <div>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void upload(Array.from(event.dataTransfer.files));
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        className={cn(
          "cursor-pointer rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
          dragging
            ? "border-accent bg-accent-subtle/40"
            : "border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-bg-subtle",
          uploading && "pointer-events-none opacity-60",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED}
          className="hidden"
          onChange={(event) => {
            void upload(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />

        <CloudUpload
          className="mx-auto h-6 w-6 text-fg-subtle"
          aria-hidden="true"
        />
        <p className="mt-3 text-[14px] font-medium">
          {uploading ? "Uploading…" : "Drop files here"}
        </p>
        <p className="mt-1 text-[12.5px] text-fg-muted">
          or click to browse · PDF, DOCX, TXT, MD, JSON, CSV, and code
        </p>
      </div>

      {error ? (
        <p className="mt-3 rounded-[var(--radius)] bg-danger-subtle px-3 py-2 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      {rejected.length > 0 ? (
        <div className="mt-3 space-y-1">
          {rejected.map((item) => (
            <p
              key={item.name}
              className="flex items-start gap-2 rounded-[var(--radius)] bg-bg-subtle px-3 py-2 text-[12.5px] text-fg-muted"
            >
              <CircleAlert
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span>
                <span className="font-medium text-fg">{item.name}</span> —{" "}
                {item.reason}
              </span>
            </p>
          ))}
        </div>
      ) : null}

      {tracked.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {tracked.map((doc) => {
            const done = TERMINAL.includes(doc.status);
            return (
              <li
                key={doc.id}
                className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2">
                  {doc.status === "INDEXED" ? (
                    <CircleCheck className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                  ) : doc.status === "FAILED" ? (
                    <CircleAlert className="h-3.5 w-3.5 shrink-0 text-danger" aria-hidden="true" />
                  ) : doc.status === "SKIPPED" ? (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                  ) : (
                    <span className="h-3.5 w-3.5 shrink-0 animate-pulse-subtle rounded-full bg-accent" />
                  )}

                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">
                    {doc.title}
                  </span>
                  <span className="shrink-0 text-[12px] text-fg-subtle">
                    {STAGE_LABEL[doc.status] ?? doc.status}
                  </span>
                </div>

                {!done ? (
                  <Progress
                    value={STAGE_PROGRESS[doc.status] ?? 0}
                    className="mt-2"
                  />
                ) : null}

                {doc.error ? (
                  <p
                    className={cn(
                      "mt-1.5 text-[12.5px] leading-relaxed",
                      doc.status === "SKIPPED" ? "text-warning" : "text-danger",
                    )}
                  >
                    {doc.error}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
