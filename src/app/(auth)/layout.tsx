import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { NexusMark } from "@/components/layout/nexus-mark";

/**
 * Auth screens.
 *
 * A visitor who arrives here and decides not to sign in needs a way back to
 * the public site — otherwise the only exit is the browser's back button.
 */
export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Signed-in visitors have no business on the auth screens.
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-5 py-4 sm:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-[var(--radius)] transition-opacity hover:opacity-80"
        >
          <NexusMark className="h-6 w-6" />
          <span className="text-[15px] font-semibold tracking-tight">Nexus</span>
        </Link>

        <Link
          href="/"
          className="flex items-center gap-1.5 rounded-[var(--radius)] px-2.5 py-1.5 text-[13px] text-fg-muted transition-colors hover:bg-bg-subtle hover:text-fg"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to site
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 py-8">
        <div className="w-full max-w-[350px]">{children}</div>
      </main>

      <footer className="px-5 py-6 sm:px-8">
        <nav
          aria-label="Site"
          className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2"
        >
          {[
            { href: "/features", label: "Features" },
            { href: "/security", label: "Security" },
            { href: "/docs", label: "Docs" },
            { href: "/privacy", label: "Privacy" },
            { href: "/terms", label: "Terms" },
          ].map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-[12.5px] text-fg-subtle transition-colors hover:text-fg"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}
