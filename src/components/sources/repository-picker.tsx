"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Loader2, Search } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * Repository selection (spec §6).
 *
 * Nothing is selected by default and nothing is indexed until the user
 * explicitly chooses — the spec is emphatic that Nexus must not index every
 * repository automatically.
 */

interface Repository {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  description: string | null;
  language: string | null;
  updatedAt: string;
}

export function RepositoryPicker({ workspaceId }: { workspaceId: string }) {
  const [state, setState] = useState<
    | { phase: "loading" }
    | { phase: "ready"; repositories: Repository[]; login?: string }
    | { phase: "error"; message: string }
  >({ phase: "loading" });

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch("/api/github/repositories");
        const body = await response.json();
        if (!response.ok) {
          throw new Error(body?.error?.message ?? "Could not load repositories.");
        }
        if (!cancelled) {
          setState({
            phase: "ready",
            repositories: body.data.repositories,
            login: body.data.account?.metadata?.login,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            phase: "error",
            message:
              error instanceof Error ? error.message : "Could not load repositories.",
          });
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function toggle(fullName: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(fullName)) next.delete(fullName);
      else next.add(fullName);
      return next;
    });
  }

  async function sync() {
    if (state.phase !== "ready" || selected.size === 0) return;

    setSyncing(true);
    setSyncError(null);

    try {
      const repositories = state.repositories
        .filter((repo) => selected.has(repo.fullName))
        .map((repo) => ({
          fullName: repo.fullName,
          branch: repo.defaultBranch,
        }));

      const response = await fetch("/api/github/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, repositories }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not start the sync.");
      }

      // Indexing runs as background jobs; activity shows their progress.
      router.push("/activity");
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Could not start the sync.");
      setSyncing(false);
    }
  }

  if (state.phase === "loading") {
    return (
      <div className="flex items-center justify-center gap-2 py-14 text-[13px] text-fg-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading your repositories…
      </div>
    );
  }

  if (state.phase === "error") {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-danger-subtle px-4 py-3">
        <p className="text-[13.5px] text-danger">{state.message}</p>
      </div>
    );
  }

  const filtered = query.trim()
    ? state.repositories.filter((repo) =>
        repo.fullName.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : state.repositories;

  return (
    <div>
      <div className="relative mb-3">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-subtle"
          aria-hidden="true"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`Search ${state.repositories.length} repositories…`}
          aria-label="Search repositories"
          className="h-9 w-full rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated pl-9 pr-3 text-[13.5px] outline-none transition-colors focus:border-accent"
        />
      </div>

      <ul className="max-h-[420px] divide-y divide-[var(--border)] overflow-y-auto rounded-[var(--radius)] border border-[var(--border)]">
        {filtered.length === 0 ? (
          <li className="px-4 py-6 text-center text-[13px] text-fg-muted">
            No repositories match.
          </li>
        ) : (
          filtered.map((repo) => {
            const isSelected = selected.has(repo.fullName);
            return (
              <li key={repo.id}>
                <label
                  className={cn(
                    "flex cursor-pointer items-start gap-3 bg-bg-elevated px-4 py-2.5 transition-colors hover:bg-bg-subtle",
                    isSelected && "bg-accent-subtle/30",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggle(repo.fullName)}
                    className="mt-1 h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-medium">
                        {repo.fullName}
                      </span>
                      {repo.private ? (
                        <Lock
                          className="h-3 w-3 shrink-0 text-fg-subtle"
                          aria-label="Private"
                        />
                      ) : null}
                    </span>
                    {repo.description ? (
                      <span className="mt-0.5 block truncate text-[12px] text-fg-muted">
                        {repo.description}
                      </span>
                    ) : null}
                    <span className="mt-0.5 block text-[11.5px] text-fg-subtle">
                      {repo.language ? `${repo.language} · ` : ""}
                      {repo.defaultBranch}
                    </span>
                  </span>
                </label>
              </li>
            );
          })
        )}
      </ul>

      {syncError ? (
        <p className="mt-3 rounded-[var(--radius)] bg-danger-subtle px-3 py-2 text-[13px] text-danger">
          {syncError}
        </p>
      ) : null}

      <div className="mt-4 flex items-center justify-between">
        <p className="text-[13px] text-fg-muted">
          {selected.size === 0
            ? "Select the repositories to index."
            : `${selected.size} selected`}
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
