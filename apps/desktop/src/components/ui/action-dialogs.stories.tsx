import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { ConfirmDialog, MessageDialog } from "./action-dialogs";
import { Button } from "./button";
import { WorkspaceMaterial } from "./material-portal";

const scenes = {
  Archive: ["暂时无法归档「Alpha」", "还有后台任务未确认停止。请先查看任务状态，再尝试归档。", "查看后台任务",
    "Can’t archive “Alpha”", "Background tasks may still be running. Check their status first.", "View tasks"],
  Unconfirmed: ["未能确认「Alpha」是否已归档", "未收到有效的归档结果。请刷新对话列表，查看归档状态。", "刷新列表",
    "Couldn’t verify whether “Alpha” was archived", "No valid response was received. Refresh the list to check the conversation status.", "Refresh list"],
  Info: ["配置将在下次启动时生效", "当前会话将继续使用原来的配置。", "", "Changes take effect on restart", "This session keeps its current settings.", ""],
  Settings: ["无法加载设置", "暂时无法连接到本地服务，请稍后重试。", "重新加载", "Can’t load settings", "The local service is unavailable. Try again shortly.", "Reload"],
  Quit: ["退出 Workloom？", "退出将停止本地服务和正在运行的任务。", "退出应用", "Quit Workloom?", "Quitting stops the local service and running tasks.", "Quit"],
  Discard: ["放弃对团队的修改？", "尚未保存的成员和角色设置将丢失。", "放弃修改", "Discard team changes?", "Unsaved member and role settings will be lost.", "Discard changes"],
  Stop: ["停止「桌面端构建」？", "本次构建会中断。需要时可以重新启动。", "停止任务", "Stop “Desktop build”?", "This build will be interrupted. You can restart it later.", "Stop task"],
  Restart: ["重启「开发预览」？", "当前连接将断开，服务启动后可重新访问。", "重启任务", "Restart “Development preview”?", "Connections will close until the service is ready again.", "Restart"],
};
type Scene = keyof typeof scenes;
function Example({ scene, en, long, failed }: { scene: Scene; en: boolean; long?: boolean; failed?: boolean }) {
  const [open, show] = useState(true);
  const [state, change] = useState<"ready" | "busy" | "failed" | "done">(failed ? "failed" : "ready");
  const [heading, description, label] = scenes[scene].slice(en ? 3 : 0);
  const title = long ? heading!.replace("Alpha", "Alpha · Workloom Desktop / Conversation history and background task lifecycle") : heading!;
  const close = () => show(false);
  const pending = state === "busy";
  const action = pending ? (en ? "Working…" : "处理中…") : label!;
  const run = () => {
    change("busy");
    window.setTimeout(() => {
      if (scene === "Settings" && state === "ready") change("failed");
      else { change("done"); close(); }
    }, 1200);
  };
  const cancel = en ? "Cancel" : "取消";
  const common = { open, title, description: description!, pending,
    error: state === "failed" ? (en ? "Connection timed out. Try again." : "连接超时，请重试。") : "" };
  return <WorkspaceMaterial value>
    <div className="flex min-h-80 items-center justify-center gap-3 bg-canvas text-primary">
      <Button variant="secondary" onClick={() => { change("ready"); show(true); }}>{title}</Button>
      <output>{state === "done" && (en ? "Preview complete" : "演示完成")}</output>
    </div>
    {scene === "Archive" || scene === "Unconfirmed" || scene === "Info" || scene === "Settings"
      ? <MessageDialog {...common} onClose={close} closeLabel={!label ? (en ? "OK" : "知道了") : scene === "Archive" ? cancel : (en ? "Close" : "关闭")}
        {...(label && { primaryAction: { label: action, onClick: run } })}
        {...((scene === "Settings" || scene === "Unconfirmed") && { details: "Client:NetworkError" })} />
      : <ConfirmDialog {...common} intent={scene === "Discard" ? "normal" : "danger"}
        emphasizeCancel={scene === "Discard"}
        cancelLabel={scene === "Discard" ? (en ? "Keep editing" : "继续编辑") : cancel}
        confirmLabel={action} onCancel={close} onConfirm={run} />}
  </WorkspaceMaterial>;
}

export default { title: "UI/ActionDialogs" } satisfies Meta;
function story(scene: Scene, extras: { long?: boolean; failed?: boolean } = {}): StoryObj {
  return { render: (_, { globals }) => <Example scene={scene} en={globals.locale === "en"} {...extras} /> };
}
export const Archive = story("Archive");
export const Unconfirmed = story("Unconfirmed");
export const Information = story("Info");
export const SettingsRetry = story("Settings");
export const Quit = story("Quit");
export const Discard = story("Discard");
export const Stop = story("Stop");
export const Restart = story("Restart");
export const Failure = story("Settings", { failed: true });
export const LongTitle = story("Archive", { long: true });
