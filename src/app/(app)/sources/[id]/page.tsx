import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { prisma } from "@/lib/db/client";
import { getSourceStats } from "@/lib/sources/service";
import { PageShell } from "@/components/layout/page-header";
import { DisconnectSource } from "@/components/sources/disconnect-source";
import { cn } from "@/lib/utils/cn";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const source = await prisma.dataSource.findUnique({
    where: { id },
    select: { name: true },
  });
  return { title: source?.name ?? "Source" };
}

export default async function SourceDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const { workspace } = await getWorkspaceContext();

  const source = await prisma.dataSource.findFirst({
    // Scoped to the workspace so an id from elsewhere 404s.
    where: { id, workspaceId: workspace.id },
    select: {
      id: true,
      name: true,
      type: true,
      status: true,
      statusMessage: true,
      lastSyncedAt: true,
      createdAt: true,
    },
  });

  if (!source) notFound();

  const [stats, items] = await Promise.all([
    getSourceStats(source.id),
    prisma.dataSourceItem.findMany({
      where: { dataSourceId: source.id },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true,
        title: true,
        path: true,
        sizeBytes: true,
        skippedReason: true,
        lastSyncedAt: true,
        document: { select: { id: true, status: true } },
      },
    }),
  ]);

  return (
    <PageShell
      title={source.name}
      description={`${stats.items.toLocaleString()} items · ${stats.chunks.toLocaleString()} chunks indexed`}
      actions={
        <DisconnectSource
          sourceId={source.id}
          sourceName={source.name}
          documentCount={stats.indexed}
        />
      }
    >
      <Link
        href="/sources"
        className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-fg-muted transition-colors hover:text-fg"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        All sources
      </Link>

      {/* Freshness (spec §34) */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Indexed" value={stats.indexed} />
        <Stat label="Chunks" value={stats.chunks} />
        <Stat label="Skipped" value={stats.skipped} tone={stats.skipped > 0 ? "warning" : undefined} />
        <Stat label="Failed" value={stats.failed} tone={stats.failed > 0 ? "danger" : undefined} />
      </dl>

      <div className="mt-3 rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-4 py-3 text-[13px]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
          <span className="text-fg-muted">
            Status:{" "}
            <span
              className={cn(
                "capitalize",
                source.status === "HEALTHY"
                  ? "text-success"
                  : source.status === "ERROR"
                    ? "text-danger"
                    : "text-fg",
              )}
            >
              {source.status.toLowerCase()}
            </span>
          </span>
          <span className="text-fg-muted">
            Last synced:{" "}
            <span className="text-fg">
              {source.lastSyncedAt
                ? source.lastSyncedAt.toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })
                : "never"}
            </span>
          </span>
        </div>
        {source.statusMessage ? (
          <p className="mt-1.5 text-[12.5px] text-fg-muted">
            {source.statusMessage}
          </p>
        ) : null}
      </div>

      <h2 className="mb-3 mt-8 text-[13px] font-medium uppercase tracking-wider text-fg-subtle">
        Items
      </h2>

      {items.length === 0 ? (
        <p className="rounded-[var(--radius)] border border-dashed border-[var(--border)] px-4 py-8 text-center text-[13px] text-fg-muted">
          Nothing has been indexed from this source yet.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius)] border border-[var(--border)]">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-3 bg-bg-elevated px-4 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px]">{item.title}</p>
                {item.skippedReason ? (
                  <p className="mt-0.5 truncate text-[12px] text-warning">
                    {item.skippedReason}
                  </p>
                ) : item.path && item.path !== item.title ? (
                  <p className="mt-0.5 truncate font-mono text-[11.5px] text-fg-subtle">
                    {item.path}
                  </p>
                ) : null}
              </div>
              <StatusLabel status={item.document?.status ?? "PENDING"} />
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "warning" | "danger";
}) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-bg-elevated px-3.5 py-2.5">
      <dt className="text-[11.5px] uppercase tracking-wider text-fg-subtle">
        {label}
      </dt>
      <dd
        className={cn(
          "mt-1 text-[18px] font-semibold tabular-nums",
          tone === "warning" && "text-warning",
          tone === "danger" && "text-danger",
        )}
      >
        {value.toLocaleString()}
      </dd>
    </div>
  );
}

function StatusLabel({ status }: { status: string }) {
  const tone =
    status === "INDEXED"
      ? "text-success"
      : status === "FAILED"
        ? "text-danger"
        : status === "SKIPPED"
          ? "text-warning"
          : "text-accent";

  return (
    <span className={cn("shrink-0 text-[11.5px] capitalize", tone)}>
      {status.toLowerCase()}
    </span>
  );
}
