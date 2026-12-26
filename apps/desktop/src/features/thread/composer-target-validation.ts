import type { JSONContent } from "@tiptap/core";
import { useQuery } from "@tanstack/react-query";
import { RUNTIME_ERROR_CODES, type ModelSelection } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { formatApiFailure } from "./thread-failure";
import { composerApi } from "./api";
import { defaultSlashCommands, type ComposerSkillCandidate, type ComposerSlashCommand } from "./composer-trigger";
import { composerChips } from "./composer-ergonomics";

interface Target {
  selection: ModelSelection | undefined;
  cwd: string | undefined;
  checkout: readonly unknown[];
  isolated: boolean;
  threadId: string | undefined;
  doc: JSONContent | undefined;
}

export function useWorkspaceTarget(
  { selection, cwd, checkout, isolated }: Pick<Target, "selection" | "cwd" | "checkout" | "isolated">,
  files: string[] = [], references: string[] = [],
) {
  const target = { instanceId: selection?.instanceId ?? "", cwd: cwd ?? "" };
  const key = [target, selection?.model, checkout, isolated];
  const query = useQuery({
    queryKey: ["composer-target", ...key, files, references],
    enabled: !!selection && cwd !== undefined,
    queryFn: ({ signal }) => composerApi.workspace({ ...target, files, references }, signal),
    staleTime: 0, retry: false,
  });
  // Keep the validated snapshot for the current key during background refetches (e.g. window focus) so sending never flickers.
  const snapshot = query.isError || !selection || cwd === undefined ? undefined : query.data;
  const skills: ComposerSkillCandidate[] = (snapshot?.skills ?? [])
    .filter(skill => skill.enabled && skill.userInvocable !== false)
    .map(skill => ({ name: skill.name, path: skill.path, description: skill.description ?? "",
      scope: skill.scope === "project" ? "project" : "user" }));
  return { target, key, query, snapshot, skills };
}

export function useComposerTarget({ selection, cwd, checkout, isolated, threadId, doc }: Target) {
  const { t } = useTranslation("workbench");
  const { t: errors } = useTranslation("errors");
  const chips = composerChips(doc);
  const files = chips.filter(chip => chip.kind === "file").map(chip => String(chip.value));
  const references = chips.filter(chip => chip.kind === "thread").map(chip => String(chip.value));
  const selected = chips.filter(chip => chip.kind === "skill");
  const { target, key, query, snapshot, skills } = useWorkspaceTarget({ selection, cwd, checkout, isolated }, files, references);
  const commands: ComposerSlashCommand[] = [...defaultSlashCommands(t)];
  for (const command of snapshot?.slashCommands ?? []) {
    if (!commands.some(item => item.name === command.name)) commands.push({
      id: command.name, name: command.name, description: command.description ?? "", routing: "provider",
    });
  }
  const reasons: string[] = [];
  const referenceReasons: string[] = [];
  const needsCheck = files.length > 0 || references.length > 0 || selected.length > 0;
  const checking = needsCheck && !snapshot && query.isFetching;
  const paused = needsCheck && !snapshot && query.fetchStatus === "paused";
  const failed = query.isError && !checking && !paused;
  const code = query.error instanceof ApiClientError ? query.error.errorInfo.code : undefined;
  if (failed && (code === RUNTIME_ERROR_CODES.WorktreeUnavailable || code === RUNTIME_ERROR_CODES.InvalidWorkspacePath)) {
    reasons.push(formatApiFailure(query.error, errors));
  } else if (needsCheck && !snapshot && !checking) {
    reasons.push(t(paused ? "targetWaitingOnline" : "targetUnavailable"));
  } else if (snapshot) {
    for (const file of isolated ? files : snapshot.invalidFiles) reasons.push(t("invalidFile", { file }));
    for (const chip of selected) {
      if (!skills.some(skill => skill.name === chip.value && (!chip.skillPath || skill.path === chip.skillPath)))
        reasons.push(t("invalidSkill", { name: chip.value }));
    }
  }
  for (const chip of chips.filter(item => item.kind === "thread")) {
    if (chip.value === threadId || snapshot?.invalidReferences.includes(chip.value))
      referenceReasons.push(t("invalidReference", { name: chip.label }));
  }
  // Execution mentions also depend on the rendered selection. Never submit a new one against stale state.
  function coversSubmission(next?: JSONContent) {
    return composerChips(next).every(chip => chips.some(checked =>
      chip.kind === checked.kind && chip.value === checked.value &&
      (chip.kind !== "skill" || (chip.skillPath ?? "") === (checked.skillPath ?? "")) &&
      (chip.kind !== "target" || chip.target === checked.target)));
  }
  return { commands, skills, reasons: [...reasons, ...referenceReasons], referenceReasons, target, coversSubmission, key: JSON.stringify(key),
    checking, validationKey: JSON.stringify([key, files, references]),
    workspaceFailed: code === RUNTIME_ERROR_CODES.WorktreeUnavailable || code === RUNTIME_ERROR_CODES.InvalidWorkspacePath,
    unavailable: code === RUNTIME_ERROR_CODES.WorktreeUnavailable, failed, retry: query.refetch };
}
