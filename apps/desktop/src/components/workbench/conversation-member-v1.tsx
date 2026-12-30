import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import {
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  FileCheck2,
  FileDiff,
  Files,
  FileText,
  GitBranch,
  GitMerge,
  PenLine,
  UsersRound,
  X,
} from "lucide-react";
import type { LivePlan } from "@workloom/contracts";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { MaterialPortal } from "@/components/ui/material-portal";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { CollapsibleUserBubble } from "@/features/thread/assistant-turn-footer";
import { CopyText } from "@/features/thread/code-block";
import {
  ProcessTrace,
  type FocusStepRequest,
  type FocusStepTarget,
  type ProcessTraceEntry,
} from "@/features/thread/latest-process";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { WorkingTime } from "@/features/thread/turn-run-details";
import { cn } from "@/lib/cn";

type TurnArtifactKind = "merge" | "diff" | "report" | "file" | "member_diff";

export type TurnArtifactItem = {
  id: string;
  kind: TurnArtifactKind;
  label: string;
  meta?: string;
  diffStats?: {
    additions: number;
    deletions: number;
  };
  onOpen: () => void;
};

export type TurnMenuItem = {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect: (trigger: HTMLButtonElement | null) => void;
};

type TurnProcessData = {
  label: string;
  entries: readonly ProcessTraceEntry[];
  plan?: LivePlan;
  onOpenDetails: (trigger?: HTMLButtonElement | null) => void;
  detailsLabel?: string;
  liveAttempt?: string;
  runStatus?: "succeeded" | "failed" | "stopped";
};

type TurnReadingData = {
  id: string;
  threadId: string;
  heading: string;
  markdown: string;
  warning?: string;
  time: string;
  process?: TurnProcessData;
  artifacts?: readonly TurnArtifactItem[];
  showTools?: boolean;
  onFork?: () => void;
  moreActions?: readonly TurnMenuItem[];
  copyText?: string;
};

export type MemberReadingV2 = {
  id: string;
  name: string;
  status: string;
  tone: "sage" | "amber" | "danger" | "neutral";
  hasDraft?: boolean;
  turn: TurnReadingData;
  details: ReactNode;
  composer: ReactNode;
};

type LiveProgressData = {
  phase: "running" | "finalizing";
  activity: string;
  plan: LivePlan;
  startedAt: string;
  entries?: readonly ProcessTraceEntry[];
  onOpenDetails?: () => void;
};

type Props = {
  project: string;
  projectMark?: string;
  title: string;
  question: string;
  questionId?: string;
  mainTurn: TurnReadingData;
  mainDetails?: ReactNode;
  liveProgress?: LiveProgressData | undefined;
  members: readonly MemberReadingV2[];
  history?: ReactNode;
  historyCount?: number;
  mainDock: ReactNode;
  initialMemberId?: string;
  onMemberChange?: (memberId: string | undefined) => void;
  activeMemberId?: string | undefined;
  memberFocusRequest?: number | undefined;
  backgroundInert?: boolean | undefined;
};

function ArtifactIcon({ kind }: { kind: TurnArtifactKind }) {
  const className = "size-4 shrink-0 text-sage";
  switch (kind) {
    case "merge":
      return <GitMerge className={className} aria-hidden="true" />;
    case "diff":
      return <Files className={className} aria-hidden="true" />;
    case "report":
      return <FileCheck2 className={className} aria-hidden="true" />;
    case "member_diff":
      return <FileDiff className={className} aria-hidden="true" />;
    default:
      return <FileText className={className} aria-hidden="true" />;
  }
}

