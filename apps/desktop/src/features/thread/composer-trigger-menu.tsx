import { Kbd } from "@/components/ui/kbd";
import { MaterialPortal } from "@/components/ui/material-portal";
import { Popover } from "@base-ui/react/popover";
import type { RefObject } from "react";
import { revealActiveRow } from "@/components/ui/reveal-active-row";
import { useTranslation } from "react-i18next";
import { AlertCircle, FileCode2, FolderOpen, Loader2, RefreshCw, Sparkles, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { ComposerExecutionMenuSections } from "./composer-execution-menu";
import type {
  ComposerAgentCandidate,
  ComposerAgentUnavailableReason,
  ComposerCrewMentionCandidate,
  ComposerFileCandidate,
  ComposerFileSearchState,
  ComposerMemberMentionCandidate,
  ComposerPresetMentionCandidate,
  ComposerSkillCandidate,
  ComposerSlashCommand,
  ComposerTriggerMatch,
} from "./composer-trigger";

function agentUnavailableLabel(
  reason: ComposerAgentUnavailableReason | undefined,
  fallback: string | undefined,
  t: ReturnType<typeof useTranslation<"workbench">>["t"],
): string {
  if (fallback) return fallback;
  if (reason === "scope_not_enforceable") return t("delegationAgentUnavailableScope");
  if (reason === "mcp_unavailable") return t("delegationAgentUnavailableMcp");
  return t("delegationAgentUnavailableProvider");
}

export function ComposerTriggerMenu({
  referenceOnly = false,
  anchor,
  trigger,
  activeIndex,
  fileState,
  presetMentions = [],
  crewMentions = [],
  memberMentions = [],
  agents = [],
  commands,
  skills,
  projectName,
  onSelectPresetMention,
  onSelectCrewMention,
  onSelectMemberMention,
  onSelectAgent,
  onSelectFile,
  onSelectCommand,
  onSelectSkill,
  onRetryFiles,
  onEscape,
}: {
  referenceOnly?: boolean;
  anchor: RefObject<HTMLDivElement | null>;
  trigger: ComposerTriggerMatch | null;
  activeIndex: number;
  fileState: ComposerFileSearchState;
  presetMentions?: readonly ComposerPresetMentionCandidate[] | undefined;
  crewMentions?: readonly ComposerCrewMentionCandidate[] | undefined;
  memberMentions?: readonly ComposerMemberMentionCandidate[] | undefined;
  agents?: readonly ComposerAgentCandidate[] | undefined;
  commands: readonly ComposerSlashCommand[];
  skills: readonly ComposerSkillCandidate[];
  projectName?: string | undefined;
  onSelectPresetMention?: ((item: ComposerPresetMentionCandidate) => void) | undefined;
  onSelectCrewMention?: ((item: ComposerCrewMentionCandidate) => void) | undefined;
  onSelectMemberMention?: ((item: ComposerMemberMentionCandidate) => void) | undefined;
  onSelectAgent?: ((agent: ComposerAgentCandidate) => void) | undefined;
  onSelectFile: (file: ComposerFileCandidate) => void;
  onSelectCommand: (command: ComposerSlashCommand) => void;
  onSelectSkill: (skill: ComposerSkillCandidate) => void;
  onRetryFiles?: (() => void) | undefined;
  onEscape: () => void;
}) {
  const { t } = useTranslation("workbench");
  const open = trigger !== null;
  const isCommand = trigger?.kind === "command";
  const isSkillOnly = trigger?.kind === "skill";
  const skillOffset = isCommand ? commands.length : 0;
  const readyPresetsCount = presetMentions.filter(item => item.status === "ready").length;
  const readyCrewsCount = crewMentions.filter(item => item.status === "ready").length;
  const readyMembersCount = memberMentions.filter(item => item.status === "ready").length;
  const agentOffset = readyPresetsCount + readyCrewsCount + readyMembersCount;
  const selectableAgents = agents.filter(agent => agent.availability === "ready");
  const fileOffset = agentOffset + selectableAgents.length;
  const hasExecutionMentions = presetMentions.length > 0 || crewMentions.length > 0 || memberMentions.length > 0;

  return (
    <Popover.Root open={open} modal={false} onOpenChange={(next, details) => {
      // Escape can reach the popover without passing through the editor key handler.
      if (trigger?.kind === "file" && !next && details.reason === "escape-key" &&
          details.event instanceof KeyboardEvent && details.event.keyCode !== 229) onEscape();
    }}>
      <MaterialPortal as={Popover.Portal}>
        <Popover.Positioner anchor={anchor} side="top" sideOffset={8} collisionPadding={12} className="z-30">
          <Popover.Popup
            initialFocus={false}
            finalFocus={false}
            aria-label={isCommand ? t("slashAndSkills") : isSkillOnly ? t("availableSkills") : t(referenceOnly ? "assistReference" : "workspaceFiles")}
            className={popoverSurfaceClass("workspace-suggestions w-[var(--anchor-width)] max-w-[min(580px,var(--available-width))] p-0 max-[320px]:w-[var(--available-width)]")}
          >
            {isCommand || isSkillOnly ? (
              <section aria-label={isSkillOnly ? t("availableSkills") : t("slashAndSkills")} data-option-scroll="" className="max-h-[min(16rem,calc(var(--available-height)-var(--suggestion-inset,10px)-40px))] space-y-1 overflow-y-auto overscroll-contain p-2">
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
                              ref={selected ? revealActiveRow : undefined}
                              aria-pressed={selected}
                              title={`${command.name} · ${command.description}`}
                              onMouseDown={event => event.preventDefault()}
                              onClick={() => onSelectCommand(command)}
                              className="relative flex min-h-9 w-full aria-pressed:bg-active enabled:aria-[pressed=false]:hover:bg-hover items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm"
                            >
                              {selected && <span aria-hidden="true" className="absolute left-0 h-5 w-0.5 rounded-full bg-ink" />}
                              <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                                <Terminal className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                <span className="min-w-0 truncate font-mono-code font-medium text-primary">{command.name}</span>
                                <span className="min-w-0 flex-1 truncate text-secondary">{command.description}</span>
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
                          <li key={skill.path ?? skill.name}>
                            <button
                              id={`composer-option-${index}`}
                              type="button"
                              ref={selected ? revealActiveRow : undefined}
                              aria-pressed={selected}
                              title={`${skill.name}${skill.description ? ` · ${skill.description}` : ""}${skill.path ? ` (${skill.path})` : ""}`}
                              onMouseDown={event => event.preventDefault()}
                              onClick={() => onSelectSkill(skill)}
                              className="relative flex min-h-9 w-full aria-pressed:bg-active enabled:aria-[pressed=false]:hover:bg-hover items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm"
                            >
                              {selected && <span aria-hidden="true" className="absolute left-0 h-5 w-0.5 rounded-full bg-ink" />}
                              <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                                <Sparkles className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                <span className="min-w-0 truncate font-mono-code font-medium text-primary">{skill.name}</span>
                                <span className="min-w-0 flex-1 truncate text-secondary">{skill.description}</span>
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
              </section>
            ) : (
              <section aria-label={t(referenceOnly ? "assistReference" : "workspaceFiles")} data-option-scroll="" className="max-h-[min(20rem,calc(var(--available-height)-var(--suggestion-inset,10px)-40px))] space-y-1 overflow-y-auto overscroll-contain p-2">
                {hasExecutionMentions && (
                  <ComposerExecutionMenuSections
                    {...(referenceOnly && { presetActionLabel: t("assistReference") })}
                    presetMentions={presetMentions}
                    crewMentions={crewMentions}
                    memberMentions={memberMentions}
                    activeIndex={activeIndex}
                    onSelectPreset={onSelectPresetMention}
                    onSelectCrew={onSelectCrewMention}
                    onSelectMember={onSelectMemberMention}
                  />
                )}

                {agents.length > 0 && (
                  <section
                    aria-label={t("delegationAgentsHeading")}
                    className={hasExecutionMentions ? "border-t border-hairline pt-1" : undefined}
                  >
                    <p className="px-2.5 py-1 text-[11px] font-medium text-muted">{t("delegationAgentsHeading")}</p>
                    <ul className="space-y-0.5">
                      {agents.map(agent => {
                        const ready = agent.availability === "ready";
                        const label = agent.instanceHint ? `${agent.instanceLabel} · ${agent.instanceHint}` : agent.instanceLabel;
                        const localIdx = ready ? selectableAgents.findIndex(item => item.id === agent.id) : -1;
                        const readyIdx = localIdx >= 0 ? agentOffset + localIdx : -1;
                        const selected = ready && readyIdx >= 0 && activeIndex === readyIdx;
                        const reasonText = ready
                          ? t("executionMentionRoleTarget")
                          : agentUnavailableLabel(agent.unavailableReason, agent.unavailableMessage, t);
                        return (
                          <li key={agent.id}>
                            <button
                              id={readyIdx >= 0 ? `composer-option-${readyIdx}` : undefined}
                              type="button"
                              disabled={!ready}
                              ref={selected ? revealActiveRow : undefined}
                              aria-pressed={selected}
                              title={`${label} / ${agent.modelLabel} · ${ready ? t("delegationAgentReady") : reasonText}`}
                              onMouseDown={event => event.preventDefault()}
                              onClick={() => { if (ready) onSelectAgent?.(agent); }}
                              className="relative flex min-h-9 w-full aria-pressed:bg-active enabled:aria-[pressed=false]:hover:bg-hover flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-md px-2.5 py-1 text-left text-sm disabled:cursor-not-allowed disabled:bg-subtle"
                            >
                              {selected && <span aria-hidden="true" className="absolute left-0 h-5 w-0.5 rounded-full bg-ink" />}
                              <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2 overflow-hidden max-[320px]:flex-wrap max-[320px]:basis-full max-[320px]:gap-y-0.5">
                                <ProviderGlyph driver={agent.driver} className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                <span data-i18n-preserve className="min-w-0 font-medium text-primary [overflow-wrap:anywhere]">{label}</span>
                                <span data-i18n-preserve className="min-w-0 flex-1 truncate font-mono-code text-[11px] text-secondary max-[320px]:basis-full max-[320px]:whitespace-normal max-[320px]:[overflow-wrap:anywhere]">
                                  {agent.modelLabel}{agent.optionLabel ? ` · ${agent.optionLabel}` : ""}
                                </span>
                              </span>
                              <span className={`relative z-10 max-w-[50%] shrink-0 truncate text-right text-[11px] max-[320px]:max-w-full max-[320px]:whitespace-normal ${ready ? "text-muted" : "text-danger"}`}>
                                {reasonText}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {referenceOnly && !hasExecutionMentions && <p className="px-2.5 py-2 text-xs text-secondary">{t("assistNone")}</p>}
                {!referenceOnly && <section
                  aria-label={t("delegationFilesHeading")}
                  className={agents.length > 0 || hasExecutionMentions ? "border-t border-hairline pt-1" : undefined}
                >
                  <p className="px-2.5 py-1 text-[11px] font-medium text-muted">{t("delegationFilesHeading")}</p>
                  {fileState.status === "unbound" && (
                    <div className="flex items-center gap-2 px-2.5 py-2 text-[12px] text-secondary">
                      <FolderOpen className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                      <span>{t("bindForFiles")}</span>
                    </div>
                  )}

                  {fileState.status === "projects-pending" && fileState.visible && (
                    <output className="flex items-center gap-2 px-2.5 py-2 text-[12px] text-secondary">
                      <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                      <span>{t("projectsLoading")}</span>
                    </output>
                  )}
                  {fileState.status === "loading" && (
                    <DelayedFeedback key={trigger?.query}>
                      <output className="flex items-center gap-2 px-2.5 py-2 text-[12px] text-secondary">
                        <Loader2 className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
                        <span>{fileState.message ?? (projectName ? t("searchProjectFiles", { project: projectName }) : t("searchWorkspaceFiles"))}</span>
                      </output>
                    </DelayedFeedback>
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
                      {fileState.items.map((file, idx) => {
                        const index = fileOffset + idx;
                        const selected = activeIndex === index;
                        const segments = file.path.split("/");
                        const fileName = segments.at(-1) ?? file.path;
                        const dir = file.directory ?? segments.slice(0, -1).join("/");
                        return (
                          <li key={file.path}>
                            <button
                              id={`composer-option-${index}`}
                              type="button"
                              ref={selected ? revealActiveRow : undefined}
                              aria-pressed={selected}
                              title={file.path}
                              onMouseDown={event => event.preventDefault()}
                              onClick={() => onSelectFile(file)}
                              className="relative flex min-h-9 w-full aria-pressed:bg-active enabled:aria-[pressed=false]:hover:bg-hover items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm"
                            >
                              {selected && <span aria-hidden="true" className="absolute left-0 h-5 w-0.5 rounded-full bg-ink" />}
                              <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                                <FileCode2 className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                                <span className="min-w-0"><span className="block truncate text-primary">{fileName}</span>
                                {dir && <span className="block truncate text-xs text-secondary">{dir}</span>}</span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>}
              </section>
            )}
          <div className="flex items-center gap-1 border-t border-hairline px-3 py-2 text-xs text-secondary">
            {activeIndex >= 0 && (
              <>
                <Kbd>Enter</Kbd>
                <Kbd>Tab</Kbd>
                {t("paletteHintSelect")}
              </>
            )}
            <span className="ml-auto">
              <Kbd>Esc</Kbd> {t("paletteHintClose")}
            </span>
          </div>
          </Popover.Popup>
        </Popover.Positioner>
      </MaterialPortal>
    </Popover.Root>
  );
}
