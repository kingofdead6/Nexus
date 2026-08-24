import { z } from "zod";
import type { ChatMode, Prisma } from "@prisma/client";
import { requireWorkspaceAccess } from "@/lib/auth/session";
import { getConfig } from "@/lib/config";
import { errors } from "@/lib/errors";
import { fail } from "@/lib/api/respond";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { prisma } from "@/lib/db/client";
import { runRagPipeline } from "@/lib/rag/pipeline";
import { mapCitations, stripInvalidCitations } from "@/lib/rag/citations";
import { getAIProvider, getProviderForUser } from "@/lib/ai/factory";
import { TITLE_PROMPT } from "@/lib/ai/prompts/system";
import { logger } from "@/lib/observability/logger";
import type { ChatMessage } from "@/lib/ai/provider";

/**
 * Streaming chat (spec §16).
 *
 * Server-Sent Events rather than a plain text stream, because the client needs
 * structured events: sources arrive before the first token, then deltas, then
 * a final event carrying the persisted message id and citations.
 */

export const maxDuration = 120;

const requestSchema = z.object({
  workspaceId: z.string().min(1),
  conversationId: z.string().optional(),
  question: z.string().trim().min(1).max(4000),
  mode: z.enum(["ASK", "RESEARCH", "CODE", "STUDY"]).default("ASK"),
  scope: z
    .object({
      sourceTypes: z.array(z.string()).optional(),
      dataSourceIds: z.array(z.string()).optional(),
      documentIds: z.array(z.string()).optional(),
    })
    .optional(),
});

/** How many prior turns to include. Older context costs tokens for little gain. */
const HISTORY_TURNS = 6;

export async function POST(request: Request) {
  try {
    const body = requestSchema.parse(await request.json());
    const access = await requireWorkspaceAccess(body.workspaceId, "MEMBER");
    const config = getConfig();

    // Resolves the user's own token when they have supplied one, otherwise
    // the server token. Throws a readable error when neither exists.
    const provider = await getProviderForUser(access.userId);

    enforceRateLimit(`chat:${access.userId}`, config.RATE_LIMIT_CHAT_PER_MINUTE);

    // --- Conversation ----------------------------------------------------
    let conversation = body.conversationId
      ? await prisma.conversation.findFirst({
          where: {
            id: body.conversationId,
            workspaceId: access.workspaceId,
          },
        })
      : null;

    if (body.conversationId && !conversation) {
      throw errors.notFound("Conversation");
    }

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          workspaceId: access.workspaceId,
          userId: access.userId,
          // Replaced with a generated title once the first answer completes.
          title: body.question.slice(0, 60),
          mode: body.mode as ChatMode,
          scope: body.scope as Prisma.InputJsonValue,
        },
      });
    }

    const history = await prisma.message.findMany({
      where: { conversationId: conversation.id, error: null },
      orderBy: { createdAt: "desc" },
      take: HISTORY_TURNS * 2,
      select: { role: true, content: true },
    });

    const priorMessages: ChatMessage[] = history
      .reverse()
      .filter((m) => m.role !== "SYSTEM")
      .map((m) => ({
        role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
        content: m.content,
      }));

    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: "USER",
        content: body.question,
      },
    });

    const conversationId = conversation.id;
    const isFirstTurn = priorMessages.length === 0;

    // --- Stream ----------------------------------------------------------
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        };

        send({ type: "conversation", conversationId });

        let answer = "";
        let sources: Awaited<ReturnType<typeof mapCitations>>["used"] = [];
        let allSources: typeof sources = [];
        let usage: { promptTokens?: number; completionTokens?: number } | undefined;
        let model: string | undefined;
        let latencyMs: number | undefined;
        let failure: string | undefined;

        try {
          for await (const event of runRagPipeline({
            workspaceId: access.workspaceId,
            question: body.question,
            mode: body.mode as ChatMode,
            scope: body.scope,
            history: priorMessages,
            signal: request.signal,
            provider,
          })) {
            if (event.type === "sources") {
              allSources = event.sources ?? [];
              send({ type: "sources", sources: allSources });
            } else if (event.type === "delta") {
              answer += event.delta ?? "";
              send({ type: "delta", delta: event.delta });
            } else if (event.type === "done") {
              answer = event.answer ?? answer;
              usage = event.usage;
              model = event.model;
              latencyMs = event.latencyMs;
            } else if (event.type === "error") {
              failure = event.error;
            }
          }
        } catch (error) {
          logger.error("chat.stream_failed", { error });
          failure = "Nexus couldn't complete the response.";
        }

        // A citation the model invented is removed rather than rendered.
        const cleaned = stripInvalidCitations(answer, allSources);
        const mapped = mapCitations(cleaned, allSources);
        sources = mapped.used;

        if (mapped.invalid.length > 0) {
          logger.warn("chat.invalid_citations", { indices: mapped.invalid });
        }

        try {
          const message = await prisma.message.create({
            data: {
              conversationId,
              role: "ASSISTANT",
              content: cleaned,
              promptTokens: usage?.promptTokens,
              completionTokens: usage?.completionTokens,
              latencyMs,
              model,
              error: failure,
            },
          });

          if (sources.length > 0) {
            await prisma.citation.createMany({
              data: sources.map((source) => ({
                messageId: message.id,
                chunkId: source.chunkId,
                documentId: source.documentId,
                index: source.index,
                label: source.documentTitle,
                snapshot: {
                  documentTitle: source.documentTitle,
                  sourceType: source.sourceType,
                  location: source.location,
                  path: source.path,
                  startLine: source.startLine,
                  endLine: source.endLine,
                  pageNumber: source.pageNumber,
                  excerpt: source.excerpt,
                } as Prisma.InputJsonValue,
              })),
            });
          }

          await prisma.conversation.update({
            where: { id: conversationId },
            data: { updatedAt: new Date() },
          });

          // Title generation is best-effort and must never fail the answer.
          if (isFirstTurn && !failure) {
            void generateTitle(conversationId, body.question).catch(() => {});
          }

          send({
            type: "done",
            messageId: message.id,
            citations: sources,
            usage,
            latencyMs,
            error: failure,
          });
        } catch (error) {
          logger.error("chat.persist_failed", { error });
          send({ type: "done", error: "The answer could not be saved." });
        }

        controller.close();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        // Prevents proxies from buffering the stream into one chunk.
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return fail(error);
  }
}

async function generateTitle(conversationId: string, question: string) {
  const provider = getAIProvider();
  const { content } = await provider.chat({
    messages: [{ role: "user", content: TITLE_PROMPT + question }],
    maxTokens: 24,
    temperature: 0.3,
  });

  const title = content.trim().replace(/^["']|["']$/g, "").slice(0, 70);
  if (title.length === 0) return;

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { title },
  });
}
