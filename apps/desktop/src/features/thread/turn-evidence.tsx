import type { RunDiffSummary, ThreadToolCall } from "@workloom/contracts";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { TurnDiffTreeCard } from "./turn-diff-tree-card";

export interface PatchProps {
  files: RunDiffSummary["files"];
  all: boolean;
  open: (path: string) => void;
}

export function CheckpointFiles({ summary, renderFiles, duration, open }: {
  summary: RunDiffSummary;
  renderFiles: (files: PatchProps["files"], all: boolean) => ReactNode;
  duration?: string | null | undefined;
  open?: ((path?: string) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const [visit, setVisit] = useState<{ path?: string }>();
  const origin = useRef<{ button: HTMLButtonElement; offset: number } | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const destination = useRef<HTMLElement>(null);
  function show(button: HTMLButtonElement, path?: string) {
    origin.current = { button, offset: button.getBoundingClientRect().top };
    setVisit(path ? { path } : {});
  }
  useLayoutEffect(() => {
    const panel = destination.current;
    if (panel) {
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ block: "nearest" });
    } else if (origin.current) {
      const { button, offset } = origin.current;
      origin.current = null;
      if (!button.isConnected || !button.checkVisibility({ visibilityProperty: true }) || button.closest("[inert]")) {
        title.current?.focus({ preventScroll: true });
        title.current?.scrollIntoView({ block: "nearest" });
        return;
      }
      const view = button.closest<HTMLElement>("[data-reading-viewport]");
      if (view) view.scrollTop += button.getBoundingClientRect().top - offset;
      button.focus({ preventScroll: true });
    }
  }, [visit]);
  if (!summary.files.length && !summary.total.fileCount) return null;
  return <section className="space-y-2">
    <h2 ref={title} tabIndex={-1} className="text-section">{t("inspectTurnFiles")}</h2>
    <TurnDiffTreeCard summary={summary} duration={duration} activePath={visit?.path}
      onSelectFile={(path, button) => show(button, path)}
      onOpenDiff={button => summary.total.truncated && open ? open() : show(button)} />
    {visit && <section ref={destination} tabIndex={-1} aria-live="polite" className="space-y-3">
      <h3 className="break-all text-section">{visit.path ?? t("inspectAllFiles")}</h3>
      {renderFiles(summary.files.filter(file => !visit.path || file.path === visit.path), !visit.path)}
      <Button onClick={() => setVisit(undefined)}>{t("inspectBack")}</Button>
    </section>}
  </section>;
}

export function ToolReport({ count, tools }: { count: number; tools: readonly ThreadToolCall[] }) {
  const { t } = useTranslation("workbench");
  const rows = tools.flatMap(tool => {
    const paths = tool.detail?.files?.map(file => file.path).filter(path => path.trim());
    const target = paths?.join(", ") || tool.target;
    return target?.trim() ? [<p className="break-all" key={tool.toolCallId}>
      <code>{tool.name} · {target}</code>
    </p>] : [];
  });
  if (!rows.length) return null;
  return <details>
    <summary className="cursor-pointer text-section">{count ? t("inspectToolFiles", { count }) : t("inspectToolUnknown")}</summary>
    {rows}
  </details>;
}
