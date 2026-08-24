import { notFound } from "next/navigation";
import { getWorkspaceContext } from "@/lib/workspace/context";
import { getIntegrationAvailability } from "@/lib/config";
import { prisma } from "@/lib/db/client";
import { ChatView, type ChatMessageView } from "@/components/chat/chat-view";
import { ConversationSidebar } from "@/components/chat/conversation-sidebar";
import type { CitationSource } from "@/lib/rag/citations";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const conversation = await prisma.conversation.findUnique({
    where: { id },
    select: { title: true },
  });
  return { title: conversation?.title ?? "Conversation" };
}

export default async function ConversationPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const { workspace } = await getWorkspaceContext();

  const conversation = await prisma.conversation.findFirst({
    // Scoped to the workspace, so a conversation id from elsewhere 404s
    // rather than rendering someone else's history.
    where: { id, workspaceId: workspace.id },
    select: {
      id: true,
      messages: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true, role: true, content: true, error: true, latencyMs: true,
          citations: {
            orderBy: { index: "asc" },
            select: { index: true, snapshot: true, chunkId: true, documentId: true },
          },
        },
      },
    },
  });

  if (!conversation) notFound();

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

  const messages: ChatMessageView[] = conversation.messages
    .filter((m) => m.role !== "SYSTEM")
    .map((message) => ({
      id: message.id,
      role: message.role as "USER" | "ASSISTANT",
      content: message.content,
      error: message.error,
      latencyMs: message.latencyMs,
      // Citations are rebuilt from their stored snapshot, so history renders
      // correctly even if the underlying document changed or was removed.
      citations: message.citations.map((citation) => {
        const snap = citation.snapshot as Record<string, unknown>;
        return {
          index: citation.index,
          chunkId: citation.chunkId ?? "",
          documentId: citation.documentId ?? "",
          documentTitle: String(snap.documentTitle ?? "Unknown"),
          sourceType: String(snap.sourceType ?? "UPLOAD"),
          location: String(snap.location ?? ""),
          path: (snap.path as string) ?? null,
          startLine: (snap.startLine as number) ?? null,
          endLine: (snap.endLine as number) ?? null,
          pageNumber: (snap.pageNumber as number) ?? null,
          section: null,
          symbol: null,
          webUrl: null,
          excerpt: String(snap.excerpt ?? ""),
        } satisfies CitationSource;
      }),
    }));

  return (
    <div className="flex h-full min-h-0">
      <ConversationSidebar conversations={conversations} activeId={conversation.id} />
      <div className="min-w-0 flex-1">
        <ChatView
          workspaceId={workspace.id}
          conversationId={conversation.id}
          initialMessages={messages}
          sources={sources}
          hasKnowledge={documentCount > 0}
          aiConfigured={getIntegrationAvailability().ai}
        />
      </div>
    </div>
  );
}
