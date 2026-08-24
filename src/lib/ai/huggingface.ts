import { getConfig } from "@/lib/config";
import { errors } from "@/lib/errors";
import { logger } from "@/lib/observability/logger";
import type {
  AIProvider,
  ChatOptions,
  ChatResult,
  ChatStreamChunk,
  EmbedOptions,
  EmbedResult,
} from "./provider";

/**
 * Hugging Face Inference Providers.
 *
 * This is the ONLY file in the application that knows Hugging Face exists.
 *
 * Two distinct APIs are used deliberately (spec §2):
 *   - Chat  → the OpenAI-compatible router at HF_BASE_URL (/chat/completions)
 *   - Embed → the feature-extraction pipeline, which is a different endpoint
 *             shape and is NOT an OpenAI /embeddings route.
 */

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 3;

interface HFChatChoice {
  message?: { content?: string };
  delta?: { content?: string };
  finish_reason?: string | null;
}

interface HFChatResponse {
  choices?: HFChatChoice[];
  model?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

export class HuggingFaceProvider implements AIProvider {
  readonly name = "huggingface";
  readonly chatModel: string;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;

  private readonly token: string;
  private readonly baseUrl: string;

  constructor(overrides: Partial<{
    token: string;
    baseUrl: string;
    chatModel: string;
    embeddingModel: string;
    embeddingDimensions: number;
  }> = {}) {
    const config = getConfig();

    const token = overrides.token ?? config.HF_TOKEN;
    if (!token) {
      throw errors.integrationNotConfigured("The AI provider", ["HF_TOKEN"]);
    }

    this.token = token;
    this.baseUrl = (overrides.baseUrl ?? config.HF_BASE_URL).replace(/\/$/, "");
    this.chatModel = overrides.chatModel ?? config.HF_CHAT_MODEL;
    this.embeddingModel = overrides.embeddingModel ?? config.HF_EMBEDDING_MODEL;
    this.embeddingDimensions =
      overrides.embeddingDimensions ?? config.HF_EMBEDDING_DIMENSIONS;
  }

