import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BoardSourceQuery, BoardView } from "@workloom/contracts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { i18n } from "@/i18n/start";
import type { CrewMixSelection } from "@/features/thread/draft-store";
import { StoryDelegationParent } from "@/stories/workbench/story-delegation-parent";
import {
  INITIAL_CREWS, INITIAL_PRESETS, STORY_AGENTS, STORY_FILES, STORY_PROJECTS, STORY_PROVIDERS,
  STORY_SKILLS, validateCatalogSnapshot, validateSaveCrew, validateSavePreset,
} from "./execution-presets-fixtures";
import { ExecutionTeamDialog } from "./execution-team-dialog";
import { WorkingBoardWorkbench } from "./working-board";
import { boardFixture, type BoardScene } from "./working-board-fixtures";

function StoryTransport({ scene = "ready", en }: { scene?: BoardScene; en: boolean }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { enabled: false } } }));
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
    setView(previous => (previous === "error" ? "loading" : previous));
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
  const readSource = useCallback(async (source: BoardSourceQuery) => {
    if ((scene === "revoked" || scene === "pending-revocation") && source.threadId === "child-timezone") {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (fixture.change.kind === "boardChanged") refresh();
      }, 900);
    }
    const key = JSON.stringify([source.threadId, source.inputId]);
    const attempt = sourceAttempts.current.get(key) ?? 0;
    sourceAttempts.current.set(key, attempt + 1);
    return fixture.readSource(source, attempt);
  }, [fixture, refresh, scene]);

  const participants = fixture.participants(view);
  const respondProposal = useCallback(async (blockId: string, body: Parameters<typeof fixture.respondProposal>[1]) => {
    const record = fixture.respondProposal(blockId, body);
    refresh();
    if (scene === "proposal" && body.action === "revision_requested") {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        fixture.advanceProposalRevision();
        refresh();
      }, 650);
    }
    return record;
  }, [fixture, refresh, scene]);

  return <QueryClientProvider client={client}><TooltipProvider>
    <WorkingBoardWorkbench title={en ? "Orders · Export filenames" : "订单导出 · 文件命名"}
      showHeader fullViewport
      board={{ parentThreadId: fixture.parentThreadId, view, readSource, retry: refresh, ...(scene === "proposal" && { onRespondProposal: respondProposal }) }}
      selectedCrew={{ ...team, value: mix }}
      project={STORY_PROJECTS[0]} providers={STORY_PROVIDERS}
      {...participants}
      conversations={fixture.conversations} results={fixture.results} requests={[]} cancellingIds={new Set()}
      onFollowUp={async () => false} onRespond={async () => {}} onRetry={() => {}}
      renderParent={(dock, onInspect) => (
        <StoryDelegationParent
          project={STORY_PROJECTS[0]}
          providers={STORY_PROVIDERS}
          model={STORY_AGENTS[0]!.selection}
          tasks={participants.tasks}
          events={fixture.events}
          results={fixture.results}
          cancellingIds={new Set()}
          requests={[]}
          agents={STORY_AGENTS}
          fileState={{ status: "ready", items: STORY_FILES }}
          team={{ open: teamOpen, onOpen: () => setTeamOpen(true), badgeCount: mix.selectedPresetIds.length }}
          dock={dock}
          onInspect={onInspect}
          onCancel={() => {}}
        />
      )} />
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
function sourceButtons(block: string) {
  return within(document.body).findAllByRole("button", {
    name: (name, element) => element.getAttribute("data-board-source") === block && name.startsWith(i18n.t("boardSource")),
  });
}

async function sourceButton(block: string) {
  const [button] = await sourceButtons(block);
  return button!;
}

async function openSource() {
  await openBoard();
  const ui = within(document.body);
  await userEvent.click(await sourceButton("local"));
  return ui;
}

