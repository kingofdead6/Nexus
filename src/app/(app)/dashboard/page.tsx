import Link from "next/link";
import {
  ArrowRight,
  Boxes,
  CircleAlert,
  FileText,
  FolderGit2,
  HardDriveDownload,
  Layers,
  Loader2,
  MessagesSquare,
  Upload,
} from "lucide-react";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { getRecentActivity, getWorkspaceStats } from "@/lib/workspace/service";
import { getIntegrationAvailability } from "@/lib/config";
import { prisma } from "@/lib/db/client";
import { AskLauncher } from "@/components/dashboard/ask-launcher";
import { cn } from "@/lib/utils/cn";

export const metadata = { title: "Overview" };

/** Server-rendered per request: every figure below is a live query result. */
export const dynamic = "force-dynamic";

function greeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function relativeTime(value: Date): string {
  const seconds = Math.round((Date.now() - value.getTime()) / 1000);
  if (seconds < 60) return "just now";

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;

  return value.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default async function DashboardPage() {
  const { user, workspace } = await getWorkspaceContext();

  const [stats, activity, sources, integrations] = await Promise.all([
    getWorkspaceStats(workspace.id),
    getRecentActivity(workspace.id, 6),
    prisma.dataSource.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        type: true,
        status: true,
        lastSyncedAt: true,
        _count: { select: { items: true } },
      },
    }),
    Promise.resolve(getIntegrationAvailability()),
  ]);

  const firstName = user.name?.split(" ")[0];
  const isEmpty = stats.documentCount === 0 && stats.indexingCount === 0;

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-7 sm:px-8 sm:py-10">
      <header>
        <h1 className="text-balance text-[22px] font-semibold tracking-tight sm:text-[26px]">
          {greeting()}
          {firstName ? `, ${firstName}` : ""}.
        </h1>
        <p className="mt-1.5 text-[14px] text-fg-muted">
          {isEmpty
            ? "Nothing is indexed yet. Add a source to get started."
            : `${stats.documentCount.toLocaleString()} ${
                stats.documentCount === 1 ? "document" : "documents"
              } indexed in ${workspace.name}.`}
        </p>
      </header>

      {isEmpty ? (
        <EmptyOnboarding integrations={integrations} />
      ) : (
        <>
          <section className="mt-7 grid grid-cols-2 gap-3 sm:mt-8 sm:grid-cols-3">
            <StatCard
              icon={FileText}
              label="Documents"
              value={stats.documentCount}
            />
            <StatCard icon={Layers} label="Chunks" value={stats.chunkCount} />
            <StatCard
              icon={MessagesSquare}
              label="Conversations"
              value={stats.conversationCount}
            />
          </section>

          {stats.indexingCount > 0 || stats.failedCount > 0 ? (
            <section className="mt-3 flex flex-wrap gap-3">
              {stats.indexingCount > 0 ? (
                <Link
                  href="/activity"
                  className="inline-flex items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-bg-subtle px-3 py-2 text-[13px] transition-colors hover:bg-bg-inset"
                >
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin text-accent"
                    aria-hidden="true"
                  />
                  {stats.indexingCount} indexing
                </Link>
              ) : null}
              {stats.failedCount > 0 ? (
                <Link
                  href="/knowledge?status=FAILED"
                  className="inline-flex items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-danger-subtle px-3 py-2 text-[13px] text-danger transition-opacity hover:opacity-85"
                >
                  <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  {stats.failedCount} failed
                </Link>
              ) : null}
            </section>
          ) : null}

          <section className="mt-8">
            <AskLauncher />
          </section>

          <div className="mt-8 grid gap-7 md:mt-9 md:grid-cols-2">
            <ConnectedSources sources={sources} integrations={integrations} />
            <RecentActivity activity={activity} />
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-4 py-3.5">
      <div className="flex items-center gap-2 text-fg-subtle">
        <Icon className="h-3.5 w-3.5" />
        <span className="text-[12px] font-medium uppercase tracking-wider">
          {label}
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">
        {value.toLocaleString()}
      </p>
    </div>
  );
}

