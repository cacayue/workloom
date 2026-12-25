import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Copy,
  FolderTree,
  GitCompareArrows,
  Globe,
  Terminal,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/cn";
import type {
  InspectorBrowserTab,
  InspectorErrorCode,
  InspectorFileContent,
  InspectorFileTab,
} from "./types";

const ERROR_KEYS: Record<
  InspectorErrorCode,
  {
    title: "inspectorErrorOutOfScopeTitle" | "inspectorErrorTooLargeTitle" | "inspectorErrorBinaryTitle" | "inspectorErrorNotFoundTitle" | "inspectorErrorLoadFailedTitle";
    detail: "inspectorErrorOutOfScopeDetail" | "inspectorErrorTooLargeDetail" | "inspectorErrorBinaryDetail" | "inspectorErrorNotFoundDetail" | "inspectorErrorLoadFailedDetail";
    tone: "amber" | "danger";
  }
> = {
  OUT_OF_SCOPE: {
    title: "inspectorErrorOutOfScopeTitle",
    detail: "inspectorErrorOutOfScopeDetail",
    tone: "danger",
  },
  TOO_LARGE: {
    title: "inspectorErrorTooLargeTitle",
    detail: "inspectorErrorTooLargeDetail",
    tone: "amber",
  },
  BINARY: {
    title: "inspectorErrorBinaryTitle",
    detail: "inspectorErrorBinaryDetail",
    tone: "amber",
  },
  NOT_FOUND: {
    title: "inspectorErrorNotFoundTitle",
    detail: "inspectorErrorNotFoundDetail",
    tone: "amber",
  },
  LOAD_FAILED: {
    title: "inspectorErrorLoadFailedTitle",
    detail: "inspectorErrorLoadFailedDetail",
    tone: "danger",
  },
};

