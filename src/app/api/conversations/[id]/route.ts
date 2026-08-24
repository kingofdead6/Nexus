import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";

/** Full conversation with messages and their citations. */
export const GET = handler(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;

    const conversation = await prisma.conversation.findUnique({
      where: { id },
      select: {
        id: true, workspaceId: true, userId: true, title: true,
        mode: true, scope: true, createdAt: true,
        messages: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true, role: true, content: true, error: true,
            promptTokens: true, completionTokens: true, latencyMs: true,
            model: true, createdAt: true,
            citations: {
              orderBy: { index: "asc" },
              select: {
                id: true, index: true, label: true, snapshot: true,
                chunkId: true, documentId: true,
              },
            },
          },
        },
      },
    });

    if (!conversation) throw errors.notFound("Conversation");
    await requireWorkspaceAccess(conversation.workspaceId);

    return ok({ conversation });
  },
);

export const DELETE = handler(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;

    const conversation = await prisma.conversation.findUnique({
      where: { id },
      select: { workspaceId: true },
    });
    if (!conversation) throw errors.notFound("Conversation");

    await requireWorkspaceAccess(conversation.workspaceId, "MEMBER");
    await prisma.conversation.delete({ where: { id } });

    return ok({ deleted: true });
  },
);