const SOURCE_META: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; label: string }
> = {
  UPLOAD: { icon: Upload, label: "Uploads" },
  GITHUB: { icon: FolderGit2, label: "GitHub" },
  GOOGLE_DRIVE: { icon: HardDriveDownload, label: "Google Drive" },
  URL: { icon: Boxes, label: "URL" },
};

function ConnectedSources({
  sources,
  integrations,
}: {
  sources: Array<{
    id: string;
    name: string;
    type: string;
    status: string;
    lastSyncedAt: Date | null;
    _count: { items: number };
  }>;
  integrations: { github: boolean; googleDrive: boolean };
}) {
  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-medium uppercase tracking-wider text-fg-subtle">
          Sources
        </h2>
        <Link
          href="/sources"
          className="text-[12.5px] text-fg-muted transition-colors hover:text-fg"
        >
          Manage
        </Link>
      </div>

      <div className="mt-3 space-y-1.5">
        {sources.length === 0 ? (
          <p className="rounded-[var(--radius)] border border-dashed border-[var(--border)] px-3 py-4 text-center text-[13px] text-fg-muted">
            No sources connected yet.
          </p>
        ) : (
          sources.map((source) => {
            const meta = SOURCE_META[source.type] ?? SOURCE_META.URL;
            const Icon = meta.icon;
            return (
              <Link
                key={source.id}
                href={`/sources/${source.id}`}
                className="flex items-center gap-2.5 rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-3 py-2.5 transition-colors hover:bg-bg-subtle"
              >
                <Icon className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium">{source.name}</p>
                  <p className="text-[12px] text-fg-subtle">
                    {source._count.items.toLocaleString()} items
                    {source.lastSyncedAt
                      ? ` · synced ${relativeTime(source.lastSyncedAt)}`
                      : " · never synced"}
                  </p>
                </div>
                <StatusDot status={source.status} />
              </Link>
            );
          })
        )}

        {/* Unconfigured integrations are shown as unavailable, not hidden or
            faked as connectable (spec §47). */}
        {!integrations.github ? (
          <UnavailableSource
            icon={FolderGit2}
            label="GitHub"
            reason="Not configured on this instance"
          />
        ) : null}
        {!integrations.googleDrive ? (
          <UnavailableSource
            icon={HardDriveDownload}
            label="Google Drive"
            reason="Not configured on this instance"
          />
        ) : null}
      </div>
    </section>
  );
}

function UnavailableSource({
  icon: Icon,
  label,
  reason,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  reason: string;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-[var(--radius)] border border-dashed border-[var(--border)] px-3 py-2.5 opacity-70">
      <Icon className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] text-fg-muted">{label}</p>
        <p className="text-[12px] text-fg-subtle">{reason}</p>
      </div>
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  const tone =
    status === "HEALTHY"
      ? "bg-success"
      : status === "SYNCING"
        ? "bg-accent animate-pulse-subtle"
        : status === "ERROR"
          ? "bg-danger"
          : "bg-[var(--border-strong)]";

  return (
    <span
      className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tone)}
      title={status.toLowerCase()}
      aria-label={status.toLowerCase()}
    />
  );
}

