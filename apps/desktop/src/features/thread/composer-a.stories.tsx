import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ModelSelection } from "@workloom/contracts";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { provider } from "@/stories/workbench/story-data";
import { UnifiedComposer } from "./composer";
import { composerAction, STOP_COOLDOWN_MS, STOP_TIMEOUT_MS, useRunClickGuard } from "./composer-action";

type Phase = "running" | "waiting" | "timeout" | "cooldown" | "idle" | "interrupted";
type Scenario = "running" | "slow" | "editing" | "idle" | "attachment";

function Review({ scenario }: { scenario: Scenario }) {
  const { i18n } = useTranslation();
  const en = i18n.language.startsWith("en");
  const copy = (zh: string, english: string) => en ? english : zh;
  const [phase, setPhase] = useState<Phase>(scenario === "idle" ? "idle" : "running");
  const [editing, setEditing] = useState(scenario === "editing");
  const [file, setFile] = useState(scenario === "attachment");
  const [text, setText] = useState(editing ? copy("补充发布说明", "Add release notes") : "");
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<ModelSelection>({ instanceId: provider.instanceId, model: provider.models[0]!.slug });
  const [preference, setPreference] = useState<"queue" | "steer">("queue");
  const [alternate, setAlternate] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [retry, setRetry] = useState(false);
  const guard = useRunClickGuard();
  useEffect(() => {
    const key = (event: KeyboardEvent) => setAlternate(event.ctrlKey || event.metaKey);
    const reset = () => setAlternate(false);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", reset);
    };
  }, []);
  useEffect(() => {
    if (phase !== "waiting" && phase !== "cooldown") return;
    const slow = scenario === "slow" && !retry;
    const timer = window.setTimeout(() => {
      setPhase(phase === "cooldown" ? "interrupted" : slow ? "timeout" : "cooldown");
    }, phase === "cooldown" ? STOP_COOLDOWN_MS : slow ? STOP_TIMEOUT_MS : 1500);
    return () => window.clearTimeout(timer);
  }, [phase, scenario, retry]);

  const resolve = (invert: boolean) => composerAction({
    runState: phase === "running" || phase === "timeout" ? "running" : undefined,
    stopping: phase === "waiting", cooldown: phase === "cooldown", stopUnconfirmed: phase === "timeout", blocked: false,
    editing, prompt: text, hasAttachments: file, steerCompatible: !file, preference,
    pausedQueue: false, interrupted: phase === "interrupted", settled: false,
  }, invert);
  const action = resolve(alternate);
  function submit(invert: boolean) {
    if (phase === "timeout") return;
    const { mode } = resolve(invert);
    if (mode !== "queue" && mode !== "steer" && mode !== "send" && mode !== "edit_save") return;
    const label = {
      queue: copy("已排队", "Queued"), steer: copy("已引导", "Steered"),
      send: copy("已发送", "Sent"), edit_save: copy("已保存", "Saved"),
    }[mode];
    setReceipt(label + " · " + (text || "notes.md"));
    setText("");
    setFile(false);
    setEditing(false);
    setPhase("running");
  }
  const control = action.mode === "stop" || action.mode === "resume";
  const status = {
    running: editing ? copy("编辑排队消息", "Editing queued message") : copy("正在运行", "Running"),
    waiting: copy("正在停止…", "Stopping…"),
    timeout: copy("尚未确认停止，点右侧停止按钮重试", "Stop not confirmed. Press Stop to retry."),
    cooldown: copy("已停止", "Stopped"), interrupted: copy("已停止", "Stopped"), idle: copy("新对话", "New conversation"),
  }[phase];
  return <TooltipProvider>
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-4 px-4 py-8 text-sm text-primary">
      <div className="flex items-center justify-between gap-3 text-xs text-secondary">
        <span>{copy("交互预览 · 模拟回执", "Preview · Simulated responses")}</span>
        <Button variant="ghost" size="sm" onClick={() => setFile(!file)}>{file ? copy("移除附件", "Remove file") : copy("模拟附件", "Add sample file")}</Button>
      </div>
      {receipt && <p className="truncate">{receipt}</p>}
      <output className="block text-secondary">{status}</output>
      <div onMouseDownCapture={guard} onClickCapture={guard}>
        <UnifiedComposer
          editor={{
            value: text, initialText: text, disabled: false, onChange: setText,
            fileState: { status: "ready", items: [] },
            attachmentTray: file ? <span className="text-xs text-secondary">notes.md</span> : null,
            onSubmit: (_, invert) => submit(invert),
          }}
          picker={{ providers: [provider], selection, open, setOpen, onChange: setSelection,
            disabled: false, loading: false, capabilities: { preference, changePreference: setPreference, restore: value => value } }}
          primary={{ ...action, ...(control && { controlTarget: "review", onAction: () => {
            setReceipt("");
            setRetry(phase === "timeout");
            setPhase(action.mode === "resume" ? "running" : "waiting");
          } }) }}
        />
      </div>
    </main>
  </TooltipProvider>;
}

export default { title: "Features/Thread/Composer A", component: Review, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Review>;
type Story = StoryObj<typeof Review>;
export const Running: Story = { args: { scenario: "running" } };
export const SlowStop: Story = { args: { scenario: "slow" } };
export const EditQueue: Story = { args: { scenario: "editing" } };
export const Attachment: Story = { args: { scenario: "attachment" } };
export const Idle: Story = { args: { scenario: "idle" } };
