import { useEffect, useRef, useState, type ReactNode } from "react";
import { UnifiedComposer } from "@/features/thread/composer";
import type {
  ComposerFocusHandle,
  ComposerSubmission,
  TiptapComposerProps,
} from "@/features/thread/tiptap-composer";
import { executionTargetKey } from "@workloom/contracts";
import type {
  ModelSelection,
  Project,
  RuntimeMode,
  ServerProvider,
  AgentPreset,
  Crew,
  DelegationSummary,
  PendingRequest,
  UsageSummaryResponse,
} from "@workloom/contracts";
import { composerAction } from "@/features/thread/composer-action";
import { Menu } from "@base-ui/react/menu";
import { popoverSurfaceClass } from "../ui/popover-surface";
import { Ellipsis, ChartColumn, ChevronLeft, FileDiff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { UsagePanel, type UsageFilter } from "@/features/usage/usage-panel";
import { TargetPicker } from "./conversation-review-picker";

type Delivery = { runState: "running" | "queued" | undefined; steerCompatible: boolean };
type Member = {
  delivery: Delivery;
  task: DelegationSummary;
  reply: string;
  approval?: { id: string; question: string; command: string } | undefined;
  request: PendingRequest | undefined;
  file: string;
  diff: string;
};
type InputData = { providers: readonly ServerProvider[]; project: Project; selection: ModelSelection };
type Props = {
  input: InputData;
  members: Member[];
  followUpBehavior: "steer" | "queue";
  roles: readonly AgentPreset[];
  teams: readonly Crew[];
  providers: { instanceId: string; displayName: string }[];
  usage: (filter: UsageFilter) => UsageSummaryResponse;
  decide: (id: string, request: string, answer: string) => boolean;
  state: string;
  canReadRun: (id: string) => boolean;
  latest: (id: string) => PendingRequest | undefined;
};

function ConversationPane({
  title,
  children,
  mode = "send",
  delivery,
  followUpBehavior,
  input,
  owner,
  permission,
  prefer,
  remember,
  inspection,
  leave,
  actions,
  header,
  composer,
}: {
  title: string;
  children: ReactNode;
  mode?: "send" | "blocked" | "readonly" | "cancelled";
  delivery?: Delivery | undefined;
  followUpBehavior: Props["followUpBehavior"];
  input: InputData;
  owner: string;
  permission: RuntimeMode;
  prefer: (value: Props["followUpBehavior"]) => void;
  remember: (id: string, handle: ComposerFocusHandle) => void;
  inspection?: ReactNode;
  leave?: () => void;
  actions?: ReactNode;
  header?: ReactNode;
  composer?: (pick: (target: AgentPreset | Crew) => void) => ReactNode;
}) {
  const [target, pick] = useState<AgentPreset | Crew>();
  const [draft, write] = useState<{ text: string; doc?: TiptapComposerProps["chipDoc"] }>({ text: "" });
  const editorRef = useRef<ComposerFocusHandle | null>(null);
  const [selection, select] = useState(input.selection);
  const [modelOpen, setModelOpen] = useState(false);
  const [receipt, report] = useState("");
  const [messages, append] = useState<{ body: string; target?: string | undefined }[]>([]);
  const [queue, enqueue] = useState<string[]>([]);

  const readOnly = mode === "readonly" || mode === "cancelled";
  function submit({ prompt: text }: ComposerSubmission) {
    if (readOnly || mode === "blocked" || !text.trim()) return;
    const action = composerAction(
      {
        prompt: text,
        runState: delivery?.runState,
        preference: followUpBehavior,
        steerCompatible:
          !!delivery?.steerCompatible &&
          !target &&
          executionTargetKey(selection) === executionTargetKey(input.selection),
        blocked: false,
        editing: false,
        stopping: false,
        cooldown: false,
        pausedQueue: false,
        interrupted: false,
        settled: false,
      },
      false,
    );
    if (action.mode === "queue") {
      enqueue((previous) => [...previous, text]);
      report("");
    } else if (action.mode === "send" || action.mode === "steer") {
      append((previous) => [...previous, { body: text, target: target?.name }]);
      report(action.mode === "steer" ? "已插话" : "已发送");
    } else return;
    write({ text: "" });
    editorRef.current?.focus();
  }
  return (
    <section aria-label={title} className="flex h-full flex-col bg-surface">
      <header className="flex min-h-12 items-center gap-2 border-b border-hairline px-4">
        {header}
        <h2 className="truncate font-semibold" title={title}>
          {title}
        </h2>
        {actions}
      </header>
      <div hidden={!!inspection} className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-3xl space-y-5 p-4 leading-6 sm:p-6">
          {children}
          {messages.map((message, i) => (
            <p
              key={i}
              className="ml-auto w-fit max-w-full whitespace-pre-wrap rounded-xl bg-active px-4 py-2 [overflow-wrap:anywhere]"
            >
              {message.target && <span className="block text-xs text-secondary">{message.target}</span>}
              {message.body}
            </p>
          ))}
        </div>
      </div>
      {inspection}
      {queue.length > 0 && (
        <section
          aria-label="待发送队列"
          className="mx-auto max-h-32 w-full max-w-3xl overflow-auto border-t border-hairline px-5 py-2 text-sm"
        >
          <h3 className="text-xs text-secondary">待发送 · {queue.length}</h3>
          <ol>
            {queue.map((item, index) => (
              <li key={index} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {item}
              </li>
            ))}
          </ol>
        </section>
      )}
      {readOnly ? (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline p-4 text-xs text-secondary">
          <span className="min-w-0 break-words">
            {title} · {mode === "cancelled" ? "已取消，仅可查看历史" : "无追问权限，仅可查看历史"}
          </span>
          <Button variant="outline" onClick={leave}>
            返回主对话
          </Button>
        </footer>
      ) : (
        <div
          className="mx-auto w-full max-w-3xl px-3 pb-2 sm:px-5"
          onFocusCapture={(event) => {
            const handle = editorRef.current;
            if (handle?.contains(event.target)) remember(owner, handle);
          }}
        >
          <UnifiedComposer
            editor={{
              editorRef,
              inputId: "review-input-" + owner,
              placeholder: "发给" + title + "…",
              value: draft.text,
              initialText: draft.text,
              chipDoc: draft.doc,
              projectName: input.project.name,
              fileState: { status: "unbound" },
              onChange: (text, doc) => {
                report("");
                write({ text, doc });
              },
              onSubmit: submit,
            }}
            picker={{
              providers: input.providers,
              selection,
              open: modelOpen,
              setOpen: setModelOpen,
              onChange: select,
              disabled: mode === "blocked",
              loading: false,
              capabilities: { preference: followUpBehavior, changePreference: prefer, restore: (value) => value },
            }}
            primary={{
              mode: mode === "blocked" || !draft.text.trim() ? "blocked" : "send",
              blockedReason: "发送",
            }}
            inputFeedback={
              <>
                {composer?.(pick)}
                {receipt && (inspection || receipt === "已插话") && (
                  <output className="text-xs text-secondary">{receipt}</output>
                )}
                {mode === "blocked" && <span className="text-xs text-secondary">审批后可发送</span>}
              </>
            }
            context={{
              project: input.project,
              projects: [input.project],
              projectsRead: true,
              selectedProjectId: input.project.id,
              slots: [],
              slotsLoading: false,
              selectedSlotId: null,
              contextDisabled: true,
              sending: false,
              mode: permission,
              supported: [permission],
              allowed: [permission],
              onProject: () => {},
              onSlot: () => {},
              onMode: () => {},
            }}
          />
        </div>
      )}
    </section>
  );
}

export function ConversationReview(props: Props) {
  const { members } = props;
  const [state, setState] = useState(props.state);
  const [active, pin] = useState<Member>();
  const [expanded, toggle] = useState(false);
  const [detail, inspect] = useState<Member>();
  const [group, tab] = useState(0);
  const [revoked, revoke] = useState<string[]>([]);
  const [source, openSource] = useState(false);
  const [used, adopt] = useState<string[]>([]);
  const [answers, answerRequest] = useState<Record<string, string>>({});
  const [status, update] = useState<Record<string, string>>({});
  const [cancel, confirm] = useState<Member>();
  const [usage, show] = useState(false);
  const [filter, change] = useState<UsageFilter>({ scope: "global", instanceId: "", range: "7d" });
  const fallback = useRef<HTMLButtonElement>(null);
  const [fresh, refresh] = useState<Record<string, PendingRequest>>({});
  const origin = useRef<HTMLElement | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const ready = state !== "loading" && state !== "error";
  const [closed, close] = useState(false);
  const current = detail ?? active ?? (closed || !ready ? undefined : members[1]);
  const reviewOrigin = useRef<HTMLElement | null>(null);
  const reviewBack = useRef<HTMLButtonElement>(null);
  const drafts = useRef(new Map<string, ComposerFocusHandle>());
  const [followUpBehavior, prefer] = useState(props.followUpBehavior);
  const shared = {
    followUpBehavior,
    prefer,
    remember: (id: string, handle: ComposerFocusHandle) => {
      drafts.current.set(id, handle);
    },
  };
  const parent = useRef<HTMLDivElement>(null);
  function restore(target: HTMLElement | null) {
    requestAnimationFrame(() => {
      if (target?.offsetParent && !target.matches(":disabled")) target.focus({ preventScroll: true });
      else fallback.current?.focus();
    });
  }
  function returnReview() {
    if (source) {
      openSource(false);
      return;
    }
    inspect(undefined);
    if (!parent.current?.contains(document.activeElement)) restore(reviewOrigin.current);
  }
  function enter(member: Member, request = false) {
    origin.current = document.activeElement as HTMLElement;
    inspect(undefined);
    pin(member);
    requestAnimationFrame(() => {
      const draft = drafts.current.get(member.task.id);
      if (request) back.current?.closest("section")?.querySelector<HTMLElement>("[data-request]")?.focus();
      else if (!draft?.focus()) back.current?.focus({ preventScroll: true });
    });
  }
  function leave() {
    const narrow = parent.current?.offsetParent === null;
    inspect(undefined);
    close(true);
    pin(undefined);
    if (!parent.current?.contains(document.activeElement))
      requestAnimationFrame(() => {
        if (!narrow || !drafts.current.get("parent")?.focus()) restore(origin.current);
      });
  }
  function label({ task, delivery }: Member) {
    return (
      status[task.id] ??
      (
        {
          running: "运行中",
          blocked: answers[task.id] ? (delivery.runState ? "运行中" : "空闲") : "待审批",
          completed: "已完成",
          failed: "异常",
          cancelled: "已取消",
        } as Record<string, string>
      )[task.status] ??
      task.status
    );
  }
  function mark(m: Member, value: string) {
    if (value === "已允许" || value === "已拒绝") {
      answerRequest((previous) => ({ ...previous, [m.task.id]: value }));
      update((previous) => {
        const next = { ...previous };
        delete next[m.task.id];
        return next;
      });
    } else update((prev) => ({ ...prev, [m.task.id]: value }));
    if (value !== "已取消" && value !== "已中断")
      requestAnimationFrame(() => {
        const panel = back.current?.closest("section");
        const next = panel?.querySelector<HTMLElement>("[data-request]");
        (next ?? back.current)?.focus({ preventScroll: true });
      });
  }
  function review(m: Member, index = 0) {
    if (!props.canReadRun(m.task.id)) revoke((previous) => [...previous, m.task.id]);
    reviewOrigin.current = document.activeElement as HTMLElement;
    inspect(m);
    requestAnimationFrame(() => reviewBack.current?.focus());
    tab(index);
    openSource(false);
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector('[role="dialog"],[role="menu"]') &&
        current &&
        !e.isComposing
      ) {
        if (detail) returnReview();
        else if (active || back.current?.offsetParent) leave();
      }
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  });
  const inspection = detail && (
    <section aria-label="成员检视" className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
      <div className="flex flex-wrap gap-1">
        {["差异与文件", "运行与洞察", "底稿与成果"].map((name, i) => (
          <Button
            key={name}
            aria-pressed={group === i}
            variant={group === i ? "ink" : "ghost"}
            onClick={() => {
              tab(i);
              openSource(false);
            }}
          >
            {name}
          </Button>
        ))}
      </div>
      <p className="text-xs text-secondary">
        {detail.task.handle} · {detail.task.boundRunId}
      </p>
      {revoked.includes(detail.task.id) ? (
        <p role="alert">此轮读取权限已撤销。请返回成员对话，其他运行仍可查看。</p>
      ) : group === 0 ? (
        detail.diff ? (
          <>
            <p>src/export/filename.ts · 第 41 行 · {source ? "工作区" : "本轮"}</p>
            <textarea
              key={detail.task.boundRunId}
              hidden={source}
              aria-label="本轮差异"
              readOnly
              rows={5}
              className="w-full resize-none rounded-lg bg-canvas p-3 font-mono text-sm"
              value={detail.diff}
            />
            {source && (
              <pre className="whitespace-pre-wrap rounded-lg bg-canvas p-3 text-sm [overflow-wrap:anywhere]">
                {detail.file}
              </pre>
            )}
            <Button variant="outline" onClick={() => openSource(!source)}>
              {source ? "返回差异" : "查看源码"}
            </Button>
          </>
        ) : (
          <p>本轮没有文件变更。</p>
        )
      ) : group === 1 ? (
        <p>
          {detail.task.requestedTarget.model} · {Number(detail.task.elapsedMs) / 1000} 秒 · {label(detail)}
        </p>
      ) : (
        <>
          <p>{detail.reply}</p>
          {detail.task.resultReady && (
            <Button
              variant="outline"
              disabled={used.includes(detail.task.id)}
              onClick={() => adopt([...used, detail.task.id])}
            >
              {used.includes(detail.task.id) ? "已记录采用" : "记录采用"}
            </Button>
          )}
        </>
      )}
    </section>
  );
  return (
    <main className="paper-scale flex h-dvh flex-col bg-canvas text-sm text-primary">
      <header className="flex flex-wrap items-center gap-1 border-b border-hairline bg-surface px-2 py-2 text-xs">
        <span className="mr-auto hidden px-2 font-semibold sm:block">Orders / 订单导出</span>
        {ready &&
          ["运行中", "待审批", "异常"].map((name) => {
            const items = members.filter(
              (m) => label(m) === name || (name === "待审批" && label(m) === "请求已更换"),
            );
            return (
              <Button
                key={name}
                size="xs"
                className={name === "待审批" && items.length ? "text-amber" : ""}
                disabled={!items.length}
                onClick={() => {
                  if (items[0]) enter(items[0], name === "待审批");
                }}
              >
                {name} {items.length}
              </Button>
            );
          })}
        <Button size="xs" className="ml-auto" onClick={() => show(true)}>
          <ChartColumn />
          用量
        </Button>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-56 shrink-0 space-y-2 border-r border-hairline p-3 xl:block">
          <p className="px-2 py-3 text-xs text-secondary">项目线程</p>
          <Button
            className="w-full justify-start bg-active"
            aria-expanded={expanded}
            onClick={() => toggle(!expanded)}
          >
            {expanded ? "⌄" : "›"} 导出文件名修复
          </Button>
          {expanded &&
            ready &&
            members.map((m) => (
              <Button key={m.task.id} className="w-full justify-start pl-5" onClick={() => enter(m)}>
                <span className="truncate">{m.task.title}</span>
              </Button>
            ))}
        </aside>
        <div
          data-owner="parent"
          ref={parent}
          className={(active || detail ? "hidden lg:block " : "") + "min-w-0 flex-1"}
        >
          <ConversationPane
            {...shared}
            owner="parent"
            input={props.input}
            permission="approval-required"
            title="导出文件名修复"
            composer={(pick) => <TargetPicker onPick={pick} roles={props.roles} teams={props.teams} />}
          >
            <p className="ml-auto max-w-[90%] rounded-xl bg-active px-4 py-3">
              修复订单导出的文件名。超长店名不能丢扩展名，日期按门店时区计算。
            </p>
            <p>我把文件名和日期拆开处理，再用跨日样本检查两项改动。</p>
            {!ready ? (
              <output>
                {state === "loading" ? (
                  "正在读取成员…"
                ) : (
                  <>
                    成员列表读取失败。<Button onClick={() => setState("ready")}>重试</Button>
                  </>
                )}
              </output>
            ) : !members.length ? (
              <p>暂无成员</p>
            ) : (
              <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline">
                {members.map((m) => (
                  <div
                    key={m.task.id}
                    className={"flex items-center gap-1 p-2 " + (current === m ? "lg:bg-active" : "")}
                  >
                    <Button
                      ref={m === members[1] ? fallback : null}
                      className="h-auto min-w-0 flex-1 justify-start whitespace-normal py-2 text-left text-sm"
                      onClick={() => enter(m)}
                    >
                      {m.task.title}
                    </Button>
                    <span className={"text-xs " + (label(m) === "待审批" ? "text-amber" : "text-secondary")}>
                      {label(m)}
                    </span>
                    <Button
                      aria-label={"检视" + m.task.title}
                      onClick={() => review(m, m.diff ? 0 : 1)}
                      size="icon"
                    >
                      <FileDiff />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </ConversationPane>
        </div>
        {members.map((m) => {
          const req = fresh[m.task.id] ?? m.request;
          const phase = label(m);
          const approval = m.approval?.id === req?.id ? m.approval : undefined;
          const blocked = phase === "待审批" || phase === "请求已更换";
          const running = !!m.delivery.runState && phase !== "已中断" && phase !== "已取消";
          const mode =
            phase === "已取消" ? "cancelled" : !m.task.canFollowUp ? "readonly" : blocked ? "blocked" : "send";
          return (
            <div
              key={m.task.id}
              data-owner={m.task.id}
              className={
                current === m
                  ? (active || detail ? "" : "hidden lg:block ") +
                    "min-w-0 flex-1 border-l border-hairline lg:flex-[0.72]"
                  : "hidden"
              }
            >
              <ConversationPane
                title={m.task.title ?? m.task.handle}
                header={
                  <Button
                    ref={detail === m ? reviewBack : current === m ? back : null}
                    onClick={detail === m ? returnReview : leave}
                    size="icon"
                    aria-label={detail === m ? (source ? "返回本轮差异" : "返回对话") : "返回主对话"}
                  >
                    <ChevronLeft />
                  </Button>
                }
                actions={
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    <Button
                      aria-pressed={detail === m}
                      onClick={() => (detail === m ? returnReview() : review(m))}
                    >
                      检视
                    </Button>
                    {(running || phase === "已中断") && (
                      <Menu.Root>
                        <Menu.Trigger
                          render={<Button ref={current === m ? more : null} size="icon" aria-label="更多" />}
                        >
                          <Ellipsis />
                        </Menu.Trigger>
                        <Menu.Portal>
                          <Menu.Positioner side="bottom" align="end" sideOffset={5} className="z-30">
                            <Menu.Popup
                              aria-label="成员操作"
                              className={popoverSurfaceClass("min-w-36 p-1 text-sm")}
                            >
                              {running && m.task.boundRunId && (
                                <Menu.Item
                                  className="cursor-pointer rounded-md px-3 py-2 data-highlighted:bg-hover"
                                  onClick={() => mark(m, "已中断")}
                                >
                                  中断本轮
                                </Menu.Item>
                              )}
                              <Menu.Item
                                className="cursor-pointer rounded-md px-3 py-2 text-danger data-highlighted:bg-hover"
                                onClick={() => confirm(m)}
                              >
                                取消成员
                              </Menu.Item>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.Root>
                    )}
                  </div>
                }
                inspection={detail === m ? inspection : null}
                leave={leave}
                mode={mode}
                {...shared}
                owner={m.task.id}
                input={{ ...props.input, selection: m.task.actualTarget ?? m.task.requestedTarget }}
                permission={m.task.runtimeMode ?? "read-only"}
                delivery={running ? m.delivery : undefined}
              >
                {!blocked && (
                  <p>{phase === "已中断" || phase === "已取消" ? phase : (answers[m.task.id] ?? m.reply)}</p>
                )}
                {req?.kind === "approval" && phase === "待审批" && (
                  <div className="space-y-3 border-l-2 border-amber/70 pl-4">
                    {approval ? (
                      <>
                        <p>{approval.question}</p>
                        <code className="block whitespace-pre-wrap text-amber [overflow-wrap:anywhere]">
                          {approval.command}
                        </code>
                      </>
                    ) : (
                      <p className="[overflow-wrap:anywhere]">{req.prompt}</p>
                    )}
                    <div className="flex gap-2">
                      {req.allowedDecisions.map((answer) => (
                        <Button
                          data-request=""
                          key={answer}
                          variant={answer === "accept" ? "ink" : "ghost"}
                          onClick={() =>
                            mark(
                              m,
                              props.decide(m.task.id, req.id, answer)
                                ? answer === "accept"
                                  ? "已允许"
                                  : "已拒绝"
                                : "请求已更换",
                            )
                          }
                        >
                          {answer === "accept" ? "允许一次" : "拒绝"}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                {label(m) === "请求已更换" && (
                  <p role="alert">
                    未提交。
                    <Button
                      data-request=""
                      variant="outline"
                      onClick={() => {
                        const next = props.latest(m.task.id);
                        if (next) {
                          refresh({ ...fresh, [m.task.id]: next });
                          mark(m, "待审批");
                        }
                      }}
                    >
                      核对最新请求
                    </Button>
                  </p>
                )}
              </ConversationPane>
            </div>
          );
        })}
      </div>
      <Dialog
        finalFocus={() => more.current ?? reviewBack.current ?? back.current}
        open={!!cancel}
        title={"取消成员 · " + cancel?.task.title}
        onOpenChange={() => confirm(undefined)}
      >
        <p>停止此成员并保留历史，之后不能再追问。</p>
        <Button
          variant="danger"
          onClick={() => {
            if (cancel) mark(cancel, "已取消");
            confirm(undefined);
          }}
        >
          确认取消
        </Button>
      </Dialog>
      <UsagePanel
        open={usage}
        onOpenChange={show}
        providers={props.providers}
        hasThread
        filter={filter}
        onFilter={change}
        failed={state === "offline"}
        refreshing={false}
        refresh={() => setState("ready")}
        data={usage ? props.usage(filter) : undefined}
      />
    </main>
  );
}
