import { z } from "zod";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { errors } from "@/lib/errors";
import { prisma } from "@/lib/db/client";
import { disconnectSource } from "@/lib/sources/service";

/** Disconnect a source (spec §35). */
export const DELETE = handler(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;

    const source = await prisma.dataSource.findUnique({
      where: { id },
      select: { workspaceId: true },
    });
    if (!source) throw errors.notFound("Source");

    await requireWorkspaceAccess(source.workspaceId, "MEMBER");

    const url = new URL(request.url);
    const deleteIndexedData =
      z.enum(["true", "false"]).catch("true").parse(
        url.searchParams.get("deleteIndexedData") ?? "true",
      ) === "true";

    await disconnectSource(id, { deleteIndexedData });

    return ok({ disconnected: true, deletedIndexedData: deleteIndexedData });
  },
);
