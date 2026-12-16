import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BoardBlock, BoardView } from "@workloom/contracts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { i18n } from "@/i18n/start";
import type { CrewMixSelection } from "./crew-popover";
import {
  createStoryMemberData, INITIAL_CREWS, INITIAL_PRESETS, STORY_AGENTS, STORY_FILES, STORY_PROJECTS, STORY_PROVIDERS,
  STORY_SKILLS, validateCatalogSnapshot, validateSaveCrew, validateSavePreset,
} from "./execution-presets-fixtures";
import { ExecutionTeamDialog } from "./execution-team-dialog";
import { WorkingBoardWorkbench } from "./working-board";
import { boardFixture, type BoardScene } from "./working-board-fixtures";

function StoryTransport({ scene = "ready", en }: { scene?: BoardScene; en: boolean }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { enabled: false } } }));
  const [members] = useState(createStoryMemberData);
  const [teamOpen, setTeamOpen] = useState(false);
  const solo = scene === "empty";
  const [mix, setMix] = useState<CrewMixSelection>(() => solo ? { baseCrewId: null, selectedPresetIds: [] }
    : { baseCrewId: INITIAL_CREWS[0]!.id, selectedPresetIds: INITIAL_CREWS[0]!.presetIds });
  const catalog = validateCatalogSnapshot(INITIAL_PRESETS, INITIAL_CREWS, STORY_PROVIDERS);
  const team = { crews: catalog.crewSummaries, crewDetails: catalog.crewDetails, presets: INITIAL_PRESETS, presetSummaries: catalog.presetSummaries };
  const fixture = useMemo(() => boardFixture(en, scene), [en, scene]);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<BoardView | "loading" | "error">("loading");
  const refresh = useCallback(() => {
    setView(previous => previous === "error" ? "loading" : previous);
    setAttempt(previous => previous + 1);
  }, []);
  useEffect(() => {
    let active = true;
    void fixture.read(attempt).then(value => {
      if (active) setView(value);
    }, () => { if (active) setView("error"); });
    return () => { active = false; };
  }, [fixture, attempt]);
  const sourceAttempts = useRef(new Map<string, number>());
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const readSource = useCallback(async (source: BoardBlock["sources"][number]) => {
    if ((scene === "revoked" || scene === "pending-revocation") && source.threadId === "child-timezone") {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (fixture.change.kind === "boardChanged") refresh();
      }, 900);
    }
    const attempt = sourceAttempts.current.get(source.inputId) ?? 0;
    sourceAttempts.current.set(source.inputId, attempt + 1);
    return fixture.readSource(source, attempt);
  }, [fixture, refresh, scene]);

  return <QueryClientProvider client={client}><TooltipProvider>
    <WorkingBoardWorkbench title={en ? "Orders · Export filenames" : "订单导出 · 文件命名"}
      board={{ view, readSource, retry: refresh }}
      team={{ open: teamOpen, onOpen: () => setTeamOpen(true), badgeCount: mix.selectedPresetIds.length }}
      selectedCrew={{ ...team, value: mix }}
      project={STORY_PROJECTS[0]} providers={STORY_PROVIDERS} model={STORY_AGENTS[0]!.selection}
      agents={STORY_AGENTS} fileState={{ status: "ready", items: STORY_FILES }}
      events={fixture.events} tasks={solo ? [] : members.tasks} members={solo ? [] : members.members}
      conversations={members.conversations} results={members.results} requests={[]} cancellingIds={new Set()}
      onCancel={() => {}} onFollowUp={async () => false} onRespond={async () => {}} onRetry={() => {}} />
    <ExecutionTeamDialog {...team} open={teamOpen} onOpenChange={setTeamOpen} initialTab="crew"
      providers={STORY_PROVIDERS} projects={STORY_PROJECTS} activeProjectId={STORY_PROJECTS[0]!.id} activeMainPresetId={null}
      availableSkills={STORY_SKILLS} availableFiles={STORY_FILES} crewMix={mix} onCrewMixChange={setMix}
      onSavePreset={async body => validateSavePreset(body, INITIAL_PRESETS)} onDeletePreset={async () => {}}
      onSaveCrew={async body => validateSaveCrew(body)} onApplyToMessage={() => {}} />
  </TooltipProvider></QueryClientProvider>;
}

function BoardStory({ scene = "ready" }: { scene?: BoardScene }) {
  const { i18n: locale } = useTranslation("workbench");
  return <StoryTransport key={scene + locale.language} scene={scene} en={locale.language === "en"} />;
}

const meta = {
  title: "Design-Only/WorkingBoard", component: BoardStory, parameters: { layout: "fullscreen" },
} satisfies Meta<typeof BoardStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openBoard() {
  const ui = within(document.body);
  await userEvent.click(await ui.findByRole("button", { name: name => name === i18n.t("boardShort") || name === i18n.t("boardTitle") }));
  await ui.findByRole("button", { name: i18n.t("boardClose") });
}

export const Collapsed: Story = {};
export const Expanded: Story = { play: openBoard };
async function openSource() {
  await openBoard();
  const ui = within(document.body);
  const sources = await ui.findAllByRole("button", { name: name => name.startsWith(i18n.t("boardSource")) });
  await userEvent.click(sources[0]!);
  return { ui, sources };
}

export const Source: Story = { play: async () => {
  const { ui } = await openSource();
  await ui.findByText(i18n.t("boardUser"));
} };
export const Compare: Story = { play: async () => {
  const { ui, sources } = await openSource();
  await userEvent.click(sources[1]!);
  await userEvent.click(sources[2]!);
  await ui.findByText(i18n.t("boardInput"));
} };
export const SourceFailure: Story = { args: { scene: "source-failure" }, play: async () => {
  const { ui } = await openSource();
  await ui.findByText(i18n.t("boardSourceFailed"));
} };
export const Empty: Story = { args: { scene: "empty" }, play: openBoard };
export const Loading: Story = { args: { scene: "loading" }, play: openBoard };
export const Failure: Story = { args: { scene: "failure" }, play: openBoard };
export const Conflict: Story = { args: { scene: "conflict" }, play: openBoard };
export const LongDocument: Story = { args: { scene: "long" }, play: openBoard };

async function revoke(pending: boolean) {
  const { ui, sources } = await openSource();
  await ui.findByText(i18n.t("boardUser"));
  await userEvent.click(sources[2]!);
  await ui.findByText(i18n.t(pending ? "boardReading" : "boardInput"));
  await ui.findByText(i18n.t("boardChanged"), {}, { timeout: 3000 });
}

export const Revoked: Story = { args: { scene: "revoked" }, play: () => revoke(false) };
export const PendingRevocation: Story = { args: { scene: "pending-revocation" }, play: () => revoke(true) };
