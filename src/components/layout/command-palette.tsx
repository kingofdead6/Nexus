"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Boxes,
  FileText,
  LayoutGrid,
  Library,
  MessagesSquare,
  Search,
  Settings,
  Share2,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * Command palette (spec §29).
 *
 * Ctrl/Cmd+K. Typing searches indexed knowledge through the same retrieval
 * service the chat uses; an empty query shows navigation commands.
 */

interface Command {
  id: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

interface SearchResult {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  location: string;
  preview: string;
}

export function CommandPalette({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  /**
   * Closing resets the query here rather than in an effect watching `open` —
   * clearing state in an effect means a setState during render commit, which
   * cascades. The close paths are few, so doing it explicitly is clearer.
   */
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setResults([]);
    setActive(0);
  }, []);

  const go = useCallback(
    (path: string) => {
      close();
      router.push(path);
    },
    [close, router],
  );

  const commands: Command[] = [
    { id: "ask", label: "Ask Nexus", icon: MessagesSquare, run: () => go("/ask") },
    { id: "overview", label: "Go to Overview", icon: LayoutGrid, run: () => go("/dashboard") },
    { id: "knowledge", label: "Go to Knowledge", icon: Library, run: () => go("/knowledge") },
    { id: "sources", label: "Go to Sources", icon: Boxes, run: () => go("/sources") },
    { id: "graph", label: "Go to Graph", icon: Share2, run: () => go("/graph") },
    { id: "activity", label: "Go to Activity", icon: Activity, run: () => go("/activity") },
    { id: "upload", label: "Upload files", icon: Upload, run: () => go("/sources") },
    { id: "settings", label: "Open Settings", icon: Settings, run: () => go("/settings") },
  ];

  const filtered = query.trim()
    ? commands.filter((command) =>
        command.label.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : commands;

  // Open with Ctrl/Cmd+K from anywhere.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => {
          if (value) {
            setQuery("");
            setResults([]);
            setActive(0);
          }
          return !value;
        });
      }
      if (event.key === "Escape") close();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  useEffect(() => {
    // Focus after paint, or the input is not yet mounted.
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  // Debounced knowledge search. Short queries stay navigation-only, because
  // one or two characters retrieve noise and cost an embedding call.
  useEffect(() => {
    const trimmed = query.trim();
    // Below the threshold there is nothing to fetch. Results are hidden by
    // `showResults` below rather than cleared here, which would mean a
    // setState in the effect body.
    if (trimmed.length < 3) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const response = await fetch(
          `/api/search?workspaceId=${workspaceId}&q=${encodeURIComponent(trimmed)}&limit=6`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("search failed");
        const body = await response.json();
        setResults(body.data.results ?? []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, workspaceId]);

  // Stale results from a previous longer query stay in state but must not be
  // shown once the query drops below the search threshold.
  const showResults = query.trim().length >= 3;
  const visibleResults = showResults ? results : [];

  const total = filtered.length + visibleResults.length;

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => (i + 1) % Math.max(total, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (i - 1 + Math.max(total, 1)) % Math.max(total, 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active < filtered.length) {
        filtered[active]?.run();
      } else {
        const result = visibleResults[active - filtered.length];
        if (result) go(`/knowledge?q=${encodeURIComponent(result.documentTitle)}`);
      }
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/30 pt-[12vh]"
      onClick={close}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-[var(--border)] bg-bg-elevated shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-3.5">
          <Search className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search knowledge or jump to…"
            aria-label="Search knowledge or run a command"
            className="h-11 flex-1 bg-transparent text-[14px] outline-none placeholder:text-fg-subtle"
          />
          <kbd className="shrink-0 rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10.5px] text-fg-subtle">
            esc
          </kbd>
        </div>

        <div className="max-h-[52vh] overflow-y-auto py-1.5">
          {filtered.length > 0 ? (
            <>
              <Label>Commands</Label>
              {filtered.map((command, index) => {
                const Icon = command.icon;
                return (
                  <button
                    key={command.id}
                    type="button"
                    onMouseEnter={() => setActive(index)}
                    onClick={command.run}
                    className={cn(
                      "flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13.5px] transition-colors",
                      active === index ? "bg-bg-subtle" : "hover:bg-bg-subtle",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
                    {command.label}
                  </button>
                );
              })}
            </>
          ) : null}

          {showResults ? (
            <>
              <Label>
                {searching
                  ? "Searching…"
                  : visibleResults.length > 0
                    ? "Knowledge"
                    : "No matches in your knowledge"}
              </Label>
              {visibleResults.map((result, index) => {
                const position = filtered.length + index;
                return (
                  <button
                    key={result.chunkId}
                    type="button"
                    onMouseEnter={() => setActive(position)}
                    onClick={() =>
                      go(`/knowledge?q=${encodeURIComponent(result.documentTitle)}`)
                    }
                    className={cn(
                      "flex w-full items-start gap-2.5 px-3.5 py-2 text-left transition-colors",
                      active === position ? "bg-bg-subtle" : "hover:bg-bg-subtle",
                    )}
                  >
                    <FileText
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fg-subtle"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px]">
                        {result.documentTitle}
                      </span>
                      <span className="mt-0.5 block truncate text-[12px] text-fg-subtle">
                        {result.preview}
                      </span>
                    </span>
                  </button>
                );
              })}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-3.5 pb-1 pt-2 text-[10.5px] font-medium uppercase tracking-wider text-fg-subtle">
      {children}
    </p>
  );
}
