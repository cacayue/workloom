import type { Meta, StoryObj } from "@storybook/react-vite";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  mergeAdmissionRecord,
  parseAcceptSendResult,
  type AdmissionRecord,
} from "./admission-status";
import { AdmissionBubble, LaunchAdmissionView } from "./launch-admission-view";
import type { QueueTrayItem } from "./queue-tray";
import type { ComposerSubmission } from "./tiptap-composer";

const THREAD_ID = "thread-launch-admission-demo";

type ScenarioId =
  | "lifecycle"
  | "saving"
  | "saved_waiting"
  | "starting"
  | "running"
  | "not_executed"
  | "unknown_outcome"
  | "cancelled_superseded";

interface StoryNotice {
  readonly tone: "neutral" | "sage" | "amber" | "danger";
  readonly text: string;
}

function makeReceipt(commandId: string, inputId: string, runId: string | null, acceptedAt: string) {
  const result = parseAcceptSendResult({
    kind: "accepted",
    receipt: {
      scope: "local",
      commandId,
      threadId: THREAD_ID,
      inputId,
      runId,
      acceptedAt,
    },
  });
  if (result.kind !== "accepted") throw new Error("Expected accepted fixture receipt");
  return result.receipt;
}

function buildInitialRecords(scenario: ScenarioId, t: ReturnType<typeof useTranslation<"workbench">>["t"]): readonly AdmissionRecord[] {
  const baseModel = { modelLabel: "gpt-5.4", providerDriver: "codex" };

  switch (scenario) {
    case "saving":
      return [
        {
          commandId: "cmd-save-01",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptWithImage"),
          receipt: null,
          revision: 1,
          persistence: "local_only",
          inputStatus: null,
          nativeLaunch: "not_started",
          runStatus: null,
          outcomeUnknown: false,
          preflightError: null,
          retryOfInputId: null,
          supersededByInputId: null,
          submissionCount: 1,
          attachmentNames: [t("laSampleAttachmentName")],
          ...baseModel,
        },
      ];
    case "saved_waiting":
    case "lifecycle":
      return [
        {
          commandId: "cmd-wait-01",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptWithImage"),
          receipt: makeReceipt("cmd-wait-01", "inp-101", null, "2027-01-01T02:40:12+08:00"),
          revision: 2,
          persistence: "committed",
          inputStatus: "queued",
          nativeLaunch: "not_started",
          runStatus: null,
          outcomeUnknown: false,
          preflightError: null,
          retryOfInputId: null,
          supersededByInputId: null,
          submissionCount: 1,
          attachmentNames: [t("laSampleAttachmentName")],
          ...baseModel,
        },
      ];
    case "starting":
      return [
        {
          commandId: "cmd-start-01",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptInitial"),
          receipt: makeReceipt("cmd-start-01", "inp-102", null, "2027-01-01T02:41:03+08:00"),
          revision: 3,
          persistence: "committed",
          inputStatus: "dispatched",
          nativeLaunch: "preparing",
          runStatus: null,
          outcomeUnknown: false,
          preflightError: null,
          retryOfInputId: null,
          supersededByInputId: null,
          submissionCount: 1,
          attachmentNames: [],
          ...baseModel,
        },
      ];
    case "running":
      return [
        {
          commandId: "cmd-run-01",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptInitial"),
          receipt: makeReceipt("cmd-run-01", "inp-103", "run-501", "2027-01-01T02:42:18+08:00"),
          revision: 4,
          persistence: "committed",
          inputStatus: "dispatched",
          nativeLaunch: "confirmed_started",
          runStatus: "running",
          outcomeUnknown: false,
          preflightError: null,
          retryOfInputId: null,
          supersededByInputId: null,
          submissionCount: 1,
          attachmentNames: [],
          assistantText: t("laSampleAssistantStreaming"),
          ...baseModel,
        },
      ];
    case "not_executed":
      return [
        {
          commandId: "cmd-fail-01",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptFailed"),
          receipt: makeReceipt("cmd-fail-01", "inp-104", null, "2027-01-01T02:43:05+08:00"),
          revision: 3,
          persistence: "committed",
          inputStatus: "queued",
          nativeLaunch: "not_started",
          runStatus: null,
          outcomeUnknown: false,
          preflightError: {
            code: "Runtime:ModelUnavailable",
            message: t("laSampleErrorModelUnavailable"),
          },
          retryOfInputId: null,
          supersededByInputId: null,
          submissionCount: 1,
          attachmentNames: [],
          modelLabel: "gpt-5.4-preview",
          providerDriver: "codex",
        },
      ];
    case "unknown_outcome":
      return [
        {
          commandId: "cmd-unk-01",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptInitial"),
          receipt: makeReceipt("cmd-unk-01", "inp-105", null, "2027-01-01T02:44:22+08:00"),
          revision: 3,
          persistence: "committed",
          inputStatus: "dispatched",
          nativeLaunch: "preparing",
          runStatus: null,
          outcomeUnknown: true,
          preflightError: null,
          retryOfInputId: null,
          supersededByInputId: null,
          submissionCount: 1,
          attachmentNames: [],
          ...baseModel,
        },
      ];
    case "cancelled_superseded":
      return [
        {
          commandId: "cmd-cancel-01",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptCancelled"),
          receipt: makeReceipt("cmd-cancel-01", "inp-106", null, "2027-01-01T02:35:00+08:00"),
          revision: 3,
          persistence: "committed",
          inputStatus: "cancelled",
          nativeLaunch: "not_started",
          runStatus: null,
          outcomeUnknown: false,
          preflightError: null,
          retryOfInputId: null,
          supersededByInputId: null,
          submissionCount: 1,
          attachmentNames: [],
          ...baseModel,
        },
        {
          commandId: "cmd-fail-old",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptFailed"),
          receipt: makeReceipt("cmd-fail-old", "inp-107", null, "2027-01-01T02:36:14+08:00"),
          revision: 4,
          persistence: "committed",
          inputStatus: "queued",
          nativeLaunch: "not_started",
          runStatus: null,
          outcomeUnknown: false,
          preflightError: {
            code: "Runtime:ModelUnavailable",
            message: t("laSampleErrorModelUnavailable"),
          },
          retryOfInputId: null,
          supersededByInputId: "inp-108",
          submissionCount: 1,
          attachmentNames: [],
          modelLabel: "gpt-5.4-preview",
          providerDriver: "codex",
        },
        {
          commandId: "cmd-rev-new",
          threadId: THREAD_ID,
          prompt: t("laSamplePromptWithImage"),
          receipt: makeReceipt("cmd-rev-new", "inp-108", "run-502", "2027-01-01T02:37:41+08:00"),
          revision: 4,
          persistence: "committed",
          inputStatus: "dispatched",
          nativeLaunch: "confirmed_started",
          runStatus: "running",
          outcomeUnknown: false,
          preflightError: null,
          retryOfInputId: "inp-107",
          supersededByInputId: null,
          submissionCount: 1,
          attachmentNames: [t("laSampleAttachmentName")],
          assistantText: t("laSampleAssistantLong"),
          ...baseModel,
        },
      ];
  }
}

