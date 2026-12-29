import type { DiffPatchResponse, MemberDetailResponse, RunDetailsPage, RunDetailsQuery, PendingRequest, RunDiffSummary, ThreadToolCall } from "@workloom/contracts";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TurnPatches } from "./turn-patch";
import { MessageMarkdown } from "@/features/thread/message-markdown";
import { matchOriginalMember } from "@/features/thread/member-projection";
import { RunInspection } from "@/features/thread/run-inspection";
import { facts, type InspectionSource } from "@/features/thread/run-evidence";
import { ContextHistory } from "@/features/thread/run-relationships";
import { ApprovalPreview } from "@/features/thread/runtime-request-card";
import { TiptapComposer, type ComposerFocusHandle } from "@/features/thread/tiptap-composer";
import { CheckpointFiles, ToolReport } from "@/features/thread/turn-evidence";
import { RunTechnicalDetails } from "@/features/thread/turn-run-details";

export interface ReviewProps {
  presentation: "fixed" | "inspector";
  inspection: Pick<ComponentProps<typeof RunInspection>, "read"> & { target: RunDetailsQuery };
  reply: string;
  threadId: string;
  summary?: RunDiffSummary;
  patches: DiffPatchResponse[];
  tools: readonly ThreadToolCall[];
  request?: PendingRequest;
  pending: readonly PendingRequest[];
  members: readonly MemberDetailResponse[];
  previousContext: RunDetailsPage;
}

function LocatedSource({ source, members, previousContext }: Pick<ReviewProps, "members" | "previousContext"> & {
  source: InspectionSource;
}) {
  const { t } = useTranslation("workbench");
  if (source.kind === "run" && facts(previousContext, "continuity").some(entry => entry.run_id === source.id)) {
    return <ContextHistory page={previousContext} locate={undefined} />;
  }
  if (source.kind === "member") {
    const detail = members.find(item => item.member.childThreadId === source.id);
    const match = detail && matchOriginalMember(source, detail);
    if (match) return <>
      <h2 className="text-section">{match.id} · {match.name}</h2>
      {match.run && <RunTechnicalDetails run={match.run} attempts={match.run.attempts} />}
    </>;
  }
  return <output>{t("inspectUnavailable")}</output>;
}

type Visit = { kind: "location"; source: InspectionSource };

export function InspectionReview({ presentation, inspection, reply, threadId, summary, patches, tools, request, pending, members, previousContext }: ReviewProps) {
  const { i18n, t } = useTranslation("workbench");
  const en = i18n.language === "en";
  const [visit, setVisit] = useState<Visit>();
  const [outlet, setOutlet] = useState<HTMLDivElement | null>(null);
  const viewport = useRef<HTMLElement>(null);
  const destination = useRef<HTMLElement>(null);
  const dismissRef = useRef<(() => void) | null>(null);
  const draft = useRef<ComposerFocusHandle>(null);
  const returning = useRef(false);
  const origin = useRef<{ button: HTMLButtonElement; offset: number } | null>(null);
  const diff = summary?.runId === inspection.target.id ? summary : undefined;
  function remember(button: HTMLButtonElement) {
    origin.current = { button, offset: button.getBoundingClientRect().top };
  }
  useLayoutEffect(() => {
    const panel = destination.current;
    if (panel) {
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "nearest" });
    } else if (returning.current && origin.current && viewport.current) {
      returning.current = false;
      const { button, offset } = origin.current;
      viewport.current.scrollTop += button.getBoundingClientRect().top - offset;
      button.focus({ preventScroll: true });
      origin.current = null;
    }
  }, [visit]);
  const back = <Button onClick={() => { returning.current = true; setVisit(undefined); }}>{t("inspectBack")}</Button>;
  return <TooltipProvider>
    <div className="flex h-dvh min-w-0 bg-canvas text-body text-primary">
      <main className="flex min-w-0 flex-1 flex-col max-lg:has-[+div:not(:empty)]:invisible">
        <header className="border-b border-hairline px-5 py-4 text-heading">
          {diff ? (en ? "Local commits" : "整理本地提交") : (en ? "Release notes" : "发布说明")}
        </header>
        <article ref={viewport} data-reading-viewport="" className="min-h-0 flex-1 overflow-auto">
          <div className="mx-auto max-w-[760px] space-y-5 px-5 py-8">
            <p className="text-meta text-secondary">{en ? "Agent reply" : "Agent 原文"}</p>
            <div className="text-[15px]/6 [&_p+p]:mt-4">
              <MessageMarkdown text={reply} threadId={threadId} files={[]} />
            </div>
            {diff && <RunInspection {...inspection} presentation={presentation === "fixed" ? "fixed" : { outlet, dismissRef }}
              onTrigger={button => { setVisit(undefined); remember(button); }}
              destinationRef={destination} onLocate={source => setVisit({ kind: "location", source })} />}
            {visit?.kind === "location" && <section ref={destination} tabIndex={-1}
              className="space-y-2 border-l-2 border-strong pl-4 text-ui" aria-live="polite">
              <LocatedSource source={visit.source} members={members} previousContext={previousContext} />
              {back}
            </section>}
            {diff?.source === "checkpoint" && <CheckpointFiles summary={diff} renderFiles={(files, all) =>
              <TurnPatches files={files} all={all} patches={Object.fromEntries(patches.map(patch => [patch.path, { ...patch, status: "ready" }]))} />} />}
            {diff?.source === "tool-report" && <ToolReport count={diff.total.fileCount} tools={tools} />}
            {request?.kind === "approval" && <details className="space-y-2 border-t border-hairline pt-4">
              <summary className="cursor-pointer text-section">{en ? "Request history" : "待办记录"}</summary>
              <ApprovalPreview request={request} pending={pending} />
            </details>}
          </div>
        </article>
        <footer className="mx-auto w-full max-w-[760px] p-4">
          <TiptapComposer editorRef={draft} onEscape={() => dismissRef.current?.()} fileState={{ status: "unbound" }}
            initialText={en ? "Keep this draft" : "保留这段草稿，稍后核对。"}
            primaryAction={<Button onClick={() => draft.current?.focus()}>{en ? "Resume draft" : "返回草稿"}</Button>} />
        </footer>
      </main>
      <div ref={setOutlet} className="w-[min(42vw,560px)] shrink-0 empty:hidden max-lg:absolute max-lg:inset-0 max-lg:w-full" />
    </div>
  </TooltipProvider>;
}
