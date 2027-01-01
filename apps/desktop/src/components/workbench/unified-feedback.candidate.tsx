import { PendingOutcome } from "@/features/thread/pending-outcome";
import { WorkbenchTopBar } from "./workbench-top-bar";
import { WorkspaceMaterial } from "@/components/ui/material-portal";
import { Dialog } from "@/components/ui/dialog";
import { Toast } from "@/components/ui/toast";
import { useCopiedValue } from "@/lib/use-copied-value";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUp, Copy, GitBranch } from "lucide-react";
import type { ResumeResult, ThreadSnapshotWithHistory } from "@workloom/contracts";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { MessageDialog } from "@/components/ui/action-dialogs";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConversationPane } from "@/features/thread/conversation/ConversationPane";
import { TiptapComposer } from "@/features/thread/tiptap-composer";
import { renderMessage } from "@/features/thread/message-markdown";
import { FrozenTarget } from "@/features/thread/project-input";

export type Scenario = "login" | "catalog" | "directory" | "worktree" | "unknown" | "read" | "empty" |
  "input" | "gap" | "conflict" | "revoked" | "resume" | "accepted" | "legacy" | "changed" |
  "clipboardDenied" | "clipboardAvailable";
type ReadReceipt = () => Promise<ResumeResult | null>;
interface Source {
  snapshot: ThreadSnapshotWithHistory;
  legacy: boolean;
  sourceRunId: string;
  main: { name: string; workspaceRoot: string };
  slot: { git: { branch: string }; checkoutPath: string };
  check: ReadReceipt;
  continueOriginal: ReadReceipt | undefined;
}

function useCopy() {
  const { i18n } = useTranslation();
  return (zh: string, en: string) => i18n.language.startsWith("en") ? en : zh;
}

function DiagnosticActions({ denied, text }: { denied: boolean; text: string }) {
  const t = useCopy();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  const { copied, copy } = useCopiedValue(text);
  const write = (value: string) => denied ? Promise.reject(new Error()) : navigator.clipboard.writeText(value);
  return <div className="relative flex flex-wrap gap-2">
    <Button ref={trigger} variant="outline" onClick={() => show(true)}><GitBranch />{t("创建分支", "Create branch")} · fix/refund</Button>
    <Button onClick={() => void copy(text, () => write(text))}><Copy />{copied ? t("已复制", "Copied") : t("复制回复", "Copy reply")}</Button>
    <MessageDialog open={open} finalFocus={() => trigger.current} onClose={() => show(false)} closeLabel={t("关闭", "Close")}
      title={t("无法创建分支", "Couldn’t create branch")}
      description={t("仓库拒绝创建 fix/refund，请联系维护者检查写入权限。", "The repository rejected fix/refund. Ask a maintainer to check write access.")}
      details={"Git · branch.create\nrejected · fix/refund"} writeDiagnostic={write} />
    <Toast />
  </div>;
}

