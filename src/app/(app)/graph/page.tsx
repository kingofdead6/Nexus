import { getWorkspaceContext } from "@/lib/workspace/context";
import { getIntegrationAvailability } from "@/lib/config";
import { prisma } from "@/lib/db/client";
import { PageShell } from "@/components/layout/page-header";
import { GraphView } from "@/components/graph/graph-view";

export const metadata = { title: "Graph" };
export const dynamic = "force-dynamic";

export default async function GraphPage() {
  const { workspace } = await getWorkspaceContext();

  const [entities, documentCount] = await Promise.all([
    prisma.knowledgeEntity.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { mentionCount: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        type: true,
        mentionCount: true,
        mentions: {
          take: 8,
          select: {
            document: { select: { id: true, title: true, sourceType: true } },
          },
        },
      },
    }),
    prisma.document.count({
      where: { workspaceId: workspace.id, status: "INDEXED" },
    }),
  ]);

  const ids = entities.map((entity) => entity.id);
  const relations =
    ids.length > 0
      ? await prisma.knowledgeRelation.findMany({
          where: { sourceId: { in: ids }, targetId: { in: ids } },
          select: { id: true, sourceId: true, targetId: true, type: true },
          take: 300,
        })
      : [];

  return (
    <PageShell
      title="Graph"
      description={
        entities.length > 0
          ? `${entities.length} concepts extracted from your indexed content.`
          : "Concepts extracted from your indexed content."
      }
    >
      <GraphView
        workspaceId={workspace.id}
        entities={entities}
        relations={relations}
        hasDocuments={documentCount > 0}
        aiConfigured={getIntegrationAvailability().ai}
      />
    </PageShell>
  );
}
