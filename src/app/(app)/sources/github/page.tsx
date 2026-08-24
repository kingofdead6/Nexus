import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { getIntegrationAvailability } from "@/lib/config";
import { prisma } from "@/lib/db/client";
import { PageShell } from "@/components/layout/page-header";
import { RepositoryPicker } from "@/components/sources/repository-picker";

export const metadata = { title: "GitHub" };
export const dynamic = "force-dynamic";

export default async function GitHubSourcePage() {
  const user = await requireUser();
  const { workspace } = await getWorkspaceContext();

  const connected = await prisma.connectedAccount.findFirst({
    where: { userId: user.id, provider: "GITHUB" },
    select: { id: true, metadata: true },
  });

  const available = getIntegrationAvailability().github;
  const login = (connected?.metadata as { login?: string } | null)?.login;

  return (
    <PageShell
      title="GitHub"
      description={
        connected
          ? `Connected as ${login ?? "your account"}. Choose which repositories to index.`
          : "Index repositories you select. Read-only — Nexus never writes to your code."
      }
    >
      <Link
        href="/sources"
        className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-fg-muted transition-colors hover:text-fg"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        All sources
      </Link>

      {!available ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] px-6 py-12 text-center">
          <h2 className="text-[14.5px] font-medium">GitHub is not configured</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-fg-muted">
            This Nexus instance has no GitHub App credentials. Set
            GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET in the server
            environment, then restart.
          </p>
        </div>
      ) : !connected ? (
        <div className="rounded-xl border border-[var(--border)] bg-bg-elevated px-6 py-10 text-center">
          <h2 className="text-[14.5px] font-medium">Connect your GitHub account</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-fg-muted">
            Nexus requests read access only. You choose which repositories to
            index after connecting — nothing is indexed automatically.
          </p>
          <a
            href="/api/github/connect"
            className="mt-4 inline-flex h-9 items-center rounded-[var(--radius)] bg-accent px-4 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90"
          >
            Connect GitHub
          </a>
        </div>
      ) : (
        <RepositoryPicker workspaceId={workspace.id} />
      )}
    </PageShell>
  );
}
