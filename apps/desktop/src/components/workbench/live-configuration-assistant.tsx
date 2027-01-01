import { configurationEventSchema } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { useLayoutEffect, useRef, useState } from "react";
import type { presetsApi } from "@/features/thread/api";
import { ConfigurationAssistant, ConfigurationIssue, useAssistantDraft, type AssistantRenderer, type Turn } from "./configuration-assistant";
import type { ExecutionTeamDialogProps } from "./execution-team-dialog";
import { ConfigurationSource, ConversationSource } from "./configuration-source";
import { presetSkillRef, sameSkill } from "./preset-selection";

export type Configure = typeof presetsApi.configure;

export function useConfigurationAssistant({
  providers, configure, activeProjectId, presetSummaries, crews, availableSkills, currentSelection, skillCwd,
  title, expanded, exit, nested, listing, sourceThreads,
}: Pick<ExecutionTeamDialogProps, "providers" | "sourceThreads" | "configure" | "activeProjectId" | "presetSummaries" | "crews" | "availableSkills" | "currentSelection" | "skillCwd"> & {
  title: string; expanded: boolean; exit: () => void; nested: boolean; listing: boolean;
}) {
  const { t } = useTranslation("workbench");
  const [reading, read] = useState(false);
  const [history, record] = useState<Turn[]>([]);
  const [child, reply] = useState<Turn[]>([]);
  const [role, suggest] = useState("");
  const parent = useAssistantDraft();
  const [wasListing, setListing] = useState(listing);
  if (wasListing !== listing) {
    setListing(listing);
    if (listing) parent.reset();
  }
  if (listing && history.length) record([]);
  if (listing && role) suggest("");
  if (!nested && child.length) reply([]);
  const latest = useRef({ presetSummaries });
  useLayoutEffect(() => { latest.current = { presetSummaries }; });
  const completed = () => suggest("");
  if (!configure) return { renderAssistant: undefined, completed };
  const presets = presetSummaries.filter(p => p.available).map(p => ({ ...p, kind: "preset" as const, status: "ready" as const }));
  const teams = crews.filter(c => !c.invalidPresetIds?.length).map(c => ({ ...c, kind: "crew" as const, status: "ready" as const }));
  const turns = nested ? child : history;
  const renderAssistant: AssistantRenderer = (editor, draft, write, model, catalog) => {
    const skillsForTarget = catalog?.skills ?? availableSkills;
    const cwd = catalog?.cwd ?? skillCwd ?? "";
    const selection = model ?? currentSelection;
    const requestScope = JSON.stringify([activeProjectId, cwd, selection, catalog?.source, catalog?.skills.map(s => [s.name, s.path, s.scope])]);
    return <ConfigurationAssistant
      source={(reading || !!sourceThreads?.length) && <ConfigurationSource nested={nested} reading={reading} read={read}>
        <ConversationSource sources={sourceThreads ?? []} />
      </ConfigurationSource>}
      suspended={reading} requestScope={requestScope} providers={providers} selection={selection} session={nested ? undefined : parent} embedded title={title} expanded={expanded} exit={exit}
      initial={nested ? role : ""} draft={draft} write={write} history={turns}
      record={turn => (nested ? reply : record)(prev => [...prev, turn])}
      presets={presets} crews={teams} skills={skillsForTarget}
      ask={async (message, snapshot, signal, references, preview, selectedModel) => {
        const selection = selectedModel;
        if (!selection) throw new ConfigurationIssue("assistModel");
        for (const ref of references) {
          if (ref.kind === "skill" && ref.skillPath && !skillsForTarget.some(s => s.name === ref.id && s.path === ref.skillPath)) throw new ConfigurationIssue("assistStale");
          const options = ref.kind === "preset" ? presets : ref.kind === "crew" ? teams : skillsForTarget;
          if (!options.some(item => ("id" in item ? item.id : item.name) === ref.id && item.name === ref.token.slice(1))) throw new ConfigurationIssue("assistStale");
        }
        const stream = await configure({ body: {
          cwd, projectId: activeProjectId, selection: { ...selection, options: [...selection.options ?? []] },
          message, history: turns.slice(-12), references: references.map(({ kind, id }) => ({ kind, id })),
          skills: skillsForTarget.map(s => s.name),
          draft: { name: snapshot.name, description: snapshot.description,
            ...(snapshot.selectedIds ? { selectedIds: [...snapshot.selectedIds] } : { prompt: snapshot.prompt ?? "", skills: [...snapshot.skills ?? []] }) },
        } }, { signal });
        let result;
        for await (const event of stream) {
          signal.throwIfAborted();
          const value = configurationEventSchema.parse(event);
          if (value.kind === "failed") throw new ConfigurationIssue("assistFailed");
          if (value.kind === "preview") preview(value.text);
          else {
            result = value;
            break;
          }
        }
        signal.throwIfAborted();
        if (!result) throw new Error(t("assistFailed"));
        if (result.kind === "question") return { note: result.note, choices: result.choices };
        const patch = { ...(result.name && { name: result.name }), ...(result.description && { description: result.description }) };
        if (result.kind === "crew") {
          if (result.addIds?.some(id => !latest.current.presetSummaries.some(p => p.id === id && p.available))) throw new ConfigurationIssue("assistStale");
          suggest(result.missingRole ?? "");
          const selectedIds = [...new Set([...(snapshot.selectedIds ?? []), ...result.addIds ?? []])];
          return { patch: { ...patch, ...(result.addIds?.length && { selectedIds }) }, removeIds: result.removeIds,
            note: result.note + (result.missingRole ? t("assistMissing") + result.missingRole : "") };
        }
        const skills = [...snapshot.skills ?? []];
        const ambiguous: string[] = [];
        for (const name of new Set(result.addSkills)) {
          const matches = skillsForTarget.filter(s => s.name === name);
          if (!matches.length) throw new ConfigurationIssue("assistStale");
          // The assistant returns names only. Never guess between different skill sources.
          if (matches.length > 1) {
            ambiguous.push(name);
            continue;
          }
          const ref = presetSkillRef(matches[0]!, cwd);
          if (!skills.some(s => sameSkill(s, ref))) skills.push(ref);
        }
        const added = skills.length > (snapshot.skills?.length ?? 0);
        return {
          patch: { ...patch, ...(result.prompt && { prompt: result.prompt }), ...(added && { skills }) },
          note: [result.note, ambiguous.length ? t("assistAmbiguousSkills", { names: ambiguous.join(", ") }) : ""].filter(Boolean).join("\n\n"),
        };
      }}>
      {editor}
    </ConfigurationAssistant>;
  };
  return { renderAssistant, completed };
}