function LaunchAdmissionSandbox({
  scenario,
  withPausedQueue = false,
  defaultExpandedDetails = false,
  initialDraft = "",
}: {
  readonly scenario: ScenarioId;
  readonly withPausedQueue?: boolean;
  readonly defaultExpandedDetails?: boolean;
  readonly initialDraft?: string;
}) {
  const { t, i18n } = useTranslation("workbench");
  const counterRef = useRef(200);
  const [mountKey, setMountKey] = useState(0);
  const [reopened, setReopened] = useState(false);
  const [draft, setDraft] = useState(initialDraft);
  const [revisingCommandId, setRevisingCommandId] = useState<string | null>(null);
  const [stashedDraft, setStashedDraft] = useState<string | null>(null);
  const [notice, setNotice] = useState<StoryNotice | null>(null);
  const [unknownResolveCount, setUnknownResolveCount] = useState(0);
  const [records, setRecords] = useState<readonly AdmissionRecord[]>(() =>
    buildInitialRecords(scenario, t),
  );
  const [localeStamp, setLocaleStamp] = useState(i18n.language);

  if (localeStamp !== i18n.language) {
    setLocaleStamp(i18n.language);
    setRecords(buildInitialRecords(scenario, t));
    setRevisingCommandId(null);
    setStashedDraft(null);
    setNotice(null);
    setReopened(false);
    setUnknownResolveCount(0);
  }

  const queueItems = useMemo<readonly QueueTrayItem[]>(() => {
    if (!withPausedQueue) return [];
    return [
      {
        id: "q-follow-1",
        prompt: t("laSamplePromptQueuedOne"),
        sourceKind: "user",
        position: 1,
      },
      {
        id: "q-follow-2",
        prompt: t("laSamplePromptQueuedTwo"),
        sourceKind: "user",
        position: 2,
      },
    ];
  }, [withPausedQueue, t]);

  function nextId(prefix: string) {
    counterRef.current += 1;
    return `${prefix}-${counterRef.current}`;
  }

  function applyUpdate(updated: AdmissionRecord) {
    setRecords(prev => mergeAdmissionRecord(prev, updated).records);
  }

  function handleSendDraft(submission: ComposerSubmission) {
    const commandId = nextId("cmd");
    const newRecord: AdmissionRecord = {
      commandId,
      threadId: THREAD_ID,
      prompt: submission.prompt.trim(),
      receipt: null,
      revision: 1,
      persistence: "local_only",
      inputStatus: null,
      nativeLaunch: "not_started",
      runStatus: null,
      outcomeUnknown: false,
      preflightError: null,
      retryOfInputId: null,
      supersededByInputId: null,
      submissionCount: 1,
      attachmentNames: [],
      modelLabel: "gpt-5.4",
      providerDriver: "codex",
    };
    setRecords(prev => mergeAdmissionRecord(prev, newRecord).records);
    setDraft("");
    setNotice({ tone: "neutral", text: t("laNoticeSentNew") });
  }

  function handleCancelItem(record: AdmissionRecord) {
    const cancelled: AdmissionRecord = {
      ...record,
      revision: record.revision + 1,
      inputStatus: "cancelled",
      nativeLaunch: "not_started",
      runStatus: null,
    };
    applyUpdate(cancelled);
    setNotice({
      tone: "neutral",
      text: t("laNoticeCancelled", { inputId: record.receipt?.inputId ?? record.commandId }),
    });
    if (revisingCommandId === record.commandId) {
      setRevisingCommandId(null);
      if (stashedDraft !== null) {
        setDraft(stashedDraft);
        setStashedDraft(null);
      }
    }
  }

  function handleRetryItem(record: AdmissionRecord) {
    const retried: AdmissionRecord = {
      ...record,
      revision: record.revision + 1,
      preflightError: null,
      inputStatus: "queued",
      nativeLaunch: "not_started",
      submissionCount: record.submissionCount + 1,
    };
    applyUpdate(retried);
    setNotice({
      tone: "sage",
      text: t("laNoticeRetriedSingle", { inputId: record.receipt?.inputId ?? record.commandId }),
    });
  }

  function handleReviseSubmit(original: AdmissionRecord, submission: ComposerSubmission) {
    const newInputId = nextId("inp");
    const newCommandId = nextId("cmd");
    const updatedOriginal: AdmissionRecord = {
      ...original,
      revision: original.revision + 1,
      supersededByInputId: newInputId,
    };
    const revised: AdmissionRecord = {
      commandId: newCommandId,
      threadId: THREAD_ID,
      prompt: submission.prompt.trim(),
      receipt: makeReceipt(newCommandId, newInputId, null, "2027-01-01T02:48:10+08:00"),
      revision: 2,
      persistence: "committed",
      inputStatus: "queued",
      nativeLaunch: "not_started",
      runStatus: null,
      outcomeUnknown: false,
      preflightError: null,
      retryOfInputId: original.receipt?.inputId ?? original.commandId,
      supersededByInputId: null,
      submissionCount: 1,
      attachmentNames: original.attachmentNames,
      modelLabel: "gpt-5.4",
      providerDriver: "codex",
    };
    setRecords(prev => {
      const first = mergeAdmissionRecord(prev, updatedOriginal).records;
      return mergeAdmissionRecord(first, revised).records;
    });
    setNotice({
      tone: "sage",
      text: t("laNoticeRevisedCreated", {
        newId: newInputId,
        oldId: original.receipt?.inputId ?? original.commandId,
      }),
    });
  }

  function handleReconcileItem(record: AdmissionRecord) {
    if (record.outcomeUnknown) {
      if (unknownResolveCount === 0) {
        setUnknownResolveCount(1);
        setNotice({ tone: "amber", text: t("laNoticeReconciledUnknown") });
        return;
      }
      const runId = nextId("run");
      const receipt = makeReceipt(
        record.commandId,
        record.receipt?.inputId ?? nextId("inp"),
        runId,
        record.receipt?.acceptedAt ?? "2027-01-01T02:44:22+08:00",
      );
      applyUpdate({
        ...record,
        receipt,
        revision: record.revision + 1,
        outcomeUnknown: false,
        nativeLaunch: "confirmed_started",
        runStatus: "running",
        assistantText: t("laSampleAssistantStreaming"),
      });
      setNotice({ tone: "sage", text: t("laNoticeReconciledRunning", { runId }) });
      return;
    }

    const inputId = record.receipt?.inputId ?? nextId("inp");
    const receipt = makeReceipt(
      record.commandId,
      inputId,
      record.receipt?.runId ?? null,
      record.receipt?.acceptedAt ?? "2027-01-01T02:45:01+08:00",
    );
    applyUpdate({
      ...record,
      receipt,
      revision: record.revision + 1,
      persistence: "committed",
      inputStatus: "queued",
      nativeLaunch: "not_started",
      runStatus: null,
    });
    setNotice({ tone: "sage", text: t("laNoticeReconciledSaved", { inputId }) });
  }

  function handleStopItem(record: AdmissionRecord) {
    applyUpdate({
      ...record,
      revision: record.revision + 1,
      stopRequested: true,
    });
    setNotice({
      tone: "amber",
      text: t("laNoticeStopped", { runId: record.receipt?.runId ?? record.commandId }),
    });
  }

  function handleConfirmStop() {
    const target = records.find(
      item => item.stopRequested && item.runStatus === "running",
    );
    if (!target) return;
    applyUpdate({
      ...target,
      revision: target.revision + 1,
      stopRequested: false,
      inputStatus: "cancelled",
      runStatus: "cancelled",
    });
    setNotice({
      tone: "neutral",
      text: t("laNoticeStopConfirmed", { runId: target.receipt?.runId ?? target.commandId }),
    });
  }

  function handleAdvanceStart() {
    const target = records.find(
      item =>
        item.supersededByInputId === null &&
        item.persistence === "committed" &&
        item.inputStatus === "queued" &&
        item.preflightError === null &&
        !item.outcomeUnknown,
    );
    if (!target) return;
    applyUpdate({
      ...target,
      revision: target.revision + 1,
      inputStatus: "dispatched",
      nativeLaunch: "preparing",
    });
    setNotice({ tone: "neutral", text: t("laNoticeAdvancedStart") });
  }

  function handleAdvanceRun() {
    const target = records.find(
      item =>
        item.supersededByInputId === null &&
        item.persistence === "committed" &&
        item.nativeLaunch === "preparing" &&
        !item.outcomeUnknown &&
        item.inputStatus !== "cancelled",
    );
    if (!target) return;
    const runId = target.receipt?.runId ?? nextId("run");
    const receipt = makeReceipt(
      target.commandId,
      target.receipt?.inputId ?? nextId("inp"),
      runId,
      target.receipt?.acceptedAt ?? "2027-01-01T02:46:11+08:00",
    );
    applyUpdate({
      ...target,
      receipt,
      revision: target.revision + 1,
      nativeLaunch: "confirmed_started",
      runStatus: "running",
      assistantText: t("laSampleAssistantStreaming"),
    });
    setNotice({ tone: "sage", text: t("laNoticeAdvancedRun") });
  }

  function handleInjectDuplicate() {
    const target = records[0];
    if (!target) return;
    const stale: AdmissionRecord = {
      ...target,
      revision: Math.max(0, target.revision - 1),
      persistence: "local_only",
      receipt: null,
      nativeLaunch: "not_started",
      runStatus: null,
    };
    const merged = mergeAdmissionRecord(records, stale);
    if (!merged.applied) {
      setNotice({ tone: "neutral", text: t("laNoticeDuplicateIgnored") });
    }
  }

  function handleReopen() {
    // Keep both committed records and local-only frozen requests awaiting receipt
    // reconciliation, plus any active revise state and stashed next draft.
    setRecords(prev => prev.map(item => ({ ...item })));
    setReopened(true);
    setNotice(null);
    setMountKey(key => key + 1);
  }

  function handleReset() {
    setRecords(buildInitialRecords(scenario, t));
    setDraft(initialDraft);
    setRevisingCommandId(null);
    setStashedDraft(null);
    setNotice(null);
    setReopened(false);
    setUnknownResolveCount(0);
    setMountKey(key => key + 1);
  }

  const canAdvanceStart = records.some(
    item =>
      item.supersededByInputId === null &&
      item.persistence === "committed" &&
      item.inputStatus === "queued" &&
      item.preflightError === null &&
      !item.outcomeUnknown,
  );
  const canAdvanceRun = records.some(
    item =>
      item.supersededByInputId === null &&
      item.persistence === "committed" &&
      item.nativeLaunch === "preparing" &&
      !item.outcomeUnknown &&
      item.inputStatus !== "cancelled",
  );
  const canConfirmStop = records.some(
    item => item.stopRequested && item.runStatus === "running",
  );

  const toolbar = (
    <>
      {canAdvanceStart && (
        <Button size="xs" variant="outline" onClick={handleAdvanceStart}>
          {t("laActionAdvanceStart")}
        </Button>
      )}
      {canAdvanceRun && (
        <Button size="xs" variant="outline" onClick={handleAdvanceRun}>
          {t("laActionAdvanceRun")}
        </Button>
      )}
      {canConfirmStop && (
        <Button size="xs" variant="outline" onClick={handleConfirmStop}>
          {t("laActionConfirmStop")}
        </Button>
      )}
      <Button size="xs" variant="ghost" onClick={handleInjectDuplicate}>
        {t("laActionInjectDuplicate")}
      </Button>
      <Button size="xs" variant="outline" onClick={handleReopen}>
        {t("laActionReopen")}
      </Button>
      <Button size="xs" variant="ghost" onClick={handleReset}>
        {t("laActionReset")}
      </Button>
    </>
  );

  return (
    <LaunchAdmissionView
      key={mountKey}
      threadTitle={t("laSampleThreadTitle")}
      records={records}
      queueItems={queueItems}
      queueState={withPausedQueue ? "paused" : "active"}
      queuePauseReason={
        withPausedQueue
          ? scenario === "not_executed"
            ? "preflight_failed"
            : "user_stop"
          : null
      }
      draft={draft}
      onDraftChange={setDraft}
      revisingCommandId={revisingCommandId}
      onRevisingCommandIdChange={setRevisingCommandId}
      stashedDraft={stashedDraft}
      onStashedDraftChange={setStashedDraft}
      onSendDraft={handleSendDraft}
      onCancelItem={handleCancelItem}
      onRetryItem={handleRetryItem}
      onReviseSubmit={handleReviseSubmit}
      onReconcileItem={handleReconcileItem}
      onStopItem={handleStopItem}
      reopened={reopened}
      notice={notice}
      defaultExpandedDetails={defaultExpandedDetails}
      toolbarSlot={toolbar}
    />
  );
}

