import type { ThreadInput } from "@workloom/contracts";
import { userCitationSource } from "../../shared/citation-source.ts";
import type { threadInputs } from "./schema.ts";

export function toThreadInput(row: typeof threadInputs.$inferSelect): ThreadInput {
  const citationSource = userCitationSource(row);
  const policy = row.policyJson;
  return {
    id: row.id, threadId: row.threadId, deliveryMode: row.deliveryMode, status: row.status,
    position: row.position, prompt: row.prompt, selection: row.selectionJson,
    policy: policy === null ? null : {
      ...(policy.runtimeMode !== undefined && { runtimeMode: policy.runtimeMode }),
      ...(policy.interactionMode !== undefined && { interactionMode: policy.interactionMode }),
    },
    ...(citationSource && { citationSource }),
    ...(row.referencesJson && { references: row.referencesJson }),
    ...(row.promptFragmentsJson?.length && { promptFragments: row.promptFragmentsJson }),
    ...(row.executionMentionsJson?.length && { executionMentions: row.executionMentionsJson }),
    ...(row.mainPresetJson && { mainPreset: row.mainPresetJson }),
    attachments: row.attachmentsJson, createdAt: row.createdAt, updatedAt: row.updatedAt,
    targetRunId: row.targetRunId, lastPreflightError: row.lastPreflightErrorJson,
    // SQLite's input_source constraint pairs the discriminator with its metadata.
    ...(row.sourceKind === "user" ? { sourceKind: row.sourceKind, continuation: null, ...(row.retryOfInputId && { retryOfInputId: row.retryOfInputId }) }
      : row.sourceKind === "continuation" ? { sourceKind: row.sourceKind, continuation: row.continuationJson! }
      : { sourceKind: row.sourceKind, continuation: null, delegationResult: row.delegationMetaJson![0]!, delegationResults: row.delegationMetaJson! }),
  };
}
