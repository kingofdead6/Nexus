import Link from "next/link";
import { NexusMark } from "@/components/layout/nexus-mark";
import { MarketingMobileMenu } from "./mobile-menu";
import { cn } from "@/lib/utils/cn";

/**
 * Public site chrome.
 *
 * Kept deliberately quiet (spec §27): a hairline border, real type hierarchy,
 * no gradient washes or oversized hero furniture.
 */

const NAV_LINKS = [
  { href: "/features", label: "Features" },
  { href: "/security", label: "Security" },
  { href: "/docs", label: "Docs" },
  { href: "/about", label: "About" },
];

export function MarketingHeader({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4 sm:gap-6 sm:px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <NexusMark className="h-[22px] w-[22px]" />
          <span className="text-[15px] font-semibold tracking-tight">Nexus</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-[var(--radius)] px-2.5 py-1.5 text-[13px] text-fg-muted transition-colors hover:bg-bg-subtle hover:text-fg"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <div className="hidden items-center gap-2 md:flex">
          {signedIn ? (
            <Link
              href="/dashboard"
              className="inline-flex h-8 items-center rounded-[var(--radius)] bg-accent px-3.5 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90"
            >
              Open Nexus
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-[var(--radius)] px-2.5 py-1.5 text-[13px] text-fg-muted transition-colors hover:text-fg"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="inline-flex h-8 items-center rounded-[var(--radius)] bg-accent px-3.5 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90"
              >
                Get started
              </Link>
            </>
          )}
          </div>

          <MarketingMobileMenu links={NAV_LINKS} signedIn={signedIn} />
        </div>
      </div>
    </header>
  );
}

const FOOTER_SECTIONS = [
  {
    title: "Product",
    links: [
      { href: "/features", label: "Features" },
      { href: "/security", label: "Security" },
      { href: "/docs", label: "Documentation" },
    ],
  },
  {
    title: "Project",
    links: [
      { href: "/about", label: "About" },
      { href: "/docs/setup", label: "Self-hosting" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
    ],
  },
];

export function MarketingFooter() {
  return (
    <footer className="mt-auto border-t border-[var(--border)]">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-5 sm:py-12">
        <div className="flex flex-col gap-10 sm:flex-row sm:justify-between">
          <div className="max-w-[260px]">
            <div className="flex items-center gap-2.5">
              <NexusMark className="h-5 w-5" />
              <span className="text-sm font-semibold tracking-tight">Nexus</span>
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-fg-muted">
              An AI knowledge OS. Self-hosted, so your documents and code stay
              on infrastructure you control.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3 sm:gap-x-12">
            {FOOTER_SECTIONS.map((section) => (
              <div key={section.title}>
                <h3 className="text-[12px] font-medium uppercase tracking-wider text-fg-subtle">
                  {section.title}
                </h3>
                <ul className="mt-3 space-y-2">
                  {section.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="text-[13px] text-fg-muted transition-colors hover:text-fg"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 border-t border-[var(--border)] pt-6">
          <p className="text-[12px] text-fg-subtle">
            Nexus is open source software. Run it yourself; nothing is sent
            anywhere you have not configured.
          </p>
        </div>
      </div>
    </footer>
  );
}

// ---------------------------------------------------------------------------
// Section building blocks
// ---------------------------------------------------------------------------

export function PageHeader({
  eyebrow,
  title,
  description,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto max-w-2xl", className)}>
      {eyebrow ? (
        <p className="text-[13px] font-medium text-accent">{eyebrow}</p>
      ) : null}
      <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
        {title}
      </h1>
      {description ? (
        <p className="mt-4 text-pretty text-[15px] leading-relaxed text-fg-muted">
          {description}
        </p>
      ) : null}
    </div>
  );
}

export function Section({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("mx-auto max-w-5xl px-4 py-12 sm:px-5 sm:py-20", className)}>
      {children}
    </section>
  );
}
