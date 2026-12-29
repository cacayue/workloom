import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Run } from "@workloom/contracts";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { userEvent, within } from "storybook/test";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { i18n } from "@/i18n/start";
import { approval } from "@/stories/workbench/story-data";
import { AssistantTurnFooter, CollapsibleUserBubble } from "./assistant-turn-footer";
import { QueueTray } from "./queue-tray";
import { RunInspection } from "./run-inspection";
import { inspectionFixture, previousContext, relatedRuns, type Scene } from "./run-inspection-fixtures";
import { ContextHistory } from "./run-relationships";
import { RuntimeRequestView } from "./runtime-request-card";
import { RunTechnicalDetails as RunDetails, RunRow } from "./turn-run-details";
import type { Locate } from "./run-evidence";

function Conversation({ scene = "done" }: { scene?: Scene }) {
  const { t, i18n: locale } = useTranslation("workbench");
  const fixture = useMemo(() => inspectionFixture(scene), [scene]);
  const [location, setLocation] = useState<Parameters<Locate>[0]>();
  const originButton = useRef<HTMLButtonElement>(null);
  const [startedAt] = useState(() => new Date(Date.now() - 4100).toISOString());
  const { target } = fixture;
  const en = locale.language === "en";
  const prompt = en ? "Check whether both refunds have been credited." : "核对两笔退款的入账情况。";
  const reply = en ? "Both refunds match the amounts on the receipts." : "两笔退款都已入账，金额与凭证一致。";
  const createdAt = "2026-12-22T02:24:00.000Z";
  const finishedAt = "2026-12-22T02:24:16.400Z";
  const active = scene === "running" || scene === "approval";
  const origin = { id: target.id, inputId: "input", threadId: "parent", createdAt, startedAt: createdAt };
  const run: Run = active ? { ...origin, status: "running", createdAt: startedAt, startedAt }
    : scene === "failed" ? { ...origin, status: "failed", finishedAt, error: { message: t("inspectFailed") } }
    : { ...origin, status: "succeeded", finishedAt, result: {} };
  const entry = <RunInspection triggerRef={originButton} target={target} read={query => {
    setLocation(undefined);
    return fixture.read(query);
  }} onLocate={setLocation} />;
  const related = location && relatedRuns.get(location.id);
  return <TooltipProvider>
    <main className="min-h-dvh bg-canvas px-4 py-12 text-body text-primary">
      <div className="mx-auto max-w-[760px] space-y-6">
        <h1 className="text-page-title">{en ? "Refund reconciliation" : "退款入账核对"}</h1>
        {target.by !== "input" && <CollapsibleUserBubble><p>{prompt}</p></CollapsibleUserBubble>}
        {target.by === "command" ? <Banner tone="danger"><div className="flex items-center justify-between">
          {t(scene === "receipt" ? "inspectReceipt" : "inspectRejected")}{entry}
        </div></Banner> : target.by === "input" ?
          <QueueTray items={[{ id: target.id, prompt, sourceKind: "user", ...(scene === "steer" ? {
            targetRunId: fixture.targetRunId, lastPreflightError: { code: "Runtime:OutcomeUnknown", message: t("inspectSteer") },
          } : {}) }]} canSteer={false} busy queueState={scene === "steer" ? "paused" : "active"}
            queuePauseReason={scene === "steer" ? "preflight_failed" : null} renderDetails={() => entry} />
          : active || scene === "failed" ?
            <RunRow run={run} live={null} attempts={[]} stopping={false} hasAnswer={false} detailsAction={entry} />
            : <div className="space-y-2">
              <p>{reply}</p>
              <AssistantTurnFooter markdown={reply} timestamp={finishedAt} duration="16 s" model="Codex"
                details={<><RunDetails run={run} attempts={[]} />{entry}</>} />
            </div>}
        {location && <section className="space-y-2 border-t border-hairline pt-4">
          {location.kind === "approval" ? <RuntimeRequestView disabled request={approval} onRespond={async () => {}} /> :
            related && <><h2 className="text-section">{location.kind === "run" ? t("inspectPrevious") : related.threadId}</h2>
              <RunDetails run={related} attempts={[]} />
              {location.kind === "run" && <ContextHistory page={previousContext} locate={undefined} />}
            </>}
          <Button variant="outline" onClick={() => {
            setLocation(undefined);
            originButton.current?.focus();
          }}>{t("inspectBack")}</Button>
        </section>}
      </div>
    </main>
  </TooltipProvider>;
}

