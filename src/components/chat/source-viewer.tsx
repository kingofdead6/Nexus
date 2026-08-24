"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import type { CitationSource } from "@/lib/rag/citations";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/**
 * Source viewer (spec §19).
 *
 * Opens the original document and scrolls to the cited location: the line
 * range for code, the page for a PDF, the excerpt otherwise. Cited lines are
 * highlighted so the reader can confirm the answer actually says what the
 * citation claims.
 */

interface DocumentPayload {
  id: string;
  title: string;
  sourceType: string;
  language: string | null;
  currentVersion: { content: string } | null;
  dataSourceItem: { path: string | null; webUrl: string | null } | null;
}

export function SourceViewer({
  source,
  onClose,
}: {
  source: CitationSource;
  onClose: () => void;
}) {
  /**
   * One piece of state rather than three, so the fetch resolves in a single
   * transition. Setting loading/error/document separately meant calling
   * setState synchronously in the effect body, which cascades renders.
   */
  const [state, setState] = useState<
    | { phase: "loading" }
    | { phase: "ready"; document: DocumentPayload }
    | { phase: "error"; message: string }
  >({ phase: "loading" });

  const highlightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(`/api/documents/${source.documentId}`, {
          signal: controller.signal,
        });
        const body = await response.json();

        if (!response.ok) {
          throw new Error(body?.error?.message ?? "Failed to load");
        }
        if (!cancelled) {
          setState({ phase: "ready", document: body.data.document });
        }
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        setState({
          phase: "error",
          message: err instanceof Error ? err.message : "Failed to load",
        });
      }
    }

    void load();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [source.documentId]);

  const loading = state.phase === "loading";
  const error = state.phase === "error" ? state.message : null;
  const document_ = state.phase === "ready" ? state.document : null;

  // Escape closes, matching every other dismissible surface in the app.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Scroll the cited region into view once content has rendered.
  useEffect(() => {
    if (!loading && highlightRef.current) {
      highlightRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [loading, document_]);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/25"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Source: ${source.documentTitle}`}
    >
      <div
        className="flex h-full w-full flex-col border-l border-[var(--border)] bg-bg shadow-2xl sm:max-w-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-5">
          <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded bg-accent-subtle text-[10.5px] font-semibold tabular-nums text-accent">
            {source.index}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[14px] font-medium">
              {source.documentTitle}
            </h2>
            <p className="mt-0.5 truncate font-mono text-[11.5px] text-fg-subtle">
              {source.location}
            </p>
          </div>
          {source.webUrl ? (
            <a
              href={source.webUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-7 w-7 items-center justify-center rounded text-fg-subtle transition-colors hover:bg-bg-subtle hover:text-fg"
              aria-label="Open original"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded text-fg-subtle transition-colors hover:bg-bg-subtle hover:text-fg"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-fg-muted">
              <Spinner /> Loading source…
            </div>
          ) : error ? (
            <div className="px-5 py-10 text-center">
              <p className="text-[13.5px] text-danger">{error}</p>
              <p className="mt-2 text-[12.5px] text-fg-muted">
                The document may have been deleted since this answer was written.
              </p>
              <ExcerptFallback excerpt={source.excerpt} />
            </div>
          ) : document_?.currentVersion ? (
            <SourceContent
              content={document_.currentVersion.content}
              source={source}
              highlightRef={highlightRef}
            />
          ) : (
            <div className="px-5 py-10 text-center">
              <p className="text-[13px] text-fg-muted">
                This document has no stored content.
              </p>
              <ExcerptFallback excerpt={source.excerpt} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ExcerptFallback({ excerpt }: { excerpt: string }) {
  return (
    <div className="mt-5 rounded-[var(--radius)] border border-[var(--border)] bg-bg-subtle p-3.5 text-left">
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
        Cited excerpt
      </p>
      <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-fg-muted">
        {excerpt}
      </p>
    </div>
  );
}

function SourceContent({
  content,
  source,
  highlightRef,
}: {
  content: string;
  source: CitationSource;
  highlightRef: React.RefObject<HTMLDivElement | null>;
}) {
  const hasLineRange = source.startLine != null && source.endLine != null;

  // Code and any line-anchored citation render with line numbers so the cited
  // range can be pointed at exactly.
  if (hasLineRange) {
    const lines = content.split("\n");
    return (
      <div className="py-2 font-mono text-[12.5px] leading-[1.65]">
        {lines.map((line, index) => {
          const lineNumber = index + 1;
          const cited =
            lineNumber >= source.startLine! && lineNumber <= source.endLine!;
          const isFirstCited = lineNumber === source.startLine;

          return (
            <div
              key={lineNumber}
              ref={isFirstCited ? highlightRef : undefined}
              className={cn(
                "flex px-2",
                cited && "bg-accent-subtle/60 border-l-2 border-accent",
              )}
            >
              <span
                className={cn(
                  "w-12 shrink-0 select-none pr-3 text-right tabular-nums",
                  cited ? "text-accent" : "text-fg-subtle/60",
                )}
              >
                {lineNumber}
              </span>
              <span className="whitespace-pre-wrap break-words pl-1">
                {line || " "}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  // Prose: highlight the cited passage within the surrounding text so the
  // reader sees it in context rather than in isolation.
  const needle = source.excerpt.replace(/…$/, "").trim();
  const position = needle.length > 20 ? content.indexOf(needle) : -1;

  if (position === -1) {
    return (
      <div className="px-5 py-4">
        {source.pageNumber != null ? (
          <p className="mb-3 text-[11.5px] uppercase tracking-wider text-fg-subtle">
            Cited from page {source.pageNumber}
          </p>
        ) : null}
        <div ref={highlightRef} className="mb-4 rounded-[var(--radius)] bg-accent-subtle/50 p-3.5">
          <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">
            {source.excerpt}
          </p>
        </div>
        <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-fg-muted">
          {content}
        </p>
      </div>
    );
  }

  return (
    <div className="px-5 py-4 text-[13.5px] leading-relaxed">
      <p className="whitespace-pre-wrap text-fg-muted">
        {content.slice(0, position)}
      </p>
      <span
        ref={highlightRef}
        className="whitespace-pre-wrap rounded bg-accent-subtle px-0.5 text-fg"
      >
        {content.slice(position, position + needle.length)}
      </span>
      <p className="whitespace-pre-wrap text-fg-muted">
        {content.slice(position + needle.length)}
      </p>
    </div>
  );
}
