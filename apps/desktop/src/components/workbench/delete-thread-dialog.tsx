import { useQuery } from "@tanstack/react-query";
import type { DeliverableResponsibility, ThreadSummary } from "@workloom/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { threads } from "@/features/thread/api";
import { formatApiFailure } from "@/features/thread/thread-failure";

export function DeleteThreadDialog({
  thread,
  peerThreads,
  onClose,
  onDeleted,
}: {
  readonly thread: ThreadSummary;
  readonly peerThreads: readonly ThreadSummary[];
  readonly onClose: () => void;
  readonly onDeleted: (thread: ThreadSummary) => Promise<boolean>;
}) {
  const { t } = useTranslation("workbench");
  const { t: tErr } = useTranslation("errors");
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [confirmTerminateRef, setConfirmTerminateRef] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handoffQuery = useQuery({
    queryKey: ["delete-thread-handoff", thread.id],
    queryFn: ({ signal }) => threads.readHandoff(thread.id, { ownerThreadId: thread.id, includeClosed: false }, signal),
    staleTime: 0,
    retry: false,
  });

  const activeItems = (handoffQuery.data?.responsibilities ?? []).filter(
    item => item.status === "active" && item.ownerThreadId === thread.id,
  );
  const currentCandidate = handoffQuery.data?.currentCandidate;
  const candidateTargets = peerThreads.filter(
    row =>
      row.id !== thread.id &&
      !row.parentThreadId &&
      !row.readOnly &&
      !row.archivedAt &&
      row.projectId === thread.projectId,
  );
  const targetOptions = candidateTargets.map(row => ({
    value: row.id,
    label: row.title.trim() || t("untitled"),
    preserveI18n: true,
  }));

  const defaultTargetId = candidateTargets[0]?.id ?? "";
  const busy = busyKey !== null;
  const canDelete = !handoffQuery.isPending && !handoffQuery.isError && activeItems.length === 0 && !busy;

  async function handleTransfer(item: DeliverableResponsibility) {
    const targetId = selectedTargets[item.deliverableRef] || defaultTargetId;
    if (!targetId || busy) return;
    setBusyKey(`transfer:${item.deliverableRef}`);
    setActionError(null);
    setConfirmTerminateRef(null);
    try {
      const result = await threads.transferHandoff(thread.id, {
        deliverableRef: item.deliverableRef,
        action: "transfer",
        fromThreadId: thread.id,
        toThreadId: targetId,
        expectedVersion: item.version,
        requestKey: crypto.randomUUID(),
        authorizationBasis: "用户在删除线程前明确移交交付责任",
        ...(currentCandidate && { candidateBaseline: currentCandidate }),
      });
      if (result.kind !== "transferred" && result.kind !== "replayed") {
        setActionError(result.message);
      }
      await handoffQuery.refetch();
    } catch (error) {
      setActionError(error instanceof Error ? formatApiFailure(error, tErr) : String(error));
      await handoffQuery.refetch();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTerminate(item: DeliverableResponsibility) {
    if (busy) return;
    if (confirmTerminateRef !== item.deliverableRef) {
      setConfirmTerminateRef(item.deliverableRef);
      return;
    }
    setBusyKey(`terminate:${item.deliverableRef}`);
    setActionError(null);
    try {
      const result = await threads.transferHandoff(thread.id, {
        deliverableRef: item.deliverableRef,
        action: "terminate",
        fromThreadId: thread.id,
        toThreadId: thread.id,
        expectedVersion: item.version,
        requestKey: crypto.randomUUID(),
        authorizationBasis: "用户在删除线程前明确终止交付责任",
        ...(currentCandidate && { candidateBaseline: currentCandidate }),
      });
      if (result.kind !== "transferred" && result.kind !== "replayed") {
        setActionError(result.message);
      }
      setConfirmTerminateRef(null);
      await handoffQuery.refetch();
    } catch (error) {
      setActionError(error instanceof Error ? formatApiFailure(error, tErr) : String(error));
      await handoffQuery.refetch();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete() {
    if (!canDelete) return;
    setBusyKey("delete");
    setActionError(null);
    try {
      const deleted = await onDeleted(thread);
      if (deleted) onClose();
    } catch (error) {
      setActionError(error instanceof Error ? formatApiFailure(error, tErr) : String(error));
      await handoffQuery.refetch();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <Dialog
      open
      size={activeItems.length > 0 ? "md" : "sm"}
      title={t("deleteThreadTitle")}
      description={thread.title.trim() || t("untitled")}
      dismissDisabled={busy}
      onOpenChange={open => { if (!open && !busy) onClose(); }}
    >
      <div className="space-y-3 text-xs">
        {handoffQuery.isPending && (
          <p className="text-secondary">{t("deleteThreadChecking")}</p>
        )}

        {handoffQuery.isError && (
          <Banner tone="amber" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{t("deleteThreadReadFailed")}</span>
              <Button size="xs" variant="outline" disabled={busy} onClick={() => void handoffQuery.refetch()}>
                {t("usageRetry")}
              </Button>
            </div>
          </Banner>
        )}

        {!handoffQuery.isPending && !handoffQuery.isError && activeItems.length > 0 && (
          <div className="space-y-2.5">
            <Banner tone="amber" role="alert">
              <p>{t("deleteThreadResponsibilityBlocked", { count: activeItems.length })}</p>
            </Banner>

            <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">
              {activeItems.map(item => {
                const chosenTarget = selectedTargets[item.deliverableRef] || defaultTargetId;
                const confirmingTerminate = confirmTerminateRef === item.deliverableRef;
                return (
                  <div
                    key={item.deliverableRef}
                    className="space-y-2 rounded-md border border-hairline bg-elevated p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p data-i18n-preserve className="truncate font-medium text-primary">
                          {item.title?.trim() || item.deliverableRef}
                        </p>
                        {item.title?.trim() && (
                          <p data-i18n-preserve className="truncate font-mono-code text-[11px] text-secondary">
                            {item.deliverableRef}
                          </p>
                        )}
                      </div>
                      <Badge tone="neutral">v{item.version}</Badge>
                    </div>

                    {item.scopeBoundary?.trim() && (
                      <p data-i18n-preserve className="text-secondary">
                        {item.scopeBoundary}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {targetOptions.length > 0 ? (
                        <>
                          <div className="min-w-[180px] flex-1">
                            <Select
                              size="sm"
                              aria-label={t("deleteThreadTransferTarget")}
                              value={chosenTarget}
                              disabled={busy}
                              options={targetOptions}
                              placeholder={t("deleteThreadTransferTarget")}
                              onValueChange={next => setSelectedTargets(prev => ({ ...prev, [item.deliverableRef]: next }))}
                            />
                          </div>
                          <Button
                            size="xs"
                            variant="ink"
                            disabled={busy || !chosenTarget}
                            onClick={() => void handleTransfer(item)}
                          >
                            {t("responsibilityActionTransfer")}
                          </Button>
                        </>
                      ) : (
                        <span className="flex-1 text-secondary">{t("deleteThreadNoTransferTarget")}</span>
                      )}

                      <Button
                        size="xs"
                        variant={confirmingTerminate ? "danger" : "outline"}
                        disabled={busy}
                        onClick={() => void handleTerminate(item)}
                      >
                        {confirmingTerminate ? t("deleteThreadConfirmTerminate") : t("responsibilityActionTerminate")}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!handoffQuery.isPending && !handoffQuery.isError && activeItems.length === 0 && (
          <p className="text-secondary">{t("deleteThreadConfirmBody")}</p>
        )}

        {actionError && (
          <Banner tone="danger" role="alert">
            <p className="whitespace-pre-wrap break-words">{actionError}</p>
          </Banner>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" disabled={busy} onClick={onClose}>
            {t("cancelArchive")}
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={!canDelete}
            onClick={() => void handleDelete()}
          >
            {t("deleteThreadConfirm")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
