import { isDesktopHtml } from "@/stores/right-panel-store";
import { notifyFailure } from "@/lib/feedback-toast";
import { useCopiedValue } from "@/lib/use-copied-value";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  FolderSearch,
  Globe,
  Image as ImageIcon,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { useTabLabels } from "./tab-labels";
import { BrowserTabBody, EmptyLauncher, FileTabBody } from "./inspector-tab-views";
import {
  formatByteSize,
  supportsPreviewToggle,
  type InspectorFileContent,
  type InspectorFileFormat,
  type InspectorFileViewMode,
  type InspectorTab,
} from "./types";

const FILE_FORMAT_ICON: Record<InspectorFileFormat, typeof FileText> = {
  html: Globe,
  markdown: FileText,
  code: FileCode2,
  image: ImageIcon,
  download: Download,
};

export interface InspectorPanelProps {
  readonly diffContent?: ReactNode;
  readonly runReviewContent?: ReactNode;
  readonly memberContent?: ReactNode;
  readonly activeMemberVisible?: boolean | undefined;
  readonly resizeHandle?: ReactNode;
  readonly open: boolean;
  readonly width?: number | undefined;
  readonly modal?: boolean | undefined;
  readonly overlayHeight?: number | undefined;
  readonly tabs: readonly InspectorTab[];
  readonly activeTabId: string | null;
  readonly fileContents: Readonly<Record<string, InspectorFileContent>>;
  readonly onSelectTab: (tabId: string) => void;
  readonly onCloseTab: (tabId: string) => void;
  readonly onClosePanel: () => void;
  readonly onChangeViewMode: (tabId: string, mode: InspectorFileViewMode) => void;
  readonly onBackToSource?: (() => void) | undefined;
  readonly onRetryFile?: ((path: string) => void) | undefined;
  readonly onOpenHtml?: ((path: string) => void) | undefined;
  readonly onReloadFile?: ((path: string) => void) | undefined;
  readonly onCopyPath?: ((path: string) => void) | undefined;
  readonly onRevealFile?: ((path: string) => void) | undefined;
  readonly onQuickLaunch?: (() => void) | undefined;
  readonly renderMarkdown?: ((content: string, basePath: string) => ReactNode) | undefined;
  readonly renderStaticHtml?: ((source: string) => ReactNode) | undefined;
  readonly livePreviews?: ReactNode;
  readonly activePreviewVisible?: boolean | undefined;
}

function TabIcon({ tab }: { readonly tab: InspectorTab }) {
  if (tab.kind === "run-review") return <Activity aria-hidden="true" className="size-3.5 shrink-0" />;
  if (tab.kind === "member") return <Users aria-hidden="true" className="size-3.5 shrink-0 text-sage" />;
  if (tab.kind === "diff") return <FileCode2 aria-hidden="true" className="size-3.5 shrink-0" />;
  if (tab.kind === "browser") {
    return <Globe aria-hidden="true" className="size-3.5 shrink-0 text-blue" />;
  }
  const Icon = FILE_FORMAT_ICON[tab.format];
  return <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", tab.format === "html" ? "text-blue" : "text-secondary")} />;
}