function CodeSourceView({ content, revealLine }: { readonly content: string; readonly revealLine?: number | undefined }) {
  const selected = useRef<HTMLTableRowElement>(null);
  useEffect(() => { selected.current?.scrollIntoView({ block: "nearest" }); }, [content, revealLine]);
  const lines = content.split("\n");
  return (
    <div className="h-full overflow-auto bg-surface font-mono text-xs leading-6">
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, idx) => {
            const lineNumber = idx + 1;
            return (
              <tr
                key={lineNumber}
                ref={revealLine === lineNumber ? selected : undefined}
                data-line={lineNumber}
                className={cn(revealLine === lineNumber && "bg-blue-soft")}
              >
                <td className="w-11 select-none border-r border-hairline px-2.5 text-right align-top text-[11px] text-muted tabular-nums">
                  {lineNumber}
                </td>
                <td className="whitespace-pre px-3 text-primary">{line || " "}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FileLoadingSkeleton() {
  const { t } = useTranslation("workbench");
  return (
    <output aria-label={t("inspectorLoadingFile")} className="block space-y-3 p-4">
      <div className="h-4 w-2/5 animate-pulse rounded-sm bg-subtle" />
      <div className="h-3 w-full animate-pulse rounded-sm bg-subtle" />
      <div className="h-3 w-11/12 animate-pulse rounded-sm bg-subtle" />
      <div className="h-3 w-4/5 animate-pulse rounded-sm bg-subtle" />
      <div className="h-24 w-full animate-pulse rounded-sm bg-subtle" />
    </output>
  );
}

function FileErrorState({
  path,
  code, downloadUrl,
  onRetry,
  onCopy,
}: {
  readonly path: string;
  readonly downloadUrl?: string | undefined;
  readonly code: InspectorErrorCode;
  readonly onRetry?: (() => void) | undefined;
  readonly onCopy?: (() => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const meta = ERROR_KEYS[code];
  const Icon = code === "OUT_OF_SCOPE" ? ShieldAlert : AlertTriangle;
  return (
    <div role="alert" className="flex h-full flex-col items-center justify-center p-6 text-center">
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-md border border-hairline bg-subtle/60 p-5">
        <Icon aria-hidden="true" className={cn("size-5", meta.tone === "danger" ? "text-danger" : "text-amber")} />
        <div className="space-y-1">
          <p className="text-sm font-medium text-primary">{t(meta.title)}</p>
          <p className="text-xs leading-relaxed text-secondary">{t(meta.detail)}</p>
        </div>
        <code className="max-w-full truncate rounded-sm border border-hairline bg-surface px-2 py-1 font-mono text-[11px] text-muted">
          {path}
        </code>
        <div className="flex items-center gap-2 pt-1">
          {code === "LOAD_FAILED" && onRetry && (
            <Button size="sm" variant="ink" onClick={onRetry}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
              {t("inspectorRetry")}
            </Button>
          )}
          {(code === "BINARY" || code === "TOO_LARGE") && downloadUrl && <a className="underline" download href={downloadUrl}>{t("inspectorDownload")}</a>}
          {onCopy && (
            <Button size="sm" variant="outline" onClick={onCopy}>
              <Copy aria-hidden="true" className="size-3.5" />
              {t("inspectorCopyPath")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmptyLauncher({
  onQuickLaunch,
}: {
  readonly onQuickLaunch?: ((action: "files" | "diff" | "browser" | "terminal") => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const items: readonly {
    key: "files" | "diff" | "browser" | "terminal";
    kbd: string;
    title: string;
    desc: string;
    icon: typeof FolderTree;
    badge?: string;
  }[] = [
    { key: "files", kbd: "F", title: t("inspectorLauncherFilesTitle"), desc: t("inspectorLauncherFilesDesc"), icon: FolderTree },
    { key: "diff", kbd: "D", title: t("inspectorLauncherDiffTitle"), desc: t("inspectorLauncherDiffDesc"), icon: GitCompareArrows },
    { key: "browser", kbd: "B", title: t("inspectorLauncherBrowserTitle"), desc: t("inspectorLauncherBrowserDesc"), icon: Globe, badge: t("inspectorLauncherSoon") },
    { key: "terminal", kbd: "T", title: t("inspectorLauncherTerminalTitle"), desc: t("inspectorLauncherTerminalDesc"), icon: Terminal, badge: t("inspectorLauncherSoon") },
  ];

  return (
    <div className="flex h-full flex-col justify-center p-5">
      <div className="mx-auto w-full max-w-sm space-y-3">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-primary">{t("inspectorLauncherTitle")}</h3>
          <p className="text-xs text-secondary">{t("inspectorLauncherHint")}</p>
        </div>
        <div className="space-y-1.5">
          {items.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onQuickLaunch?.(item.key)}
                className="motion-interactive flex w-full cursor-pointer items-center gap-3 rounded-md border border-hairline bg-surface px-3 py-2.5 text-left hover:border-strong hover:bg-hover"
              >
                <Icon aria-hidden="true" className="size-4 shrink-0 text-secondary" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-primary">{item.title}</span>
                    {item.badge && <Badge tone="neutral">{item.badge}</Badge>}
                  </div>
                  <p className="truncate text-[11px] text-muted">{item.desc}</p>
                </div>
                <Kbd>{item.kbd}</Kbd>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function BrowserTabBody({ tab }: { readonly tab: InspectorBrowserTab }) {
  const { t } = useTranslation("workbench");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-hairline bg-canvas px-2.5">
        <Badge tone="blue">{t("inspectorPreview")}</Badge>
        <div className="flex min-w-0 flex-1 items-center rounded-sm border border-hairline bg-surface px-2 py-1 font-mono text-[11px] text-secondary">
          <span className="truncate">{tab.url}</span>
        </div>
        <Button size="iconSm" aria-label={t("inspectorRefreshPage")} disabled>
          <RefreshCw aria-hidden="true" className="size-3.5" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 bg-canvas">
        {tab.previewHtml ? (
          <iframe
            title={tab.title}
            sandbox="allow-scripts"
            srcDoc={tab.previewHtml}
            className="h-full w-full border-0 bg-white"
          />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-xs text-muted">
            {tab.url}
          </div>
        )}
      </div>
    </div>
  );
}

export function FileTabBody({
  tab,
  payload,
  onRetry,
  onCopy,
  renderMarkdown,
  renderStaticHtml,
}: {
  readonly tab: InspectorFileTab;
  readonly payload: InspectorFileContent | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onCopy?: (() => void) | undefined;
  readonly renderMarkdown?: ((content: string, basePath: string) => ReactNode) | undefined;
  readonly renderStaticHtml?: ((source: string) => ReactNode) | undefined;
}) {
  if (!payload || payload.status === "loading") {
    return <FileLoadingSkeleton />;
  }
  if (payload.status === "error") {
    return (
      <FileErrorState
        path={tab.path}
        downloadUrl={payload.downloadUrl}
        code={payload.errorCode ?? "LOAD_FAILED"}
        onRetry={onRetry}
        onCopy={onCopy}
      />
    );
  }

  if (payload.imageUrl) return <ImagePreview key={payload.imageUrl} src={payload.imageUrl} path={tab.path} />;
  const content = payload.content ?? "";

  if (tab.format === "html" && tab.viewMode === "preview") {
    const forceStatic = Boolean(tab.staticPreview || tab.originRunId || tab.sourceThreadId || payload.snapshotRunId);
    if (forceStatic) {
      if (renderStaticHtml) return <>{renderStaticHtml(content)}</>;
      return (
        <iframe
          title={tab.title}
          sandbox=""
          referrerPolicy="no-referrer"
          srcDoc={`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;"><pre>${content.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</pre>`}
          className="block h-full w-full border-0 bg-white"
        />
      );
    }
    if (payload.previewUrl) {
      return (
        <iframe
          key={payload.previewUrl}
          title={tab.title}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          src={payload.previewUrl}
          className="h-full w-full border-0 bg-white"
        />
      );
    }
    return (
      <iframe
        title={tab.title}
        sandbox="allow-scripts"
        srcDoc={content}
        className="h-full w-full border-0 bg-white"
      />
    );
  }

  if (tab.format === "markdown" && tab.viewMode === "preview") {
    return (
      <div className="h-full overflow-y-auto bg-surface px-5 py-4">
        {renderMarkdown ? (
          renderMarkdown(content, tab.path)
        ) : (
          <article className="prose-sm max-w-none space-y-3 text-sm leading-relaxed text-primary">
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-primary">{content}</pre>
          </article>
        )}
      </div>
    );
  }

  return <CodeSourceView content={content} revealLine={tab.revealLine} />;
}

function ImagePreview({ src, path }: { src: string; path: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? <FileErrorState path={path} code="LOAD_FAILED" onRetry={() => setFailed(false)} />
    : <figure className="grid h-full place-content-center gap-2 overflow-auto p-4"><figcaption className="break-all text-xs text-secondary">{path}</figcaption>
      <img className="max-h-full max-w-full rounded-sm border border-hairline object-contain" src={src} alt={path} onError={() => setFailed(true)} /></figure>;
}