function TurnProcessSummary({
  process,
  compactMode = true,
}: {
  process: TurnProcessData;
  compactMode?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [focusStepRequest, setFocusStepRequest] = useState<FocusStepRequest | null>(null);
  const seqRef = useRef(0);

  function handleFocusStep(stepNumber: number, target?: FocusStepTarget) {
    seqRef.current += 1;
    setExpanded(true);
    setFocusStepRequest({
      stepNumber,
      seq: seqRef.current,
      ...(target?.toolCallId ? { toolCallId: target.toolCallId } : {}),
      ...(target?.attemptId ? { attemptId: target.attemptId } : {}),
    });
  }

  return (
    <div className="mb-3">
      <ProcessTrace
        compact={compactMode}
        liveAttempt={process.liveAttempt}
        entries={process.entries}
        durationLabel={process.label}
        runStatus={process.runStatus ?? "succeeded"}
        approvalPending={false}
        latestActionText=""
        expanded={expanded}
        onExpandedChange={setExpanded}
        focusStepRequest={focusStepRequest}
        onFocusStep={handleFocusStep}
        extraFooter={
          <div className="space-y-1.5 pt-1">
            {process.plan && process.plan.length > 0 && (
              <ol className="space-y-1 text-xs text-secondary">
                {process.plan.map((item, index) => (
                  <li key={`${index}:${item.step}`} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "shrink-0",
                        item.status === "completed"
                          ? "text-sage"
                          : item.status === "inProgress"
                            ? "text-blue"
                            : "text-muted",
                      )}
                    >
                      {item.status === "completed" ? "✓" : item.status === "inProgress" ? "◉" : "○"}
                    </span>
                    <span className="min-w-0 break-words text-primary">{item.step}</span>
                  </li>
                ))}
              </ol>
            )}
            <div className="pt-0.5">
              <Button
                size="xs"
                variant="ghost"
                className="h-7 px-1.5 text-xs text-secondary hover:text-primary"
                onClick={(event) => process.onOpenDetails(event.currentTarget)}
              >
                <Activity className="size-3.5" aria-hidden="true" />
                {process.detailsLabel ?? "运行详情"}
              </Button>
            </div>
          </div>
        }
      />
    </div>
  );
}

/**
 * Candidate-local popover menu that hands focus cleanly to modal dialogs via Popover's own
 * lifecycle (`finalFocus` returns `false` and the follow-up runs in `onOpenChangeComplete`),
 * preventing `Popover.Popup` from pulling focus back behind an open Dialog.
 */
