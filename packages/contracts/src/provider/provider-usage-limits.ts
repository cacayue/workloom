import type { IsoDateTime, NonNegativeInt } from "../shared/primitives.ts";

export type ProviderUsageWindowKind = "session" | "weekly" | "monthly" | "other";

/** Stable per-provider ids let sparse updates merge with full probes. */
export interface ServerProviderUsageWindow {
  readonly id: string;
  readonly kind: ProviderUsageWindowKind;
  readonly label: string;
  /** When present, this limit applies only to these provider model IDs. */
  readonly modelIds?: ReadonlyArray<string>;
  readonly providerIds?: ReadonlyArray<string>;
  /** Percentage in [0, 100]. */
  readonly usedPercent: number;
  readonly resetsAt?: IsoDateTime;
  readonly windowDurationMins?: NonNegativeInt;
}

/** Partial updates merge windows by id; omitted windows remain unchanged. */
export interface ProviderUsageLimitsUpdate {
  readonly windows: ReadonlyArray<ServerProviderUsageWindow>;
}

/** One kind of banked reset, such as Claude's weekly reset. */
export interface ServerProviderResetCreditOption {
  readonly creditId: string;
  readonly label: string;
  readonly description: string;
  readonly availableCount: NonNegativeInt;
  readonly expiresAt?: IsoDateTime;
}

export type ProviderConsumeResetCreditOutcome =
  | "reset"
  | "nothingToReset"
  | "noCredit"
  | "alreadyRedeemed";

export interface ServerProviderResetCredits {
  readonly availableCount: NonNegativeInt;
  readonly nextExpiresAt?: IsoDateTime;
  /** Pins redemption to the displayed credit, including retries from another client. */
  readonly nextCreditId?: string;
  /** Present when resets differ in what they refill; redeem one by its `creditId`. */
  readonly options?: ReadonlyArray<ServerProviderResetCreditOption>;
}

/** Clear bars for unavailable accounts; retain last good bars after a failed probe. */
export interface ServerProviderUsageLimits {
  readonly checkedAt: IsoDateTime;
  readonly windows: ReadonlyArray<ServerProviderUsageWindow>;
  /** A $0 monthly spend cap has no percentage, so it cannot be a window. */
  readonly zeroSpendCap?: boolean;
  readonly credentialFingerprint?: string;
  readonly resetCredits?: ServerProviderResetCredits;
  readonly externalUsage?: {
    readonly label: string;
    readonly url: string;
  };
  readonly unavailable?: {
    readonly reason: "unsupported" | "probeFailed";
    readonly message?: string;
  };
}
