"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import type { WorkspaceStats } from "@/lib/workspace/service";
import {
  renameWorkspaceAction,
  deleteWorkspaceAction,
} from "@/lib/workspace/actions";

/**
 * Workspace settings. Destructive actions require typing the workspace name,
 * because deleting a workspace destroys every document, embedding, and
 * conversation in it and cannot be undone.
 */
export function WorkspaceSettings({
  workspaceId,
  name,
  slug,
  role,
  stats,
}: {
  workspaceId: string;
  name: string;
  slug: string;
  role: string;
  stats: WorkspaceStats;
}) {
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const isOwner = role === "OWNER";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (value.trim() === name || value.trim().length === 0) return;

    setSaving(true);
    setError(null);
    try {
      await renameWorkspaceAction(workspaceId, value.trim());
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await deleteWorkspaceAction(workspaceId);
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete.");
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated p-4">
        <form onSubmit={save} className="flex items-end gap-2">
          <div className="flex-1">
            <label
              htmlFor="workspace-name"
              className="block text-[13px] font-medium"
            >
              Name
            </label>
            <input
              id="workspace-name"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              maxLength={60}
              className="mt-1.5 h-9 w-full rounded-[var(--radius)] border border-[var(--border)] bg-bg px-3 text-[13.5px] outline-none focus:border-accent"
            />
          </div>
          <button
            type="submit"
            disabled={saving || value.trim() === name || value.trim().length === 0}
            className="flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-accent px-3.5 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : saved ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : null}
            {saved ? "Saved" : "Save"}
          </button>
        </form>

        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-[var(--border)] pt-3.5 text-[12.5px] sm:grid-cols-4">
          <Stat label="Documents" value={stats.documentCount} />
          <Stat label="Chunks" value={stats.chunkCount} />
          <Stat label="Sources" value={stats.sourceCount} />
          <Stat label="Conversations" value={stats.conversationCount} />
        </dl>

        <p className="mt-3 font-mono text-[11.5px] text-fg-subtle">{slug}</p>
      </div>

      {error ? (
        <p className="rounded-[var(--radius)] bg-danger-subtle px-3 py-2 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      {isOwner ? (
        <div className="rounded-[var(--radius)] border border-[var(--border)] p-4">
          <h3 className="text-[13.5px] font-medium text-danger">
            Delete this workspace
          </h3>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-muted">
            Permanently removes {stats.documentCount.toLocaleString()} documents,
            their embeddings, and {stats.conversationCount.toLocaleString()}{" "}
            conversations. This cannot be undone.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <input
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              placeholder={`Type "${name}" to confirm`}
              aria-label="Confirm workspace name"
              className="h-8 flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-bg px-2.5 text-[13px] outline-none focus:border-danger"
            />
            <button
              type="button"
              onClick={remove}
              disabled={confirmText !== name || deleting}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius)] bg-danger px-3 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-30"
            >
              {deleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              Delete
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-fg-subtle">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">
        {value.toLocaleString()}
      </dd>
    </div>
  );
}
