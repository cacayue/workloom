import { Button } from "@/components/ui/button";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { StoryComposerFooter, StoryControlsDrawer } from "./reply-batch1-controls";
import {
  BATCH4_RECIPIENT_OPTIONS,
  BATCH4_SCENARIO_OPTIONS,
  type Batch4ScenarioId,
} from "./reply-batch4-fixtures";

export function Batch4ReplayToolbar({
  scenario,
  replayNote,
  onScenarioChange,
  onSimulateRefresh,
  onSimulateLateV1,
  onResetScenario,
}: {
  scenario: Batch4ScenarioId;
  replayNote: string;
  onScenarioChange: (next: Batch4ScenarioId) => void;
  onSimulateRefresh: () => void;
  onSimulateLateV1: () => void;
  onResetScenario: () => void;
}) {
  return (
    <StoryControlsDrawer
      statusText={replayNote}
      sampleNotice="内存样例 · PR 创建回执契约待补齐 · HTML 预览已启用 sandbox 禁脚本"
    >
      <SettingsSelect<Batch4ScenarioId>
        aria-label="第四批回放场景"
        className="h-7 w-64 max-w-full text-xs"
        value={scenario}
        onValueChange={onScenarioChange}
        options={BATCH4_SCENARIO_OPTIONS.map((o) => ({ label: o.label, value: o.value }))}
      />
      <Button type="button" size="xs" variant="outline" onClick={onSimulateRefresh}>
        模拟刷新读回
      </Button>
      <Button type="button" size="xs" variant="outline" onClick={onSimulateLateV1}>
        触发迟到旧版事件
      </Button>
      <Button type="button" size="xs" variant="ghost" onClick={onResetScenario}>
        重置
      </Button>
    </StoryControlsDrawer>
  );
}

export function Batch4ComposerFooter({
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
      options={BATCH4_RECIPIENT_OPTIONS}
      onDraftChange={onDraftChange}
      onRecipientChange={onRecipientChange}
      placeholder="继续输入…"
    />
  );
}
