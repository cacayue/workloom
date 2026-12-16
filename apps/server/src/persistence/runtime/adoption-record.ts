import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type {
  Attempt,
  ExecutionAdoptionRecord,
  ModelSelection,
  PresetSourceVersion,
  Run,
  RuntimeMode,
  ThreadChange,
} from "@workloom/contracts";
import type { SqliteDb, WriteTxDb } from "../sqlite.ts";
import { rowToAttempt } from "./attempt-row.ts";
import { attempts, type delegations, runs, threadEvents, threadInputs } from "./schema.ts";
import { extractSkillMentions, skillReceipt, type SelectedSkillInput } from "./skill-receipt.ts";
import { appendThreadEvent } from "./thread-events.ts";

export function isAttemptConfirmed(attempt: Pick<Attempt, "dispatch" | "native">): boolean {
  return attempt.dispatch.kind === "possiblyDelivered" && attempt.native.kind !== "unobserved";
}

export function isAttemptRowConfirmed(
  row: Pick<typeof attempts.$inferSelect, "dispatchKind" | "providerTurnId">,
): boolean {
  return row.dispatchKind === "possiblyDelivered" && row.providerTurnId !== null;
}

interface FrozenSelectedSkill {
  readonly name: string;
  readonly source: "explicit" | "preset" | "prompt";
  readonly scope?: string;
  readonly path?: string;
}

export interface FrozenDelegationAdoptionSnapshot {
  readonly requestedTarget: ModelSelection;
  readonly requestedRuntimeMode: RuntimeMode;
  readonly presetSource?: PresetSourceVersion;
  readonly presetPrompt?: string;
  readonly selectedSkills?: readonly FrozenSelectedSkill[];
  readonly refs?: readonly string[];
  readonly cwd: string;
  readonly reselectionReason?: string;
}

export function writeDelegationAdoptionSnapshot(
  tx: WriteTxDb,
  input: {
    readonly delegationId: string;
    readonly childThreadId: string;
    readonly inputId: string;
    readonly runId: string | null;
    readonly snapshot: FrozenDelegationAdoptionSnapshot;
    readonly at: string;
  },
) {
  const { snapshot } = input;
  appendThreadEvent(tx, input.childThreadId, {
    kind: "systemMarkerRecorded",
    marker: {
      markerKind: "delegation_adoption",
      delegationId: input.delegationId,
      inputId: input.inputId,
      runId: input.runId,
      ...(snapshot.presetSource && { presetSource: snapshot.presetSource }),
      ...(snapshot.presetPrompt !== undefined && { presetPrompt: snapshot.presetPrompt }),
      ...(snapshot.selectedSkills?.length && { skills: snapshot.selectedSkills.map(s => ({ ...s })) }),
      ...(snapshot.refs?.length && { refs: [...snapshot.refs] }),
      requestedTarget: snapshot.requestedTarget,
      requestedRuntimeMode: snapshot.requestedRuntimeMode,
      cwd: snapshot.cwd,
      ...(snapshot.reselectionReason && { reselectionReason: snapshot.reselectionReason }),
    },
  }, input.at);
}

export function writeDelegationAdoptionSettled(
  tx: WriteTxDb,
  input: {
    readonly delegationId: string;
    readonly childThreadId: string;
    readonly runId: string | null;
    readonly attemptId: string | null;
    readonly adoption: ExecutionAdoptionRecord;
    readonly at: string;
  },
) {
  appendThreadEvent(tx, input.childThreadId, {
    kind: "systemMarkerRecorded",
    marker: {
      markerKind: "delegation_adoption_settled",
      delegationId: input.delegationId,
      runId: input.runId,
      attemptId: input.attemptId,
      adoption: input.adoption,
    },
  }, input.at);
}

export interface ProjectedDelegationAdoption {
  readonly presetId?: string;
  readonly presetSource?: PresetSourceVersion;
  readonly adoption: ExecutionAdoptionRecord;
}

type DelegationAdoptionSourceRow = Pick<
  typeof delegations.$inferSelect,
  "id" | "childThreadId" | "boundRunId" | "boundAttemptId" | "requestedTargetJson" | "actualTargetJson" | "runtimeMode"
>;

type DelegationAdoptionMarker = Extract<
  Extract<ThreadChange, { kind: "systemMarkerRecorded" }>["marker"],
  { markerKind: "delegation_adoption" }
>;

