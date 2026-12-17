import type {
  DelegationMemberSummary,
  DelegationResultView,
  DelegationSummary,
  ExecutionMentionRef,
} from "@workloom/contracts";
import { CornerDownRight, SlidersHorizontal, Sparkles, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { DelegationConversation, type DelegationEvent, type TaskControls } from "@/features/thread/delegation-inline-card";
import { renderMessage } from "@/features/thread/message-markdown";

interface PresetSentMessageMeta {
  readonly id: string;
  readonly prompt: string;
  readonly mentions: readonly ExecutionMentionRef[];
  readonly mentionLabels: readonly { kind: ExecutionMentionRef["kind"]; id: string; label: string }[];
  readonly mainPresetName?: string | undefined;
  readonly overrideSummary?: string | undefined;
  readonly delegationTargetLabel?: string | undefined;
  readonly selectionLabel: string;
  readonly instance: string;
}

export type PresetWorkbenchEvent =
  | DelegationEvent
  | { kind: "preset_user_message"; meta: PresetSentMessageMeta };

export function PresetsConversationStream({
  events,
  tasks,
  results,
  requests,
  cancellingIds,
  onCancel,
  onInspect,
  members,
}: TaskControls & {
  events: readonly PresetWorkbenchEvent[];
  tasks: readonly DelegationSummary[];
  results: Readonly<Record<string, DelegationResultView>>;
  members: readonly DelegationMemberSummary[];
}) {
  const { t } = useTranslation("workbench");
  const delegationOnly: DelegationEvent[] = [];

  const rendered: React.ReactNode[] = [];
  events.forEach((event, index) => {
    if (event.kind !== "preset_user_message") {
      delegationOnly.push(event);
      return;
    }
    if (delegationOnly.length) {
      const batch = delegationOnly.splice(0, delegationOnly.length);
      rendered.push(
        <DelegationConversation
          key={`del-${index}`}
          events={batch}
          tasks={tasks}
          results={results}
          requests={requests}
          cancellingIds={cancellingIds}
          onCancel={onCancel}
          onInspect={onInspect}
        />,
      );
    }
    const { meta } = event;
    const hasMeta =
      meta.mentionLabels.length > 0 ||
      !!meta.mainPresetName ||
      !!meta.overrideSummary ||
      !!meta.delegationTargetLabel;
    rendered.push(
      <div key={meta.id} className="space-y-1.5">
        {renderMessage({ role: "user", text: meta.prompt, messageId: meta.id, threadId: "root", instance: meta.instance })}
        <div className="ml-auto flex max-w-[85%] flex-wrap items-center justify-end gap-1.5 text-[11px] text-secondary">
          {meta.mainPresetName && (
            <Badge tone="neutral">
              <span className="inline-flex max-w-[260px] items-center gap-1 py-0.5" title={meta.mainPresetName}>
                <SlidersHorizontal className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{t("presetMainThreadLabel")}: {meta.mainPresetName}</span>
              </span>
            </Badge>
          )}
          {meta.mentionLabels.map(ref => {
            const Icon = ref.kind === "preset" ? Sparkles : ref.kind === "crew" ? Users : CornerDownRight;
            const roleText =
              ref.kind === "preset"
                ? t("executionMentionRolePreset")
                : ref.kind === "crew"
                  ? t("executionMentionRoleCrew")
                  : t("executionMentionRoleMember");
            const memberExists = ref.kind !== "child_thread" || members.some(m => m.childThreadId === ref.id);
            const fullBadgeText = `@${ref.label} · ${roleText}`;
            return (
              <Badge key={`${ref.kind}:${ref.id}`} tone={memberExists ? "blue" : "amber"}>
                <span data-i18n-preserve className="inline-flex max-w-[260px] items-center gap-1 py-0.5" title={fullBadgeText}>
                  <Icon className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{fullBadgeText}</span>
                </span>
              </Badge>
            );
          })}
          {meta.delegationTargetLabel && (
            <Badge tone="blue">@{meta.delegationTargetLabel} · {t("delegationChipHint")}</Badge>
          )}
          {meta.overrideSummary && <Badge tone="amber">{meta.overrideSummary}</Badge>}
          <span className="font-mono-code text-muted">{meta.selectionLabel}</span>
          <span>· {hasMeta ? t("sentNoAutoDispatchNote") : t("sentPlainTextNote")}</span>
        </div>
      </div>,
    );
  });

  if (delegationOnly.length) {
    rendered.push(
      <DelegationConversation
        key="del-tail"
        events={delegationOnly}
        tasks={tasks}
        results={results}
        requests={requests}
        cancellingIds={cancellingIds}
        onCancel={onCancel}
        onInspect={onInspect}
      />,
    );
  }
  return <>{rendered}</>;
}
