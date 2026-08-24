import Link from "next/link";
import {
  CircleAlert,
  FileText,
  FolderGit2,
  HardDriveDownload,
  Link2,
} from "lucide-react";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { getIntegrationAvailability } from "@/lib/config";
import { listSources } from "@/lib/sources/service";
import { PageShell } from "@/components/layout/page-header";
import { UploadZone } from "@/components/sources/upload-zone";
import { cn } from "@/lib/utils/cn";

export const metadata = { title: "Sources" };
export const dynamic = "force-dynamic";

const SOURCE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  UPLOAD: FileText,
  GITHUB: FolderGit2,
  GOOGLE_DRIVE: HardDriveDownload,
  URL: Link2,
};

function relativeTime(value: Date): string {
  const seconds = Math.round((Date.now() - value.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default async function SourcesPage() {
  const { workspace } = await getWorkspaceContext();
  const [sources, integrations] = await Promise.all([
    listSources(workspace.id),
    Promise.resolve(getIntegrationAvailability()),
  ]);

  return (
    <PageShell
      title="Sources"
      description="Connect the places your knowledge lives. Nothing is indexed unless you choose it."
    >
      <section>
        <h2 className="mb-3 text-[13px] font-medium uppercase tracking-wider text-fg-subtle">
          Upload files
        </h2>
        <UploadZone workspaceId={workspace.id} />
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-[13px] font-medium uppercase tracking-wider text-fg-subtle">
          Connected
        </h2>

        {sources.length === 0 ? (
          <p className="rounded-[var(--radius)] border border-dashed border-[var(--border)] px-4 py-6 text-center text-[13px] text-fg-muted">
            No sources yet. Upload a file above to create one.
          </p>
        ) : (
          <ul className="space-y-2">
            {sources.map((source) => {
              const Icon = SOURCE_ICONS[source.type] ?? Link2;
              return (
                <li key={source.id}>
                  <Link
                    href={`/sources/${source.id}`}
                    className="flex items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-4 py-3 transition-colors hover:bg-bg-subtle"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium">{source.name}</p>
                      <p className="mt-0.5 text-[12.5px] text-fg-subtle">
                        {source._count.items.toLocaleString()} items
                        {source.lastSyncedAt
                          ? ` · synced ${relativeTime(source.lastSyncedAt)}`
                          : " · never synced"}
                      </p>
                    </div>
                    <StatusBadge status={source.status} message={source.statusMessage} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-[13px] font-medium uppercase tracking-wider text-fg-subtle">
          Available integrations
        </h2>

        <div className="grid gap-3 sm:grid-cols-2">
          <IntegrationCard
            icon={FolderGit2}
            name="GitHub"
            description="Index repositories you select. Read-only — Nexus never writes to your code."
            available={integrations.github}
            connectHref="/api/github/connect"
            envVars="GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET"
          />
          <IntegrationCard
            icon={HardDriveDownload}
            name="Google Drive"
            description="Index folders you select. Google-native docs are exported to text."
            available={integrations.googleDrive}
            connectHref="/api/google/connect"
            envVars="GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET"
          />
        </div>
      </section>
    </PageShell>
  );
}

function StatusBadge({
  status,
  message,
}: {
  status: string;
  message: string | null;
}) {
  const tone =
    status === "HEALTHY"
      ? "text-success"
      : status === "SYNCING"
        ? "text-accent"
        : status === "ERROR"
          ? "text-danger"
          : "text-fg-subtle";

  return (
    <span
      className={cn("shrink-0 text-[12px] capitalize", tone)}
      title={message ?? undefined}
    >
      {status.toLowerCase()}
    </span>
  );
}

/**
 * An integration that lacks credentials renders as explicitly unavailable,
 * with the exact variables an operator must set — not a button that fails
 * (spec §47, §37).
 */
function IntegrationCard({
  icon: Icon,
  name,
  description,
  available,
  connectHref,
  envVars,
}: {
  icon: React.ComponentType<{ className?: string }>;
  name: string;
  description: string;
  available: boolean;
  connectHref: string;
  envVars: string;
}) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius)] border p-4",
        available
          ? "border-[var(--border)] bg-bg-elevated"
          : "border-dashed border-[var(--border)]",
      )}
    >
      <div className="flex items-center gap-2">
        <Icon
          className={cn("h-4 w-4", available ? "text-accent" : "text-fg-subtle")}
          aria-hidden="true"
        />
        <h3 className="text-[14px] font-medium">{name}</h3>
      </div>

      <p className="mt-2 text-[12.5px] leading-relaxed text-fg-muted">
        {description}
      </p>

      {available ? (
        <a
          href={connectHref}
          className="mt-3.5 inline-flex h-8 items-center rounded-[var(--radius)] bg-accent px-3 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90"
        >
          Connect {name}
        </a>
      ) : (
        <div className="mt-3.5 flex items-start gap-2 rounded bg-bg-subtle px-2.5 py-2">
          <CircleAlert
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fg-subtle"
            aria-hidden="true"
          />
          <p className="text-[12px] leading-relaxed text-fg-muted">
            Not configured. Set {envVars} in the server environment, then
            restart.
          </p>
        </div>
      )}
    </div>
  );
}
