import type { ConversationInsightsPage, ConversationInsightSample } from "@workloom/contracts";

type WindowSample = Extract<ConversationInsightSample, { kind: "window" }>;
export type ReviewWindow = { round: number; used: number; capacity: number; stale?: boolean } | { observation: WindowSample; stale: boolean };

export function observedWindow(page: ConversationInsightsPage | undefined, currentStartedAt?: string, disconnected?: boolean): ReviewWindow | null {
  const observation = page?.latestWindow?.sample;
  const attempt = page?.latestAttempt;
  if (observation?.kind !== "window") return null;
  return { observation, stale: !!disconnected || (!!attempt && attempt.generation !== observation.generation)
    || (!!currentStartedAt && Date.parse(observation.at) < Date.parse(currentStartedAt)) };
}

export function sampleTime(at: string, locale?: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" }).format(new Date(at));
}
