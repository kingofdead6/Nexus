"use client";

import { useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils/cn";

type Theme = "light" | "dark" | "system";

/**
 * Theme switcher (spec §27).
 *
 * Writes the choice to localStorage, which the inline script in the root
 * layout reads before first paint to avoid a flash.
 */
export function ThemeToggle() {
  /*
   * Lazy initialiser rather than an effect: reading localStorage in an effect
   * meant a setState during mount, which cascades renders. The guard covers
   * the server render, where localStorage does not exist.
   */
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window === "undefined") return "system";
    const stored = window.localStorage.getItem("nexus-theme");
    return stored === "dark" || stored === "light" ? stored : "system";
  });

  function apply(next: Theme) {
    setTheme(next);

    const dark =
      next === "dark" ||
      (next === "system" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);

    document.documentElement.classList.toggle("dark", dark);

    if (next === "system") localStorage.removeItem("nexus-theme");
    else localStorage.setItem("nexus-theme", next);
  }

  const OPTIONS: Array<{ value: Theme; label: string; icon: typeof Sun }> = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];

  return (
    <div className="inline-flex items-center gap-0.5 rounded-[var(--radius)] border border-[var(--border)] bg-bg-subtle p-0.5">
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        const active = theme === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => apply(option.value)}
            aria-pressed={active}
            className={cn(
              "flex h-7 items-center gap-1.5 rounded px-2.5 text-[12.5px] transition-colors",
              active
                ? "bg-bg-elevated font-medium text-fg shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                : "text-fg-muted hover:text-fg",
            )}
          >
            <Icon className={cn("h-3.5 w-3.5", active && "text-accent")} aria-hidden="true" />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
