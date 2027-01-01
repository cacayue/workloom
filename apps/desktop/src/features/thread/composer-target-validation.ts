import type { JSONContent } from "@tiptap/core";
import { useQuery } from "@tanstack/react-query";
import { RUNTIME_ERROR_CODES, type ModelSelection, type RuntimeMode } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "@/api/orpc-client";
import { formatApiFailure } from "./thread-failure";
import { composerApi } from "./api";
import { defaultSlashCommands, type ComposerSkillCandidate, type ComposerSlashCommand } from "./composer-trigger";
import { composerChips } from "./composer-ergonomics";
import { skillChipKey, type ReferenceValidationStatus } from "./reference-scope";

interface Target {
  runtimeMode: RuntimeMode;
  selection: ModelSelection | undefined;
  cwd: string | undefined;
  workspaceInvalid?: boolean;
  checkout: readonly unknown[];
  isolated: boolean;
  threadId: string | undefined;
  doc: JSONContent | undefined;
}

export function useWorkspaceTarget(
  { selection, cwd, checkout, isolated, runtimeMode }: Pick<Target, "selection" | "cwd" | "checkout" | "isolated"> & { runtimeMode?: RuntimeMode },
  files: string[] = [], references: string[] = [],
) {
  const target = { instanceId: selection?.instanceId ?? "", cwd: cwd ?? "" };
  const execution = selection && runtimeMode ? { selection, policy: { runtimeMode } } : undefined;
  const key = [target, selection?.model, checkout, isolated, execution];
  const uniqueFiles = Array.from(new Set(files));
  const uniqueReferences = Array.from(new Set(references));
  const query = useQuery({
    queryKey: ["composer-target", ...key, uniqueFiles, uniqueReferences],
    enabled: !!selection && cwd !== undefined,
    queryFn: ({ signal }) => composerApi.workspace({ ...target, ...(execution && { execution }), files: uniqueFiles, references: uniqueReferences }, signal),
    staleTime: 0, retry: false, refetchOnWindowFocus: true,
  });
  // Keep the validated snapshot for the current key during background refetches (e.g. window focus) so sending never flickers.
  const snapshot = query.isError || !selection || cwd === undefined ? undefined : query.data;
  const skills: ComposerSkillCandidate[] = (snapshot?.skills ?? [])
    .filter(skill => skill.enabled && skill.userInvocable !== false)
    .map(skill => ({ name: skill.name, path: skill.path, description: skill.description ?? "",
      scope: skill.scope === "project" ? "project" : "user" }));
  return { target, key, query, snapshot, skills };
}

export function useComposerTarget({ runtimeMode, selection, cwd, workspaceInvalid = false, checkout, isolated, threadId, doc }: Target) {
  const { t } = useTranslation("workbench");
  const { t: errors } = useTranslation("errors");
  const chips = composerChips(doc);
  const fileChips = chips.filter(chip => chip.kind === "file" && typeof chip.value === "string");
  const files = fileChips.map(chip => String(chip.value));
  const renderedFilePaths = new Set(files);
  const references = chips.filter(chip => chip.kind === "thread").map(chip => String(chip.value));
  const selected = chips.filter(chip => chip.kind === "skill");
  const { target, key, query, snapshot, skills } = useWorkspaceTarget({ runtimeMode, selection, cwd, checkout, isolated }, isolated ? [] : files, references);
  const commands: ComposerSlashCommand[] = [...defaultSlashCommands(t)];
  for (const command of snapshot?.slashCommands ?? []) {
    if (!commands.some(item => item.name === command.name)) commands.push({
      id: command.name, name: command.name, description: command.description ?? "", routing: "provider",
    });
  }
  // The combined response also verifies the workspace and instance, even for plain text.
  const checking = !snapshot && query.isFetching;
  const paused = !snapshot && query.fetchStatus === "paused";
  const failed = query.isError && !checking && !paused;
  const code = query.error instanceof ApiClientError ? query.error.errorInfo.code : undefined;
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

  const fileStatus: ReferenceValidationStatus = loginRequired ? "unchecked" : workspaceFailed
    ? "workspace_failed"
    : !selection || cwd === undefined
      ? "unchecked"
      : isolated
        ? "isolated"
        : files.length === 0
          ? validationStatus
          : checking
            ? "checking"
            : paused
              ? "paused"
              : failed
                ? "failed"
                : snapshot
                  ? "ready"
                  : "unchecked";

  const workspaceReasons: string[] = [];
  const readFailureReasons: string[] = [];
  const allFileReasons: string[] = [];
  const uncoveredFileReasons: string[] = [];
  const coveredInvalidFiles: string[] = [];
  const skillReasons: string[] = [];
  const invalidSkillKeys: string[] = [];
  const referenceReasons: string[] = [];

  if (failed && serverWorkspaceFailed) {
    workspaceReasons.push(formatApiFailure(query.error, errors));
  } else if (!snapshot && !checking) {
    readFailureReasons.push(failed ? formatApiFailure(query.error, errors) : t(paused ? "targetWaitingOnline" : "targetUnavailable"));
  } else if (snapshot) {
    if (!isolated) {
      for (const file of snapshot.invalidFiles) {
        allFileReasons.push(t("invalidFile", { file }));
        if (renderedFilePaths.has(file)) {
          coveredInvalidFiles.push(file);
        } else {
          uncoveredFileReasons.push(t("invalidFile", { file }));
        }
      }
    }
    if (selected.length && snapshot.skillCatalogStatus !== "available") {
      readFailureReasons.push(t("targetUnavailable"));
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
    if (chip.value === threadId || (snapshot ?? independent)?.invalidReferences.includes(chip.value))
      referenceReasons.push(t("invalidReference", { name: chip.label }));
  }

  const reasons = [...workspaceReasons, ...readFailureReasons, ...allFileReasons, ...skillReasons, ...referenceReasons];
  // Execution mentions also depend on the rendered selection. Never submit a new one against stale state.
  function coversSubmission(next?: JSONContent) {
    return composerChips(next).every(chip => chips.some(checked =>
      chip.kind === checked.kind && chip.value === checked.value &&
      (chip.kind !== "skill" || (chip.skillPath ?? "") === (checked.skillPath ?? "")) &&
      (chip.kind !== "target" || chip.target === checked.target)));
  }
  return {
    loginRequired,
    skillCatalogStatus: snapshot?.skillCatalogStatus,
    invalidFiles: fileStatus === "ready" ? snapshot?.invalidFiles : undefined,
    coveredInvalidFiles: fileStatus === "ready" ? Array.from(new Set(coveredInvalidFiles)) : [],
    invalidSkillKeys: validationStatus === "ready" ? Array.from(new Set(invalidSkillKeys)) : [],
    fileStatus,
    validationStatus,
    workspaceReasons,
    readFailureReasons,
    allFileReasons,
    uncoveredFileReasons,
    skillReasons,
    commands,
    skills,
    reasons,
    referenceReasons,
    target,
    coversSubmission,
    key: JSON.stringify(key),
    checking,
    paused,
    retrying: query.isFetching,
    validationKey: JSON.stringify([key, files, references]),
    workspaceFailed: serverWorkspaceFailed,
    unavailable: code === RUNTIME_ERROR_CODES.WorktreeUnavailable,
    failed,
    retry: query.refetch,
  };
}
