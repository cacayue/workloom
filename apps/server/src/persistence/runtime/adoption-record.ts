import { desc, eq, inArray, or } from "drizzle-orm";
import type {
  Attempt,
  ExecutionAdoptionRecord,
  ModelSelection,
  PresetSourceVersion,
  Run,
  RuntimeMode,
} from "@workloom/contracts";
import type { FrozenDelegationAdoptionSnapshot } from "../../shared/ports/delegations.ts";
import type { SqliteDb } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { attempts, delegations, runs, threadInputs } from "./schema.ts";
import { extractSkillMentions, skillMentionText, skillReceipt, type SelectedSkillInput } from "./skill-receipt.ts";

export function isAttemptConfirmed(attempt: Pick<Attempt, "dispatch" | "native">): boolean {
  return attempt.dispatch.kind === "possiblyDelivered" && attempt.native.kind !== "unobserved";
}

export function isAttemptRowConfirmed(
  row: Pick<typeof attempts.$inferSelect, "dispatchKind" | "providerTurnId">,
): boolean {
  return row.dispatchKind === "possiblyDelivered" && row.providerTurnId !== null;
}

export interface ProjectedDelegationAdoption {
  readonly presetId?: string;
  readonly presetSource?: PresetSourceVersion;
  readonly adoption: ExecutionAdoptionRecord;
}

type DelegationAdoptionSourceRow = Pick<
  typeof delegations.$inferSelect,
  | "id"
  | "boundRunId"
  | "boundAttemptId"
  | "requestedTargetJson"
  | "actualTargetJson"
  | "runtimeMode"
  | "presetSourceJson"
  | "adoptionSnapshotJson"
  | "adoptionSettledJson"
>;

export function readDelegationAdoptions(
  db: SqliteDb,
  rows: readonly DelegationAdoptionSourceRow[],
): Map<string, ProjectedDelegationAdoption> {
  const result = new Map<string, ProjectedDelegationAdoption>();
  if (!rows.length) return result;

  const unsettledRows = rows.filter(row => !row.adoptionSettledJson && row.adoptionSnapshotJson);
  const runIds = [...new Set(unsettledRows.flatMap(row => (row.boundRunId ? [row.boundRunId] : [])))];
  const runContextById = runIds.length
    ? new Map(db.select({ id: runs.id, firstContextJson: runs.firstContextJson }).from(runs)
      .where(inArray(runs.id, runIds)).all().map(r => [r.id, r.firstContextJson]))
    : new Map<string, typeof runs.$inferSelect.firstContextJson>();

  const attemptIds = [...new Set(unsettledRows.flatMap(row => (row.boundAttemptId ? [row.boundAttemptId] : [])))];
  const attemptConfirmedById = attemptIds.length
    ? new Map(
      db.select({
        id: attempts.id,
        dispatchKind: attempts.dispatchKind,
        providerTurnId: attempts.providerTurnId,
      }).from(attempts).where(inArray(attempts.id, attemptIds)).all()
        .map(a => [a.id, isAttemptRowConfirmed(a)]),
    )
    : new Map<string, boolean>();

  for (const row of rows) {
    const settled = row.adoptionSettledJson;
    if (settled) {
      const presetSource = settled.presetSource ?? row.presetSourceJson ?? undefined;
      result.set(row.id, {
        ...(presetSource && {
          presetId: presetSource.presetId,
          presetSource,
        }),
        adoption: settled,
      });
      continue;
    }

    const snapshot = row.adoptionSnapshotJson;
    if (!snapshot) continue;

    const runContext = row.boundRunId ? runContextById.get(row.boundRunId) : undefined;
    const confirmed = row.boundAttemptId !== null && attemptConfirmedById.get(row.boundAttemptId) === true;
    const actualTarget = confirmed
      ? (row.actualTargetJson !== null ? JSON.parse(row.actualTargetJson) as ModelSelection : runContext?.selection ?? null)
      : null;
    const actualRuntimeMode = confirmed ? (runContext?.policy.runtimeMode ?? row.runtimeMode) : undefined;
    const presetSource = snapshot.presetSource ?? row.presetSourceJson ?? undefined;
    const adoption: ExecutionAdoptionRecord = {
      requestedTarget: snapshot.requestedTarget,
      actualTarget,
      requestedRuntimeMode: snapshot.requestedRuntimeMode,
      ...(actualRuntimeMode !== undefined && { actualRuntimeMode }),
      ...(presetSource && { presetSource }),
      skills: (snapshot.selectedSkills ?? []).map(skill => ({
        name: skill.name,
        selected: true,
        source: skill.source,
        status: "unknown",
      })),
      ...(snapshot.refs?.length && { refs: [...snapshot.refs] }),
      cwd: snapshot.cwd,
      ...(snapshot.reselectionReason && { reselectionReason: snapshot.reselectionReason }),
    };
    result.set(row.id, {
      ...(presetSource && {
        presetId: presetSource.presetId,
        presetSource,
      }),
      adoption,
    });
  }
  return result;
}

