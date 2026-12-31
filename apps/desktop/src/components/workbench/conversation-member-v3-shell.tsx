import { Collapsible } from "@base-ui/react/collapsible";
import { Popover } from "@base-ui/react/popover";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  CircleStop,
  Ellipsis,
  ExternalLink,
  FileText,
  PenLine,
} from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import { Dialog } from "@/components/ui/dialog";
import { MaterialPortal } from "@/components/ui/material-portal";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { StatusDot } from "@/components/ui/badge";
import type { PlainPrLinkRef } from "@/features/thread/artifact-projection";
import {
  TurnArtifactList,
  type TurnArtifactItem,
} from "@/features/thread/turn-reading-layout";
import { cn } from "@/lib/cn";
import type { SafeMemberRefItem } from "./conversation-member-v3-refs";
import {
  ConversationTurnV3,
  type ConversationTurnV3Data,
} from "./conversation-stream-v3";

/**
 * Compact live member verification progress row matching `mixed.html`.
 * Appears once directly beneath answer artifacts, keeping unread count, member session,
 * and confirmed stop entry reachable without exposing unknown file counts permanently.
 */
export function MemberProgressDisclosureV3({
  statusLabel,
  unreadCount = 0,
  detailSummary,
  elapsedLabel,
  memberTitle,
  onOpenMember,
  onStopMember,
}: {
  readonly statusLabel: string;
  readonly unreadCount?: number | undefined;
  readonly detailSummary: string;
  readonly elapsedLabel: string;
  readonly memberTitle: string;
  readonly onOpenMember: () => void;
  readonly onStopMember?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const stopTriggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Collapsible.Root open={open} onOpenChange={setOpen} className="min-w-0">
        <Collapsible.Trigger
          data-v3-member-progress=""
          className="inline-flex min-h-7 max-w-full cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-0.5 rounded-md py-0.5 text-left text-[13.5px] transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
        >
          <StatusDot tone="sage" pulse />
          <span className="text-primary">{statusLabel}</span>
          {unreadCount > 0 && (
            <span className="tabular-nums text-[12.5px] text-amber">
              {unreadCount} 条新消息
            </span>
          )}
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted transition-transform motion-reduce:transition-none",
              open && "rotate-90",
            )}
            aria-hidden="true"
          />
        </Collapsible.Trigger>
        <CollapsiblePanel className="mt-1.5 space-y-1.5 pl-4 text-[13px] text-muted">
          <p className="min-w-0 [overflow-wrap:anywhere]">
            {detailSummary} · <span className="tabular-nums">{elapsedLabel}</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <button
              type="button"
              onClick={onOpenMember}
              className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-1 text-[13px] font-medium text-sage transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
            >
              查看成员会话
            </button>
            {onStopMember && (
              <>
                <span aria-hidden="true" className="text-muted">
                  ·
                </span>
                <button
                  ref={stopTriggerRef}
                  type="button"
                  onClick={() => setStopDialogOpen(true)}
                  className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-1 text-[13px] text-muted transition-colors hover:bg-hover hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
                >
                  停止该成员…
                </button>
              </>
            )}
          </div>
        </CollapsiblePanel>
      </Collapsible.Root>

      {onStopMember && (
        <Dialog
          open={stopDialogOpen}
          title="停止该成员？"
          finalFocus={() => stopTriggerRef.current ?? true}
          onOpenChange={setStopDialogOpen}
        >
          <div className="space-y-3 text-sm text-secondary">
            <p className="leading-6 [overflow-wrap:anywhere]">
              将停止正在运行的成员「{memberTitle}」，已有记录与未读消息仍会保留。
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="outline" size="md" onClick={() => setStopDialogOpen(false)}>
                取消
              </Button>
              <Button
                variant="danger"
                size="md"
                onClick={() => {
                  setStopDialogOpen(false);
                  onStopMember();
                }}
              >
                确认停止
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

/**
 * Full isomorphic member follow-up shell mirroring `member-follow-up-pane.tsx` and
 * `delegation-member.tsx` outer layers without hiding horizontal overflow.
 */
export function MemberFollowUpShellV3({
  memberName,
  statusLabel,
  turn,
  extraTurns,
  artifactItems,
  prLinks,
  safeRefs,
  rawRefsForDiagnostics,
  opaqueRefCount,
  evidence,
  sendFailure,
  followUpReceipt,
  pendingDock,
  queue,
  composer,
  hasDraft = false,
  forceComposerOpen = false,
  deniedFilePaths,
  onBack,
  onInterrupt,
  onCancelMember,
  onOpenDetails,
  onOpenFile,
  onOpenRef,
  onFork,
  onUndo,
  onRetry,
  className,
}: {
  readonly memberName: string;
  readonly statusLabel?: string | undefined;
  readonly turn: ConversationTurnV3Data;
  readonly extraTurns?: readonly ConversationTurnV3Data[] | undefined;
  readonly artifactItems: readonly TurnArtifactItem[];
  readonly prLinks: readonly PlainPrLinkRef[];
  readonly safeRefs: readonly SafeMemberRefItem[];
  readonly rawRefsForDiagnostics: readonly unknown[];
  readonly opaqueRefCount: number;
  readonly evidence?: ReactNode;
  readonly sendFailure?: string | undefined;
  readonly followUpReceipt?: string | undefined;
  readonly pendingDock?: ReactNode;
  readonly queue?: ReactNode;
  readonly composer: ReactNode;
  readonly hasDraft?: boolean | undefined;
  readonly forceComposerOpen?: boolean | undefined;
  readonly deniedFilePaths?: readonly string[] | undefined;
  readonly onBack?: (() => void) | undefined;
  readonly onInterrupt?: (() => void) | undefined;
  readonly onCancelMember?: (() => void) | undefined;
  readonly onOpenDetails?: ((trigger?: HTMLButtonElement | null, selectedTurn?: ConversationTurnV3Data) => void) | undefined;
  readonly onOpenFile?:
    | ((target: {
        path: string;
        threadId: string;
        line?: number | undefined;
        trigger?: HTMLButtonElement | null | undefined;
      }) => void)
    | undefined;
  readonly onOpenRef?: ((ref: SafeMemberRefItem) => void) | undefined;
  readonly onFork?: ((selectedTurn?: ConversationTurnV3Data) => void) | undefined;
  readonly onUndo?: ((selectedTurn?: ConversationTurnV3Data) => void) | undefined;
  readonly onRetry?: ((selectedTurn?: ConversationTurnV3Data) => void) | undefined;
  readonly className?: string | undefined;
}) {
  const [inspecting, setInspecting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const inspectButtonRef = useRef<HTMLButtonElement>(null);
  const inspectionBodyRef = useRef<HTMLElement>(null);
  const followUpTriggerRef = useRef<HTMLButtonElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevExtraCountRef = useRef(extraTurns?.length ?? 0);

  const extraCount = extraTurns?.length ?? 0;
  useLayoutEffect(() => {
    if (extraCount > prevExtraCountRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
    prevExtraCountRef.current = extraCount;
  }, [extraCount]);

  const showComposer = composerOpen || forceComposerOpen || Boolean(pendingDock) || Boolean(sendFailure);
  const hasVisibleRefs = safeRefs.length > 0 || prLinks.length > 0;

  function closeInspection() {
    setInspecting(false);
    requestAnimationFrame(() => inspectButtonRef.current?.focus({ preventScroll: true }));
  }

  useLayoutEffect(() => {
    const body = inspectionBodyRef.current;
    if (!inspecting || !body) return;
    body.focus({ preventScroll: true });
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      closeInspection();
    }
    body.addEventListener("keydown", onKeyDown);
    return () => body.removeEventListener("keydown", onKeyDown);
  }, [inspecting]);

  return (
    <div
      ref={containerRef}
      data-member-conversation=""
      className={cn(
        "flex h-full min-h-0 min-w-0 flex-col bg-canvas text-sm text-primary",
        className,
      )}
    >
      <header className="flex min-h-[46px] shrink-0 items-center gap-2 border-b border-hairline bg-surface px-3">
        {onBack && (
          <Button
            size="iconSm"
            variant="ghost"
            aria-label="返回主会话"
            onClick={onBack}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Button>
        )}
        <strong
          className="min-w-0 flex-1 truncate text-[14px] font-semibold text-primary"
          title={memberName}
        >
          {memberName}
        </strong>
        {statusLabel && (
          <span className="shrink-0 text-xs text-muted">{statusLabel}</span>
        )}
        <Button
          ref={inspectButtonRef}
          size="sm"
          variant="ghost"
          aria-expanded={inspecting}
          onKeyDown={(event) => {
            if (inspecting && event.key === "Escape") {
              event.preventDefault();
              closeInspection();
            }
          }}
          onClick={() => (inspecting ? closeInspection() : setInspecting(true))}
        >
          检视
        </Button>
        {(onInterrupt || onCancelMember) && (
          <Popover.Root
            open={menuOpen}
            onOpenChange={(open) => {
              setMenuOpen(open);
              if (!open) setConfirmCancel(false);
            }}
          >
            <Popover.Trigger render={<Button size="iconSm" variant="ghost" aria-label="成员更多操作" />}>
              <Ellipsis className="size-4" aria-hidden="true" />
            </Popover.Trigger>
            <MaterialPortal as={Popover.Portal}>
              <Popover.Positioner align="end" sideOffset={6} collisionPadding={12} className="z-40">
                <Popover.Popup className={popoverSurfaceClass("flex max-w-[min(280px,90vw)] flex-col gap-1 p-2")}>
                  {onInterrupt && !confirmCancel && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="justify-start"
                      onClick={() => {
                        setMenuOpen(false);
                        onInterrupt();
                      }}
                    >
                      <CircleStop className="size-3.5" aria-hidden="true" />
                      停止当前运行
                    </Button>
                  )}
                  {confirmCancel && (
                    <p className="p-2 text-xs leading-5 text-secondary [overflow-wrap:anywhere]">
                      确认取消成员「{memberName}」？
                    </p>
                  )}
                  {onCancelMember && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="justify-start text-danger hover:text-danger"
                      onClick={() => {
                        if (!confirmCancel) {
                          setConfirmCancel(true);
                          return;
                        }
                        setMenuOpen(false);
                        setConfirmCancel(false);
                        onCancelMember();
                      }}
                    >
                      {confirmCancel ? "确认取消成员" : "取消成员"}
                    </Button>
                  )}
                </Popover.Popup>
              </Popover.Positioner>
            </MaterialPortal>
          </Popover.Root>
        )}
      </header>

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          data-member-scroll=""
          className="min-h-0 min-w-0 flex-1 overflow-y-auto scroll-pb-20 bg-surface"
        >
          <div className="mx-auto w-full min-w-0 max-w-[792px] space-y-4 px-4 py-5">
            {inspecting && (
              <section
                ref={inspectionBodyRef}
                aria-label="成员检视"
                tabIndex={-1}
                data-member-inspection=""
                className="space-y-3 bg-canvas p-4 text-sm focus:outline-none"
              >
                <div className="flex items-center justify-between border-b border-hairline pb-2">
                  <h2 className="text-[14px] font-semibold text-primary">成员检视</h2>
                  <Button size="xs" variant="ghost" onClick={closeInspection}>
                    返回会话
                  </Button>
                </div>
                <details open className="space-y-1.5 text-xs text-secondary">
                  <summary className="cursor-pointer py-0.5 font-medium text-primary">
                    运行与诊断数据
                  </summary>
                  <p className="leading-5 [overflow-wrap:anywhere]">
                    已登记安全成果 {artifactItems.length} 项 · 过滤未解析内部引用 {opaqueRefCount} 项
                  </p>
                  {rawRefsForDiagnostics.length > 0 && (
                    <details className="pt-1">
                      <summary className="cursor-pointer text-muted">
                        原始引用记录（仅诊断） · {rawRefsForDiagnostics.length}
                      </summary>
                      <pre className="mt-1.5 max-h-48 overflow-auto rounded-md bg-subtle p-2 font-mono-code text-[11px] leading-5 text-secondary">
                        {JSON.stringify(rawRefsForDiagnostics, null, 2)}
                      </pre>
                    </details>
                  )}
                </details>
                {evidence && (
                  <details className="space-y-1.5 text-xs text-secondary">
                    <summary className="cursor-pointer py-0.5 font-medium text-primary">
                      产出与说明
                    </summary>
                    <div className="pt-1 [overflow-wrap:anywhere]">{evidence}</div>
                  </details>
                )}
              </section>
            )}

            <div hidden={inspecting} className="min-w-0 space-y-3">
              <ConversationTurnV3
                variant="member"
                turn={turn}
                deniedFilePaths={deniedFilePaths}
                onOpenDetails={
                  onOpenDetails ? (trigger) => onOpenDetails(trigger, turn) : undefined
                }
                onOpenFile={onOpenFile}
                onFork={onFork ? () => onFork(turn) : undefined}
                onUndo={onUndo ? () => onUndo(turn) : undefined}
                onRetry={onRetry ? () => onRetry(turn) : undefined}
              />

              {artifactItems.length > 0 && (
                <TurnArtifactList
                  ariaLabel="本轮成果"
                  className="-mx-1 divide-y-0 border-y-0"
                  items={artifactItems}
                />
              )}

              {hasVisibleRefs && (
                <details
                  data-v3-safe-refs=""
                  className="min-w-0 space-y-1.5 text-xs text-secondary"
                >
                  <summary className="cursor-pointer py-0.5 text-secondary hover:text-primary">
                    附带引用 · {prLinks.length + safeRefs.length}
                  </summary>
                  <ul className="space-y-1 pl-3">
                    {prLinks.map((pr) => (
                      <li key={pr.key} className="flex min-w-0 items-center gap-1.5">
                        <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                        <a
                          href={pr.url}
                          target="_blank"
                          rel="noreferrer"
                          className="min-w-0 break-all text-sage hover:underline"
                        >
                          {pr.label}
                        </a>
                      </li>
                    ))}
                    {safeRefs.map((ref) => (
                      <li key={ref.key} className="flex min-w-0 items-center gap-1.5">
                        {ref.kind === "url" ? (
                          <ExternalLink className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                        ) : (
                          <FileText className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                        )}
                        {onOpenRef ? (
                          <button
                            type="button"
                            onClick={() => onOpenRef(ref)}
                            className="inline-flex min-w-0 cursor-pointer items-center gap-1 text-left font-mono-code text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
                          >
                            <span className="min-w-0 break-all">{ref.label}</span>
                            {ref.kind === "url" && (
                              <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          <span className="min-w-0 break-all font-mono-code text-primary">
                            {ref.label}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {followUpReceipt && (
                <output className="block border-t border-hairline pt-2 text-xs text-secondary [overflow-wrap:anywhere]">
                  {followUpReceipt}
                </output>
              )}

              {sendFailure && (
                <Banner tone="danger" role="alert">
                  <div className="min-w-0 text-xs [overflow-wrap:anywhere]">{sendFailure}</div>
                </Banner>
              )}

              {extraTurns && extraTurns.length > 0 && (
                <div className="min-w-0 space-y-8 pt-4">
                  {extraTurns.map((extra) => (
                    <ConversationTurnV3
                      key={extra.id}
                      variant="member"
                      turn={extra}
                      deniedFilePaths={extra.threadId === turn.threadId ? deniedFilePaths : undefined}
                      onOpenDetails={
                        onOpenDetails ? (trigger) => onOpenDetails(trigger, extra) : undefined
                      }
                      onOpenFile={onOpenFile}
                      onFork={onFork ? () => onFork(extra) : undefined}
                      onUndo={onUndo ? () => onUndo(extra) : undefined}
                      onRetry={onRetry ? () => onRetry(extra) : undefined}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0 bg-canvas px-4 pt-2 pb-3">
          <div className="mx-auto w-full min-w-0 max-w-[792px] space-y-2">
            {pendingDock}
            {queue}
            {!showComposer ? (
              <Button
                ref={followUpTriggerRef}
                type="button"
                variant="outline"
                size="sm"
                data-member-follow-up-trigger=""
                className="h-auto min-h-9 w-full justify-start rounded-xl border-hairline bg-surface px-3 py-2 text-left font-normal text-secondary hover:bg-hover hover:text-primary"
                onClick={() => {
                  setComposerOpen(true);
                  requestAnimationFrame(() =>
                    containerRef.current?.querySelector("textarea")?.focus(),
                  );
                }}
              >
                <PenLine className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 truncate">
                  {hasDraft ? `继续编辑 · ${memberName}` : `追问 ${memberName}…`}
                </span>
              </Button>
            ) : (
              <div className="space-y-1.5">
                {!forceComposerOpen && !pendingDock && !sendFailure && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      data-member-follow-up-collapse=""
                      onClick={() => {
                        setComposerOpen(false);
                        requestAnimationFrame(() =>
                          followUpTriggerRef.current?.focus({ preventScroll: true }),
                        );
                      }}
                    >
                      收起追问
                    </Button>
                  </div>
                )}
                {composer}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
