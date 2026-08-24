/**
 * AI provider abstraction (spec §2, §48).
 *
 * The RAG pipeline depends only on this interface. Adding OpenAI, Gemini,
 * Anthropic, Ollama, or OpenRouter means writing one new implementation and
 * registering it in factory.ts — no change to retrieval, chunking, or chat.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatOptions {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface TokenUsage {
  promptTokens?: number;
  completionTokens?: number;
}

export interface ChatResult {
  content: string;
  model: string;
  /** Undefined when the provider does not report usage — never estimated. */
  usage?: TokenUsage;
}

/** One streamed increment. `usage` arrives on the final chunk if reported. */
export interface ChatStreamChunk {
  delta: string;
  done: boolean;
  usage?: TokenUsage;
}

export interface EmbedOptions {
  input: string[];
  model?: string;
  signal?: AbortSignal;
}

export interface EmbedResult {
  /** One vector per input, in input order. */
  embeddings: number[][];
  model: string;
  dimensions: number;
}

export interface AIProvider {
  readonly name: string;

  /** Model ids this provider is configured to use, for logging and storage. */
  readonly chatModel: string;
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;

  chat(options: ChatOptions): Promise<ChatResult>;
  streamChat(options: ChatOptions): AsyncIterable<ChatStreamChunk>;
  embed(options: EmbedOptions): Promise<EmbedResult>;

  /** Cheap liveness probe used by setup diagnostics. */
  healthCheck(): Promise<{ chat: boolean; embeddings: boolean; error?: string }>;
}