export function readDelegationAdoptionSnapshot(
  db: SqliteDb,
  runId: string,
  inputId: string,
): FrozenDelegationAdoptionSnapshot | null {
  const row = db.select({ adoptionSnapshotJson: delegations.adoptionSnapshotJson })
    .from(delegations)
    .where(or(eq(delegations.boundRunId, runId), eq(delegations.followUpInputId, inputId)))
    .orderBy(desc(delegations.createdAt), desc(delegations.id))
    .get();
  return row?.adoptionSnapshotJson ?? null;
}

export function buildRunAdoptionAndReceipt(
  db: SqliteDb,
  row: typeof runs.$inferSelect,
  _status: Exclude<Run["status"], "queued">,
  adoptedSkills?: readonly string[],
  attemptRef?: { readonly attempt?: Attempt; readonly boundAttemptId?: string | null },
): {
  readonly skillReceipt: { readonly skills: { readonly name: string; readonly status: "adopted" | "unknown" }[] } | null;
  readonly adoption?: ExecutionAdoptionRecord;
} {
  const inputRow = db.select({
    prompt: threadInputs.prompt,
    selectionJson: threadInputs.selectionJson,
    policyJson: threadInputs.policyJson,
    mainPresetJson: threadInputs.mainPresetJson,
    promptFragments: threadInputs.promptFragmentsJson,
  }).from(threadInputs).where(eq(threadInputs.id, row.inputId)).get();
  const prompt = skillMentionText(inputRow?.prompt ?? "", inputRow?.promptFragments);

  let presetSource: PresetSourceVersion | undefined;
  let refs: string[] | undefined;
  let requestedTarget: ModelSelection | undefined;
  let requestedRuntimeMode: RuntimeMode | undefined;
  let reselectionReason: string | undefined;
  const selectedSkills: SelectedSkillInput[] = [];
  for (const fragment of inputRow?.promptFragments ?? []) {
    if (fragment.kind === "skill") selectedSkills.push({ name: fragment.name, source: "explicit" });
  }
  let hasPresetOrDelegation = false;

  const mainPreset = inputRow?.mainPresetJson;
  if (mainPreset) {
    hasPresetOrDelegation = true;
    presetSource = mainPreset.preset;
    refs = mainPreset.refs ? [...mainPreset.refs] : undefined;
    for (const skill of mainPreset.skills ?? []) {
      selectedSkills.push({ name: skill.name, source: "preset" });
    }
    if (mainPreset.prompt) {
      for (const name of extractSkillMentions(mainPreset.prompt)) {
        selectedSkills.push({ name, source: "prompt" });
      }
    }
  }

  const delegationSnapshot = readDelegationAdoptionSnapshot(db, row.id, row.inputId);
  if (delegationSnapshot) {
    hasPresetOrDelegation = true;
    presetSource = delegationSnapshot.presetSource;
    refs = delegationSnapshot.refs ? [...delegationSnapshot.refs] : undefined;
    requestedTarget = delegationSnapshot.requestedTarget;
    requestedRuntimeMode = delegationSnapshot.requestedRuntimeMode;
    reselectionReason = delegationSnapshot.reselectionReason;
    for (const skill of delegationSnapshot.selectedSkills ?? []) {
      selectedSkills.push({ name: skill.name, source: skill.source });
    }
  }

  let effectiveAttempt: Attempt | undefined = attemptRef?.attempt;
  if (!effectiveAttempt) {
    if (attemptRef && "boundAttemptId" in attemptRef) {
      if (attemptRef.boundAttemptId) {
        const boundRow = db.select().from(attempts).where(eq(attempts.id, attemptRef.boundAttemptId)).get();
        if (boundRow) effectiveAttempt = rowToAttempt(boundRow);
      }
    } else {
      const latestRow = db.select().from(attempts).where(eq(attempts.runId, row.id))
        .orderBy(desc(attempts.dispatchedAt), desc(attempts.id)).get();
      if (latestRow) effectiveAttempt = rowToAttempt(latestRow);
    }
  }
  const confirmed = effectiveAttempt !== undefined && isAttemptConfirmed(effectiveAttempt);

  const receipt = skillReceipt(prompt, confirmed ? adoptedSkills : undefined, selectedSkills);
  const skills = receipt?.skills ?? [];
  const entries = receipt?.entries ?? [];

  const runSkillReceipt = skills.length ? { skills } : null;
  if (!hasPresetOrDelegation && entries.length === 0) {
    return { skillReceipt: runSkillReceipt };
  }

  const adoption: ExecutionAdoptionRecord = {
    requestedTarget: requestedTarget ?? inputRow?.selectionJson ?? row.firstContextJson.selection,
    actualTarget: confirmed ? row.firstContextJson.selection : null,
    requestedRuntimeMode: requestedRuntimeMode ?? inputRow?.policyJson?.runtimeMode ?? row.firstContextJson.policy.runtimeMode,
    ...(confirmed && { actualRuntimeMode: row.firstContextJson.policy.runtimeMode }),
    ...(presetSource && { presetSource }),
    skills: entries,
    ...(refs?.length && { refs }),
    cwd: row.firstContextJson.policy.cwd,
    ...(reselectionReason && { reselectionReason }),
  };

  return { skillReceipt: runSkillReceipt, adoption };
}
