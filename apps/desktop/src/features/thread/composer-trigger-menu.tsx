import { useTranslation } from "react-i18next";
import { AlertCircle, FileCode2, FolderOpen, Loader2, RefreshCw, Sparkles, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MotionMenuHighlight, MotionPopup } from "@/components/ui/motion";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import type {
  ComposerFileCandidate,
  ComposerFileSearchState,
  ComposerSkillCandidate,
  ComposerSlashCommand,
  ComposerTriggerMatch,
} from "./composer-trigger";

export function ComposerTriggerMenu({
  trigger,
  activeIndex,
  fileState,
  commands,
  skills,
  projectName,
  onHoverIndex,
  onSelectFile,
  onSelectCommand,
  onSelectSkill,
  onRetryFiles,
}: {
  trigger: ComposerTriggerMatch | null;
  activeIndex: number;
  fileState: ComposerFileSearchState;
  commands: readonly ComposerSlashCommand[];
  skills: readonly ComposerSkillCandidate[];
  projectName?: string | undefined;
  onHoverIndex: (index: number) => void;
  onSelectFile: (file: ComposerFileCandidate) => void;
  onSelectCommand: (command: ComposerSlashCommand) => void;
  onSelectSkill: (skill: ComposerSkillCandidate) => void;
  onRetryFiles?: (() => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const open = trigger !== null;
  const isCommand = trigger?.kind === "command";
  const isSkillOnly = trigger?.kind === "skill";
  const skillOffset = isCommand ? commands.length : 0;

  return (
    <MotionPopup
      open={open}
      className={popoverSurfaceClass("mb-2 p-1")}
    >
      {isCommand || isSkillOnly ? (
        <div aria-label={isSkillOnly ? t("availableSkills") : t("slashAndSkills")} className="max-h-64 space-y-1 overflow-y-auto">
          {isCommand && commands.length > 0 && (
            <section aria-label={t("slashCommands")}>
              <p className="px-2.5 py-1 text-[11px] text-muted">{t("commandsHeading")}</p>
              <ul className="space-y-0.5">
                {commands.map((command, index) => {
                  const selected = activeIndex === index;
                  return (
                    <li key={command.id}>
                      <button
                        id={`composer-option-${index}`}
                        type="button"
                        aria-pressed={selected}
                        onMouseDown={event => event.preventDefault()}
                        onMouseEnter={() => onHoverIndex(index)}
                        onClick={() => onSelectCommand(command)}
                        className="relative flex min-h-8 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px]"
                      >
                        {selected && <MotionMenuHighlight layoutId="composer-trigger-active" />}
                        <span className="relative z-10 flex min-w-0 items-center gap-2">
                          <Terminal className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                          <span className="shrink-0 font-mono-code font-medium text-primary">{command.name}</span>
                          <span className="min-w-0 truncate text-secondary">{command.description}</span>
                        </span>
                        <span className="relative z-10 shrink-0 rounded border border-hairline bg-subtle px-1.5 py-0.5 text-[10px] text-secondary">
                          {command.routing === "local" ? t("commandLocal") : t("commandSession")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {skills.length > 0 && (
            <section aria-label={t("availableSkills")} className={isCommand && commands.length > 0 ? "border-t border-hairline pt-1" : undefined}>
              <p className="px-2.5 py-1 text-[11px] text-muted">Skills</p>
              <ul className="space-y-0.5">
                {skills.map((skill, idx) => {
                  const index = skillOffset + idx;
                  const selected = activeIndex === index;
                  return (
                    <li key={skill.name}>
                      <button
                        id={`composer-option-${index}`}
                        type="button"
                        aria-pressed={selected}
                        title={skill.path ?? skill.name}
                        onMouseDown={event => event.preventDefault()}
                        onMouseEnter={() => onHoverIndex(index)}
                        onClick={() => onSelectSkill(skill)}
                        className="relative flex min-h-8 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px]"
                      >
                        {selected && <MotionMenuHighlight layoutId="composer-trigger-active" />}
                        <span className="relative z-10 flex min-w-0 items-center gap-2">
                          <Sparkles className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                          <span className="shrink-0 font-mono-code font-medium text-primary">{skill.name}</span>
                          <span className="min-w-0 truncate text-secondary">{skill.description}</span>
                        </span>
                        <span className="relative z-10 shrink-0 rounded border border-hairline bg-subtle px-1.5 py-0.5 text-[10px] text-secondary">
                          {skill.scope === "project" ? t("skillProject") : t("skillGlobal")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {(!isCommand || commands.length === 0) && skills.length === 0 && (
            <p className="px-2.5 py-2 text-[12px] text-secondary">
              {isSkillOnly ? t("noSkillMatch") : t("noCommandMatch")}
            </p>
          )}
        </div>
      ) : (
        <div aria-label={t("workspaceFiles")} className="max-h-56 space-y-0.5 overflow-y-auto">
          {fileState.status === "unbound" && (
            <div className="flex items-center gap-2 px-2.5 py-2 text-[12px] text-secondary">
              <FolderOpen className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
              <span>{t("bindForFiles")}</span>
            </div>
          )}

          {fileState.status === "loading" && (
            <output className="flex items-center gap-2 px-2.5 py-2 text-[12px] text-secondary">
              <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
              <span>{projectName ? t("searchProjectFiles", { project: projectName }) : t("searchWorkspaceFiles")}</span>
            </output>
          )}

          {fileState.status === "empty" && (
            <p className="px-2.5 py-2 text-[12px] text-secondary">
              {trigger?.query ? t("noFileMatch", { query: trigger.query }) : t("noWorkspaceFiles")}
            </p>
          )}

          {fileState.status === "error" && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 text-[12px]">
              <span className="flex min-w-0 items-center gap-1.5 text-danger">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{fileState.message}</span>
              </span>
              {onRetryFiles && (
                <Button size="xs" variant="outline" onClick={onRetryFiles}>
                  <RefreshCw className="size-3" aria-hidden="true" />
                  {t("retryFiles")}
                </Button>
              )}
            </div>
          )}

          {fileState.status === "ready" && (
            <ul aria-label={t("matchingFiles")} className="space-y-0.5">
              {fileState.items.map((file, index) => {
                const selected = activeIndex === index;
                const segments = file.path.split("/");
                const fileName = segments.at(-1) ?? file.path;
                const dir = file.directory ?? segments.slice(0, -1).join("/");
                return (
                  <li key={file.path}>
                    <button
                      id={`composer-option-${index}`}
                      type="button"
                      aria-pressed={selected}
                      title={file.path}
                      onMouseDown={event => event.preventDefault()}
                      onMouseEnter={() => onHoverIndex(index)}
                      onClick={() => onSelectFile(file)}
                      className="relative flex min-h-8 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px]"
                    >
                      {selected && <MotionMenuHighlight layoutId="composer-trigger-active" />}
                      <span className="relative z-10 flex min-w-0 items-center gap-2">
                        <FileCode2 className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                        <span className="min-w-0 truncate font-mono-code text-primary">{fileName}</span>
                        {dir && <span className="hidden min-w-0 truncate font-mono-code text-[11px] text-muted sm:inline">{dir}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </MotionPopup>
  );
}
