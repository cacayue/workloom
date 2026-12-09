import type { ReactNode } from "react";
import { FileLinkChip } from "@/features/inspector/file-link-chip";
import { classifyLinkTarget, resolveRelativeFilePath, rewriteMarkdownFileUri } from "@/features/inspector/lib/link-classify";
import { useRightPanelStore } from "@/stores/right-panel-store";

export const inspectorLinks = {
  transform: rewriteMarkdownFileUri,
  render(href: string, children: ReactNode, threadId: string, basePath?: string) {
    const target = classifyLinkTarget(href ?? "");
    if (target.kind === "file") {
      const path = basePath ? resolveRelativeFilePath(basePath, target.path) : target.path;
      return <FileLinkChip path={path} label={typeof children === "string" ? children : path} {...(target.line && { line: target.line })}
        onOpen={(value, line) => useRightPanelStore.getState().openFileTab(threadId || "__draft__", value, line)} />;
    }
    if (target.kind === "unsupported") return <>{children}</>;
    return <a href={target.url} target={target.kind === "http" ? "_blank" : undefined} rel="noreferrer noopener">{children}</a>;
  },
};
