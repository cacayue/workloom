// packages/contracts/src/provider/usage.ts
import type { NonNegativeInt } from "../shared/primitives.ts";

export interface UsageTokenTotals {
  readonly uncachedInputTokens: NonNegativeInt;
  readonly cachedInputTokens: NonNegativeInt;
  readonly cacheCreationTokens: NonNegativeInt;
  readonly outputTokens: NonNegativeInt;
  readonly reasoningTokens: NonNegativeInt;
}

export type UsageProviderKind = "codex" | "pi";

export interface UsageModelSelector {
  readonly provider?: string;
  readonly model: string;
}

/** Keeps records matching `include` (all when omitted) and not matching `exclude`. */
export interface UsageModelFilter {
  readonly include?: ReadonlyArray<UsageModelSelector>;
  readonly exclude?: ReadonlyArray<UsageModelSelector>;
}

export interface UsageSourceFingerprint {
  readonly hostId: string;
  readonly provider: UsageProviderKind;
  readonly resolvedHomePath: string;
  /** Transcript directory device:inode distinguishes machines sharing a hostname and home path. */
  readonly volumeId: string;
  /**
   * Opaque identity of a directory that the Windows server of a desktop install
   * reads natively and its managed WSL server reads through a drvfs mount.
   */
  readonly physicalSourceId?: string;
}

export type UsageSourceStatus = "ok" | "missing" | "partial" | "failed";

export interface UsageSource {
  readonly fingerprint: UsageSourceFingerprint;
  readonly status: UsageSourceStatus;
  readonly scannedFiles: NonNegativeInt;
  readonly skippedFiles: NonNegativeInt;
  readonly malformedRecords: NonNegativeInt;
  /** Total this count; bucket counts double-count sessions spanning days or models. */
  readonly distinctSessions: NonNegativeInt;
  readonly message: string | null;
  /** Cached response during refresh; repeat with awaitRefresh for fresh data. */
  readonly refreshing?: true;
}