import { z } from "zod";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { handler, ok } from "@/lib/api/respond";
import { prisma } from "@/lib/db/client";

/** Job status for the activity view and ingestion progress (spec §11). */
export const GET = handler(async (request: Request) => {
  const url = new URL(request.url);
  const workspaceId = z.string().min(1).parse(url.searchParams.get("workspaceId"));
  const access = await requireWorkspaceAccess(workspaceId);

  const active = url.searchParams.get("active") === "true";

  const jobs = await prisma.job.findMany({
    where: {
      workspaceId: access.workspaceId,
      ...(active ? { status: { in: ["QUEUED", "RUNNING"] } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: active ? 25 : 60,
    select: {
      id: true, type: true, status: true, currentStage: true,
      totalUnits: true, completedUnits: true, error: true,
      createdAt: true, startedAt: true, finishedAt: true,
      dataSource: { select: { name: true, type: true } },
    },
  });

  return ok({ jobs });
});
