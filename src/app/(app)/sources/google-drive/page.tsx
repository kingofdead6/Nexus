import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { getIntegrationAvailability } from "@/lib/config";
import { prisma } from "@/lib/db/client";
import { PageShell } from "@/components/layout/page-header";
import { DrivePicker } from "@/components/sources/drive-picker";

export const metadata = { title: "Google Drive" };
export const dynamic = "force-dynamic";

export default async function GoogleDriveSourcePage() {
  const user = await requireUser();
  const { workspace } = await getWorkspaceContext();

  const connected = await prisma.connectedAccount.findFirst({
    where: { userId: user.id, provider: "GOOGLE_DRIVE" },
    select: { id: true, metadata: true },
  });

  const available = getIntegrationAvailability().googleDrive;
  const email = (connected?.metadata as { email?: string } | null)?.email;

  return (
    <PageShell
      title="Google Drive"
      description={
        connected
          ? `Connected as ${email ?? "your account"}. Choose which folders to index.`
          : "Index folders you select. Read-only access to your Drive."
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
          <h2 className="text-[14.5px] font-medium">
            Google Drive is not configured
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-fg-muted">
            This Nexus instance has no Google OAuth credentials. Set
            GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the server environment,
            then restart.
          </p>
        </div>
      ) : !connected ? (
        <div className="rounded-xl border border-[var(--border)] bg-bg-elevated px-6 py-10 text-center">
          <h2 className="text-[14.5px] font-medium">Connect Google Drive</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[13px] leading-relaxed text-fg-muted">
            Nexus requests read-only Drive access. You choose which folders to
            index after connecting.
          </p>
          <a
            href="/api/google/connect"
            className="mt-4 inline-flex h-9 items-center rounded-[var(--radius)] bg-accent px-4 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90"
          >
            Connect Google Drive
          </a>
        </div>
      ) : (
        <DrivePicker workspaceId={workspace.id} />
      )}
    </PageShell>
  );
}