export const Source: Story = { play: async () => {
  const ui = await openSource();
  await ui.findByText(i18n.t("boardUser"));
} };
async function compare() {
  const ui = await openSource();
  await userEvent.click(await ui.findByText(text => text.startsWith(i18n.t("boardPrevious")), { selector: "summary > span" }));
  await userEvent.click(await sourceButton("utc"));
  await userEvent.click(await sourceButton("midnight"));
  await ui.findByText(i18n.t("boardTask"));
}
export const Compare: Story = { play: compare };
export const MissingTime: Story = { args: { scene: "missing-time" }, play: compare };
export const MemberInput: Story = { play: async () => {
  await openBoard();
  await userEvent.click(await sourceButton("extension"));
  await within(document.body).findByText(i18n.t("boardSupplement"));
} };
async function openQuotes(block: string) {
  await openBoard();
  for (const row of await sourceButtons(block)) {
    await userEvent.click(row);
    await within(document.getElementById(row.getAttribute("aria-controls")!)!).findByRole("blockquote");
  }
}
export const Edited: Story = { args: { scene: "edited" }, play: () => openQuotes("extension") };
export const SameChat: Story = { args: { scene: "same-chat" }, play: () => openQuotes("local") };
export const LongName: Story = { args: { scene: "long-name" }, play: () => openQuotes("midnight") };
export const Namesakes: Story = { args: { scene: "namesakes" }, play: openBoard };
export const Unknown: Story = { args: { scene: "unknown" }, play: openBoard };
export const SourceFailure: Story = { args: { scene: "source-failure" }, play: async () => {
  const ui = await openSource();
  await ui.findByText(i18n.t("boardSourceFailed"));
} };
export const Empty: Story = { args: { scene: "empty" }, play: openBoard };
export const Loading: Story = { args: { scene: "loading" }, play: openBoard };
export const Failure: Story = { args: { scene: "failure" }, play: openBoard };
export const Conflict: Story = { args: { scene: "conflict" }, play: openBoard };
export const LongDocument: Story = { args: { scene: "long" }, play: openBoard };

async function revoke(pending: boolean) {
  const ui = await openSource();
  await ui.findByText(i18n.t("boardUser"));
  await userEvent.click(await sourceButton("midnight"));
  await ui.findByText(i18n.t(pending ? "boardReading" : "boardTask"));
  await ui.findByText(i18n.t("boardChanged"), {}, { timeout: 3000 });
}

export const Revoked: Story = { args: { scene: "revoked" }, play: () => revoke(false) };
export const PendingRevocation: Story = { args: { scene: "pending-revocation" }, play: () => revoke(true) };

export const ProposalQueued: Story = {
  args: { scene: "proposal" },
  play: async () => {
    await openBoard();
    const ui = within(document.body);
    await userEvent.click(await ui.findByRole("button", { name: i18n.t("proposalRequestRevision") }));
    const box = await ui.findByPlaceholderText(i18n.t("proposalFeedbackPlaceholder"));
    await userEvent.type(box, "补充批次号便于对账");
    await userEvent.click(await ui.findByRole("button", { name: i18n.t("proposalSubmitRevision") }));
    await ui.findByText(text => text.includes(i18n.t("proposalRevisionQueued")));
  },
};

export const ProposalRevisedAndConfirmed: Story = {
  args: { scene: "proposal" },
  play: async () => {
    await openBoard();
    const ui = within(document.body);
    await userEvent.click(await ui.findByRole("button", { name: i18n.t("proposalRequestRevision") }));
    const box = await ui.findByPlaceholderText(i18n.t("proposalFeedbackPlaceholder"));
    await userEvent.type(box, "补充批次号便于对账");
    await userEvent.click(await ui.findByRole("button", { name: i18n.t("proposalSubmitRevision") }));
    await ui.findByText(i18n.t("proposalBadgeCurrent", { revision: 2 }), {}, { timeout: 3000 });
    await userEvent.click(await ui.findByRole("tab", { name: /v1/ }));
    await ui.findByText(i18n.t("proposalOldVersionBanner", { viewed: 1, latest: 2 }));
    await userEvent.click(await ui.findByRole("tab", { name: /^v2$/ }));
    await userEvent.click(await ui.findByRole("button", { name: i18n.t("proposalConfirmButton") }));
    await ui.findByText(i18n.t("proposalConfirmedReceipt", { revision: 2 }));
  },
};
