import { getWorkspaceContext } from "@/lib/workspace/context";
import { getIntegrationAvailability } from "@/lib/config";
import { prisma } from "@/lib/db/client";
import { ChatView } from "@/components/chat/chat-view";
import { ConversationSidebar } from "@/components/chat/conversation-sidebar";

export const metadata = { title: "Ask" };
export const dynamic = "force-dynamic";

export default async function AskPage(props: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await props.searchParams;
  const { workspace } = await getWorkspaceContext();

  const [sources, conversations, documentCount] = await Promise.all([
    prisma.dataSource.findMany({
      where: { workspaceId: workspace.id },
      select: { id: true, name: true, type: true },
      orderBy: { name: "asc" },
    }),
    prisma.conversation.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { updatedAt: "desc" },
      take: 40,
      select: { id: true, title: true, updatedAt: true },
    }),
    prisma.document.count({ where: { workspaceId: workspace.id, status: "INDEXED" } }),
  ]);

  return (
    <div className="flex h-full min-h-0">
      <ConversationSidebar conversations={conversations} activeId={undefined} />
      <div className="min-w-0 flex-1">
        <ChatView
          workspaceId={workspace.id}
          initialMessages={[]}
          initialQuestion={q}
          sources={sources}
          hasKnowledge={documentCount > 0}
          aiConfigured={getIntegrationAvailability().ai}
        />
      </div>
    </div>
  );
}
