import type { ThreadBinding } from "@workloom/contracts";
import { DiffReview } from "./diff-review";
import type { ComponentType, ReactNode } from "react";
import { emptyPanel, useRightPanelStore } from "@/stores/right-panel-store";
import { useUiStore } from "@/stores/ui-store";
import { useWorkspaceFile } from "./api/use-workspace-file";
import { InspectorPanel } from "./inspector-panel";

export function ThreadInspectorSurface({ binding, threadKey, modal, restoreFocus, Handle, renderMarkdown }: { binding: ThreadBinding; threadKey: string; modal: boolean; restoreFocus: () => void; Handle: ComponentType; renderMarkdown: (content: string, path: string) => ReactNode }) {
  const panel = useRightPanelStore(s => s.byThreadId[threadKey] ?? emptyPanel);
  const actions = useRightPanelStore.getState();
  const width = useUiStore(s => s.rightSurfaceWidth);
  const tab = panel.tabs.find(t => t.id === panel.activeTabId);
  const path = tab?.kind === "file" && panel.open ? tab.path : undefined;
  const { content, retry } = useWorkspaceFile(threadKey, binding, path);
  return <InspectorPanel {...panel} modal={modal} width={width} resizeHandle={panel.open && <Handle />}
    onQuickLaunch={action => { if (action === "diff") actions.openDiffTab(threadKey, "working"); }}
    diffContent={panel.open && tab?.kind === "diff" && <DiffReview key={threadKey + tab.id} threadId={threadKey} tab={tab} narrow={width < 560} />}
    fileContents={path ? { [path]: content } : {}} onRetryFile={retry} onCopyPath={value => void navigator.clipboard.writeText(value)}
    onRevealFile={window.workloomDesktop && threadKey !== "__draft__" ? value => void window.workloomDesktop?.revealFile(threadKey, value) : undefined}
    onClosePanel={() => { actions.setPanelOpen(threadKey, false); restoreFocus(); }}
    onCloseTab={id => actions.closeTab(threadKey, id)} onSelectTab={id => actions.selectTab(threadKey, id)}
    onChangeViewMode={(id, mode) => actions.setFileViewMode(threadKey, id, mode)}
    renderMarkdown={renderMarkdown} />;
}