const meta = {
  title: "Design-Only/RunInspection", component: Conversation, parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Conversation>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openTimeline() {
  const ui = within(document.body);
  const more = ui.queryByRole("button", { name: i18n.t("moreTurnActions") });
  if (more) await userEvent.click(more);
  await userEvent.click(await ui.findByRole("button", { name: i18n.t("runDetails") }));
  await userEvent.click(await ui.findByRole("button", { name: i18n.t("inspectTimeline") }));
  await ui.findByRole("dialog", { name: i18n.t("runDetails") });
}

async function openSend() {
  const ui = within(document.body);
  await userEvent.click(await ui.findByRole("button", { name: i18n.t("inspectInspect") }));
  await ui.findByRole("dialog", { name: i18n.t("runDetails") });
}

async function openMembers() {
  const ui = within(document.body);
  await openTimeline();
  await userEvent.click(await ui.findByRole("radio", { name: i18n.t("inspectMembers") }));
  await userEvent.click(await ui.findByRole("button", { name: name => name.includes(i18n.t("inspectReads", { n: 2 })) }));
}

export const OriginalMessage: Story = {};
export const Completed: Story = { play: openTimeline };
export const Running: Story = { args: { scene: "running" }, play: openTimeline };
export const WaitingForApproval: Story = { args: { scene: "approval" }, play: openTimeline };
export const FailedDispatch: Story = { args: { scene: "failed" }, play: openTimeline };
export const RejectedLaunch: Story = { args: { scene: "rejected" }, play: openSend };
export const UnknownReceipt: Story = { args: { scene: "receipt" }, play: openSend };
export const Queued: Story = { args: { scene: "queued" }, play: openSend };
export const UnconfirmedSteer: Story = { args: { scene: "steer" }, play: openSend };
export const RejectedSteer: Story = { args: { scene: "steerRejected" }, play: openSend };
export const ModelSwitch: Story = { play: async () => {
  await openTimeline();
  await userEvent.click(await within(document.body).findByRole("radio", { name: i18n.t("inspectContext") }));
} };
export const MemberResults: Story = { args: { scene: "members" }, play: openMembers };
export const PartialWithdrawal: Story = { args: { scene: "withdrawn" }, play: async () => {
  await openMembers();
  const ui = within(document.body);
  await userEvent.click(await ui.findByRole("button", { name: name => name.includes(i18n.t("inspectUnread")) }));
} };
export const MemberBeforeRevocation: Story = { args: { scene: "revoked" }, play: async () => {
  await openMembers();
  const ui = within(document.body);
  const [, member] = await ui.findAllByRole("button", { name: i18n.t("inspectMember") });
  await userEvent.click(member!);
  await ui.findByRole("heading", { name: "member-C" });
} };
export const RevokedOnRefresh: Story = { args: { scene: "revoked" }, play: async () => {
  await openMembers();
  const ui = within(document.body);
  await userEvent.click(await ui.findByRole("button", { name: i18n.t("inspectRetry") }));
  await ui.findByText(i18n.t("inspectUnavailable"));
} };
export const Unavailable: Story = { args: { scene: "unavailable" }, play: openTimeline };
export const Loading: Story = { args: { scene: "loading" }, play: openTimeline };
export const Empty: Story = { args: { scene: "empty" }, play: openTimeline };
export const Disconnected: Story = { args: { scene: "offline" }, play: openTimeline };
export const MeasurementsOff: Story = { args: { scene: "disabled" }, play: openTimeline };
export const MissingHistory: Story = { args: { scene: "gaps" }, play: openTimeline };
export const LongHistory: Story = { args: { scene: "long" }, play: openTimeline };
