import { ArrowUpRight } from "lucide-react";
import { MessageMore } from "./message-more";
import type { LivePlan, Run, ThreadToolCall } from "@workloom/contracts";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { TurnFooterFiles } from "./turn-diff-tree-card";
import { TurnArtifactList, TurnReadingFrame, type TurnArtifactItem } from "./turn-reading-layout";

export function ReplyRunSummary({ run, duration, onOpen }: {
  run: Run; duration: string | null; onOpen: () => void;
}) {
  const { t } = useTranslation("workbench");
  if (!("finishedAt" in run)) return null;
  const label = t(run.status === "failed" ? "runFailed" : run.status === "cancelled" ? "cancelled" : "reviewRunDone");
  return <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary">
    <span className="inline-flex items-center gap-1.5">
      <StatusDot tone={run.status === "failed" ? "danger" : run.status === "succeeded" ? "sage" : "muted"} />
      {label}
    </span>
    {duration && <span className="tabular-nums">· {duration}</span>}
    <Button data-review="" size="xs" variant="ghost" className="min-h-8 px-2" onClick={onOpen}>
      {t("runDetails")}<ArrowUpRight aria-hidden="true" className="size-3.5 text-secondary" />
    </Button>
  </div>;
}

export function ReplyCompletionLine({ bodyAction, finishedAt, actions, files, extraArtifacts }: {
  bodyAction?: ReactNode; plan?: LivePlan | undefined; finishedAt?: string;
  actions: (diffShortcut?: TurnFooterFiles["onOpenDiff"]) => ReactNode;
  calls?: ThreadToolCall[];
  files?: TurnFooterFiles | undefined;
  extraArtifacts?: readonly TurnArtifactItem[] | undefined;
  onOpen: () => void;
}) {
  const { t } = useTranslation("workbench");
  const artifactItems: TurnArtifactItem[] = [
    ...(files ? [{
      id: "turn-diff",
      kind: "diff" as const,
      label: t("replyFiles", { count: files.count }),
      toggle: files.toggle,
      actionLabel: t("reviewGitDiff"),
      panel: files.panel,
      dataFileLink: true,
      onOpen: files.onOpenDiff,
    }] : []),
    ...(extraArtifacts ?? []),
  ];

  return (
    <div className="@container/turn-footer text-xs text-secondary" data-reply-completion="">
      <TurnReadingFrame
        artifacts={
          <TurnArtifactList
            ariaLabel={t("turnArtifactsHeading")}
            className="-mx-1 mt-2.5 divide-y-0 border-y-0"
            items={artifactItems}
          />
        }
        footer={
          <div className="mt-1.5 h-8 opacity-0 transition-opacity duration-150 group-hover/turn:opacity-100 group-focus-within/turn:opacity-100 group-has-[button[aria-expanded=true]]/turn:opacity-100 [@media(hover:none)]:opacity-100 motion-reduce:transition-none">
            <MessageMore
              actions={actions()}
              bodyAction={bodyAction}
              finishedAt={finishedAt}
            />
          </div>
        }
      />
    </div>
  );
}