export function FeedbackWorkspace({ scene, source }: { scene: Scenario; source: Source }) {
  const t = useCopy();
  const { snapshot, main, slot } = source;
  const resolve = (read: ReadReceipt) => async () => {
    const result = await read();
    return result?.kind === "original_run" && result.sourceRunId === source.sourceRunId;
  };
  const first = ["directory", "worktree", "unknown"].includes(scene);
  const recovery = ["resume", "accepted", "legacy"].includes(scene);
  const dispatch = snapshot.attempts?.[0]?.dispatch;
  const login = dispatch?.kind === "notSent" && dispatch.error.code === "Runtime:ModelUnavailable" && dispatch.error.params?.reason === "unauthenticated";
  const [sidebar, sidebarOpen] = useState(false);
  const [surface, surfaceOpen] = useState(false);
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const [heading, setHeading] = useState<HTMLElement | null>(null);
  const [away, switchAway] = useState(false);
  const history = snapshot.history?.[0];
  const available = history?.status === "available" ? history.value : null;
  const diagnostic = scene === "clipboardDenied" || scene === "clipboardAvailable";
  const prompt = t("请核对部分退款的入账规则，先不要修改代码。", "Check how partial refunds are posted. Don’t change the code yet.");
  const reply = t("退款按实付金额入账。建议在结算前校验累计退款，避免超过原订单实付金额。", "Refunds use the amount paid. Check cumulative refunds before settlement so they never exceed the original payment.");
  const [draft, edit] = useState(first || login ? prompt : t("再核对一下跨日结算。", "Check overnight settlement too."));
  const [fixed, restore] = useState(false);
  const [folded, fold] = useState(false);
  const [file, setFile] = useState(login);
  const [changed, acknowledge] = useState(false);
  const [dialog, open] = useState(false);
  const [checking, wait] = useState(false);
  const [sent, send] = useState("");
  const [returned, leave] = useState(false);
  const [revoked, revoke] = useState(scene === "revoked");
  const [model, choose] = useState("GPT-5.4");
  const action = useRef<HTMLButtonElement>(null);
  const unavailable = history?.status === "unavailable" && !fixed;
  const gap = !!available?.gaps?.length && !fixed;
  const blocked = checking || (first && !fixed) || (login && !fixed) || file || recovery || unavailable || scene === "changed";
  const canSend = !blocked && !!draft.trim() && !sent;
  function submit() {
    if (!canSend) return;
    send(draft);
    edit("");
  }
  async function retry() {
    wait(true);
    await new Promise(resolve => setTimeout(resolve, 550));
    wait(false);
    restore(true);
  }
  const folder = scene === "directory" ? (fixed ? "/workspace/66Cafe" : main.workspaceRoot) : slot.checkoutPath;
  const title = t("核对部分退款的入账规则", "Review partial refund postings");
  const collapse = <Button aria-expanded={!folded} onClick={() => fold(!folded)}>{folded ? t("展开", "Expand") : t("收起", "Collapse")}</Button>;
  const recheck = <Button variant="outline" disabled={checking} onClick={() => void retry()}>{checking ? t("正在检测…", "Checking…") : gap ? t("重新读取", "Reload history") : t("重新检测", "Check again")}</Button>;
  const status = !fixed && (login || gap || scene === "catalog") && <Banner tone="amber">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span>{login ? t("Codex 需要登录", "Sign in to Codex") : gap ? t("本地缺少一条回复记录", "One local reply is missing") :
        t("暂时无法读取技能列表", "Skills list unavailable")}</span>
      <div className="flex flex-wrap gap-1">{!folded && recheck}{collapse}</div>
    </div>
    {!folded && !login && <p>{gap ? t("已保存的输入仍可查看，无法据此判断模型上下文。", "Saved inputs are visible. Model context is unknown.") :
      t("纯文字仍可发送。", "Text-only messages can still be sent.")}</p>}
  </Banner>;
  const readback = <div className="space-y-4">
    {scene !== "empty" && renderMessage({ messageId: "input-1", instance: "codex", role: "user", text: prompt })}
    {login && <details className="text-sm text-secondary"><summary className="cursor-pointer text-primary">{t("本轮未发出：Codex 登录已失效", "Turn not sent: your Codex sign-in expired")}</summary>
      <p className="mt-2">{t("请求已受理，未派发给 Codex。", "Request accepted but not dispatched to Codex.")}</p></details>}
    {unavailable && <Banner tone="neutral"><p>{t("无法读取本轮历史，已保存的输入仍可查看。", "History couldn’t load. Your saved input is still available.")}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="outline" disabled={checking} onClick={() => void retry()}>{checking ? t("读取中…", "Loading…") : t("重新读取", "Reload history")}</Button>
        <Button onClick={() => revoke(true)}>{t("模拟撤权", "Simulate access loss")}</Button>
      </div></Banner>}
    {!!available?.conflicts?.length && <details className="text-sm"><summary className="cursor-pointer">{t("导入版本与本地记录不一致", "Imported and local versions differ")}</summary>
      <p className="pt-2 text-secondary">{t("保留本地版本，未覆盖原回复。", "The local reply was kept.")}</p></details>}
    {(diagnostic || (fixed && (scene === "read" || scene === "gap")) || scene === "conflict") &&
      renderMessage({ messageId: "reply-1", instance: "codex", role: "assistant", text: reply })}
    {diagnostic && <DiagnosticActions denied={scene === "clipboardDenied"} text={reply} />}
    {(recovery || scene === "changed") && <p className="text-sm text-secondary">{t("原轮已中断 · 队列暂停，1 条待发送", "Turn interrupted · Queue paused with 1 pending message")}</p>}
    {scene === "changed" && <Button ref={action} variant="outline" onClick={() => open(true)}>{changed ? t("查看队列变更", "View queue change") : t("续跑原轮", "Resume original turn")}</Button>}
  </div>;

  if (revoked) return <main className="grid h-dvh place-content-center gap-3 bg-canvas p-5 text-sm text-primary">
    {returned ? <><h1>{main.name}</h1><Button onClick={() => leave(false)}>{t("查看会话权限", "Check conversation access")}</Button></> :
      <><p>{t("已无权查看此会话。", "You no longer have access to this conversation.")}</p>
        <Button variant="outline" onClick={() => leave(true)}>{t("返回项目", "Back to project")}</Button></>}
  </main>;
  return <TooltipProvider><WorkspaceMaterial value><main data-workspace-material="" className="workspace-reading flex h-dvh min-w-0 flex-col bg-canvas text-primary">
    <WorkbenchTopBar threadKey="feedback-review" projectId="cafe" projectName={main.name}
      title={away ? t("对账清单", "Settlement checklist") : first && !sent ? t("新会话", "New conversation") : title}
      sidebarOpen={false} toggleSidebar={() => sidebarOpen(true)} toggleSurface={() => surfaceOpen(true)}
      onLifecycleTarget={setToolbar} onFocusTarget={setHeading} />
    <Dialog open={sidebar} onOpenChange={sidebarOpen} title={main.name} closeLabel={t("关闭", "Close")}>
      <nav id="thread-sidebar" className="grid gap-2">
        <Button onClick={() => { switchAway(false); sidebarOpen(false); }}>{first ? t("新会话", "New conversation") : title}</Button>
        <Button onClick={() => { switchAway(true); sidebarOpen(false); }}>{t("对账清单", "Settlement checklist")}</Button>
      </nav>
    </Dialog>
    <Dialog open={surface} onOpenChange={surfaceOpen} title={t("工作目录", "Working folder")} closeLabel={t("关闭", "Close")}>
      <p className="text-sm">{away ? "main" : (scene === "directory" ? "main" : slot.git.branch)} · {away ? main.workspaceRoot : folder}</p>
    </Dialog>
    {away && <section className="mx-auto max-w-[760px] p-6 text-sm">{t("先核对结算凭证。", "Review the settlement receipts first.")}</section>}
    <div className={away ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
    {(recovery || scene === "unknown") && <PendingOutcome target={away ? null : toolbar} focus={heading} first={first} folderLost legacy={source.legacy}
      check={resolve(source.check)} continueOriginal={source.continueOriginal && resolve(source.continueOriginal)}>
      {first && <FrozenTarget selection={{ instanceId: "codex", model: "gpt-5.4" }} mode="read-only" attachments={[]} />}
    </PendingOutcome>}
    <ConversationPane active={first && !sent} projectName={main.name} conversation={
      <section className="min-w-0 flex-1 overflow-auto px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-[760px] space-y-5">
          {status}
          {!first && readback}
          {sent && <>{renderMessage({ messageId: "input-2", instance: "codex", role: "user", text: sent })}
            <output className="text-sm text-secondary">{t("已受理，等待派发", "Accepted, awaiting dispatch")}</output></>}
        </div>
      </section>}
      composer={<div className="space-y-2">
        {first && !fixed && scene !== "unknown" && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p role="alert" className="text-amber">{scene === "directory" ? t("工作目录不可用，消息未发送", "Folder unavailable. Message not sent.") :
              t("隔离工作树不可用，消息未发送", "Isolated worktree unavailable. Message not sent.")}</p>
            <Button ref={action} disabled={checking} variant="outline" onClick={() => open(true)}>{scene === "directory" ? t("选择目录", "Choose folder") : t("检查工作树", "Check worktree")}</Button>
          </div>)}
        {first && !sent && <p className="[overflow-wrap:anywhere] text-xs text-secondary">{scene !== "directory" && slot.git.branch + " · "}{folder} · {t("草稿仅在当前窗口保留", "Draft kept in this window only")}</p>}
        {checking && first && <output className="text-xs text-secondary">{t("正在校验目录…", "Checking folder…")}</output>}
        {login && !fixed && <Button ref={action} disabled={checking} variant="outline" onClick={() => open(true)}>{t("前往登录", "Sign in")}</Button>}
        {file && <div className="flex flex-wrap items-center gap-2 text-xs text-danger"><span className="break-all">refund-ledger-reconciliation-2026.csv · {t("文件已失效", "File unavailable")}</span>
          <Button onClick={() => setFile(false)}>{t("移除引用", "Remove reference")}</Button></div>}
        <TiptapComposer value={draft} onChange={edit} fileState={{ status: "unbound" }} onSubmit={submit}
          disabled={scene === "unknown" || !!sent}
          footerLeft={<select className="max-w-40 bg-surface text-xs text-secondary" aria-label={t("模型", "Model")} value={model} disabled={scene === "unknown"} onChange={e => choose(e.target.value)}>
            <option>GPT-5.4</option><option>GPT-5.4 mini</option></select>}
          primaryAction={<Button size="icon" variant="ink" disabled={!canSend} aria-label={t("发送", "Send")} onClick={submit}><ArrowUp /></Button>} />
      </div>} />
    </div>
    <MessageDialog open={dialog} finalFocus={() => action.current} onClose={() => { open(false); if (scene === "changed") acknowledge(true); }} closeLabel={t("关闭", "Close")}
      title={login ? t("登录 Codex", "Sign in to Codex") : scene === "changed" ? t("无法续跑原轮", "Cannot resume original turn") :
        scene === "directory" ? t("选择工作目录", "Choose a working folder") : t("检查隔离工作树", "Check isolated worktree")}
      description={login ? t("登录返回后重新检测 Codex，不会自动重发。", "We’ll recheck Codex when you return. Nothing will be resent.") :
        scene === "changed" ? t("原队列版本已变，请返回会话查看最新队列。", "The queue changed. Return to the conversation to review it.") :
        scene === "directory" ? "66Cafe · /workspace/66Cafe" : slot.git.branch + " · " + folder}
      {...(scene === "changed" ? {} : { primaryAction: { label: login ? t("模拟登录返回", "Simulate sign-in") : scene === "directory" ? t("使用此目录", "Use folder") :
        t("重新检测", "Check again"), onClick: () => { open(false); void retry(); } } })} />
  </main></WorkspaceMaterial></TooltipProvider>;
}
