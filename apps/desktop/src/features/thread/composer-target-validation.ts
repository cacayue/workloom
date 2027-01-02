import type { JSONContent } from "@tiptap/core";
import { useLayoutEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RUNTIME_ERROR_CODES, type ModelSelection, type RuntimeMode } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { formatApiFailure } from "./thread-failure";
import { composerApi } from "./api";
import { defaultSlashCommands, type ComposerSkillCandidate, type ComposerSlashCommand } from "./composer-trigger";
import { composerChips } from "./composer-ergonomics";
import { skillChipKey, type ReferenceValidationStatus } from "./reference-scope";

function commandName(text: string) {
  const token = text.trim();
  return /^\/[^\s/]+$/u.test(token) ? token : undefined;
}

interface Target {
  runtimeMode: RuntimeMode;
  selection: ModelSelection | undefined;
  cwd: string | undefined;
  workspaceInvalid?: boolean;
  checkout: readonly unknown[];
  isolated: boolean;
  threadId: string | undefined;
  doc: JSONContent | undefined;
  prompt: string;
  browseSkills: boolean;
  browseCommands: boolean;
}

export function useWorkspaceTarget(
  { selection, cwd, checkout, isolated, runtimeMode }: Pick<Target, "selection" | "cwd" | "checkout" | "isolated"> & { runtimeMode?: RuntimeMode },
  { files = [], references = [], enabled = true, includeSkills = true }: { files?: string[]; references?: string[]; enabled?: boolean; includeSkills?: boolean } = {},
) {
  const target = { instanceId: selection?.instanceId ?? "", cwd: cwd ?? "" };
  const execution = selection && runtimeMode ? { selection, policy: { runtimeMode } } : undefined;
  const key = [target, selection?.model, checkout, isolated, execution];
  const uniqueFiles = Array.from(new Set(files));
  const uniqueReferences = Array.from(new Set(references));
  const active = enabled && !!selection && cwd !== undefined;
  const queryKey = ["composer-target", ...key, includeSkills, uniqueFiles, uniqueReferences];
  const query = useQuery({
    queryKey,
    enabled: active,
    queryFn: ({ signal }) => composerApi.workspace({
      ...target, files: uniqueFiles, references: uniqueReferences,
      ...(execution && { execution }),
      ...(execution && !includeSkills && { includeSkills: false }),
    }, signal),
    staleTime: 0, retry: false, refetchOnWindowFocus: true,
  });
  // Keep the validated snapshot for the current key during background refetches (e.g. window focus) so sending never flickers.
  const snapshot = !active || query.isError ? undefined : query.data;
  const skills: ComposerSkillCandidate[] = (snapshot?.skills ?? [])
    .filter(skill => skill.enabled && skill.userInvocable !== false)
    .map(skill => ({ name: skill.name, path: skill.path, description: skill.description ?? "",
      scope: skill.scope === "project" ? "project" : "user" }));
  return { target, key, queryKey, query, snapshot, skills, active };
}

