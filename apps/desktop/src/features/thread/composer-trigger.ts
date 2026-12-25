import { formatFileMentionToken, type DelegationTarget } from "@workloom/contracts";
export { formatFileMentionToken };
import type { TFunction } from "i18next";

type ComposerTriggerKind = "file" | "command" | "skill";

type ComposerAgentAvailability = "ready" | "unavailable";
export type ComposerAgentUnavailableReason =
  | "scope_not_enforceable"
  | "mcp_unavailable"
  | "provider_unready";

export type ComposerExecutionMentionStatus = "ready" | "missing" | "forbidden" | "unavailable";

export interface ComposerPresetMentionCandidate {
  readonly kind: "preset";
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly driver?: string | undefined;
  readonly modelLabel?: string | undefined;
  readonly optionLabel?: string | undefined;
  readonly status: ComposerExecutionMentionStatus;
  readonly reason?: string | undefined;
}

export interface ComposerCrewMentionCandidate {
  readonly kind: "crew";
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly presetCount: number;
  readonly invalidCount?: number | undefined;
  readonly status: ComposerExecutionMentionStatus;
  readonly reason?: string | undefined;
}

export interface ComposerMemberMentionCandidate {
  readonly kind: "child_thread";
  readonly id: string;
  readonly name: string;
  readonly statusLabel: string;
  readonly driver?: string | undefined;
  readonly modelLabel?: string | undefined;
  readonly status: ComposerExecutionMentionStatus;
  readonly reason?: string | undefined;
}

export interface ComposerAgentCandidate {
  readonly id: string;
  readonly driver: string;
  readonly instanceLabel: string;
  readonly modelLabel: string;
  readonly optionLabel?: string | undefined;
  readonly selection: DelegationTarget;
  readonly availability: ComposerAgentAvailability;
  readonly unavailableReason?: ComposerAgentUnavailableReason | undefined;
  readonly unavailableMessage?: string | undefined;
}

export interface ComposerTriggerMatch {
  readonly kind: ComposerTriggerKind;
  readonly query: string;
  /** Document position where the trigger token (`@`, `/`, or `$`) begins. */
  readonly from: number;
  /** Current cursor document position. */
  readonly to: number;
}

export interface ComposerFileCandidate {
  readonly path: string;
  readonly directory?: string;
}

export type ComposerFileSearchState =
  | { readonly status: "unbound" }
  | { readonly status: "loading"; readonly message?: string }
  | { readonly status: "projects-pending"; readonly visible: boolean }
  | { readonly status: "ready"; readonly items: readonly ComposerFileCandidate[] }
  | { readonly status: "empty" }
  | { readonly status: "error"; readonly message: string };

export interface ComposerSlashCommand {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly routing: "local" | "provider";
}

export interface ComposerSkillCandidate {
  readonly name: string;
  readonly description: string;
  readonly scope: "project" | "user";
  readonly path?: string;
}

export const defaultSlashCommands = (t: TFunction<"workbench">): readonly ComposerSlashCommand[] => [
  { id: "clear", name: "/clear", description: t("clearDescription"), routing: "local" },
  { id: "model", name: "/model", description: t("modelDescription"), routing: "local" },
];

/**
 * Detects an active `@` file mention, leading `/` command+skill menu, or `$` skill mention.
 * - `/` only triggers at the start of the entire document (optional leading spaces).
 * - `@` triggers at line start or after whitespace.
 * - `$` triggers at line start or after whitespace when not followed by a digit (avoids `$100`).
 */
export function detectComposerTrigger(
  textBeforeCursor: string,
  cursorPos: number,
  isAtDocumentStartLine: boolean,
): ComposerTriggerMatch | null {
  if (isAtDocumentStartLine) {
    const commandMatch = /^\s*(\/[^\s]*)$/.exec(textBeforeCursor);
    if (commandMatch?.[1]) {
      const token = commandMatch[1];
      return {
        kind: "command",
        query: token.slice(1),
        from: cursorPos - token.length,
        to: cursorPos,
      };
    }
  }

  const skillMatch = /(?:^|\s)(\$(?!\d)[^\s]*)$/.exec(textBeforeCursor);
  if (skillMatch?.[1]) {
    const token = skillMatch[1];
    return {
      kind: "skill",
      query: token.slice(1),
      from: cursorPos - token.length,
      to: cursorPos,
    };
  }

  const fileMatch = /(?:^|\s)(@[^\s]*)$/.exec(textBeforeCursor);
  if (fileMatch?.[1]) {
    const token = fileMatch[1];
    return {
      kind: "file",
      query: token.slice(1),
      from: cursorPos - token.length,
      to: cursorPos,
    };
  }

  return null;
}

/* formatFileMentionToken re-exported from @workloom/contracts */

export function filterSlashCommands(
  query: string,
  commands: readonly ComposerSlashCommand[],
): readonly ComposerSlashCommand[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return commands;
  return commands.filter(
    command =>
      command.name.slice(1).toLowerCase().includes(normalized) ||
      command.description.toLowerCase().includes(normalized),
  );
}

export function filterComposerSkills(
  query: string,
  skills: readonly ComposerSkillCandidate[],
): readonly ComposerSkillCandidate[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return skills;
  return skills.filter(
    skill =>
      skill.name.toLowerCase().includes(normalized) ||
      skill.description.toLowerCase().includes(normalized),
  );
}

export function filterComposerAgents(
  query: string,
  agents: readonly ComposerAgentCandidate[],
): readonly ComposerAgentCandidate[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return agents;
  return agents.filter(
    agent =>
      agent.instanceLabel.toLowerCase().includes(normalized) ||
      agent.modelLabel.toLowerCase().includes(normalized) ||
      agent.selection.instanceId.toLowerCase().includes(normalized) ||
      agent.selection.model.toLowerCase().includes(normalized) ||
      agent.driver.toLowerCase().includes(normalized),
  );
}

export function filterPresetMentions(
  query: string,
  presets: readonly ComposerPresetMentionCandidate[],
): readonly ComposerPresetMentionCandidate[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return presets;
  return presets.filter(
    item =>
      item.name.toLowerCase().includes(normalized) ||
      item.description.toLowerCase().includes(normalized) ||
      (item.modelLabel?.toLowerCase().includes(normalized) ?? false),
  );
}

export function filterCrewMentions(
  query: string,
  crews: readonly ComposerCrewMentionCandidate[],
): readonly ComposerCrewMentionCandidate[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return crews;
  return crews.filter(
    item =>
      item.name.toLowerCase().includes(normalized) ||
      item.description.toLowerCase().includes(normalized),
  );
}

export function filterMemberMentions(
  query: string,
  members: readonly ComposerMemberMentionCandidate[],
): readonly ComposerMemberMentionCandidate[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return members;
  return members.filter(
    item =>
      item.name.toLowerCase().includes(normalized) ||
      item.statusLabel.toLowerCase().includes(normalized) ||
      (item.modelLabel?.toLowerCase().includes(normalized) ?? false),
  );
}
