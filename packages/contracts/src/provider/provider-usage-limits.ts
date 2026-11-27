import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

const providerUsageWindowKindSchema = z.enum(["session", "weekly", "monthly", "other"]);

// Stable per-provider ids let sparse updates merge with full probes.
const serverProviderUsageWindowSchema = z.object({
  id: z.string(),
  kind: providerUsageWindowKindSchema,
  label: z.string(),
  // When present, this limit applies only to these provider model IDs.
  modelIds: z.array(z.string()).exactOptional(),
  providerIds: z.array(z.string()).exactOptional(),
  // Percentage scale, not a fraction.
  usedPercent: z.number().nonnegative(),
  resetsAt: z.string().exactOptional(),
  windowDurationMins: z.number().nonnegative().exactOptional(),
});

// One kind of banked reset, such as Claude's weekly reset.
const serverProviderResetCreditOptionSchema = z.object({
  creditId: z.string(),
  label: z.string(),
  description: z.string(),
  availableCount: z.number().nonnegative(),
  expiresAt: z.string().exactOptional(),
});

const serverProviderResetCreditsSchema = z.object({
  availableCount: z.number().nonnegative(),
  nextExpiresAt: z.string().exactOptional(),
  // Pins redemption to the displayed credit, including retries from another client.
  nextCreditId: z.string().exactOptional(),
  // Present when resets differ in what they refill; redeem one by its creditId.
  options: z.array(serverProviderResetCreditOptionSchema).exactOptional(),
});

// Clear bars for unavailable accounts; retain last good bars after a failed probe.
export const serverProviderUsageLimitsSchema = z.object({
  checkedAt: z.string(),
  windows: z.array(serverProviderUsageWindowSchema),
  // A $0 monthly spend cap has no percentage, so it cannot be a window.
  zeroSpendCap: z.boolean().exactOptional(),
  credentialFingerprint: z.string().exactOptional(),
  resetCredits: serverProviderResetCreditsSchema.exactOptional(),
  externalUsage: z.object({ label: z.string(), url: z.string() }).exactOptional(),
  unavailable: z.object({
    reason: z.enum(["unsupported", "probeFailed"]),
    message: z.string().exactOptional(),
  }).exactOptional(),
});

export type ProviderUsageWindowKind = z.infer<typeof providerUsageWindowKindSchema>;
export type ServerProviderUsageWindow = DeepReadonly<z.infer<typeof serverProviderUsageWindowSchema>>;
export type ServerProviderResetCreditOption = DeepReadonly<z.infer<typeof serverProviderResetCreditOptionSchema>>;
export type ServerProviderResetCredits = DeepReadonly<z.infer<typeof serverProviderResetCreditsSchema>>;
export type ServerProviderUsageLimits = DeepReadonly<z.infer<typeof serverProviderUsageLimitsSchema>>;

/** Partial updates merge windows by id; omitted windows remain unchanged. */
export interface ProviderUsageLimitsUpdate {
  readonly windows: ReadonlyArray<ServerProviderUsageWindow>;
}

export type ProviderConsumeResetCreditOutcome =
  | "reset"
  | "nothingToReset"
  | "noCredit"
  | "alreadyRedeemed";
