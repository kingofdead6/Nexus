import { z } from "zod";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

export const GET = handler(async (request: Request) => {
  const url = new URL(request.url);
  const workspaceId = z.string().min(1).parse(url.searchParams.get("workspaceId"));
  const access = await requireWorkspaceAccess(workspaceId);

  const conversations = await prisma.conversation.findMany({
    where: { workspaceId: access.workspaceId, userId: access.userId },
    orderBy: { updatedAt: "desc" },
    take: 60,
    select: {
      id: true, title: true, mode: true, updatedAt: true,
      _count: { select: { messages: true } },
    },
  });

  return ok({ conversations });
});