export function readDelegationAdoptions(
  db: SqliteDb,
  rows: readonly DelegationAdoptionSourceRow[],
): Map<string, ProjectedDelegationAdoption> {
  const result = new Map<string, ProjectedDelegationAdoption>();
  if (!rows.length) return result;

  const childIds = [...new Set(rows.map(row => row.childThreadId))];
  const markerRows = db.select({ payloadJson: threadEvents.payloadJson }).from(threadEvents).where(and(
    inArray(threadEvents.threadId, childIds),
    eq(threadEvents.eventType, "systemMarkerRecorded"),
  )).orderBy(asc(threadEvents.seq)).all();

  const snapshotById = new Map<string, DelegationAdoptionMarker>();
  const settledById = new Map<string, ExecutionAdoptionRecord>();
  for (const row of markerRows) {
    try {
      const parsed = JSON.parse(row.payloadJson) as Extract<ThreadChange, { kind: "systemMarkerRecorded" }>;
      if (parsed.marker.markerKind === "delegation_adoption_settled") {
        settledById.set(parsed.marker.delegationId, parsed.marker.adoption);
      } else if (parsed.marker.markerKind === "delegation_adoption") {
        snapshotById.set(parsed.marker.delegationId, parsed.marker);
      }
    } catch {
      // Ignore malformed legacy payloads.
    }
  }

  const runIds = [...new Set(rows.flatMap(row => (row.boundRunId ? [row.boundRunId] : [])))];
  const runContextById = runIds.length
    ? new Map(db.select({ id: runs.id, firstContextJson: runs.firstContextJson }).from(runs)
      .where(inArray(runs.id, runIds)).all().map(r => [r.id, r.firstContextJson]))
    : new Map<string, typeof runs.$inferSelect.firstContextJson>();

  const attemptIds = [...new Set(rows.flatMap(row => (row.boundAttemptId ? [row.boundAttemptId] : [])))];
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
    const settled = settledById.get(row.id);
    if (settled) {
      result.set(row.id, {
        ...(settled.presetSource && {
          presetId: settled.presetSource.presetId,
          presetSource: settled.presetSource,
        }),
        adoption: settled,
      });
      continue;
    }

    const snapshot = snapshotById.get(row.id);
    if (!snapshot) continue;

    const runContext = row.boundRunId ? runContextById.get(row.boundRunId) : undefined;
    const confirmed = row.boundAttemptId !== null && attemptConfirmedById.get(row.boundAttemptId) === true;
    const actualTarget = confirmed
      ? (row.actualTargetJson !== null ? JSON.parse(row.actualTargetJson) as ModelSelection : runContext?.selection ?? null)
      : null;
    const actualRuntimeMode = confirmed ? (runContext?.policy.runtimeMode ?? row.runtimeMode) : undefined;
    const adoption: ExecutionAdoptionRecord = {
      requestedTarget: snapshot.requestedTarget,
      actualTarget,
      requestedRuntimeMode: snapshot.requestedRuntimeMode,
      ...(actualRuntimeMode !== undefined && { actualRuntimeMode }),
      ...(snapshot.presetSource && { presetSource: snapshot.presetSource }),
      skills: (snapshot.skills ?? []).map(skill => ({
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
      ...(snapshot.presetSource && {
        presetId: snapshot.presetSource.presetId,
        presetSource: snapshot.presetSource,
      }),
      adoption,
    });
  }
  return result;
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
  }).from(threadInputs).where(eq(threadInputs.id, row.inputId)).get();
  const prompt = inputRow?.prompt ?? "";

  let presetSource: PresetSourceVersion | undefined;
  let refs: string[] | undefined;
  let requestedTarget: ModelSelection | undefined;
  let requestedRuntimeMode: RuntimeMode | undefined;
  let reselectionReason: string | undefined;
  const selectedSkills: SelectedSkillInput[] = [];
  let hasPresetOrDelegation = false;

  for (const eventRow of db.select({ payloadJson: threadEvents.payloadJson }).from(threadEvents)
    .where(and(eq(threadEvents.threadId, row.threadId), eq(threadEvents.eventType, "systemMarkerRecorded")))
    .orderBy(asc(threadEvents.seq)).all()) {
    const parsed = JSON.parse(eventRow.payloadJson) as Extract<ThreadChange, { kind: "systemMarkerRecorded" }>;
    const marker = parsed.marker;
    if (marker.markerKind === "main_preset_applied" && marker.inputId === row.inputId) {
      hasPresetOrDelegation = true;
      presetSource = marker.preset;
      refs = marker.refs ? [...marker.refs] : undefined;
      for (const skill of marker.skills ?? []) {
        selectedSkills.push({ name: skill.name, source: "preset" });
      }
      if (marker.prompt) {
        for (const name of extractSkillMentions(marker.prompt)) {
          selectedSkills.push({ name, source: "prompt" });
        }
      }
    } else if (marker.markerKind === "delegation_adoption" && marker.inputId === row.inputId) {
      hasPresetOrDelegation = true;
      presetSource = marker.presetSource;
      refs = marker.refs ? [...marker.refs] : undefined;
      requestedTarget = marker.requestedTarget;
      requestedRuntimeMode = marker.requestedRuntimeMode;
      reselectionReason = marker.reselectionReason;
      for (const skill of marker.skills ?? []) {
        selectedSkills.push({ name: skill.name, source: skill.source });
      }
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
