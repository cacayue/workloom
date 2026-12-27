import type { ConversationInsightSample, ConversationInsightsPage, ConversationInsightsQuery, ThreadId } from "@workloom/contracts";

export type InsightObservation = {
  threadId: ThreadId;
  instanceId: string;
  providerThreadId: string;
  sample: ConversationInsightSample;
};

export interface ConversationInsightsStore {
  observe(observation: InsightObservation): void;
  read(query: ConversationInsightsQuery): ConversationInsightsPage;
}
