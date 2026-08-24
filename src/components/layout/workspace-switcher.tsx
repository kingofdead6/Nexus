"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { createWorkspaceAction, switchWorkspaceAction } from "@/lib/workspace/actions";

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
}

/**
 * Workspace switcher (spec §21).
 *
 * The active workspace is server state (a cookie), not client state, so the
 * choice survives a reload and is readable by server components.
 */
export function WorkspaceSwitcher({
  workspaces,
  currentWorkspaceId,
}: {
  workspaces: WorkspaceSummary[];
  currentWorkspaceId: string;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const current = workspaces.find((w) => w.id === currentWorkspaceId);

  // Dismiss on outside click and on Escape — both expected of a menu.
  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setCreating(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setCreating(false);
      }
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (creating) inputRef.current?.focus();
  }, [creating]);

  async function handleSwitch(workspaceId: string) {
    if (workspaceId === currentWorkspaceId) {
      setOpen(false);
      return;
    }
    setPending(true);
    await switchWorkspaceAction(workspaceId);
    setOpen(false);
    setPending(false);
    router.refresh();
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    if (name.length === 0) return;

    setPending(true);
    await createWorkspaceAction(name);
    setCreating(false);
    setOpen(false);
    setPending(false);
    router.refresh();
  }

  return (
    <div ref={containerRef} className="relative">
      <p className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-fg-subtle">
        Workspace
      </p>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={pending}
        className={cn(
          "flex h-8 w-full items-center gap-2 rounded-[var(--radius)] px-2.5",
          "text-[13.5px] text-fg transition-colors hover:bg-bg-inset",
          "disabled:opacity-60",
        )}
      >
        <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded bg-accent-subtle text-[10.5px] font-semibold text-accent">
          {current?.name.charAt(0).toUpperCase() ?? "?"}
        </span>
        <span className="truncate">{current?.name ?? "Select workspace"}</span>
        <ChevronDown
          className="ml-auto h-3.5 w-3.5 shrink-0 text-fg-subtle"
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated shadow-lg"
        >
          <ul className="max-h-56 overflow-y-auto py-1">
            {workspaces.map((workspace) => (
              <li key={workspace.id}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleSwitch(workspace.id)}
                  className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-bg-subtle"
                >
                  <span className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded bg-accent-subtle text-[10.5px] font-semibold text-accent">
                    {workspace.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="truncate">{workspace.name}</span>
                  {workspace.id === currentWorkspaceId ? (
                    <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                  ) : null}
                </button>
              </li>
            ))}
          </ul>

          <div className="border-t border-[var(--border)] p-1">
            {creating ? (
              <form onSubmit={handleCreate} className="p-1">
                <input
                  ref={inputRef}
                  name="name"
                  placeholder="Workspace name"
                  maxLength={60}
                  disabled={pending}
                  className="h-7 w-full rounded border border-[var(--border)] bg-bg px-2 text-[13px] outline-none focus:border-accent"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-[13px] text-fg-muted transition-colors hover:bg-bg-subtle hover:text-fg"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New workspace
              </button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
