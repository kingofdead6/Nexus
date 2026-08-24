import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { FileText } from "lucide-react";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { prisma } from "@/lib/db/client";
import { PageShell } from "@/components/layout/page-header";
import { KnowledgeFilters } from "@/components/knowledge/filters";
import { DocumentRow } from "@/components/knowledge/document-row";

export const metadata = { title: "Knowledge" };
export const dynamic = "force-dynamic";

const PER_PAGE = 30;

export default async function KnowledgePage(props: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    sourceType?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const params = await props.searchParams;
  const { workspace } = await getWorkspaceContext();

  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const where: Prisma.DocumentWhereInput = {
    workspaceId: workspace.id,
    ...(params.status ? { status: params.status as never } : {}),
    ...(params.sourceType ? { sourceType: params.sourceType as never } : {}),
    ...(params.q
      ? {
          OR: [
            { title: { contains: params.q, mode: "insensitive" } },
            {
              dataSourceItem: {
                path: { contains: params.q, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };

  const [documents, total, counts, sourceTypes] = await Promise.all([
    prisma.document.findMany({
      where,
      orderBy:
        params.sort === "title" ? { title: "asc" } : { updatedAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      select: {
        id: true,
        title: true,
        status: true,
        sourceType: true,
        error: true,
        updatedAt: true,
        language: true,
        _count: { select: { chunks: true } },
        dataSourceItem: {
          select: { path: true, sizeBytes: true, webUrl: true },
        },
      },
    }),
    prisma.document.count({ where }),
    prisma.document.groupBy({
      by: ["status"],
      where: { workspaceId: workspace.id },
      _count: true,
    }),
    prisma.document.groupBy({
      by: ["sourceType"],
      where: { workspaceId: workspace.id },
      _count: true,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const workspaceTotal = counts.reduce((sum, c) => sum + c._count, 0);

  return (
    <PageShell
      title="Knowledge"
      description={
        workspaceTotal === 0
          ? "Nothing indexed yet."
          : `${workspaceTotal.toLocaleString()} ${workspaceTotal === 1 ? "document" : "documents"} in ${workspace.name}.`
      }
    >
      {workspaceTotal === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] px-6 py-14 text-center">
          <FileText
            className="mx-auto h-5 w-5 text-fg-subtle"
            aria-hidden="true"
          />
          <h2 className="mt-3 text-[14.5px] font-medium">No documents yet</h2>
          <p className="mt-1.5 text-[13px] text-fg-muted">
            Upload files or connect a source to build your knowledge base.
          </p>
          <Link
            href="/sources"
            className="mt-4 inline-flex h-8 items-center rounded-[var(--radius)] bg-accent px-3.5 text-[13px] font-medium text-accent-fg transition-opacity hover:opacity-90"
          >
            Add a source
          </Link>
        </div>
      ) : (
        <>
          <KnowledgeFilters
            counts={Object.fromEntries(counts.map((c) => [c.status, c._count]))}
            sourceTypes={sourceTypes.map((s) => ({
              value: s.sourceType,
              count: s._count,
            }))}
          />

          {documents.length === 0 ? (
            <p className="mt-6 rounded-[var(--radius)] border border-dashed border-[var(--border)] px-4 py-8 text-center text-[13px] text-fg-muted">
              No documents match these filters.
            </p>
          ) : (
            <ul className="mt-5 divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius)] border border-[var(--border)]">
              {documents.map((document) => (
                <DocumentRow key={document.id} document={document} />
              ))}
            </ul>
          )}

          {totalPages > 1 ? (
            <nav className="mt-5 flex items-center justify-between text-[13px]">
              <span className="text-fg-subtle">
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <PageLink
                  page={page - 1}
                  params={params}
                  disabled={page <= 1}
                  label="Previous"
                />
                <PageLink
                  page={page + 1}
                  params={params}
                  disabled={page >= totalPages}
                  label="Next"
                />
              </div>
            </nav>
          ) : null}
        </>
      )}
    </PageShell>
  );
}

function PageLink({
  page,
  params,
  disabled,
  label,
}: {
  page: number;
  params: Record<string, string | undefined>;
  disabled: boolean;
  label: string;
}) {
  if (disabled) {
    return (
      <span className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-1.5 text-fg-subtle opacity-50">
        {label}
      </span>
    );
  }

  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v) as [string, string][],
  );
  query.set("page", String(page));

  return (
    <Link
      href={`/knowledge?${query.toString()}`}
      className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-1.5 transition-colors hover:bg-bg-subtle"
    >
      {label}
    </Link>
  );
}
