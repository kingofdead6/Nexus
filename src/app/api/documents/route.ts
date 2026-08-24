import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** Knowledge explorer listing (spec §17). */

const querySchema = z.object({
  workspaceId: z.string().min(1),
  q: z.string().trim().optional(),
  status: z.string().optional(),
  sourceType: z.string().optional(),
  dataSourceId: z.string().optional(),
  tag: z.string().optional(),
  sort: z.enum(["recent", "title", "size"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(25),
});

export const GET = handler(async (request: Request) => {
  const url = new URL(request.url);
  const params = querySchema.parse(Object.fromEntries(url.searchParams));

  const access = await requireWorkspaceAccess(params.workspaceId);

  const where: Prisma.DocumentWhereInput = {
    workspaceId: access.workspaceId,
    ...(params.status ? { status: params.status as never } : {}),
    ...(params.sourceType ? { sourceType: params.sourceType as never } : {}),
    ...(params.dataSourceId
      ? { dataSourceItem: { dataSourceId: params.dataSourceId } }
      : {}),
    ...(params.tag ? { tags: { some: { tag: { name: params.tag } } } } : {}),
    ...(params.q
      ? {
          OR: [
            { title: { contains: params.q, mode: "insensitive" } },
            { dataSourceItem: { path: { contains: params.q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.DocumentOrderByWithRelationInput =
    params.sort === "title"
      ? { title: "asc" }
      : { updatedAt: "desc" };

  const [documents, total] = await Promise.all([
    prisma.document.findMany({
      where,
      orderBy,
      skip: (params.page - 1) * params.perPage,
      take: params.perPage,
      select: {
        id: true,
        title: true,
        status: true,
        sourceType: true,
        error: true,
        updatedAt: true,
        createdAt: true,
        language: true,
        _count: { select: { chunks: true } },
        dataSourceItem: {
          select: { path: true, sizeBytes: true, webUrl: true, skippedReason: true },
        },
        tags: { select: { tag: { select: { id: true, name: true, color: true } } } },
      },
    }),
    prisma.document.count({ where }),
  ]);

  return ok({
    documents,
    pagination: {
      page: params.page,
      perPage: params.perPage,
      total,
      pages: Math.ceil(total / params.perPage),
    },
  });
});
