import type { ConversationInsightSample } from "@workloom/contracts";
import type { ProviderSessionEvent } from "@workloom/provider-core";

type Point = "provider" | "version" | "model" | "generation" | "sourceSeq" | "at";
type Fields<T> = T extends ConversationInsightSample ? Omit<T, Point> : never;

export const tokenCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export function makeInsightSource(provider: ConversationInsightSample["provider"], version: string, generation: string) {
  let sourceSeq = 0;
  return (providerThreadId: string, model: string | null, fields: Fields<ConversationInsightSample>, at = new Date().toISOString()): Extract<ProviderSessionEvent, { type: "insight.observed" }> => ({
    type: "insight.observed", providerSessionId: generation, providerThreadId, at,
    sample: {
      provider, version, model: model && /^[A-Za-z0-9][A-Za-z0-9_./:+@-]{0,255}$/u.test(model) ? model : null,
      generation, sourceSeq: ++sourceSeq, at, ...fields,
    },
  });
}
