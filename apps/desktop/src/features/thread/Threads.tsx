import { createPortal } from "react-dom";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { editDraft, setLastRuntimeMode } from "./draft-store";
import { TranscriptReader } from "./transcript-reader";
import { DraftHeroLayout } from "./draft-hero-layout";
import { PendingInstanceSwitchDivider } from "./selection-divider";
import { RuntimeRequestCard } from "./runtime-request-card";
import { QueueTray } from "./queue-tray";
import { UnifiedComposer } from "./composer";
import { toQueueTrayItems } from "./composer-options";
import { ThreadFailureMessage } from "./thread-failure-message";
import { useConversationController } from "./use-conversation-controller";

export function Conversation(props: Parameters<typeof useConversationController>[0]) {
  const { layout, transcript, composer, queue } = useConversationController(props);
  const { missing, t, tErr, error, projectsFailed, renderReconnectError, paneRef, motionSuppressed, localDraft, thread, lifecycleTarget, isSettled, settling, pending, settleBlocked, changeLifecycle, project, fallbackProject, contextDisabled, selectProject } = layout;
  const { id, sideGutter, onForked, prompt, retryTurn, providers, notices, live, snapshot, isStopping, pendingMessage, requests, refresh, lastContextRun } = transcript;
  const { selection, branchControl, slotInvalid, edit, attachments, changeAttachments, projectsRead, binding, projects, slots, slotsRead, bind, providersLoading, setSelection, setPrompt, promptHistory, olderPrompts, action, cancelEdit, sending, send, failure, composerHint, staleEdit, draft, notice, worktreeIssue, mode, supported, allowed } = composer;
  const { queued, ctx, steerReady, stopping, cooldown, activeRun, mutate, editQueued } = queue;
  const composerMessage = failure ? <ThreadFailureMessage failure={failure} /> : composerHint;
  const banners = (error || projectsFailed) ? (
    <>
      {!!error && <Banner role="alert" tone="amber">{renderReconnectError ? renderReconnectError(error.cause) : tErr("reconnect")}</Banner>}
      {projectsFailed && <Banner role="alert" tone="amber">{t("projectsReadFailed")}</Banner>}
    </>
  ) : null;

  if (missing) return <div className="p-4"><Banner role="alert" tone="amber">{tErr("codeThreadNotFound")}</Banner></div>;
  return (
    <article ref={paneRef} data-motion-suppressed={motionSuppressed ? "true" : undefined} className="flex h-full min-h-0 min-w-0 flex-col">
      {!localDraft && <h1 className="sr-only">{thread?.title ?? t("untitled")}</h1>}
      {thread && lifecycleTarget && createPortal(<Button size="xs" aria-label={t("namedAction", { action: isSettled ? t("unsettle") : t("settle"), title: thread.title })} disabled={settling || !!pending || !!error || (!isSettled && settleBlocked)}
              onClick={() => void changeLifecycle()}>
              {isSettled ? t("unsettle") : t("settle")}
            </Button>, lifecycleTarget)}
      {thread && (isSettled || settleBlocked) && (
        <div className="shrink-0 border-b border-hairline px-4 py-1 sm:px-6">
          <div className="mx-auto flex max-w-[760px] flex-wrap items-center gap-x-2 text-xs text-secondary">
            {isSettled && <span role="note">{t("settledAutoReopen")}</span>}
            {!isSettled && settleBlocked && <span>{t("settleBlocked")}</span>}
          </div>
        </div>
      )}
      <DraftHeroLayout
        active={Boolean(localDraft)}
        banners={banners}
        projectName={project?.name}
        fallbackProject={fallbackProject}
        contextDisabled={contextDisabled}
        onSelectProject={projectId => void selectProject(projectId)}
        onStarterPrompt={text => { setPrompt(text); requestAnimationFrame(() => document.getElementById("message-input")?.focus()); }}
        conversation={
          <TranscriptReader key={id} threadId={id} sideGutter={sideGutter} banners={banners} onForked={onForked}
            onQuote={text => setPrompt([prompt, text.split("\n").map(line => "> " + line).join("\n") + "\n\n"].filter(Boolean).join("\n\n"))}
            onRetry={retryTurn} providers={providers} notices={notices} live={live} snapshot={snapshot} isStopping={isStopping} pendingMessage={pendingMessage} error={error} />
        }
        composerLead={
          <>
            {requests.length > 0 && <div className="mb-2 max-h-[35dvh] space-y-2 overflow-y-auto">
              {id && requests.map(request => <RuntimeRequestCard key={JSON.stringify([id, request.providerSessionId, request.id])} threadId={id} request={request} refresh={refresh} />)}
            </div>}
            <PendingInstanceSwitchDivider providers={providers} from={lastContextRun?.firstContext?.selection} to={selection} />
          </>
        }
        composer={
          <UnifiedComposer branchControl={{ ...branchControl, locked: !!thread && !localDraft && !slotInvalid }} key={edit?.inputId ?? id ?? localDraft?.reservedThreadId ?? localDraft?.id} attachments={attachments} changeAttachments={changeAttachments} projectsRead={projectsRead} thread={binding} projects={projects} project={project} slots={slots} slotsLoading={slotsRead.isPending}
            onProject={projectId => void selectProject(projectId)} onSlot={worktreeId => { if (project) void bind({ projectId: project.id, worktreeId }); }}
            providers={providers} providersLoading={providersLoading} selection={selection}
            onSelection={setSelection} inputLocked={!!localDraft?.pending}
            prompt={prompt} onPrompt={setPrompt}
            historyKey={id ?? localDraft?.reservedThreadId ?? localDraft?.id} promptHistory={promptHistory} olderPrompts={olderPrompts}
            action={action} motionSuppressed={motionSuppressed} tray={thread && <QueueTray items={toQueueTrayItems(queued, ctx, t("queueSteerUnavailable"))} queueState={thread.queueState} queuePauseReason={thread.queuePauseReason} canSteer={steerReady}
              busy={!!pending || stopping || cooldown || !!requests.length} editingInputId={edit?.inputId}
              onResumeQueue={!activeRun && !isSettled ? () => void mutate() : undefined}
              onPromoteToSteer={key => void mutate(key, { kind: "promote_to_steer" })}
              onEdit={editQueued}
              onCancelEdit={cancelEdit}
              onReorder={(key, position) => void mutate(key, { kind: "reorder", position })}
              onCancel={key => void mutate(key, { kind: "cancel" })} />} contextDisabled={contextDisabled}
            sending={sending} onEscape={cancelEdit} onSubmit={(invert, text) => void send(invert, text)}
            message={composerMessage || (staleEdit && (draft.prompt || draft.attachments?.length) ? t("editOccupied") : notice?.id === id ? notice?.text : "")} worktreeIssue={worktreeIssue}
            mode={mode} supported={supported} allowed={allowed} onMode={value => localDraft ? editDraft(localDraft.id, { runtimeMode: value }) : setLastRuntimeMode(value)} />
        }
      />
    </article>
  );
}
