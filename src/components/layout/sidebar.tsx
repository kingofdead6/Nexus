"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Boxes,
  LayoutGrid,
  Library,
  MessagesSquare,
  Settings,
  Share2,
} from "lucide-react";
import { NexusMark } from "./nexus-mark";
import { WorkspaceSwitcher, type WorkspaceSummary } from "./workspace-switcher";
import { cn } from "@/lib/utils/cn";

/**
 * Primary navigation (spec §28).
 *
 * Active state is derived from the pathname rather than tracked in state, so
 * it stays correct through back/forward navigation and deep links.
 */

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutGrid },
  { href: "/ask", label: "Ask", icon: MessagesSquare },
  { href: "/knowledge", label: "Knowledge", icon: Library },
  { href: "/sources", label: "Sources", icon: Boxes },
  { href: "/graph", label: "Graph", icon: Share2 },
  { href: "/activity", label: "Activity", icon: Activity },
];

export function Sidebar({
  workspaces,
  currentWorkspaceId,
  userName,
  userEmail,
}: {
  workspaces: WorkspaceSummary[];
  currentWorkspaceId: string;
  userName: string | null;
  userEmail: string;
}) {
  const pathname = usePathname();

  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-r border-[var(--border)] bg-bg-subtle lg:w-[228px]">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <NexusMark className="h-[21px] w-[21px]" />
          <span className="text-[14.5px] font-semibold tracking-tight">Nexus</span>
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 pb-2">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            // Compare on segment boundaries so /knowledge does not light up
            // for a hypothetical /knowledge-base route.
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-8 items-center gap-2.5 rounded-[var(--radius)] px-2.5",
                    "text-[13.5px] transition-colors",
                    active
                      ? "bg-bg-elevated font-medium text-fg shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                      : "text-fg-muted hover:bg-bg-inset hover:text-fg",
                  )}
                >
                  <Icon
                    className={cn("h-4 w-4", active ? "text-accent" : "")}
                    aria-hidden="true"
                  />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="my-3 border-t border-[var(--border)]" />

        <WorkspaceSwitcher
          workspaces={workspaces}
          currentWorkspaceId={currentWorkspaceId}
        />
      </nav>

      <div className="border-t border-[var(--border)] p-2.5">
        <Link
          href="/settings"
          className={cn(
            "flex h-8 items-center gap-2.5 rounded-[var(--radius)] px-2.5",
            "text-[13.5px] transition-colors",
            pathname.startsWith("/settings")
              ? "bg-bg-elevated font-medium text-fg"
              : "text-fg-muted hover:bg-bg-inset hover:text-fg",
          )}
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
          Settings
        </Link>

        <div className="mt-2 flex items-center gap-2.5 px-2.5 py-1.5">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-subtle text-[11px] font-medium text-accent">
            {(userName ?? userEmail).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-medium leading-tight">
              {userName ?? "Account"}
            </p>
            <p className="truncate text-[11.5px] leading-tight text-fg-subtle">
              {userEmail}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
