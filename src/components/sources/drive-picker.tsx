"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Folder, FileText, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * Drive folder selection (spec §9).
 *
 * Browses the hierarchy so the user picks folders explicitly. Nexus never
 * ingests an entire Drive.
 */

interface DriveEntry {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
}

interface Crumb {
  id: string;
  name: string;
}

export function DrivePicker({ workspaceId }: { workspaceId: string }) {
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ id: "root", name: "My Drive" }]);
  /*
   * Browse state is one value rather than separate loading/error/entries
   * flags: updating three pieces meant a setState in the effect body, which
   * cascades renders.
   */
  const [browse, setBrowse] = useState<
    | { phase: "loading" }
    | { phase: "ready"; folders: DriveEntry[]; files: DriveEntry[] }
    | { phase: "error"; message: string }
  >({ phase: "loading" });

  const [selected, setSelected] = useState<Map<string, string>>(new Map());
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const router = useRouter();
  const currentId = crumbs[crumbs.length - 1].id;

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(`/api/google/files?folderId=${currentId}`, {
          signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) {
          throw new Error(body?.error?.message ?? "Could not load Drive.");
        }
        if (!cancelled) {
          setBrowse({
            phase: "ready",
            folders: body.data.folders,
            files: body.data.files,
          });
        }
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) {
          return;
        }
        setBrowse({
          phase: "error",
          message: err instanceof Error ? err.message : "Could not load Drive.",
        });
      }
    }

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [currentId]);

  const loading = browse.phase === "loading";
  const error = browse.phase === "error" ? browse.message : syncError;
  const entries =
    browse.phase === "ready"
      ? { folders: browse.folders, files: browse.files }
      : { folders: [] as DriveEntry[], files: [] as DriveEntry[] };

  function toggle(folder: DriveEntry) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(folder.id)) next.delete(folder.id);
      else next.set(folder.id, folder.name);
      return next;
    });
  }

  async function sync() {
    if (selected.size === 0) return;
    setSyncing(true);
    setSyncError(null);

    try {
      const folders = [...selected.entries()].map(([id, name]) => ({ id, name }));
      const response = await fetch("/api/google/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, folders }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not start the sync.");
      }

      router.push("/activity");
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : "Could not start the sync.",
      );
      setSyncing(false);
    }
  }

  return (
    <div>
      <nav className="mb-3 flex flex-wrap items-center gap-1 text-[13px]">
        {crumbs.map((crumb, index) => (
          <span key={crumb.id} className="flex items-center gap-1">
            {index > 0 ? (
              <ChevronRight
                className="h-3 w-3 text-fg-subtle"
                aria-hidden="true"
              />
            ) : null}
            <button
              type="button"
              onClick={() => setCrumbs(crumbs.slice(0, index + 1))}
              className={cn(
                "rounded px-1.5 py-0.5 transition-colors",
                index === crumbs.length - 1
                  ? "font-medium text-fg"
                  : "text-fg-muted hover:bg-bg-subtle hover:text-fg",
              )}
            >
              {crumb.name}
            </button>
          </span>
        ))}
      </nav>

      {error ? (
        <p className="mb-3 rounded-[var(--radius)] bg-danger-subtle px-3 py-2 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <div className="max-h-[400px] overflow-y-auto rounded-[var(--radius)] border border-[var(--border)]">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-[13px] text-fg-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading…
          </div>
        ) : entries.folders.length === 0 && entries.files.length === 0 ? (
          <p className="py-12 text-center text-[13px] text-fg-muted">
            This folder is empty.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {entries.folders.map((folder) => (
              <li
                key={folder.id}
                className={cn(
                  "flex items-center gap-3 bg-bg-elevated px-4 py-2.5",
                  selected.has(folder.id) && "bg-accent-subtle/30",
                )}
              >
                <input
                  type="checkbox"
                  checked={selected.has(folder.id)}
                  onChange={() => toggle(folder)}
                  aria-label={`Select ${folder.name}`}
                  className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                />
                <Folder
                  className="h-4 w-4 shrink-0 text-accent"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={() =>
                    setCrumbs([...crumbs, { id: folder.id, name: folder.name }])
                  }
                  className="min-w-0 flex-1 truncate text-left text-[13.5px] hover:underline"
                >
                  {folder.name}
                </button>
              </li>
            ))}

            {/* Files are shown for context but selected by folder, since
                indexing works at folder granularity. */}
            {entries.files.map((file) => (
              <li
                key={file.id}
                className="flex items-center gap-3 bg-bg-elevated px-4 py-2.5 opacity-70"
              >
                <span className="w-3.5 shrink-0" />
                <FileText
                  className="h-4 w-4 shrink-0 text-fg-subtle"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-[13.5px] text-fg-muted">
                  {file.name}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <p className="text-[13px] text-fg-muted">
          {selected.size === 0
            ? "Select folders to index."
            : `${selected.size} ${selected.size === 1 ? "folder" : "folders"} selected`}
        </p>
        <button
          type="button"
          onClick={sync}
          disabled={selected.size === 0 || syncing}
          className="flex h-9 items-center gap-2 rounded-[var(--radius)] bg-accent px-4 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {syncing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : null}
          Index selected
        </button>
      </div>
    </div>
  );
}
