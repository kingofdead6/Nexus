"use client";

import { LogOut } from "lucide-react";
import { signOutAction } from "@/lib/auth/actions";

export function AccountSettings({
  name,
  email,
}: {
  name: string | null;
  email: string;
}) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated p-4">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-[14px] font-medium text-accent">
          {(name ?? email).charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">{name ?? "Account"}</p>
          <p className="truncate text-[12.5px] text-fg-subtle">{email}</p>
        </div>
        <form action={signOutAction}>
          <button
            type="submit"
            className="flex h-8 items-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] px-3 text-[13px] transition-colors hover:bg-bg-subtle"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
