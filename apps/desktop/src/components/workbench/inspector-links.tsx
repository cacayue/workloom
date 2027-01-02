import type { ReactNode } from "react";
import { notifyFailure } from "@/lib/feedback-toast";
import i18next from "i18next";
import { FileLinkChip } from "@/features/inspector/file-link-chip";
import { downloadWorkspaceFile, classifyLinkTarget, inferInspectorFileFormat, workspaceAssetUrl, resolveRelativeFilePath, rewriteMarkdownFileUri } from "@/lib/workspace-links";
import { memberTabId, useRightPanelStore } from "@/stores/right-panel-store";

export function panelLinks(panelId?: string, root?: string | null, snapshot?: string) {
  function canOpenHtml(threadId: string) {
    return !!window.workloomDesktop && !!panelId && panelId !== "__draft__" && panelId === threadId && !snapshot;
  }

  function openHtml(path: string) {
    const desktop = window.workloomDesktop;
    if (!desktop || !panelId || panelId === "__draft__" || snapshot) return notifyFailure("htmlOpenFailed");
    const prefix = root && root.replaceAll("\\", "/").replace(/\/?$/, "/");
    const relative = prefix && path.startsWith(prefix) ? path.slice(prefix.length) : path;
    const trigger = document.activeElement;
    return desktop.openHtml(panelId, relative).catch(() => notifyFailure("htmlOpenFailed", trigger));
  }

  function open(path: string, threadId: string, line?: number, source = false) {
    const format = inferInspectorFileFormat(path);

    const targetPanelId = panelId || threadId || "__draft__";
    const isMemberSource = Boolean(panelId && panelId !== threadId);
    const panel = useRightPanelStore.getState().byThreadId[targetPanelId];
    const active = panel?.tabs.find(item => item.id === panel.activeTabId);
    const currentHtml = format === "html" && canOpenHtml(threadId);
    if (currentHtml && line === undefined && !source) {
      return openHtml(path);
    }
    const turn = !isMemberSource && !currentHtml && active?.kind === "diff" && active.scope === "turn" ? active : undefined;
    const originTabId = isMemberSource
      ? (active?.kind === "member" && active.childThreadId === threadId ? active.id : memberTabId(threadId))
      : snapshot ? undefined : turn?.id;
    const originRunId = snapshot ?? turn?.runId;
    if (format === "download") {
      const url = workspaceAssetUrl(threadId, path, "workspace-file/download");
      return downloadWorkspaceFile(originRunId ? url + "&" + new URLSearchParams({ runId: originRunId }) : url);
    }
    return useRightPanelStore.getState().openFileTab(
      targetPanelId,
      path,
      line,
      isMemberSource ? threadId : undefined,
      isMemberSource || originRunId
        ? { originTabId, ...(originRunId && { originRunId }), staticPreview: format === "html" }
        : undefined,
    );

  }

  return {
    open,
    openHtml,
    canOpenHtml,
    transform: rewriteMarkdownFileUri,
    render(href: string, children: ReactNode, threadId: string, basePath?: string) {
      const target = classifyLinkTarget(href ?? "");
      if (target.kind === "file") {
        const path = basePath ? resolveRelativeFilePath(basePath, target.path) : target.path;
        const memberSourceThreadId = panelId && panelId !== threadId ? threadId : undefined;
        return <FileLinkChip key={JSON.stringify([panelId, threadId, path, target.line])} path={path} label={typeof children === "string" ? children : path} {...(target.line && { line: target.line })}
          memberSourceThreadId={memberSourceThreadId}
          onSource={canOpenHtml(threadId) && inferInspectorFileFormat(path) === "html" && !target.line ? () => open(path, threadId, undefined, true) : undefined}
          onOpen={(value, line) => open(value, threadId, line)} />;
      }
      if (target.kind === "unsupported") return <span aria-disabled="true" className="text-muted underline decoration-dotted" title={i18next.t("workbench:inspectorUnsupported")}>{children}</span>;
      return <a href={target.url} target={target.kind === "http" ? "_blank" : undefined} rel="noreferrer noopener">{children}</a>;
    },
  };
}
export const inspectorLinks = panelLinks();
