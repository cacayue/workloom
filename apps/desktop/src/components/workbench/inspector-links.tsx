import type { ReactNode } from "react";
import i18next from "i18next";
import { FileLinkChip } from "@/features/inspector/file-link-chip";
import { classifyLinkTarget, inferInspectorFileFormat, workspaceAssetUrl, resolveRelativeFilePath, rewriteMarkdownFileUri } from "@/lib/workspace-links";
import { useRightPanelStore } from "@/stores/right-panel-store";

export function panelLinks(panelId?: string) {
  function open(path: string, threadId: string, line?: number) {
    if (inferInspectorFileFormat(path) !== "download") return useRightPanelStore.getState().openFileTab(panelId || threadId || "__draft__", path, line, panelId && panelId !== threadId ? threadId : undefined);
    const link = document.createElement("a");
    link.href = workspaceAssetUrl(threadId, path, "workspace-file/download");
    link.download = "";
    link.click();
  }

  return {
    open,
    transform: rewriteMarkdownFileUri,
    render(href: string, children: ReactNode, threadId: string, basePath?: string) {
      const target = classifyLinkTarget(href ?? "");
      if (target.kind === "file") {
        const path = basePath ? resolveRelativeFilePath(basePath, target.path) : target.path;
        return <FileLinkChip path={path} label={typeof children === "string" ? children : path} {...(target.line && { line: target.line })}
          onOpen={(value, line) => open(value, threadId, line)} />;
      }
      if (target.kind === "unsupported") return <span aria-disabled="true" className="text-muted underline decoration-dotted" title={i18next.t("workbench:inspectorUnsupported")}>{children}</span>;
      return <a href={target.url} target={target.kind === "http" ? "_blank" : undefined} rel="noreferrer noopener">{children}</a>;
    },
  };
}
export const inspectorLinks = panelLinks();
