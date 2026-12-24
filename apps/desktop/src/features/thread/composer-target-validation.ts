import type { JSONContent } from "@tiptap/core";
import { useQuery } from "@tanstack/react-query";
import { RUNTIME_ERROR_CODES, type ModelSelection } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { formatApiFailure } from "./thread-failure";
import { composerApi } from "./api";
import { defaultSlashCommands, type ComposerSkillCandidate, type ComposerSlashCommand } from "./composer-trigger";

export function composerChips(doc?: JSONContent) {
  return (doc?.content ?? []).flatMap(block => block.content ?? [])
    .filter(node => node.type === "composerChip" && node.attrs)
    .map(node => node.attrs!);
}

interface Target {
  selection: ModelSelection | undefined;
  cwd: string | undefined;
  checkout: readonly unknown[];
  isolated: boolean;
  threadId: string | undefined;
  prompt: string;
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
  const snapshot = query.isError || cwd === undefined ? undefined : query.data;
  const skills: ComposerSkillCandidate[] = (snapshot?.skills ?? [])
    .filter(skill => skill.enabled && skill.userInvocable !== false && !(isolated && skill.scope === "project"))
    .map(skill => ({ name: skill.name, path: skill.path, description: skill.description ?? "",
      scope: skill.scope === "project" ? "project" : "user" }));
  return { target, key, query, snapshot, skills };
}

export function useComposerTarget({ selection, cwd, checkout, isolated, threadId, prompt, doc }: Target) {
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
  const token = /^\s*(\/[\w-]+)(?=\s|$)/.exec(prompt)?.[1];
  const command = commands.find(item => item.name === token);
  const reasons: string[] = [];
  const needsCheck = files.length || references.length || selected.length || (token && command?.routing !== "local");
  const code = query.error instanceof ApiClientError ? query.error.errorInfo.code : undefined;
  if (query.isError && (code === RUNTIME_ERROR_CODES.WorktreeUnavailable || code === RUNTIME_ERROR_CODES.InvalidWorkspacePath)) {
    reasons.push(formatApiFailure(query.error, errors));
  } else if (needsCheck && !snapshot) {
    reasons.push(query.isFetching ? t("checkingInputs") : t("targetUnavailable"));
  } else if (snapshot) {
    for (const file of isolated ? files : snapshot.invalidFiles) reasons.push(t("invalidFile", { file }));
    for (const chip of selected) {
      if (!skills.some(skill => skill.name === chip.value && (!chip.skillPath || skill.path === chip.skillPath)))
        reasons.push(t("invalidSkill", { name: chip.value }));
    }
    for (const chip of chips.filter(item => item.kind === "thread")) {
      if (isolated || chip.value === threadId || snapshot.invalidReferences.includes(chip.value))
        reasons.push(t("invalidReference", { name: chip.label }));
    }
    if (token && !command) reasons.push(t("invalidCommand", { name: token }));
  }
  if (command && prompt.trim() !== token) reasons.push(t("standaloneCommand"));
  return { commands, skills, command, reasons, target, key: JSON.stringify(key),
    unavailable: code === RUNTIME_ERROR_CODES.WorktreeUnavailable, failed: query.isError, retry: query.refetch };
}