function TurnMoreMenu({ items }: { items: readonly TurnMenuItem[] }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingAfterCloseRef = useRef<((trigger: HTMLButtonElement | null) => void) | null>(null);

  useLayoutEffect(() => {
    if (!menuOpen) return;
    const closeOnScroll = (event: Event) => {
      if (event.target instanceof Node && event.target.contains(triggerRef.current)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("scroll", closeOnScroll, true);
    return () => document.removeEventListener("scroll", closeOnScroll, true);
  }, [menuOpen]);

  return (
    <>
      <Button
        native
        ref={triggerRef}
        size="iconSm"
        variant="ghost"
        aria-label="更多消息操作"
        title="更多消息操作"
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        className="text-muted aria-expanded:bg-hover"
        onClick={() => {
          setMounted(true);
          setMenuOpen((open) => !open);
        }}
      >
        <Ellipsis className="size-3.5" aria-hidden="true" />
      </Button>
      {mounted && (
        <Popover.Root
          open={menuOpen}
          onOpenChange={(next) => {
            setMenuOpen(next);
            if (!next && !pendingAfterCloseRef.current) {
              pendingAfterCloseRef.current = null;
            }
          }}
          onOpenChangeComplete={(next) => {
            if (next) return;
            const afterClose = pendingAfterCloseRef.current;
            pendingAfterCloseRef.current = null;
            afterClose?.(triggerRef.current);
          }}
        >
          <MaterialPortal as={Popover.Portal}>
            <Popover.Positioner
              anchor={triggerRef}
              side="bottom"
              align="start"
              sideOffset={6}
              className="z-50"
            >
              <Popover.Popup
                finalFocus={() => (pendingAfterCloseRef.current ? false : triggerRef.current)}
                className={popoverSurfaceClass(
                  "w-52 max-w-[calc(100vw-24px)] max-h-[var(--available-height)] overflow-y-auto p-1.5 text-xs",
                )}
              >
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-primary transition-colors hover:bg-hover"
                    onClick={() => {
                      pendingAfterCloseRef.current = item.onSelect;
                      setMenuOpen(false);
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </Popover.Popup>
            </Popover.Positioner>
          </MaterialPortal>
        </Popover.Root>
      )}
    </>
  );
}

/**
 * Shared single-turn reading structure for both the main thread and every member panel.
 * Completed process traces collapse above the answer, pure Q&A omits empty shells,
 * and verifiable artifacts plus message tools sit cleanly below the answer body.
 */
function TurnReading({
  turn,
  variant = "main",
}: {
  turn: TurnReadingData;
  variant?: "main" | "member";
}) {
  const isMember = variant === "member";
  const hasArtifacts = !!turn.artifacts?.length;
  const plainCopy = turn.copyText ?? `${turn.heading}\n\n${turn.markdown}`;

  return (
    <div className="min-w-0" data-turn-reading={turn.id} data-turn-variant={variant}>
      {turn.process && <TurnProcessSummary process={turn.process} />}

      <div className={cn("min-w-0 [overflow-wrap:anywhere]", isMember ? "space-y-2" : "space-y-3")}>
        <h2
          className={cn(
            "font-semibold tracking-tight text-primary",
            isMember ? "text-[16px] leading-6" : "text-[19px] leading-7",
          )}
        >
          {turn.heading}
        </h2>
        <div
          className={cn(
            "reply-prose text-primary [--reply-measure:100%]",
            isMember && "[&]:text-[14px] [&]:leading-[1.7]",
          )}
        >
          <MessageMarkdown text={turn.markdown} threadId={turn.threadId} files={[]} />
        </div>
        {turn.warning && (
          <p className="border-l-2 border-amber pl-3 text-xs leading-5 text-amber">
            {turn.warning}
          </p>
        )}
      </div>

      {hasArtifacts && (
        <div
          aria-label="本轮成果"
          className="mt-5 mb-2 divide-y divide-hairline border-y border-hairline"
        >
          {turn.artifacts!.map((artifact) => (
            <button
              key={artifact.id}
              type="button"
              onClick={artifact.onOpen}
              className="flex min-h-[38px] w-full cursor-pointer items-center gap-2 rounded-sm px-1 text-left text-sm text-primary transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue"
            >
              <ArtifactIcon kind={artifact.kind} />
              <span className="min-w-0 flex-1 truncate">{artifact.label}</span>
              {artifact.meta && (
                <span className="shrink-0 text-xs text-muted">{artifact.meta}</span>
              )}
              {artifact.diffStats && (
                <span className="shrink-0 font-mono text-xs tabular-nums">
                  <span className="text-sage">+{artifact.diffStats.additions}</span>
                  {"　"}
                  <span className="text-danger">−{artifact.diffStats.deletions}</span>
                </span>
              )}
              <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {turn.showTools !== false && (
        <footer className="mt-2 -ml-1 flex items-center gap-0.5 text-xs text-muted">
          <CopyText text={plainCopy} label="复制回答" />
          {turn.onFork && (
            <Button
              native
              size="iconSm"
              variant="ghost"
              title="从此处分支"
              aria-label="从此处分支"
              className="text-muted hover:text-primary"
              onClick={turn.onFork}
            >
              <GitBranch className="size-3.5" aria-hidden="true" />
            </Button>
          )}
          <TurnMoreMenu
            items={[
              ...(turn.moreActions ?? []),
              ...(turn.process
                ? [
                    {
                      id: "run-details",
                      label: turn.process.detailsLabel ?? "运行详情",
                      icon: <Activity className="size-3.5 text-secondary" aria-hidden="true" />,
                      onSelect: (trigger: HTMLButtonElement | null) =>
                        turn.process?.onOpenDetails(trigger),
                    },
                  ]
                : []),
            ]}
          />
          <time className="ml-auto shrink-0 tabular-nums text-muted">{turn.time}</time>
        </footer>
      )}
    </div>
  );
}

function LivePlanProgress({ progress }: { progress: LiveProgressData }) {
  const [expanded, setExpanded] = useState(false);
  const current = progress.plan.find((item) => item.status === "inProgress");
  const done = progress.plan.filter((item) => item.status === "completed").length;
  const label = progress.phase === "running" && current ? `正在${current.step}` : progress.activity;

  return (
    <div className="mt-3" data-live-progress="">
      <ProcessTrace
        compact
        entries={progress.entries ?? []}
        latestActionText=""
        expanded={expanded}
        onExpandedChange={setExpanded}
        focusStepRequest={null}
        onFocusStep={() => undefined}
        approvalPending={false}
        runStatus={progress.phase}
        durationLabel={
          <>
            <span className="min-w-0 truncate text-primary" title={label}>
              {label}
            </span>
            <span className="ml-auto shrink-0 text-xs text-muted tabular-nums">
              <span className="text-blue">
                {done}/{progress.plan.length}
              </span>
              {" · "}
              <WorkingTime compact start={progress.startedAt} />
            </span>
          </>
        }
        extraFooter={
          <div className="space-y-1.5">
            <ol className="max-h-[20dvh] space-y-1 overflow-y-auto text-xs text-secondary">
              {progress.plan.map((item, index) => (
                <li key={`${index}:${item.step}`} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "shrink-0",
                      item.status === "completed"
                        ? "text-sage"
                        : item.status === "inProgress"
                          ? "text-blue"
                          : "text-muted",
                    )}
                  >
                    {item.status === "completed" ? "✓" : item.status === "inProgress" ? "◉" : "○"}
                  </span>
                  <span className="min-w-0 break-words text-primary">{item.step}</span>
                </li>
              ))}
            </ol>
            {progress.onOpenDetails && (
              <Button
                size="xs"
                variant="ghost"
                className="h-7 px-1.5 text-xs text-secondary hover:text-primary"
                onClick={progress.onOpenDetails}
              >
                <Activity className="size-3.5" aria-hidden="true" />
                运行详情
              </Button>
            )}
          </div>
        }
      />
    </div>
  );
}

const statusToneClasses: Record<MemberReadingV2["tone"], string> = {
  sage: "text-sage",
  amber: "text-amber",
  danger: "text-danger",
  neutral: "text-secondary",
};

function MemberPanel({
  member,
  close,
  onOpenDetails,
}: {
  member: MemberReadingV2;
  close: () => void;
  onOpenDetails: (trigger?: HTMLButtonElement | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <div className="flex min-h-[46px] shrink-0 items-center gap-2 border-b border-hairline px-4">
        <Button
          size="iconSm"
          variant="ghost"
          className="@[911px]:hidden"
          aria-label="返回主会话"
          onClick={close}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Button>
        <strong className="min-w-0 flex-1 truncate text-sm font-semibold" title={member.name}>
          {member.name}
        </strong>
        <span className={cn("shrink-0 text-xs font-medium", statusToneClasses[member.tone])}>
          {member.status}
        </span>
        <Button
          size="iconSm"
          variant="ghost"
          className="hidden @[911px]:inline-flex"
          aria-label="关闭成员栏"
          onClick={close}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <article className="min-h-0 flex-1 overflow-y-auto px-5 py-4 [overflow-wrap:anywhere]">
        <TurnReading
          variant="member"
          turn={{
            ...member.turn,
            ...(member.turn.process
              ? {
                  process: {
                    ...member.turn.process,
                    onOpenDetails,
                  },
                }
              : {}),
          }}
        />
      </article>

      <div className="shrink-0 px-5 pt-2 pb-4">
        <Button
          ref={triggerRef}
          data-member-followup-trigger=""
          variant="outline"
          className={cn(
            "h-auto min-h-10 w-full justify-between rounded-xl border-hairline bg-surface px-3.5 py-2.5 text-left text-sm font-normal text-secondary hover:bg-hover hover:text-primary",
            editing && "hidden",
          )}
          onClick={() => {
            setEditing(true);
            requestAnimationFrame(() => editorRef.current?.querySelector("textarea")?.focus());
          }}
        >
          <span className="flex min-w-0 items-center gap-2">
            <PenLine className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
            <span className="truncate">
              {member.hasDraft ? `继续编辑 · ${member.name}` : `追问 ${member.name}…`}
            </span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 -rotate-90 text-muted" aria-hidden="true" />
        </Button>
        <div hidden={!editing} ref={editorRef} className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Button
              size="xs"
              variant="ghost"
              className="text-secondary hover:text-primary"
              onClick={() => {
                setEditing(false);
                requestAnimationFrame(() => triggerRef.current?.focus());
              }}
            >
              <ChevronDown className="size-3.5" aria-hidden="true" />
              收起追问
            </Button>
          </div>
          {member.composer}
        </div>
      </div>
    </>
  );
}

/**
 * Conversation & Member Stream V2 (rewireable candidate shell).
 * Shares a single `TurnReading` layout across main thread and member reading panels,
 * keeps history collapsed inside header menu, and isolates member drafts across switches.
 */
export function ConversationMemberV1(props: Props) {
  const [internalSelected, setInternalSelected] = useState<string | undefined>(props.initialMemberId);
  const [internalFocusSeq, setInternalFocusSeq] = useState(0);
  const [listing, setListing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mainDetailsOpen, setMainDetailsOpen] = useState(false);
  const [memberDetailsOpen, setMemberDetailsOpen] = useState(false);

  const pickerRef = useRef<HTMLButtonElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const suppressListingFinalFocusRef = useRef(false);
  const mainDetailsReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  const memberDetailsReturnFocusRef = useRef<HTMLButtonElement | null>(null);
  const focusRafRef = useRef<{ outer: number; inner: number }>({ outer: 0, inner: 0 });

  const isControlled = props.activeMemberId !== undefined || props.onMemberChange !== undefined;
  const selectedId = isControlled ? props.activeMemberId : internalSelected;
  const member = props.members.find((item) => item.id === selectedId);
  const focusRequestKey = `${internalFocusSeq}:${props.memberFocusRequest ?? 0}`;
  const prevSelectionRef = useRef<{ id: string | undefined; focusKey: string }>({
    id: selectedId,
    focusKey: focusRequestKey,
  });

  function isVisibleElement(el: HTMLElement | null): el is HTMLElement {
    if (!el || el.closest("[hidden]")) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function focusMemberEntry() {
    const side = sideRef.current;
    if (!side) return;
    const candidates: Array<HTMLElement | null> = [
      side.querySelector<HTMLButtonElement>("[data-member-followup-trigger]"),
      side.querySelector<HTMLTextAreaElement>("textarea"),
      side.querySelector<HTMLButtonElement>('button[aria-label="返回主会话"]'),
      side.querySelector<HTMLButtonElement>('button[aria-label="关闭成员栏"]'),
      side,
    ];
    const target = candidates.find(isVisibleElement);
    target?.focus();
  }

  useEffect(() => {
    const prev = prevSelectionRef.current;
    if (prev.id === selectedId && prev.focusKey === focusRequestKey) return;
    prevSelectionRef.current = { id: selectedId, focusKey: focusRequestKey };

    const rafs = focusRafRef.current;
    cancelAnimationFrame(rafs.outer);
    cancelAnimationFrame(rafs.inner);
    if (selectedId) {
      rafs.outer = requestAnimationFrame(() => {
        rafs.inner = requestAnimationFrame(() => focusMemberEntry());
      });
    } else if (prev.id) {
      rafs.outer = requestAnimationFrame(() => pickerRef.current?.focus());
    }
    return () => {
      cancelAnimationFrame(rafs.outer);
      cancelAnimationFrame(rafs.inner);
    };
  }, [selectedId, focusRequestKey]);

  function selectMember(id: string | undefined, fromListing = false) {
    if (fromListing && id) {
      suppressListingFinalFocusRef.current = true;
    }
    setMemberDetailsOpen(false);
    setListing(false);
    if (isControlled) {
      props.onMemberChange?.(id);
    } else {
      setInternalSelected(id);
    }
    if (id) {
      setInternalFocusSeq((prev) => prev + 1);
    }
  }

  const hasActiveModal =
    listing ||
    moreOpen ||
    mainDetailsOpen ||
    (Boolean(member) && memberDetailsOpen) ||
    Boolean(props.backgroundInert);

  const mainTurn: TurnReadingData = props.mainTurn.process
    ? {
        ...props.mainTurn,
        process: {
          ...props.mainTurn.process,
          onOpenDetails: props.mainDetails
            ? (trigger?: HTMLButtonElement | null) => {
                mainDetailsReturnFocusRef.current = trigger ?? null;
                setMainDetailsOpen(true);
              }
            : props.mainTurn.process.onOpenDetails,
        },
      }
    : props.mainTurn;

  return (
    <div className="@container flex h-full min-h-0 flex-col bg-surface text-sm text-primary">
      <div inert={hasActiveModal} className="flex min-h-0 flex-1 flex-col">
        <header className="flex min-h-[46px] shrink-0 items-center gap-2.5 border-b border-hairline px-3.5 @[540px]:px-4">
        <span
          aria-hidden="true"
          className="hidden shrink-0 rounded-sm bg-subtle px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber @[540px]:inline-block"
        >
          {props.projectMark ?? props.project.slice(0, 2).toUpperCase()}
        </span>
        <span className="hidden shrink-0 text-[13px] text-secondary @[540px]:inline">
          {props.project}　/
        </span>
        <strong className="min-w-0 flex-1 truncate text-[14px] font-semibold text-primary">
          {props.title}
        </strong>
        <Button
          ref={pickerRef}
          size="sm"
          variant="ghost"
          className="shrink-0 gap-1.5 text-[13px] text-primary"
          onClick={() => setListing(true)}
        >
          <UsersRound className="size-4 text-secondary" aria-hidden="true" />
          <span>成员 · {props.members.length}</span>
          <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
        </Button>
        <Button
          size="iconSm"
          variant="ghost"
          aria-label="主会话更多操作"
          onClick={() => setMoreOpen(true)}
        >
          <Ellipsis className="size-4" aria-hidden="true" />
        </Button>
      </header>

      <main className="flex min-h-0 flex-1">
        <section
          aria-label="主会话"
          className={cn(
            "min-w-0 flex-1 flex-col bg-surface",
            member ? "hidden @[911px]:flex" : "flex",
          )}
        >
          <article className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-[820px] px-4 py-5 @[540px]:px-6 @[911px]:px-10 @[911px]:py-6">
              <div className="mb-6">
                <CollapsibleUserBubble
                  {...(props.questionId ? { entryId: props.questionId } : {})}
                  source={props.question}
                >
                  <p className="whitespace-pre-wrap text-[14px] leading-6 text-primary">
                    {props.question}
                  </p>
                </CollapsibleUserBubble>
              </div>
              <TurnReading turn={mainTurn} variant="main" />
              {props.liveProgress && <LivePlanProgress progress={props.liveProgress} />}
            </div>
          </article>

          <div className="mx-auto w-full max-w-[820px] shrink-0 px-4 pt-2 pb-4 @[540px]:px-6 @[911px]:px-10">
            {props.mainDock}
          </div>
        </section>

        {member && (
          <aside
            ref={sideRef}
            tabIndex={-1}
            aria-label="成员会话"
            className="flex min-w-0 flex-1 flex-col border-l border-hairline bg-canvas focus:outline-none @[911px]:w-[clamp(350px,34%,450px)] @[911px]:flex-none"
          >
            <MemberPanel
              key={member.id}
              member={member}
              close={() => selectMember(undefined)}
              onOpenDetails={(trigger) => {
                memberDetailsReturnFocusRef.current = trigger ?? null;
                setMemberDetailsOpen(true);
              }}
            />
          </aside>
        )}
      </main>
      </div>

      <Dialog
        open={listing}
        title="成员"
        finalFocus={() => {
          if (suppressListingFinalFocusRef.current) {
            suppressListingFinalFocusRef.current = false;
            return false;
          }
          return pickerRef.current;
        }}
        onOpenChange={setListing}
      >
        <div className="space-y-1">
          {props.members.map((item) => (
            <Button
              key={item.id}
              variant={selectedId === item.id ? "secondary" : "ghost"}
              className="h-auto min-h-10 w-full justify-between px-3 py-2 text-left"
              onClick={() => selectMember(item.id, true)}
            >
              <span className="min-w-0 flex-1 truncate font-medium text-primary">{item.name}</span>
              <span className={cn("ml-2 shrink-0 text-xs", statusToneClasses[item.tone])}>
                {item.status}
              </span>
            </Button>
          ))}
        </div>
      </Dialog>

      <Dialog open={moreOpen} title="会话历史与操作" onOpenChange={setMoreOpen}>
        <div className="space-y-3 text-sm text-secondary">
          <p className="text-xs leading-5 text-muted">
            审批与问答历史按会话查询，已处理记录不占用主输入区。
          </p>
          {props.history ? (
            props.history
          ) : (
            <p className="text-xs text-muted">当前会话暂无已处理的审批或问答记录。</p>
          )}
          {props.historyCount !== undefined && props.historyCount > 0 && (
            <p className="text-xs text-muted">共 {props.historyCount} 条已归档记录（示例数据）。</p>
          )}
        </div>
      </Dialog>

      {props.mainDetails && (
        <Dialog
          open={mainDetailsOpen}
          title="运行详情"
          finalFocus={() => mainDetailsReturnFocusRef.current ?? true}
          onOpenChange={setMainDetailsOpen}
        >
          {props.mainDetails}
        </Dialog>
      )}

      {member && (
        <Dialog
          open={memberDetailsOpen}
          title={`${member.name} · 运行详情`}
          finalFocus={() => memberDetailsReturnFocusRef.current ?? true}
          onOpenChange={setMemberDetailsOpen}
        >
          {member.details}
        </Dialog>
      )}
    </div>
  );
}
