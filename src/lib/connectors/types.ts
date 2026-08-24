import type { SourceType } from "@prisma/client";

/**
 * Source connector abstraction (spec §4).
 *
 * Adding a connector means implementing this interface and registering it.
 * Nothing in ingestion, retrieval, or the RAG pipeline changes — they operate
 * on Documents, which are source-agnostic by design.
 */

export interface ConnectorItem {
  /** Stable identity within the source. */
  externalId: string;
  title: string;
  path?: string;
  mimeType?: string;
  sizeBytes?: number;
  webUrl?: string;
  modifiedAt?: Date;
  /** True for directories/folders, which are traversed but not ingested. */
  isContainer?: boolean;
  metadata?: Record<string, unknown>;
}

export interface ConnectorContent {
  content: Buffer | string;
  mimeType?: string;
}

export interface ListOptions {
  /** Container to list, or the root when omitted. */
  containerId?: string;
  recursive?: boolean;
  signal?: AbortSignal;
}

export interface SyncProgress {
  stage: string;
  completed: number;
  total: number;
}

export interface SourceConnector {
  readonly type: SourceType;

  /** Whether this connector is usable on this deployment (spec §47). */
  isAvailable(): boolean;

  /** Human-readable reason when unavailable, for the UI to display. */
  unavailableReason(): string | null;

  listItems(options: ListOptions): Promise<ConnectorItem[]>;

  fetchContent(
    externalId: string,
    signal?: AbortSignal,
  ): Promise<ConnectorContent>;
}

/** Connectors that authenticate against a third party. */
export interface OAuthConnector extends SourceConnector {
  getAuthorizationUrl(state: string): string;
  exchangeCode(code: string): Promise<{
    accessToken: string;
    refreshToken?: string;
    expiresAt?: Date;
    scope?: string;
    accountId: string;
    accountLabel: string;
  }>;
}
