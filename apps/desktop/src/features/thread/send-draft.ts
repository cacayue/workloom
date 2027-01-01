import type { JSONContent } from "@tiptap/core";
import type { AttachmentRef, ModelSelection, RuntimeMode } from "@workloom/contracts";
import { composerChips } from "./composer-ergonomics";
import type { CrewMixSelection, DraftSession, ThreadInput } from "./draft-store";
import type { LegacyPermissionMarker } from "./legacy-draft-migration";

export type DraftContent = {
  sourceInputId?: string | undefined;
  prompt: string;
  chipDoc?: JSONContent | undefined;
  attachments?: AttachmentRef[];
  crewMix?: CrewMixSelection | undefined;
  selection?: ModelSelection | undefined;
  runtimeMode?: RuntimeMode | undefined;
  legacyPermission?: LegacyPermissionMarker | undefined;
};

export function hasDraftBody(input: Partial<Pick<DraftContent, "prompt" | "chipDoc" | "attachments" | "crewMix">> | undefined): boolean {
  if (!input) return false;
  return !!(
    (input.prompt && /\S/.test(input.prompt)) ||
    input.attachments?.length ||
    composerChips(input.chipDoc).length > 0 ||
    input.crewMix?.selectedPresetIds?.length
  );
}

// Local v1 records can already hold the command and another prompt. Preserve the
// editor-only parts of the original too: wire fragments are not an editable doc.
export interface SendDraft {
  // Conversation preference, independent of the submitted message and its @ references.
  preferredCrewId?: string | null;
  // Legacy true protects user edits even if the text matches the original.
  editedSinceSend?: boolean | "settings";
  submitted?: Pick<DraftContent, "chipDoc" | "crewMix"> & { raw?: string };
  savedDrafts?: DraftContent[];
}

type Input = DraftSession | ThreadInput;
type Command = NonNullable<DraftSession["pending"] | ThreadInput["pendingCommand"]>;

export function startNextDraft(input: Input, command: Command) {
  return {
    submitted: {
      ...(input.prompt !== command.prompt && { raw: input.prompt }),
      chipDoc: input.chipDoc,
      crewMix: input.crewMix,
    },
    prompt: "", chipDoc: undefined, attachments: [], crewMix: undefined,
    ...(input.presetBaseline && { selection: undefined, runtimeMode: undefined, legacyPermission: undefined }),
  };
}

export function originalDoc(input: Input) {
  return input.submitted ? input.submitted.chipDoc : input.editedSinceSend ? undefined : input.chipDoc;
}

export function recoverSubmission<T extends Input>(input: T, command: Command, rejected: boolean): T {
  const original: DraftContent = {
    prompt: input.submitted?.raw ?? command.prompt,
    chipDoc: originalDoc(input),
    attachments: [...(command.attachments ?? [])],
    selection: command.selection,
    runtimeMode: command.policy?.runtimeMode,
    ...(input.legacyPermission ? { legacyPermission: input.legacyPermission } : {}),
    crewMix: input.submitted?.crewMix,
  };
  const next = { ...input };
  if (input.editedSinceSend === "settings") {
    if (input.submitted) Object.assign(next, {
      prompt: original.prompt, chipDoc: original.chipDoc, attachments: original.attachments, crewMix: original.crewMix,
    });
  } else if (!input.editedSinceSend) {
    if (input.submitted) Object.assign(next, original);
  } else if (rejected) {
    // Rejection is not a retry ticket. Keep the original as an editable draft,
    // never as an operation to run when the network comes back.
    next.savedDrafts = [original, ...input.savedDrafts ?? []];
  }
  if (rejected) {
    delete next.submitted;
    delete next.editedSinceSend;
  }
  return next;
}

function contentOf(input: Input): DraftContent {
  const { prompt, chipDoc, attachments, crewMix, selection, runtimeMode, legacyPermission } = input;
  return {
    prompt, chipDoc, attachments: attachments ?? [], crewMix, selection, runtimeMode,
    ...(legacyPermission ? { legacyPermission } : {}),
  };
}

export function promotedInput(current: DraftSession, existing: ThreadInput | undefined): ThreadInput {
  const savedDrafts = [...current.savedDrafts ?? [], ...existing?.savedDrafts ?? []];
  let next = existing ?? { prompt: "" };
  if (current.editedSinceSend) {
    const followUp: DraftContent = current.editedSinceSend === "settings"
      ? { prompt: "", selection: current.selection, runtimeMode: current.runtimeMode }
      : contentOf(current);
    if (!existing) next = followUp;
    else if (followUp.prompt || followUp.attachments?.length || followUp.chipDoc) savedDrafts.push(followUp);
  }
  return { ...next, preferredCrewId: existing?.preferredCrewId === undefined
    ? current.preferredCrewId ?? null : existing.preferredCrewId, ...(savedDrafts.length && { savedDrafts }) };
}

export function exchangeDraft<T extends Input>(input: T, saved: DraftContent): T {
  if (!input.savedDrafts?.includes(saved)) return input;
  const others = input.savedDrafts.filter(item => item !== saved);
  if (hasDraftBody(input) || input.crewMix?.baseCrewId) others.push(contentOf(input));
  const next: T = { ...input, prompt: saved.prompt, chipDoc: saved.chipDoc, attachments: saved.attachments ?? [],
    crewMix: saved.crewMix, selection: saved.selection, runtimeMode: saved.runtimeMode, savedDrafts: others };
  if (saved.legacyPermission) next.legacyPermission = saved.legacyPermission;
  else delete next.legacyPermission;
  if (!others.length) delete next.savedDrafts;
  return next;
}
