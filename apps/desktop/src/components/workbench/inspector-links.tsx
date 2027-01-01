import type { ReactNode } from "react";
import i18next from "i18next";
import { FileLinkChip } from "@/features/inspector/file-link-chip";
import { downloadWorkspaceFile, classifyLinkTarget, inferInspectorFileFormat, workspaceAssetUrl, resolveRelativeFilePath, rewriteMarkdownFileUri } from "@/lib/workspace-links";
import { memberTabId, useRightPanelStore } from "@/stores/right-panel-store";

export function panelLinks(panelId?: string) {
  function open(path: string, threadId: string, line?: number) {
    const format = inferInspectorFileFormat(path);

    const targetPanelId = panelId || threadId || "__draft__";
    const isMemberSource = Boolean(panelId && panelId !== threadId);
    const panel = useRightPanelStore.getState().byThreadId[targetPanelId];
    const active = panel?.tabs.find(item => item.id === panel.activeTabId);
    const originTabId = isMemberSource
      ? (active?.kind === "member" && active.childThreadId === threadId ? active.id : memberTabId(threadId))
      : (active?.kind === "diff" && active.scope === "turn" && active.runId ? active.id : undefined);
    const originRunId = !isMemberSource && active?.kind === "diff" && active.scope === "turn" ? active.runId : undefined;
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
    transform: rewriteMarkdownFileUri,
    render(href: string, children: ReactNode, threadId: string, basePath?: string) {
      const target = classifyLinkTarget(href ?? "");
      if (target.kind === "file") {
        const path = basePath ? resolveRelativeFilePath(basePath, target.path) : target.path;
        const memberSourceThreadId = panelId && panelId !== threadId ? threadId : undefined;
        return <FileLinkChip key={JSON.stringify([panelId, threadId, path, target.line])} path={path} label={typeof children === "string" ? children : path} {...(target.line && { line: target.line })}
          memberSourceThreadId={memberSourceThreadId}
          onOpen={(value, line) => open(value, threadId, line)} />;
      }
      if (target.kind === "unsupported") return <span aria-disabled="true" className="text-muted underline decoration-dotted" title={i18next.t("workbench:inspectorUnsupported")}>{children}</span>;
      return <a href={target.url} target={target.kind === "http" ? "_blank" : undefined} rel="noreferrer noopener">{children}</a>;
    },
  };
}
export const inspectorLinks = panelLinks();
