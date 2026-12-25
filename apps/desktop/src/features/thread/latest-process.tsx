import { Collapsible } from "@base-ui/react/collapsible";
import { Check, ChevronDown, LoaderCircle } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import type { LivePlan, ThreadToolCall } from "@workloom/contracts";
import { Children, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RevealFold } from "./assistant-turn-footer";

export function UserProgress({
  calls,
  label,
  children,
  reveal,
  onToggle,
  deferred,
}: {
  calls: readonly ThreadToolCall[];
  label: ReactNode;
  children?: ReactNode;
  reveal?: boolean;
  deferred?: boolean;
  onToggle?: (open: boolean) => void;
}) {
  const { t } = useTranslation("workbench");
  const completed = calls.filter((c) => c.status === "completed");
  const stages = [
    completed.some((c) => c.actionKind === "read" || c.name === "read") &&
      t("progressRead"),
    completed.some(
      (c) => c.actionKind === "search" || c.actionKind === "web",
    ) && t("progressSearch"),
    completed.some(
      (c) => c.actionKind === "edit" || c.name === "edit" || c.name === "write",
    ) && t("progressWritten"),
    completed.some((c) => c.actionKind === "command" || c.name === "bash") &&
      t("progressCommand"),
  ].filter(Boolean);
  const expandable = !!(stages.length || Children.toArray(children).length || deferred);
  const time = (
    <span className="inline-flex items-center gap-1 py-1 tabular-nums">
      {label}
    </span>
  );
  return (
    <div className="border-b border-hairline pb-1 text-sm text-secondary">
      <RevealFold reveal={!!reveal} onToggle={onToggle}>
        <div className="flex items-center gap-4">
          {expandable ? (
            <Collapsible.Trigger className="group flex items-center gap-1 rounded-sm focus-visible:outline-offset-2 hover:text-primary">
              {time}
              <ChevronDown
                aria-hidden
                className="size-3.5 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
              />
            </Collapsible.Trigger>
          ) : (
            time
          )}
        </div>
        {expandable && (
          <CollapsiblePanel>
            <ul className="mt-1 space-y-1 border-t border-hairline pt-2">
              {stages.map((stage) => (
                <li className="flex items-center gap-2" key={String(stage)}>
                  <Check className="size-3.5" aria-hidden />
                  {stage}
                </li>
              ))}
            </ul>
            {children}
          </CollapsiblePanel>
        )}
      </RevealFold>
    </div>
  );
}

export function LiveTask({
  calls,
  plan = [],
  stop,
}: {
  calls: readonly ThreadToolCall[];
  plan?: LivePlan | undefined;
  stop?: (() => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const next = plan.find((item) => item.status === "inProgress");
  const current = calls.findLast((c) => c.status === "running");
  const kind = current?.actionKind ?? current?.name;
  const action = t(
    kind === "read"
      ? "progressReading"
      : kind === "write" || kind === "edit"
        ? "progressWriting"
        : kind === "search" || kind === "web"
          ? "progressSearching"
          : "progressBusy",
  );
  const showPlan = plan.some((item) => item.status !== "completed");
  return (
    <Collapsible.Root className="text-sm text-secondary">
      <div className="flex items-center gap-3">
        <LoaderCircle
          aria-hidden
          className="size-3.5 shrink-0 motion-safe:animate-spin"
        />
        {showPlan ? (
          <Collapsible.Trigger data-live-tasks="" className="group flex min-w-0 items-center gap-2 rounded-sm py-1 text-left hover:text-primary">
            <span className="shrink-0 tabular-nums">
              {t("progressTasks")}{" "}
              {plan.filter((item) => item.status === "completed").length}/
              {plan.length}
            </span>
            <span className="truncate">
              · {next ? t("progressCurrent", { step: next.step }) : action}
            </span>
            <ChevronDown
              aria-hidden
              className="size-3.5 shrink-0 transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
            />
          </Collapsible.Trigger>
        ) : (
          <output>{action}</output>
        )}
        {stop && (
          <button
            className="shrink-0 rounded-sm px-1 hover:bg-subtle hover:text-primary"
            onClick={stop}
          >
            {t("progressStop")}
          </button>
        )}
      </div>
      {showPlan && (
        <CollapsiblePanel>
          <ol className="space-y-1 pl-6 pt-2">
            {plan.map((item, index) => (
              <li key={index} className="flex items-start gap-2 break-words">
                <span className="shrink-0">
                  {t(
                    item.status === "completed"
                      ? "progressDone"
                      : item.status === "inProgress"
                        ? "progressActive"
                        : "progressPending",
                  )}
                </span>
                <span className="min-w-0 text-primary">{item.step}</span>
              </li>
            ))}
          </ol>
        </CollapsiblePanel>
      )}
    </Collapsible.Root>
  );
}
