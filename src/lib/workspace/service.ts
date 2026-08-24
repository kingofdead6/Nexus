import { prisma } from "@/lib/db/client";
import { countEmbeddedChunks } from "@/lib/db/vector";
import { errors } from "@/lib/errors";
import { logger } from "@/lib/observability/logger";

/**
 * Workspace application service (spec §21, §40).
 *
 * Business logic lives here, not in React components or route handlers.
 */

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "workspace";
}

/** Finds a free slug by appending a counter, avoiding a unique-constraint race. */
async function uniqueSlug(base: string): Promise<string> {
  const root = slugify(base);

  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = attempt === 0 ? root : `${root}-${attempt + 1}`;
    const taken = await prisma.workspace.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!taken) return candidate;
  }

  return `${root}-${Date.now().toString(36)}`;
}

export async function createWorkspace(params: {
  userId: string;
  name: string;
  description?: string;
  icon?: string;
}) {
  const name = params.name.trim();
  if (name.length === 0) {
    throw errors.validation("Workspace name cannot be empty.");
  }

  const workspace = await prisma.workspace.create({
    data: {
      name,
      slug: await uniqueSlug(name),
      description: params.description?.trim() || null,
      icon: params.icon ?? null,
      // The creator is always the owner; a workspace with no owner would be
      // unadministrable.
      members: { create: { userId: params.userId, role: "OWNER" } },
    },
  });

  logger.info("workspace.created", {
    workspaceId: workspace.id,
    userId: params.userId,
  });

  return workspace;
}

/** Creates the default workspace for a new account. */
export async function createDefaultWorkspace(userId: string, name = "Personal") {
  return createWorkspace({ userId, name });
}

export async function renameWorkspace(workspaceId: string, name: string) {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw errors.validation("Workspace name cannot be empty.");
  }

  return prisma.workspace.update({
    where: { id: workspaceId },
    data: { name: trimmed },
  });
}

export async function deleteWorkspace(workspaceId: string) {
  // Cascades remove documents, chunks, embeddings, conversations, and jobs.
  await prisma.workspace.delete({ where: { id: workspaceId } });
  logger.info("workspace.deleted", { workspaceId });
}

export interface WorkspaceStats {
  documentCount: number;
  chunkCount: number;
  sourceCount: number;
  conversationCount: number;
  entityCount: number;
  indexingCount: number;
  failedCount: number;
}

/**
 * Real counts for the dashboard. Every figure is a query result — the spec is
 * explicit that fake statistics are not acceptable (spec §47).
 */
export async function getWorkspaceStats(workspaceId: string): Promise<WorkspaceStats> {
  const [documentCount, chunkCount, sourceCount, conversationCount, entityCount, indexingCount, failedCount] =
    await Promise.all([
      prisma.document.count({ where: { workspaceId, status: "INDEXED" } }),
      countEmbeddedChunks(workspaceId),
      prisma.dataSource.count({ where: { workspaceId } }),
      prisma.conversation.count({ where: { workspaceId } }),
      prisma.knowledgeEntity.count({ where: { workspaceId } }),
      prisma.document.count({
        where: {
          workspaceId,
          status: { in: ["PENDING", "EXTRACTING", "CHUNKING", "EMBEDDING"] },
        },
      }),
      prisma.document.count({ where: { workspaceId, status: "FAILED" } }),
    ]);

  return {
    documentCount,
    chunkCount,
    sourceCount,
    conversationCount,
    entityCount,
    indexingCount,
    failedCount,
  };
}

/** Recent activity feed, assembled from real records (spec §20). */
export async function getRecentActivity(workspaceId: string, limit = 8) {
  const [documents, jobs] = await Promise.all([
    prisma.document.findMany({
      where: { workspaceId, status: { in: ["INDEXED", "FAILED", "SKIPPED"] } },
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: {
        id: true,
        title: true,
        status: true,
        sourceType: true,
        updatedAt: true,
      },
    }),
    prisma.job.findMany({
      where: { workspaceId, status: { in: ["COMPLETED", "FAILED", "RUNNING"] } },
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: {
        id: true,
        type: true,
        status: true,
        currentStage: true,
        updatedAt: true,
        dataSource: { select: { name: true, type: true } },
      },
    }),
  ]);

  type Activity = {
    id: string;
    kind: "document" | "job";
    title: string;
    status: string;
    detail?: string;
    at: Date;
  };

  const activity: Activity[] = [
    ...documents.map((d) => ({
      id: d.id,
      kind: "document" as const,
      title: d.title,
      status: d.status,
      detail: d.sourceType,
      at: d.updatedAt,
    })),
    ...jobs.map((j) => ({
      id: j.id,
      kind: "job" as const,
      title: j.dataSource?.name ?? j.type,
      status: j.status,
      detail: j.currentStage ?? undefined,
      at: j.updatedAt,
    })),
  ];

  return activity.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}
