import type { AttemptUsage } from "@workloom/contracts";
import type { ProviderUsageObservation, UsageCounters } from "@workloom/provider-core";
import { tokenCount } from "../insight-source.ts";
import type { Frame } from "./rpc.ts";

type Sample = { usage?: AttemptUsage; observation: ProviderUsageObservation };
const isFrame = (value: unknown): value is Frame => !!value && typeof value === "object" && !Array.isArray(value);
const usd = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const identifier = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_./:+@-]{0,255}$/u.test(value) ? value : null;

function counts(value: unknown, costUsd: number | null) {
  if (!isFrame(value)) return null;
  const { input, output, cacheRead, cacheWrite, reasoning, totalTokens, total } = value;
  if (!tokenCount(input) || !tokenCount(output) || !tokenCount(cacheRead) || !tokenCount(cacheWrite)) return null;
  return {
    input, output, cached: cacheRead, cacheWrite, costUsd,
    total: tokenCount(totalTokens) ? totalTokens : tokenCount(total) ? total : null,
    reasoning: tokenCount(reasoning) ? reasoning : null,
  } satisfies UsageCounters;
}

/** Only responseModel identifies the upstream route. Pi's model field is the request. */
export function responseUsage(message: Frame, index: number, at: string) {
  const provider = identifier(message.provider);
  const model = identifier(message.responseModel);
  const actualModel = provider && model ? provider + "/" + model : model;
  const raw = isFrame(message.usage) ? message.usage : undefined;
  const cost = isFrame(raw?.cost) ? raw.cost : undefined;
  const reported = cost?.totalFromProvider === true;
  const amount = usd(cost?.total);
  const costUsd = amount === 0 && !reported ? null : amount;
  const counters = counts(raw, costUsd);
  if (!actualModel && !counters && costUsd === null) return;
  const usage: AttemptUsage = {
    status: counters ? "partial" : "unknown",
    inputTokens: counters ? counters.input + counters.cacheWrite : null,
    cachedReadTokens: counters?.cached ?? null, outputTokens: counters?.output ?? null,
    cacheIncludedInInput: false, costUsd,
    costSource: costUsd === null ? "unknown" : reported ? "reported" : "estimated",
    ...(costUsd !== null && !reported && { estimateBasis: "Pi model catalog" }),
    updatedAt: at,
  };
  const response = identifier(message.responseId);
  const observation: ProviderUsageObservation = {
    source: "pi_response", scope: "response", kind: "last", counters, actualModel,
    eventId: response ? "response:" + response : "position:" + index,
  };
  return { usage, observation };
}

/** Session totals can include tools and compaction. Keep the raw prices; the aggregate has no billing provenance. */
export function sessionUsage(before: Frame, after: Frame | undefined, completed: boolean, compacted: boolean, at: string): Sample {
  const baseline = counts(before.tokens, usd(before.cost));
  const same = !!before.sessionId && before.sessionId === after?.sessionId;
  const end = same ? counts(after?.tokens, usd(after?.cost)) : null;
  const observation: ProviderUsageObservation = {
    source: "pi_session_stats", scope: "thread", kind: "terminal_delta", eventId: "session-end",
    baseline, counters: end, actualModel: null,
  };
  if (!baseline || !end) return { observation: { ...observation,
    reason: !baseline ? "baseline_missing" : after && !same ? "session_changed" : "incomplete" } };
  const input = end.input - baseline.input;
  const cacheWrite = end.cacheWrite - baseline.cacheWrite;
  const cachedReadTokens = end.cached - baseline.cached;
  const outputTokens = end.output - baseline.output;
  if (Math.min(input, cacheWrite, cachedReadTokens, outputTokens) < 0)
    return { observation: { ...observation, reason: "counter_reset" } };
  if (!(input + cacheWrite + cachedReadTokens + outputTokens))
    return { observation: { ...observation, reason: "incomplete" } };
  return {
    observation: { ...observation, reason: compacted ? "compaction_in_interval" : completed ? null : "incomplete" },
    usage: { status: "partial", inputTokens: input + cacheWrite, cachedReadTokens, outputTokens,
      cacheIncludedInInput: false, costUsd: null, costSource: "unknown", updatedAt: at },
  };
}
