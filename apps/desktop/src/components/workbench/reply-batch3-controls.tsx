import { Button } from "@/components/ui/button";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { StoryComposerFooter, StoryControlsDrawer } from "./reply-batch1-controls";
import {
  BATCH3_RECIPIENT_OPTIONS,
  BATCH3_SCENARIO_OPTIONS,
  type Batch3ScenarioId,
} from "./reply-batch3-fixtures";
import { formatElapsedCompact } from "./reply-batch3-tabs";

export function Batch3ReplayToolbar({
  scenario,
  truncated,
  simulateError,
  runningElapsedSeconds,
  replayNote,
  onScenarioChange,
  onSimulateMemberMessage,
  onToggleTruncated,
  onToggleError,
}: {
  scenario: Batch3ScenarioId;
  truncated: boolean;
  simulateError: boolean;
  runningElapsedSeconds?: number | undefined;
  replayNote: string;
  onScenarioChange: (next: Batch3ScenarioId) => void;
  onSimulateMemberMessage: () => void;
  onToggleTruncated: () => void;
  onToggleError: () => void;
}) {
  const memberStatus =
    runningElapsedSeconds !== undefined
      ? `移动端导出运行中 ${formatElapsedCompact(runningElapsedSeconds)}`
      : "移动端导出已结束";
  const statusText = [memberStatus, replayNote].filter(Boolean).join(" · ");

  return (
    <StoryControlsDrawer statusText={statusText}>
      <SettingsSelect<Batch3ScenarioId>
        aria-label="第三批回放场景"
        className="h-7 w-64 max-w-full text-xs"
        value={scenario}
        onValueChange={onScenarioChange}
        options={BATCH3_SCENARIO_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
      />
      <Button
        type="button"
        size="xs"
        variant="outline"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onSimulateMemberMessage}
      >
        模拟成员新消息
      </Button>
      <Button
        type="button"
        size="xs"
        variant={truncated ? "secondary" : "outline"}
        onClick={onToggleTruncated}
      >
        {truncated ? "恢复完整清单" : "模拟 200/239 截断"}
      </Button>
      <Button
        type="button"
        size="xs"
        variant={simulateError ? "secondary" : "outline"}
        onClick={onToggleError}
      >
        {simulateError ? "清除读取失败" : "模拟补丁失败"}
      </Button>
    </StoryControlsDrawer>
  );
}

export function Batch3ComposerFooter({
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
      options={BATCH3_RECIPIENT_OPTIONS}
      onDraftChange={onDraftChange}
      onRecipientChange={onRecipientChange}
      placeholder="继续输入…"
    />
  );
}