export function InspectorPanel({
  open,
  resizeHandle, diffContent, runReviewContent, memberContent, activeMemberVisible = false,
  width = 480,
  modal,
  overlayHeight,
  tabs,
  activeTabId,
  fileContents,
  onSelectTab,
  onCloseTab,
  onClosePanel,
  onChangeViewMode,
  onBackToSource,
  onRetryFile,
  onOpenHtml,
  onReloadFile,
  onCopyPath,
  onRevealFile,
  onQuickLaunch,
  renderMarkdown,
  renderStaticHtml,
  livePreviews,
  activePreviewVisible = false,
}: InspectorPanelProps) {
  const { t } = useTranslation("workbench");
  const activeTabRef = useRef<HTMLDivElement | null>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const focusAfterTabChange = useRef(false);
  const labels = useTabLabels(tabs);
  const activeTab = tabs.find(t => t.id === activeTabId) ?? tabs[0] ?? null;
  const activeFile = activeTab?.kind === "file" ? activeTab : null;
  const activeFilePayload = activeFile ? fileContents[activeFile.path] : undefined;

  useLayoutEffect(() => {
    if (focusAfterTabChange.current) {
      focusAfterTabChange.current = false;
      if (open) (activeTabRef.current?.querySelector("button") ?? collapseRef.current)?.focus();
    }
    const group = activeTabRef.current;
    if (!open || !group) return;
    group.scrollIntoView({ block: "nearest", inline: "nearest" });
    const strip = group.parentElement;
    if (!strip) return;
    const observer = new ResizeObserver(() => {
      const focused = strip.querySelector("button:focus-visible");
      (focused?.parentElement ?? group).scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    observer.observe(strip);
    observer.observe(group);
    return () => observer.disconnect();
  }, [activeTab?.id, open, tabs.length]);

  const { copied, copy } = useCopiedValue(open && activeFile?.path);
  const handleCopy = activeFile && onCopyPath
    ? () => void copy(activeFile.path, () => onCopyPath(activeFile.path))
    : undefined;

  return (
    <div
      id="thread-inspector-panel"
      inert={!open}
      aria-hidden={!open || undefined}
      role={open && modal ? "dialog" : "complementary"}
      aria-modal={(open && modal) || undefined}
      aria-label={t("inspectorPanelLabel")}
      style={{ width: open ? width : 0, height: overlayHeight }}
      className={cn("relative z-10 flex min-h-0 max-w-full shrink-0 flex-col overflow-clip max-lg:absolute max-lg:inset-y-0 max-lg:right-0", !activeMemberVisible && "motion-width")}
    >
      <div
        className="workspace-inspector relative flex min-h-0 flex-1 flex-col border-l border-hairline bg-surface"
        style={{ width, maxWidth: "100%" }}
      >
        {resizeHandle}
        <header className="workspace-clear flex h-10 shrink-0 items-center border-b border-hairline bg-canvas">
          <fieldset
            aria-label={t("inspectorTabListLabel")}
            className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1.5 [scrollbar-width:none]"
          >
            {tabs.length === 0 ? (
              <span className="px-2 text-xs font-medium text-secondary">{t("inspectorTitle")}</span>
            ) : (
              tabs.map(tab => {
                const selected = activeTab?.id === tab.id;
                const label = labels.get(tab.id) ?? tab.title;
                return (
                  <div
                    key={tab.id}
                    ref={selected ? activeTabRef : null}
                    onFocus={event => {
                      if (event.target.matches("button:focus-visible")) {
                        event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                      }
                    }}
                    className={cn(
                      "group flex h-7 max-w-[168px] shrink-0 items-center gap-1 rounded-sm border pr-1 pl-2 text-xs transition-colors",
                      selected
                        ? "border-hairline bg-surface text-primary"
                        : "border-transparent bg-transparent text-secondary hover:bg-hover hover:text-primary",
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={selected}
                      data-inspector-tab={tab.id}
                      title={tab.kind === "file" ? tab.path : tab.kind === "browser" ? tab.url : tab.kind === "member" && tab.subtitle ? `${tab.title} · ${tab.subtitle}` : tab.title}
                      onClick={() => onSelectTab(tab.id)}
                      className="flex h-6 min-w-6 flex-1 cursor-pointer items-center gap-1.5 text-left"
                    >
                      <TabIcon tab={tab} />
                      <span className="truncate font-medium">{label}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={t("inspectorCloseTab", { title: label })}
                      onClick={e => {
                        e.stopPropagation();
                        focusAfterTabChange.current = e.currentTarget === document.activeElement;
                        onCloseTab(tab.id);
                      }}
                      className={cn(
                        "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-xs text-muted hover:bg-active hover:text-primary",
                        !selected && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                      )}
                    >
                      <X aria-hidden="true" className="size-3" />
                    </button>
                  </div>
                );
              })
            )}
          </fieldset>

          <div className="flex shrink-0 items-center border-l border-hairline px-2">
            <Tooltip content={t("inspectorCollapse")} side="bottom">
              <Button ref={collapseRef} data-overlay-close size="iconSm" aria-label={t("inspectorCollapse")} onClick={onClosePanel}>
                <X aria-hidden="true" className="size-3.5" />
              </Button>
            </Tooltip>
          </div>
        </header>

        {activeFile && (
          <div className="workspace-clear flex min-h-9 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline bg-surface px-3 py-1">
            <div className="flex min-h-5 min-w-0 flex-[1_1_18rem] flex-wrap items-center gap-x-2 gap-y-1">
              <span
                title={activeFile.path}
                className="min-w-0 flex-[1_1_5rem] truncate font-mono text-[11px] text-secondary"
              >
                {activeFile.path}
                {activeFile.revealLine !== undefined && `:${activeFile.revealLine}`}
              </span>
              {activeFilePayload?.sizeBytes !== undefined && (
                <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">
                  {formatByteSize(activeFilePayload.sizeBytes)}
                </span>
              )}
              {activeFile.originRunId && (
                <Badge tone="amber">{t("inspectorSnapshotBadge")}</Badge>
              )}
              {activeFile.format === "html" && activeFile.viewMode === "preview" && (
                <Badge tone="sage">
                  {(activeFile.staticPreview || activeFile.originRunId || activeFile.sourceThreadId || activeFilePayload?.snapshotRunId) && (
                    <ShieldCheck aria-hidden="true" className="mr-1 size-3 shrink-0" />
                  )}
                  {t((activeFile.staticPreview || activeFile.originRunId || activeFile.sourceThreadId || activeFilePayload?.snapshotRunId)
                    ? "inspectorStaticSandboxBadge"
                    : "inspectorSandboxBadge")}
                </Badge>
              )}
            </div>

            <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
              {onBackToSource && (
                <Button type="button" size="xs" variant="ghost" onClick={onBackToSource}>
                  {t("inspectorBackToSource")}
                </Button>
              )}
              {supportsPreviewToggle(activeFile.format) && !isDesktopHtml(activeFile) && (
                <fieldset
                  aria-label={t("inspectorToggleViewGroup")}
                  className="inline-flex items-center rounded-sm border border-hairline bg-canvas p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={activeFile.viewMode === "preview"}
                    onClick={() => onChangeViewMode(activeFile.id, "preview")}
                    className={cn(
                      "inline-flex h-6 cursor-pointer items-center gap-1 rounded-xs px-1.5 text-[11px] font-medium transition-colors",
                      activeFile.viewMode === "preview"
                        ? "bg-active text-primary"
                        : "text-secondary hover:text-primary",
                    )}
                  >
                    <Eye aria-hidden="true" className="size-3" />
                    {t("inspectorPreview")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeFile.viewMode === "source"}
                    onClick={() => onChangeViewMode(activeFile.id, "source")}
                    className={cn(
                      "inline-flex h-6 cursor-pointer items-center gap-1 rounded-xs px-1.5 text-[11px] font-medium transition-colors",
                      activeFile.viewMode === "source"
                        ? "bg-active text-primary"
                        : "text-secondary hover:text-primary",
                    )}
                  >
                    <Code2 aria-hidden="true" className="size-3" />
                    {t("inspectorSource")}
                  </button>
                </fieldset>
              )}

              {onOpenHtml && isDesktopHtml(activeFile) && (
                <Tooltip content={t("inspectorOpenHtml")} side="bottom">
                  <Button size="iconSm" aria-label={t("inspectorOpenHtml")} onClick={() => onOpenHtml(activeFile.path)}>
                    <Globe aria-hidden="true" className="size-3.5" />
                  </Button>
                </Tooltip>
              )}
              {onReloadFile && activeFile.format === "html" && activeFile.viewMode === "preview" && !activeFile.staticPreview && !activeFile.originRunId && !activeFile.sourceThreadId && !activeFilePayload?.snapshotRunId && (
                <Tooltip content={t("inspectorRefreshPage")} side="bottom">
                  <Button
                    size="iconSm"
                    aria-label={t("inspectorRefreshPage")}
                    onClick={() => onReloadFile(activeFile.path)}
                  >
                    <RefreshCw aria-hidden="true" className="size-3.5" />
                  </Button>
                </Tooltip>
              )}

              {onRevealFile && !activeFile.originRunId && (activeFilePayload?.status === "ready" || (onOpenHtml && isDesktopHtml(activeFile))) && <Tooltip content={t("inspectorReveal")} side="bottom">
                <Button size="iconSm" aria-label={t("inspectorReveal")} onClick={async () => {
                  try { await onRevealFile(activeFile.path); } catch { notifyFailure("revealFailed"); }
                }}>
                  <FolderSearch aria-hidden="true" className="size-3.5" />
                </Button>
              </Tooltip>}
              <Tooltip content={copied === activeFile.path ? t("inspectorCopiedPath") : t("inspectorCopyPath")} side="bottom">
                <Button
                  size="iconSm"
                  aria-label={t("inspectorCopyFilePath")}
                  className="[&_svg]:pointer-events-none"
                  disabled={!onCopyPath}
                  onClick={handleCopy}
                >
                  {copied === activeFile.path ? (
                    <Check aria-hidden="true" className="size-3.5 text-sage" />
                  ) : (
                    <Copy aria-hidden="true" className="size-3.5" />
                  )}
                </Button>
              </Tooltip>
            </div>
          </div>
        )}

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeFile && activeFilePayload?.refreshFailed && (
            <div role="alert" className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline px-3 py-1 text-xs text-danger">
              {t("inspectorFileRefreshFailed")}
              <Button size="sm" variant="outline" onClick={() => {
                if (activePreviewVisible && onReloadFile) onReloadFile(activeFile.path);
                else onRetryFile?.(activeFile.path);
              }}>{t("inspectorRetry")}</Button>
            </div>
          )}
          {livePreviews}
          {memberContent}
          {!activePreviewVisible && !activeMemberVisible && (
            !activeTab ? (
              <EmptyLauncher onQuickLaunch={onQuickLaunch && (() => {
                focusAfterTabChange.current = true;
                onQuickLaunch();
              })} />
            ) : activeTab.kind === "run-review" ? runReviewContent : activeTab.kind === "member" ? null : activeTab.kind === "diff" ? diffContent : activeTab.kind === "browser" ? (
              <BrowserTabBody tab={activeTab} />
            ) : (
              <FileTabBody
                key={activeTab.id}
                tab={activeTab}
                payload={activeFilePayload}
                onRetry={() => onRetryFile?.(activeTab.path)}
                onCopy={handleCopy}
                renderMarkdown={renderMarkdown}
                renderStaticHtml={renderStaticHtml}
              />
            )
          )}
        </div>
      </div>
    </div>
  );
}
