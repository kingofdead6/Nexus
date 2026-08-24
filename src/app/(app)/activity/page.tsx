import { CircleAlert, CircleCheck, Loader2, XCircle } from "lucide-react";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { prisma } from "@/lib/db/client";
import { PageShell } from "@/components/layout/page-header";
import { Progress } from "@/components/ui";
import { ActivityRefresher } from "@/components/activity/refresher";
import { cn } from "@/lib/utils/cn";

export const metadata = { title: "Activity" };
export const dynamic = "force-dynamic";

const JOB_LABELS: Record<string, string> = {
  SYNC: "Source sync",
  INGESTION: "Ingestion",
  EMBEDDING: "Embedding",
  ENTITY_EXTRACTION: "Concept extraction",
};

function formatTime(value: Date): string {
  return value.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function duration(start: Date | null, end: Date | null): string | null {
  if (!start) return null;
  const ms = (end ?? new Date()).getTime() - start.getTime();
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms / 60_000)}m`;
}

export default async function ActivityPage() {
  const { workspace } = await getWorkspaceContext();

  const jobs = await prisma.job.findMany({
    where: { workspaceId: workspace.id },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: {
      id: true,
      type: true,
      status: true,
      currentStage: true,
      totalUnits: true,
      completedUnits: true,
      error: true,
      createdAt: true,
      startedAt: true,
      finishedAt: true,
      dataSource: { select: { name: true } },
    },
  });

  const active = jobs.some((job) => ["QUEUED", "RUNNING"].includes(job.status));

  return (
    <PageShell
      title="Activity"
      description="Ingestion and sync jobs, with real progress from the pipeline."
    >
      {/* Polls only while something is running, so an idle page is quiet. */}
      <ActivityRefresher active={active} />

      {jobs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] px-6 py-14 text-center">
          <h2 className="text-[14.5px] font-medium">No activity yet</h2>
          <p className="mt-1.5 text-[13px] text-fg-muted">
            Jobs appear here when you upload files or sync a source.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius)] border border-[var(--border)]">
          {jobs.map((job) => {
            const percent =
              job.totalUnits && job.totalUnits > 0
                ? Math.round((job.completedUnits / job.totalUnits) * 100)
                : null;
            const running = ["QUEUED", "RUNNING"].includes(job.status);
            const elapsed = duration(job.startedAt, job.finishedAt);

            return (
              <li key={job.id} className="bg-bg-elevated px-4 py-3.5">
                <div className="flex items-center gap-2.5">
                  <JobIcon status={job.status} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium">
                      {job.dataSource?.name
                        ? `${JOB_LABELS[job.type] ?? job.type} — ${job.dataSource.name}`
                        : (JOB_LABELS[job.type] ?? job.type)}
                    </p>
                    <p className="mt-0.5 text-[12px] text-fg-subtle">
                      {job.currentStage ?? job.status.toLowerCase()}
                      {job.totalUnits
                        ? ` · ${job.completedUnits}/${job.totalUnits}`
                        : ""}
                      {elapsed ? ` · ${elapsed}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11.5px] tabular-nums text-fg-subtle">
                    {formatTime(job.createdAt)}
                  </span>
                </div>

                {running && percent !== null ? (
                  <Progress value={percent} className="mt-2.5" />
                ) : null}

                {job.error ? (
                  <p className="mt-2 rounded bg-danger-subtle px-2.5 py-1.5 text-[12.5px] leading-relaxed text-danger">
                    {job.error}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </PageShell>
  );
}

function JobIcon({ status }: { status: string }) {
  const className = "h-4 w-4 shrink-0";

  if (status === "COMPLETED") {
    return <CircleCheck className={cn(className, "text-success")} aria-hidden="true" />;
  }
  if (status === "FAILED") {
    return <CircleAlert className={cn(className, "text-danger")} aria-hidden="true" />;
  }
  if (status === "CANCELLED") {
    return <XCircle className={cn(className, "text-fg-subtle")} aria-hidden="true" />;
  }
  return <Loader2 className={cn(className, "animate-spin text-accent")} aria-hidden="true" />;
}
