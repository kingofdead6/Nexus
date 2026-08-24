import type { ChatMode } from "@prisma/client";
import { getAIProvider } from "@/lib/ai/factory";
import { buildContextBlock, buildSystemPrompt } from "@/lib/ai/prompts/system";
import { logger } from "@/lib/observability/logger";
import type { AIProvider, ChatMessage } from "@/lib/ai/provider";
import { retrieveKnowledge, type RetrievalScope } from "./retrieval";
import { selectContext } from "./context";
import { buildCitationSources, type CitationSource } from "./citations";

/**
 * The RAG pipeline (spec §13).
 *
 *   question → retrieval → context selection → prompt → streamed answer
 *
 * Retrieval happens before generation begins, so citations are known up front
 * and can be sent to the client immediately — the source list renders while
 * the answer is still streaming.
 */

/** Retrieval settings per mode. Research casts a wider net; Code favours code. */
const MODE_RETRIEVAL: Record<ChatMode, { limit: number; sourceTypes?: string[] }> = {
  ASK: { limit: 12 },
  RESEARCH: { limit: 24 },
  CODE: { limit: 16, sourceTypes: ["GITHUB"] },
  STUDY: { limit: 14 },
};

export interface RagRequest {
  workspaceId: string;
  question: string;
  mode: ChatMode;
  scope?: RetrievalScope;
  /** Prior turns, already trimmed to a sensible window by the caller. */
  history?: ChatMessage[];
  signal?: AbortSignal;
  /** The asking user's provider, so their own token and model are used. */
  provider?: AIProvider;
}

export interface RagPreparation {
  sources: CitationSource[];
  messages: ChatMessage[];
  contextTokens: number;
  retrievedCount: number;
}

/**
 * Runs retrieval and builds the prompt, without calling the LLM.
 * Separated so the route can stream sources before generation starts, and so
 * tests can assert on prompt construction without a provider.
 */
export async function prepareRagRequest(request: RagRequest): Promise<RagPreparation> {
  const modeConfig = MODE_RETRIEVAL[request.mode] ?? MODE_RETRIEVAL.ASK;

  // An explicit user scope always wins over the mode's default. Choosing
  // "All Knowledge" in Code mode must not be silently overridden.
  const scope: RetrievalScope = {
    ...request.scope,
    sourceTypes:
      request.scope?.sourceTypes && request.scope.sourceTypes.length > 0
        ? request.scope.sourceTypes
        : modeConfig.sourceTypes,
  };

  const chunks = await retrieveKnowledge({
    workspaceId: request.workspaceId,
    query: request.question,
    filters: scope,
    limit: modeConfig.limit,
    provider: request.provider,
  });

  const context = selectContext(chunks);
  const sources = buildCitationSources(context.chunks);

  const messages: ChatMessage[] = [
    { role: "system", content: buildSystemPrompt(request.mode) },
    ...(request.history ?? []),
    {
      role: "user",
      content: `${buildContextBlock(context.text)}\n\nQuestion: ${request.question}`,
    },
  ];

  logger.info("rag.prepared", {
    workspaceId: request.workspaceId,
    mode: request.mode,
    retrieved: chunks.length,
    selected: context.chunks.length,
    contextTokens: context.estimatedTokens,
  });

  return {
    sources,
    messages,
    contextTokens: context.estimatedTokens,
    retrievedCount: chunks.length,
  };
}

export interface RagStreamEvent {
  type: "sources" | "delta" | "done" | "error";
  sources?: CitationSource[];
  delta?: string;
  /** Full answer text, on `done`. */
  answer?: string;
  usage?: { promptTokens?: number; completionTokens?: number };
  model?: string;
  latencyMs?: number;
  error?: string;
}

/**
 * Executes the pipeline, yielding sources first and then answer deltas.
 */
export async function* runRagPipeline(
  request: RagRequest,
): AsyncGenerator<RagStreamEvent> {
  const started = Date.now();

  let preparation: RagPreparation;
  try {
    preparation = await prepareRagRequest(request);
  } catch (err) {
    logger.error("rag.prepare_failed", { err });
    yield {
      type: "error",
      error: "Nexus couldn't search your knowledge base. Please try again.",
    };
    return;
  }

  // Sources go out before the first token so the UI can render them early.
  yield { type: "sources", sources: preparation.sources };

  const provider = request.provider ?? getAIProvider();
  let answer = "";
  let usage: RagStreamEvent["usage"];

  try {
    for await (const chunk of provider.streamChat({
      messages: preparation.messages,
      signal: request.signal,
    })) {
      if (chunk.delta) {
        answer += chunk.delta;
        yield { type: "delta", delta: chunk.delta };
      }
      if (chunk.usage) usage = chunk.usage;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      // User pressed stop; keep what was generated so far.
      yield {
        type: "done",
        answer,
        model: provider.chatModel,
        latencyMs: Date.now() - started,
      };
      return;
    }

    logger.error("rag.generation_failed", { err });
    yield {
      type: "error",
      error:
        "Nexus couldn't complete the response. The AI provider is temporarily unavailable.",
    };
    return;
  }

  yield {
    type: "done",
    answer,
    usage,
    model: provider.chatModel,
    latencyMs: Date.now() - started,
  };
}