  private headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
    };
  }

  /** Fetch with bounded retry on transient failures and 429s. */
  private async request(
    url: string,
    init: RequestInit,
    signal?: AbortSignal,
  ): Promise<Response> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const response = await fetch(url, { ...init, signal });

        if (response.ok) return response;

        if (!RETRYABLE_STATUS.has(response.status) || attempt === MAX_ATTEMPTS) {
          const body = await response.text().catch(() => "");
          // The body may echo request content; log status only.
          logger.error("ai.request_failed", {
            status: response.status,
            url: url.replace(this.baseUrl, ""),
            attempt,
          });
          throw errors.providerUnavailable(
            new Error(`HTTP ${response.status}: ${body.slice(0, 200)}`),
          );
        }

        // Honour Retry-After when the provider sends it.
        const retryAfter = Number(response.headers.get("retry-after"));
        const backoff = Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 2 ** (attempt - 1) * 500;
        await sleep(backoff, signal);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        lastError = err;
        if (attempt === MAX_ATTEMPTS) break;
        await sleep(2 ** (attempt - 1) * 500, signal);
      }
    }

    throw errors.providerUnavailable(lastError);
  }

  async chat(options: ChatOptions): Promise<ChatResult> {
    const model = options.model ?? this.chatModel;
    const started = Date.now();

    const response = await this.request(
      `${this.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          model,
          messages: options.messages,
          temperature: options.temperature ?? 0.2,
          max_tokens: options.maxTokens ?? 1500,
          stream: false,
        }),
      },
      options.signal,
    );

    const data = (await response.json()) as HFChatResponse;
    const content = data.choices?.[0]?.message?.content ?? "";

    logger.info("ai.chat", { model, latencyMs: Date.now() - started });

    return {
      content,
      model: data.model ?? model,
      usage: data.usage
        ? {
            promptTokens: data.usage.prompt_tokens,
            completionTokens: data.usage.completion_tokens,
          }
        : undefined,
    };
  }

  async *streamChat(options: ChatOptions): AsyncIterable<ChatStreamChunk> {
    const model = options.model ?? this.chatModel;
    const started = Date.now();

    const response = await this.request(
      `${this.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          model,
          messages: options.messages,
          temperature: options.temperature ?? 0.2,
          max_tokens: options.maxTokens ?? 1500,
          stream: true,
        }),
      },
      options.signal,
    );

    if (!response.body) {
      throw errors.providerUnavailable(new Error("No response body from provider"));
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let usage: ChatStreamChunk["usage"];

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // SSE frames are separated by a blank line; a frame may span reads.
        const frames = buffer.split("\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith("data:")) continue;

          const payload = line.slice(5).trim();
          if (payload === "[DONE]") {
            yield { delta: "", done: true, usage };
            logger.info("ai.stream_chat", { model, latencyMs: Date.now() - started });
            return;
          }

          try {
            const parsed = JSON.parse(payload) as HFChatResponse;
            if (parsed.usage) {
              usage = {
                promptTokens: parsed.usage.prompt_tokens,
                completionTokens: parsed.usage.completion_tokens,
              };
            }
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) yield { delta, done: false };
          } catch {
            // A partial JSON frame; the remainder arrives on the next read.
            continue;
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    yield { delta: "", done: true, usage };
    logger.info("ai.stream_chat", { model, latencyMs: Date.now() - started });
  }

  /**
   * Embeddings via the feature-extraction pipeline.
   *
   * Response shape varies by model: sentence-transformers return number[][]
   * (one vector per input), while some models return number[][][] (token-level
   * vectors) which we mean-pool. Both are handled explicitly rather than
   * assumed.
   */
  async embed(options: EmbedOptions): Promise<EmbedResult> {
    if (options.input.length === 0) {
      return { embeddings: [], model: this.embeddingModel, dimensions: this.embeddingDimensions };
    }

    const model = options.model ?? this.embeddingModel;
    const started = Date.now();

    const response = await this.request(
      `https://router.huggingface.co/hf-inference/models/${model}/pipeline/feature-extraction`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          inputs: options.input,
          options: { wait_for_model: true },
        }),
      },
      options.signal,
    );

    const raw = (await response.json()) as unknown;
    const embeddings = normalizeEmbeddingResponse(raw, options.input.length);

    logger.info("ai.embed", {
      model,
      count: embeddings.length,
      dimensions: embeddings[0]?.length,
      latencyMs: Date.now() - started,
    });

    return {
      embeddings,
      model,
      dimensions: embeddings[0]?.length ?? this.embeddingDimensions,
    };
  }

  async healthCheck(): Promise<{ chat: boolean; embeddings: boolean; error?: string }> {
    const result = { chat: false, embeddings: false, error: undefined as string | undefined };

    try {
      await this.chat({
        messages: [{ role: "user", content: "Reply with the single word: ok" }],
        maxTokens: 8,
      });
      result.chat = true;
    } catch (err) {
      result.error = err instanceof Error ? err.message : String(err);
    }

    try {
      const embedded = await this.embed({ input: ["health check"] });
      result.embeddings = embedded.embeddings[0]?.length > 0;
    } catch (err) {
      result.error ??= err instanceof Error ? err.message : String(err);
    }

    return result;
  }
}

/**
 * Coerces the feature-extraction response into one vector per input.
 * Exported for unit testing against recorded response shapes.
 */
export function normalizeEmbeddingResponse(raw: unknown, expectedCount: number): number[][] {
  if (!Array.isArray(raw)) {
    throw errors.providerUnavailable(
      new Error("Embedding provider returned a non-array response"),
    );
  }

  // Single input may come back as a bare vector: number[]
  if (typeof raw[0] === "number") {
    return [raw as number[]];
  }

  // Standard: number[][] — one vector per input.
  if (Array.isArray(raw[0]) && typeof (raw[0] as unknown[])[0] === "number") {
    return raw as number[][];
  }

  // Token-level: number[][][] — mean-pool each input's token vectors.
  if (Array.isArray(raw[0]) && Array.isArray((raw[0] as unknown[])[0])) {
    return (raw as number[][][]).map(meanPool);
  }

  throw errors.providerUnavailable(
    new Error(
      `Unrecognised embedding response shape for ${expectedCount} input(s)`,
    ),
  );
}

function meanPool(tokenVectors: number[][]): number[] {
  if (tokenVectors.length === 0) return [];
  const dims = tokenVectors[0].length;
  const pooled = new Array<number>(dims).fill(0);

  for (const vector of tokenVectors) {
    for (let i = 0; i < dims; i++) pooled[i] += vector[i];
  }
  for (let i = 0; i < dims; i++) pooled[i] /= tokenVectors.length;

  return pooled;
}
