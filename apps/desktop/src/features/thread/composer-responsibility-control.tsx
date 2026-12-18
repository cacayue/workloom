import { Input } from "@base-ui/react/input";
import { Popover } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import type {
  DeliverableResponsibility,
  ResponsibilityAuthorization,
  ResponsibilityTransferAction,
  ThreadSummary,
} from "@workloom/contracts";
import { ArrowRightLeft, Check, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { threads } from "./api";
import { ComposerControl } from "./composer-control";
import { resolveThreadTitle, responsibilityActionLabel } from "./responsibility-format";

const popupStyle = popoverSurfaceClass("w-[min(360px,calc(100vw-24px))] max-h-[min(70dvh,520px)] overflow-y-auto p-3");

export interface ComposerResponsibilityControlProps {
  readonly threadId: string;
  readonly projectId: string | null | undefined;
  readonly threadRows: readonly ThreadSummary[];
  readonly value: ResponsibilityAuthorization | undefined;
  readonly onChange: (next: ResponsibilityAuthorization | undefined) => void;
  readonly disabled: boolean;
}

export function ComposerResponsibilityControl({
  threadId,
  projectId,
  threadRows,
  value,
  onChange,
  disabled,
}: ComposerResponsibilityControlProps) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const [selectedRef, setSelectedRef] = useState<string>("__new__");
  const [newDeliverableRef, setNewDeliverableRef] = useState("");
  const [action, setAction] = useState<ResponsibilityTransferAction>("transfer");
  const [fromThreadId, setFromThreadId] = useState<string>(threadId);
  const [toThreadId, setToThreadId] = useState<string>(threadId);

  const handoffQuery = useQuery({
    queryKey: ["thread-handoff-read", threadId],
    enabled: open && !disabled,
    staleTime: 0,
    retry: false,
    queryFn: ({ signal }) => threads.readHandoff(threadId, { includeClosed: false }, signal),
  });

  const eligibleThreads = useMemo(() => {
    const rows = threadRows.filter(
      row =>
        !row.archivedAt &&
        !row.readOnly &&
        row.parentThreadId === null &&
        row.projectId === (projectId ?? null),
    );
    if (rows.some(row => row.id === threadId)) return rows;
    return [
      {
        id: threadId,
        title: threadId,
      } as ThreadSummary,
      ...rows,
    ];
  }, [threadRows, projectId, threadId]);

  const activeResponsibilities: readonly DeliverableResponsibility[] =
    handoffQuery.data?.responsibilities.filter(item => item.status === "active") ?? [];

  const chosenExisting = selectedRef === "__new__"
    ? undefined
    : activeResponsibilities.find(item => item.deliverableRef === selectedRef);

  const effectiveDeliverableRef = chosenExisting ? chosenExisting.deliverableRef : newDeliverableRef.trim();
  const effectiveVersion = chosenExisting ? chosenExisting.version : 0;
  const effectiveAction: ResponsibilityTransferAction = chosenExisting ? action : "transfer";
  const canCloseExisting = !!chosenExisting && chosenExisting.ownerThreadId === threadId;
  const effectiveFromThreadId = chosenExisting ? chosenExisting.ownerThreadId : fromThreadId;
  const effectiveToThreadId = effectiveAction === "transfer"
    ? toThreadId
    : (chosenExisting?.ownerThreadId ?? threadId);

  const canConfirm =
    effectiveDeliverableRef.length > 0 &&
    (effectiveAction !== "transfer"
      ? canCloseExisting
      : Boolean(effectiveFromThreadId && effectiveToThreadId));

  function syncDraftFromValue(existingValue: ResponsibilityAuthorization | undefined) {
    if (existingValue) {
      if (existingValue.expectedVersion === 0) {
        setSelectedRef("__new__");
        setNewDeliverableRef(existingValue.deliverableRef);
      } else {
        setSelectedRef(existingValue.deliverableRef);
        setNewDeliverableRef("");
      }
      setAction(existingValue.action);
      setFromThreadId(existingValue.fromThreadId ?? threadId);
      setToThreadId(existingValue.toThreadId ?? threadId);
    } else {
      setSelectedRef("__new__");
      setNewDeliverableRef("");
      setAction("transfer");
      setFromThreadId(threadId);
      setToThreadId(threadId);
    }
  }

  function handleSelectExisting(item: DeliverableResponsibility) {
    setSelectedRef(item.deliverableRef);
    setAction("transfer");
    setFromThreadId(item.ownerThreadId);
    const defaultTarget =
      item.ownerThreadId === threadId
        ? (eligibleThreads.find(row => row.id !== threadId)?.id ?? threadId)
        : threadId;
    setToThreadId(defaultTarget);
  }

  function handleConfirm() {
    if (!canConfirm) return;
    const next: ResponsibilityAuthorization = {
      deliverableRef: effectiveDeliverableRef,
      action: effectiveAction,
      expectedVersion: effectiveVersion,
      ...(effectiveAction === "transfer"
        ? { fromThreadId: effectiveFromThreadId, toThreadId: effectiveToThreadId }
        : { fromThreadId: effectiveFromThreadId }),
    };
    onChange(next);
    setOpen(false);
  }

  const triggerSummary = value
    ? `${responsibilityActionLabel(value.action, value.expectedVersion, t)} · ${value.deliverableRef} (v${value.expectedVersion})`
    : t("responsibilityAuthTrigger");

  return (
    <Popover.Root
      open={open && !disabled}
      onOpenChange={next => {
        if (next) syncDraftFromValue(value);
        setOpen(next);
      }}
    >
      <Popover.Trigger
        disabled={disabled}
        aria-label={t("responsibilityAuthTitle")}
        render={
          <ComposerControl
            size="xs"
            className={cn("max-w-[220px]", value && "bg-active text-primary")}
          />
        }
      >
        <ArrowRightLeft className="shrink-0" aria-hidden="true" />
        <span data-i18n-preserve={value ? true : undefined} className="truncate">
          {triggerSummary}
        </span>
        <ChevronDown className="size-3 shrink-0 opacity-70" aria-hidden="true" />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner side="top" align="end" sideOffset={6} collisionPadding={12} className="z-30">
          <Popover.Popup className={popupStyle}>
            <div className="space-y-3 text-xs">
              <div>
                <Popover.Title className="font-medium text-primary">
                  {t("responsibilityAuthTitle")}
                </Popover.Title>
                <p className="mt-0.5 text-secondary">{t("responsibilityAuthHint")}</p>
              </div>

              {handoffQuery.isError && (
                <p role="alert" className="text-danger">
                  {t("responsibilityAuthReadFailed")}
                </p>
              )}

              <div className="space-y-1.5">
                <p className="font-medium text-secondary">{t("responsibilityAuthDeliverable")}</p>
                {activeResponsibilities.map(item => {
                  const selected = selectedRef === item.deliverableRef;
                  return (
                    <Button
                      key={item.deliverableRef}
                      size="xs"
                      aria-pressed={selected}
                      className="h-auto w-full justify-between px-2 py-1.5 text-left aria-pressed:bg-active"
                      onClick={() => handleSelectExisting(item)}
                    >
                      <span className="min-w-0">
                        <span data-i18n-preserve className="block truncate font-medium text-primary">
                          {item.deliverableRef} · v{item.version}
                        </span>
                        <span data-i18n-preserve className="block truncate text-[11px] font-normal text-secondary">
                          {resolveThreadTitle(item.ownerThreadId, threadId, threadRows, t)}
                        </span>
                      </span>
                      {selected && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                    </Button>
                  );
                })}
                {!handoffQuery.isPending && activeResponsibilities.length === 0 && (
                  <p className="text-secondary">{t("responsibilityAuthNoActive")}</p>
                )}
                <Button
                  size="xs"
                  aria-pressed={selectedRef === "__new__"}
                  className="h-auto w-full justify-between px-2 py-1.5 text-left aria-pressed:bg-active"
                  onClick={() => {
                    setSelectedRef("__new__");
                    setAction("transfer");
                  }}
                >
                  <span>{t("responsibilityAuthNewDeliverable")}</span>
                  {selectedRef === "__new__" && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                </Button>
                {selectedRef === "__new__" && (
                  <Input
                    aria-label={t("responsibilityAuthDeliverable")}
                    placeholder={t("responsibilityAuthDeliverablePlaceholder")}
                    value={newDeliverableRef}
                    onChange={event => setNewDeliverableRef(event.target.value)}
                    className="w-full rounded-sm border border-hairline bg-subtle px-2 py-1 text-xs text-primary"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <p className="font-medium text-secondary">{t("responsibilityAuthAction")}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="xs"
                    variant={effectiveAction === "transfer" ? "ink" : "outline"}
                    aria-pressed={effectiveAction === "transfer"}
                    onClick={() => setAction("transfer")}
                  >
                    {responsibilityActionLabel("transfer", effectiveVersion, t)}
                  </Button>
                  <Button
                    size="xs"
                    variant={effectiveAction === "complete" ? "ink" : "outline"}
                    aria-pressed={effectiveAction === "complete"}
                    disabled={!canCloseExisting}
                    title={!canCloseExisting ? t("responsibilityAuthOwnerOnly") : undefined}
                    onClick={() => setAction("complete")}
                  >
                    {t("responsibilityActionComplete")}
                  </Button>
                  <Button
                    size="xs"
                    variant={effectiveAction === "terminate" ? "danger" : "outline"}
                    aria-pressed={effectiveAction === "terminate"}
                    disabled={!canCloseExisting}
                    title={!canCloseExisting ? t("responsibilityAuthOwnerOnly") : undefined}
                    onClick={() => setAction("terminate")}
                  >
                    {t("responsibilityActionTerminate")}
                  </Button>
                </div>
              </div>

              {effectiveAction === "transfer" && (
                <div className="space-y-2">
                  <label className="block space-y-1">
                    <span className="block font-medium text-secondary">{t("responsibilityAuthFrom")}</span>
                    {chosenExisting ? (
                      <p data-i18n-preserve className="rounded-sm border border-hairline bg-subtle px-2 py-1 text-primary">
                        {resolveThreadTitle(chosenExisting.ownerThreadId, threadId, threadRows, t)}
                      </p>
                    ) : (
                      <select
                        aria-label={t("responsibilityAuthFrom")}
                        value={fromThreadId}
                        onChange={event => setFromThreadId(event.target.value)}
                        className="w-full rounded-sm border border-hairline bg-subtle px-2 py-1 text-xs text-primary"
                      >
                        {eligibleThreads.map(row => (
                          <option key={row.id} value={row.id}>
                            {resolveThreadTitle(row.id, threadId, threadRows, t)}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                  <label className="block space-y-1">
                    <span className="block font-medium text-secondary">{t("responsibilityAuthTo")}</span>
                    <select
                      aria-label={t("responsibilityAuthTo")}
                      value={toThreadId}
                      onChange={event => setToThreadId(event.target.value)}
                      className="w-full rounded-sm border border-hairline bg-subtle px-2 py-1 text-xs text-primary"
                    >
                      {eligibleThreads.map(row => (
                        <option key={row.id} value={row.id}>
                          {resolveThreadTitle(row.id, threadId, threadRows, t)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5 rounded-sm border border-hairline bg-subtle px-2 py-1.5">
                <Badge tone="neutral">{t("responsibilityAuthVersion")}: v{effectiveVersion}</Badge>
                {handoffQuery.data?.currentCandidate?.branch && (
                  <Badge tone="neutral">
                    <span data-i18n-preserve className="font-mono-code">
                      {handoffQuery.data.currentCandidate.branch}
                      {handoffQuery.data.currentCandidate.headCommit
                        ? ` @ ${handoffQuery.data.currentCandidate.headCommit.slice(0, 7)}`
                        : ""}
                    </span>
                  </Badge>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                {value && (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      onChange(undefined);
                      setOpen(false);
                    }}
                  >
                    {t("responsibilityAuthClear")}
                  </Button>
                )}
                <Button size="xs" variant="ink" disabled={!canConfirm} onClick={handleConfirm}>
                  {t("responsibilityAuthConfirm")}
                </Button>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
