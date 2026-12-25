import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { StoryComposerFooter, StoryControlsDrawer } from "./reply-batch1-controls";
import {
  RECIPIENT_OPTIONS,
  type Batch2ScenarioId,
  type ConnectionState,
} from "./reply-batch2-fixtures";
import { BATCH2_SCENARIO_OPTIONS } from "./reply-batch2-scenarios";

export function Batch2ReplayToolbar({
  scenario,
  connectionState,
  remoteChanged,
  hasMemberPending,
  totalSubmissions,
  replayNote,
  onScenarioChange,
  onDisconnect,
  onReconnect,
  onMarkRemoteChanged,
  onSimulateRefresh,
  onLateStep5Failure,
  onTriggerTerminal,
}: {
  scenario: Batch2ScenarioId;
  connectionState: ConnectionState;
  remoteChanged: boolean;
  hasMemberPending: boolean;
  totalSubmissions: number;
  replayNote: string;
  onScenarioChange: (next: Batch2ScenarioId) => void;
  onDisconnect: () => void;
  onReconnect: () => void;
  onMarkRemoteChanged: () => void;
  onSimulateRefresh: () => void;
  onLateStep5Failure: () => void;
  onTriggerTerminal: () => void;
}) {
  const statusText = [`累计提交 ${totalSubmissions} 次`, replayNote].filter(Boolean).join(" · ");
  return (
    <StoryControlsDrawer statusText={statusText}>
      <SettingsSelect<Batch2ScenarioId>
        aria-label="第二批回放场景"
        className="h-7 w-60 max-w-full text-xs"
        value={scenario}
        onValueChange={onScenarioChange}
        options={BATCH2_SCENARIO_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
      />
      {connectionState === "connected" ? (
        <Button type="button" size="xs" variant="outline" onClick={onDisconnect}>
          断开连接
        </Button>
      ) : (
        <Button
          type="button"
          size="xs"
          variant="secondary"
          disabled={connectionState === "reconnecting"}
          onClick={onReconnect}
        >
          重连读回快照
        </Button>
      )}
      {connectionState === "disconnected" && hasMemberPending && (
        <Button
          type="button"
          size="xs"
          variant={remoteChanged ? "secondary" : "outline"}
          onClick={onMarkRemoteChanged}
        >
          {remoteChanged ? "已标远端变更" : "模拟远端变更"}
        </Button>
      )}
      <Button type="button" size="xs" variant="outline" onClick={onSimulateRefresh}>
        模拟刷新回执
      </Button>
      <Button type="button" size="xs" variant="outline" onClick={onLateStep5Failure}>
        迟到第5步失败
      </Button>
      <Button type="button" size="xs" variant="outline" onClick={onTriggerTerminal}>
        触发终态
      </Button>
    </StoryControlsDrawer>
  );
}

export function Batch2DisconnectBanner({
  connectionState,
  onReconnect,
}: {
  connectionState: ConnectionState;
  lastSeq?: number;
  recipientLabel?: string;
  onReconnect: () => void;
}) {
  if (connectionState === "connected") return null;
  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-amber/35 bg-amber-soft/35 px-3 py-1.5 text-xs text-amber"
    >
      {connectionState === "disconnected" ? (
        <WifiOff className="size-3.5 shrink-0" aria-hidden />
      ) : (
        <RefreshCw className="size-3.5 shrink-0 motion-safe:animate-spin" aria-hidden />
      )}
      <span className="min-w-0 flex-1">
        {connectionState === "disconnected"
          ? "连接已断开，重连前暂无法提交操作。"
          : "正在重新连接…"}
      </span>
      {connectionState === "disconnected" && (
        <Button type="button" size="xs" variant="secondary" onClick={onReconnect}>
          立即重连
        </Button>
      )}
    </div>
  );
}

export function Batch2ComposerFooter({
  draft,
  recipientId,
  onDraftChange,
  onRecipientChange,
}: {
  draft: string;
  recipientId: string;
  onDraftChange: (value: string) => void;
  onRecipientChange: (value: string) => void;
}) {
  return (
    <StoryComposerFooter
      draft={draft}
      recipientId={recipientId}
      options={RECIPIENT_OPTIONS}
      onDraftChange={onDraftChange}
      onRecipientChange={onRecipientChange}
      placeholder="继续输入…"
    />
  );
}
