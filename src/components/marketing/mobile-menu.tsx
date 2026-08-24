"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

/**
 * Public-site navigation for narrow screens.
 *
 * Without this the header links are hidden below `md` and a phone visitor can
 * only reach them via the footer, which is a poor primary path.
 */
export function MarketingMobileMenu({
  links,
  signedIn,
}: {
  links: Array<{ href: string; label: string }>;
  signedIn: boolean;
}) {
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

    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, setOpen]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        className="-mr-1.5 flex h-9 w-9 items-center justify-center rounded-[var(--radius)] text-fg-muted transition-colors hover:bg-bg-subtle hover:text-fg"
      >
        {open ? (
          <X className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Menu className="h-5 w-5" aria-hidden="true" />
        )}
      </button>

      {open ? (
        <div className="fixed inset-x-0 top-14 z-40 border-b border-[var(--border)] bg-bg shadow-lg">
          <nav className="px-4 py-3" aria-label="Mobile">
            <ul className="space-y-0.5">
              {links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="block rounded-[var(--radius)] px-3 py-2.5 text-[14px] text-fg-muted transition-colors hover:bg-bg-subtle hover:text-fg"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-3 border-t border-[var(--border)] pt-3">
              {signedIn ? (
                <Link
                  href="/dashboard"
                  className="flex h-10 items-center justify-center rounded-[var(--radius)] bg-accent text-[14px] font-medium text-accent-fg"
                >
                  Open Nexus
                </Link>
              ) : (
                <div className="space-y-2">
                  <Link
                    href="/login"
                    className="flex h-10 items-center justify-center rounded-[var(--radius)] border border-[var(--border)] text-[14px] font-medium"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    className="flex h-10 items-center justify-center rounded-[var(--radius)] bg-accent text-[14px] font-medium text-accent-fg"
                  >
                    Get started
                  </Link>
                </div>
              )}
            </div>
          </nav>
        </div>
      ) : null}
    </div>
  );
}
