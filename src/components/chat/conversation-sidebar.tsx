"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/** Conversation history (spec §16). */

export function ConversationSidebar({
  conversations,
  activeId,
}: {
  conversations: Array<{ id: string; title: string; updatedAt: Date }>;
  activeId?: string;
}) {
  const [items, setItems] = useState(conversations);
  const [deleting, setDeleting] = useState<string | null>(null);
  const router = useRouter();

  async function remove(id: string) {
    setDeleting(id);
    try {
      const response = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Delete failed");

      setItems((prev) => prev.filter((c) => c.id !== id));
      // Leaving the user on a deleted conversation would show a dead page.
      if (id === activeId) router.push("/ask");
      else router.refresh();
    } catch {
      setDeleting(null);
    }
  }

  return (
    <aside className="hidden w-[212px] shrink-0 flex-col border-r border-[var(--border)] lg:flex">
      <div className="p-2.5">
        <Link
          href="/ask"
          className="flex h-8 items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] px-2.5 text-[13px] font-medium transition-colors hover:bg-bg-subtle"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New conversation
        </Link>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-2.5">
        {items.length === 0 ? (
          <p className="px-2 py-3 text-[12.5px] leading-relaxed text-fg-subtle">
            No conversations yet.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {items.map((conversation) => (
              <li key={conversation.id} className="group relative">
                <Link
                  href={`/ask/${conversation.id}`}
                  className={cn(
                    "block truncate rounded-[var(--radius)] py-1.5 pl-2.5 pr-7 text-[13px] transition-colors",
                    conversation.id === activeId
                      ? "bg-bg-subtle font-medium text-fg"
                      : "text-fg-muted hover:bg-bg-subtle hover:text-fg",
                    deleting === conversation.id && "opacity-50",
                  )}
                >
                  {conversation.title}
                </Link>
                <button
                  type="button"
                  onClick={() => void remove(conversation.id)}
                  disabled={deleting === conversation.id}
                  aria-label={`Delete ${conversation.title}`}
                  className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-fg-subtle opacity-0 transition-opacity hover:bg-bg-inset hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
