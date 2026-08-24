"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { NexusMark } from "./nexus-mark";
import { cn } from "@/lib/utils/cn";

/**
 * Mobile navigation shell.
 *
 * Below `lg` the sidebar becomes a slide-over drawer behind a top bar. The
 * sidebar itself is unchanged — it is rendered inside this wrapper, so there
 * is one navigation implementation rather than two that can drift.
 */
export function MobileNav({ sidebar }: { sidebar: React.ReactNode }) {
  const pathname = usePathname();

  /*
   * The pathname the menu was opened at, rather than a boolean. Navigating
   * changes the pathname, so `open` derives to false without an effect that
   * sets state during render commit.
   */
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const open = openedAt === pathname;

  const setOpen = useCallback(
    (next: boolean | ((value: boolean) => boolean)) => {
      setOpenedAt((current) => {
        const isOpen = current === pathname;
        const wanted = typeof next === "function" ? next(isOpen) : next;
        return wanted ? pathname : null;
      });
    },
    [pathname],
  );

  useEffect(() => {
    if (!open) return;

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);

    // Prevent the page behind the drawer from scrolling with it.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, setOpen]);

  return (
    <>
      {/* Top bar, mobile only */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--border)] bg-bg px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation"
          aria-expanded={open}
          className="-ml-2 flex h-9 w-9 items-center justify-center rounded-[var(--radius)] text-fg-muted transition-colors hover:bg-bg-subtle hover:text-fg"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2">
          <NexusMark className="h-5 w-5" />
          <span className="text-[15px] font-semibold tracking-tight">Nexus</span>
        </div>
      </header>

      {/* Drawer */}
      <div
        className={cn(
          "fixed inset-0 z-50 lg:hidden",
          open ? "pointer-events-auto" : "pointer-events-none",
        )}
        aria-hidden={!open}
      >
        <div
          onClick={() => setOpen(false)}
          className={cn(
            "absolute inset-0 bg-black/40 transition-opacity duration-200",
            open ? "opacity-100" : "opacity-0",
          )}
        />

        <div
          role="dialog"
          aria-modal={open}
          aria-label="Navigation"
          className={cn(
            "absolute inset-y-0 left-0 flex w-[min(280px,85vw)] flex-col bg-bg-subtle shadow-xl",
            "transition-transform duration-200 ease-out",
            open ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close navigation"
            className="absolute right-2 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-[var(--radius)] text-fg-muted transition-colors hover:bg-bg-inset hover:text-fg"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          {sidebar}
        </div>
      </div>
    </>
  );
}