export function useComposerTarget({ runtimeMode, selection, cwd, workspaceInvalid = false, checkout, isolated, threadId, doc, prompt, browseSkills, browseCommands }: Target) {
  const { t } = useTranslation("workbench");
  const { t: errors } = useTranslation("errors");
  const chips = composerChips(doc);
  const fileChips = chips.filter(chip => chip.kind === "file" && typeof chip.value === "string");
  const files = fileChips.map(chip => String(chip.value));
  const references = chips.filter(chip => chip.kind === "thread").map(chip => String(chip.value));
  const selected = chips.filter(chip => chip.kind === "skill");
  const commands: ComposerSlashCommand[] = [...defaultSlashCommands(t)];
  const command = !doc ? commandName(prompt) : undefined;
  const providerCommand = !!command && !commands.some(item => item.name === command);
  const scope = { runtimeMode, selection, cwd, checkout, isolated };
  const needsCheck = providerCommand || files.length > 0 || references.length > 0 || selected.length > 0;
  const { target, key, queryKey, query, snapshot, skills, active } = useWorkspaceTarget(scope, {
    enabled: needsCheck || browseCommands, includeSkills: selected.length > 0,
    files: isolated ? [] : files, references,
  });
  const client = useQueryClient();
  const validationKey = JSON.stringify([key, files, references]);
  const current = useRef<{ key: string } | null>(null);
  useLayoutEffect(() => {
    current.current = { key: validationKey };
    return () => { current.current = null; };
  }, [validationKey]);
  async function retryReference(value: string) {
    const owner = current.current;
    if (!owner || owner.key !== validationKey || !selection || cwd === undefined || query.isFetching ||
      value === threadId || !references.includes(value)) return false;
    // A rejection is evidence about an earlier send, never permission to reuse a cached success.
    const before = client.getQueryState(queryKey)?.dataUpdateCount ?? 0;
    try {
      const result = await query.refetch({ throwOnError: true });
      return current.current === owner && (client.getQueryState(queryKey)?.dataUpdateCount ?? 0) > before &&
        result.isSuccess && result.data.executionChecked === true && !result.data.invalidReferences.includes(value);
    } catch {
      return false;
    }
  }
  // Browsing suggestions must never hold a message behind a catalog read.
  const catalog = useWorkspaceTarget(scope, { enabled: browseSkills && !selected.length });
  const catalogReady = (selected.length ? snapshot : catalog.snapshot)?.skillCatalogStatus === "available";
  const validating = active && needsCheck;
  for (const command of snapshot?.slashCommands ?? []) {
    if (!commands.some(item => item.name === command.name)) commands.push({
      id: command.name, name: command.name, description: command.description ?? "", routing: "provider",
    });
  }
  const checking = validating && !snapshot && query.isFetching;
  const paused = validating && !snapshot && query.fetchStatus === "paused";
  const failed = validating && query.isError && !checking && !paused;
  const code = validating && query.error instanceof ApiClientError ? query.error.errorInfo.code : undefined;
  const loginRequired = code === RUNTIME_ERROR_CODES.ModelUnavailable && query.error instanceof ApiClientError && query.error.errorInfo.params?.reason === "unauthenticated";
  // A failed login probe cannot invalidate a previously proven file issue for this exact query key.
  const independent = loginRequired ? query.data : undefined;
  const workspaceFailed = workspaceInvalid || code === RUNTIME_ERROR_CODES.WorktreeUnavailable || code === RUNTIME_ERROR_CODES.InvalidWorkspacePath;
  const serverWorkspaceFailed = code === RUNTIME_ERROR_CODES.WorktreeUnavailable || code === RUNTIME_ERROR_CODES.InvalidWorkspacePath;

  const validationStatus: ReferenceValidationStatus = loginRequired ? "unchecked" : workspaceFailed
    ? "workspace_failed"
    : !selection || cwd === undefined
      ? "unchecked"
      : checking
        ? "checking"
        : paused
          ? "paused"
          : failed
            ? "failed"
            : snapshot
              ? "ready"
              : "unchecked";

  const fileStatus: ReferenceValidationStatus = isolated && selection && cwd !== undefined && !workspaceFailed && !loginRequired
    ? "isolated" : validationStatus;

  const workspaceReasons: string[] = [];
  const readFailureReasons: string[] = [];
  const allFileReasons: string[] = [];
  const skillReasons: string[] = [];
  const invalidSkillKeys: string[] = [];
  const referenceReasons: string[] = [];
  const invalidReferences: string[] = [];

  if (failed && serverWorkspaceFailed) {
    workspaceReasons.push(formatApiFailure(query.error, errors));
  } else if (failed || paused) {
    readFailureReasons.push(failed ? formatApiFailure(query.error, errors) : t("targetWaitingOnline"));
  } else if (snapshot) {
    if (!isolated) {
      for (const file of snapshot.invalidFiles) {
        allFileReasons.push(t("invalidFile", { file }));
      }
    }

    for (const chip of snapshot.skillCatalogStatus === "available" ? selected : []) {
      const name = String(chip.value);
      const skillPath = typeof chip.skillPath === "string" ? chip.skillPath : undefined;
      if (!skills.some(skill => skill.name === name && (!skillPath || skill.path === skillPath))) {
        skillReasons.push(t("invalidSkill", { name }));
        invalidSkillKeys.push(skillChipKey(name, skillPath));
      }
    }
  }
  for (const file of independent?.invalidFiles ?? []) allFileReasons.push(t("invalidFile", { file }));
  for (const chip of chips.filter(item => item.kind === "thread")) {
    if (chip.value === threadId || (snapshot ?? independent)?.invalidReferences.includes(chip.value) || chip.status === "unavailable") {
      invalidReferences.push(chip.value);
      referenceReasons.push(t("invalidReference", { name: chip.label }));
    }
  }

  const reasons = [...workspaceReasons, ...readFailureReasons, ...allFileReasons, ...skillReasons, ...referenceReasons];
  // Execution mentions also depend on the rendered selection. Never submit a new one against stale state.
  function coversSubmission(text: string, next?: JSONContent) {
    if ((!next ? commandName(text) : undefined) !== command) return false;
    return composerChips(next).every(chip => chips.some(checked =>
      chip.kind === checked.kind && chip.value === checked.value &&
      (chip.kind !== "skill" || (chip.skillPath ?? "") === (checked.skillPath ?? "")) &&
      (chip.kind !== "target" || chip.target === checked.target)));
  }
  return {
    loginRequired,
    blocked: !selection || cwd === undefined || workspaceInvalid || (needsCheck && !snapshot) ||
      (!!selected.length && snapshot?.skillCatalogStatus !== "available"),
    unknownCommand: providerCommand && !!snapshot && !commands.some(item => item.name === command),
    skillUnavailable: snapshot?.skillCatalogStatus === "unavailable" ||
      (catalog.active && (catalog.query.isError || catalog.snapshot?.skillCatalogStatus === "unavailable")),
    invalidReferences,
    workspaceFailure: workspaceReasons[0],
    modelFailure: code === RUNTIME_ERROR_CODES.ModelUnavailable ? readFailureReasons[0] : undefined,
    readFailure: readFailureReasons[0],
    referenceFailure: allFileReasons[0] ?? skillReasons[0] ?? referenceReasons[0],
    hasReferences: !!(files.length || selected.length || references.length),
    invalidFiles: fileStatus === "ready" ? snapshot?.invalidFiles : undefined,
    invalidSkillKeys: validationStatus === "ready" ? Array.from(new Set(invalidSkillKeys)) : [],
    fileStatus,
    validationStatus,
    commands,
    skills: selected.length ? skills : catalog.skills,
    reasons,
    target,
    coversSubmission,
    key: JSON.stringify(key),
    catalogReady,
    paused,
    retrying: active && query.isFetching,
    retryingSkills: selected.length ? query.isFetching : catalog.query.isFetching,
    workspaceFailed: serverWorkspaceFailed,
    unavailable: code === RUNTIME_ERROR_CODES.WorktreeUnavailable,
    failed,
    retry: () => { if (active) void query.refetch(); },
    retrySkills: () => {
      if (selected.length && active) void query.refetch();
      else if (catalog.active) void catalog.query.refetch();
    },
    checking, validationKey, retryReference,
  };
}
