"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Unplug } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * Disconnect flow (spec §35).
 *
 * The choice about indexed data is explicit rather than assumed. Credentials
 * are always deleted either way — that part is not offered as an option,
 * because retaining them after a disconnect would be wrong.
 */
export function DisconnectSource({
  sourceId,
  sourceName,
  documentCount,
}: {
  sourceId: string;
  sourceName: string;
  documentCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [deleteData, setDeleteData] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/sources/${sourceId}?deleteIndexedData=${deleteData}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not disconnect.");
      }
      router.push("/sources");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not disconnect.");
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 items-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] px-3 text-[13px] transition-colors hover:border-danger hover:text-danger"
      >
        <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
        Disconnect
      </button>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={() => !busy && setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={`Disconnect ${sourceName}`}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[var(--border)] bg-bg-elevated p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="text-[15px] font-semibold">Disconnect {sourceName}?</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-fg-muted">
          Stored credentials for this source are deleted immediately. Choose
          what happens to the content already indexed.
        </p>

        <div className="mt-4 space-y-2">
          <Choice
            selected={deleteData}
            onSelect={() => setDeleteData(true)}
            title="Delete indexed knowledge"
            description={`Removes ${documentCount.toLocaleString()} ${
              documentCount === 1 ? "document" : "documents"
            } and their embeddings. Answers will no longer cite them.`}
          />
          <Choice
            selected={!deleteData}
            onSelect={() => setDeleteData(false)}
            title="Keep indexed snapshot"
            description="Content stays searchable, but cannot be refreshed until you reconnect."
          />
        </div>

        {error ? (
          <p className="mt-3 rounded-[var(--radius)] bg-danger-subtle px-3 py-2 text-[13px] text-danger">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            disabled={busy}
            className="h-8 rounded-[var(--radius)] border border-[var(--border)] px-3 text-[13px] transition-colors hover:bg-bg-subtle disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={disconnect}
            disabled={busy}
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius)] bg-danger px-3 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : null}
            Disconnect
          </button>
        </div>
      </div>
    </div>
  );
}

function Choice({
  selected,
  onSelect,
  title,
  description,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full gap-2.5 rounded-[var(--radius)] border p-3 text-left transition-colors",
        selected
          ? "border-accent bg-accent-subtle/40"
          : "border-[var(--border)] hover:bg-bg-subtle",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
          selected ? "border-accent" : "border-[var(--border-strong)]",
        )}
      >
        {selected ? (
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
        ) : null}
      </span>
      <span className="min-w-0">
        <span className="block text-[13.5px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[12.5px] leading-relaxed text-fg-muted">
          {description}
        </span>
      </span>
    </button>
  );
}