function RecentActivity({
  activity,
}: {
  activity: Array<{
    id: string;
    kind: "document" | "job";
    title: string;
    status: string;
    detail?: string;
    at: Date;
  }>;
}) {
  return (
    <section>
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-medium uppercase tracking-wider text-fg-subtle">
          Recent activity
        </h2>
        <Link
          href="/activity"
          className="text-[12.5px] text-fg-muted transition-colors hover:text-fg"
        >
          All
        </Link>
      </div>

      <div className="mt-3 space-y-1.5">
        {activity.length === 0 ? (
          <p className="rounded-[var(--radius)] border border-dashed border-[var(--border)] px-3 py-4 text-center text-[13px] text-fg-muted">
            Nothing has happened yet.
          </p>
        ) : (
          activity.map((item) => (
            <div
              key={`${item.kind}-${item.id}`}
              className="flex items-center gap-2.5 px-1 py-1.5"
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  item.status === "FAILED"
                    ? "bg-danger"
                    : item.status === "RUNNING"
                      ? "bg-accent"
                      : item.status === "SKIPPED"
                        ? "bg-warning"
                        : "bg-success",
                )}
                aria-hidden="true"
              />
              <p className="min-w-0 flex-1 truncate text-[13px]">{item.title}</p>
              <span className="shrink-0 text-[12px] tabular-nums text-fg-subtle">
                {relativeTime(item.at)}
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Empty state: the most important screen in the product, because it is the
// first one every user sees.
// ---------------------------------------------------------------------------

function EmptyOnboarding({
  integrations,
}: {
  integrations: { github: boolean; googleDrive: boolean; ai: boolean };
}) {
  return (
    <div className="mt-8">
      {!integrations.ai ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-[var(--radius)] border border-[var(--border)] bg-danger-subtle px-4 py-3">
          <CircleAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-danger"
            aria-hidden="true"
          />
          <div>
            <p className="text-[13.5px] font-medium text-danger">
              No AI provider configured
            </p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-fg-muted">
              Uploading will work, but questions cannot be answered until
              HF_TOKEN is set in the server environment.
            </p>
          </div>
        </div>
      ) : null}

      <div className="rounded-xl border border-[var(--border)] bg-bg-elevated p-6">
        <h2 className="text-[15px] font-medium">Add your first source</h2>
        <p className="mt-1.5 max-w-lg text-[13.5px] leading-relaxed text-fg-muted">
          Nexus answers questions from content you connect. Upload a document to
          see the whole pipeline run — extraction, chunking, embedding, then a
          cited answer.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <Link
            href="/sources?add=upload"
            className="group rounded-[var(--radius)] border border-[var(--border)] p-4 transition-colors hover:border-accent hover:bg-bg-subtle"
          >
            <Upload className="h-4 w-4 text-accent" aria-hidden="true" />
            <p className="mt-2.5 text-[13.5px] font-medium">Upload files</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
              PDF, DOCX, Markdown, code
            </p>
            <span className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent">
              Start here
              <ArrowRight
                className="h-3 w-3 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </span>
          </Link>

          <IntegrationTile
            icon={FolderGit2}
            label="GitHub"
            description="Index selected repositories"
            available={integrations.github}
            href="/sources?add=github"
          />
          <IntegrationTile
            icon={HardDriveDownload}
            label="Google Drive"
            description="Index selected folders"
            available={integrations.googleDrive}
            href="/sources?add=google-drive"
          />
        </div>
      </div>
    </div>
  );
}

function IntegrationTile({
  icon: Icon,
  label,
  description,
  available,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  description: string;
  available: boolean;
  href: string;
}) {
  // An unconfigured integration renders as plainly unavailable rather than a
  // button that fails when clicked (spec §47).
  if (!available) {
    return (
      <div className="rounded-[var(--radius)] border border-dashed border-[var(--border)] p-4 opacity-65">
        <Icon className="h-4 w-4 text-fg-subtle" aria-hidden="true" />
        <p className="mt-2.5 text-[13.5px] font-medium text-fg-muted">{label}</p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-fg-subtle">
          {description}
        </p>
        <span className="mt-2.5 inline-block text-[12px] text-fg-subtle">
          Needs server setup
        </span>
      </div>
    );
  }

  return (
    <Link
      href={href}
      className="group rounded-[var(--radius)] border border-[var(--border)] p-4 transition-colors hover:border-accent hover:bg-bg-subtle"
    >
      <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
      <p className="mt-2.5 text-[13.5px] font-medium">{label}</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
        {description}
      </p>
      <span className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent">
        Connect
        <ArrowRight
          className="h-3 w-3 transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </span>
    </Link>
  );
}
