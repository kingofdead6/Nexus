import { z } from "zod";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** Graph data: entities plus the relations between them (spec §18). */
export const GET = handler(async (request: Request) => {
  const url = new URL(request.url);
  const workspaceId = z.string().min(1).parse(url.searchParams.get("workspaceId"));
  const access = await requireWorkspaceAccess(workspaceId);

  const entities = await prisma.knowledgeEntity.findMany({
    where: { workspaceId: access.workspaceId },
    orderBy: { mentionCount: "desc" },
    take: 120,
    select: {
      id: true, name: true, type: true, mentionCount: true,
      mentions: {
        take: 8,
        select: { document: { select: { id: true, title: true, sourceType: true } } },
      },
    },
  });

  const ids = entities.map((e) => e.id);
  const relations = await prisma.knowledgeRelation.findMany({
    where: { sourceId: { in: ids }, targetId: { in: ids } },
    select: { id: true, sourceId: true, targetId: true, type: true },
    take: 400,
  });

  return ok({ entities, relations });
});