const meta = {
  title: "Design-Only/Launch Admission",
  component: LaunchAdmissionSandbox,
  decorators: [
    Story => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof LaunchAdmissionSandbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LifecycleSandbox: Story = {
  args: {
    scenario: "lifecycle",
    withPausedQueue: false,
    defaultExpandedDetails: false,
    initialDraft: "",
  },
};

export const SavingReceiptLost: Story = {
  args: {
    scenario: "saving",
    withPausedQueue: false,
    defaultExpandedDetails: false,
    initialDraft: "",
  },
};

export const SavedWaitingReopen: Story = {
  args: {
    scenario: "saved_waiting",
    withPausedQueue: true,
    defaultExpandedDetails: false,
  },
};

export const Starting: Story = {
  args: {
    scenario: "starting",
    withPausedQueue: false,
    defaultExpandedDetails: false,
  },
};

export const Running: Story = {
  args: {
    scenario: "running",
    withPausedQueue: false,
    defaultExpandedDetails: false,
  },
};

export const NotExecutedRetryAndRevise: Story = {
  args: {
    scenario: "not_executed",
    withPausedQueue: true,
    defaultExpandedDetails: false,
  },
};

export const UnknownOutcomeReconcile: Story = {
  args: {
    scenario: "unknown_outcome",
    withPausedQueue: true,
    defaultExpandedDetails: false,
  },
};

export const CancelledAndSuperseded: Story = {
  args: {
    scenario: "cancelled_superseded",
    withPausedQueue: false,
    defaultExpandedDetails: false,
  },
};

function AttachmentHandoff() {
  const { t } = useTranslation("workbench");
  const image = {
    id: "stack.png", kind: "image", name: "image.png",
    mimeType: "image/png", sizeBytes: 295512, sha256: "0".repeat(64),
  } as const;
  return <div className="mx-auto grid max-w-2xl gap-5 p-4 text-body">
    <section>
      <h2 className="text-secondary">{t("laStateSavedWaiting")}</h2>
      <AdmissionBubble prompt="" attachments={[image]} />
    </section>
    <section>
      <h2 className="text-secondary">{t("laStateNotExecuted")}</h2>
      <AdmissionBubble prompt="" attachments={[image]} />
    </section>
    <section>
      <h2 className="text-secondary">{t("laStateSavedWaiting")} · {t("laActionReopen")}</h2>
      <AdmissionBubble prompt="" attachmentNames={[image.name, image.name]} />
    </section>
  </div>;
}

export const AttachmentTransition: Story = {
  args: LifecycleSandbox.args,
  render: () => <AttachmentHandoff />,
};
