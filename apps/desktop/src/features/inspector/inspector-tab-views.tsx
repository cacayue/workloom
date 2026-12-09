import type { ReactNode } from "react";
import {
  AlertTriangle,
  Copy,
  FolderTree,
  GitCompareArrows,
  Globe,
  RefreshCw,
  ShieldAlert,
  Terminal,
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

const ERROR_COPY: Record<InspectorErrorCode, { title: string; detail: string; tone: "amber" | "danger" }> = {
  OUT_OF_SCOPE: {
    title: "路径超出当前工作区范围",
    detail: "仅允许预览当前线程工作区及受控产物目录内的文件。",
    tone: "danger",
  },
  TOO_LARGE: {
    title: "文件超过预览大小上限",
    detail: "当前文件大于 2 MB，请复制路径后在外部编辑器中查看。",
    tone: "amber",
  },
  BINARY: {
    title: "暂不支持预览此二进制文件",
    detail: "可复制路径后使用系统默认应用打开。",
    tone: "amber",
  },
  NOT_FOUND: {
    title: "未找到目标文件",
    detail: "文件可能已被移动或删除。",
    tone: "amber",
  },
  LOAD_FAILED: {
    title: "文件读取失败",
    detail: "读取工作区文件时发生异常，请重试。",
    tone: "danger",
  },
};

function CodeSourceView({ content, revealLine }: { readonly content: string; readonly revealLine?: number | undefined }) {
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
  return (
    <output aria-label="正在加载文件" className="block space-y-3 p-4">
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
  code,
  detail,
  onRetry,
  onCopy,
}: {
  readonly path: string;
  readonly code: InspectorErrorCode;
  readonly detail?: string | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onCopy?: (() => void) | undefined;
}) {
  const meta = ERROR_COPY[code];
  const Icon = code === "OUT_OF_SCOPE" ? ShieldAlert : AlertTriangle;
  return (
    <div role="alert" className="flex h-full flex-col items-center justify-center p-6 text-center">
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-md border border-hairline bg-subtle/60 p-5">
        <Icon aria-hidden="true" className={cn("size-5", meta.tone === "danger" ? "text-danger" : "text-amber")} />
        <div className="space-y-1">
          <p className="text-sm font-medium text-primary">{meta.title}</p>
          <p className="text-xs leading-relaxed text-secondary">{detail || meta.detail}</p>
        </div>
        <code className="max-w-full truncate rounded-sm border border-hairline bg-surface px-2 py-1 font-mono text-[11px] text-muted">
          {path}
        </code>
        <div className="flex items-center gap-2 pt-1">
          {code === "LOAD_FAILED" && onRetry && (
            <Button size="sm" variant="ink" onClick={onRetry}>
              <RefreshCw aria-hidden="true" className="size-3.5" />
              重试
            </Button>
          )}
          {onCopy && (
            <Button size="sm" variant="outline" onClick={onCopy}>
              <Copy aria-hidden="true" className="size-3.5" />
              复制路径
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
  const items: readonly {
    key: "files" | "diff" | "browser" | "terminal";
    kbd: string;
    title: string;
    desc: string;
    icon: typeof FolderTree;
    badge?: string;
  }[] = [
    { key: "files", kbd: "F", title: "工作区文件", desc: "浏览当前线程工作区文件与文档", icon: FolderTree },
    { key: "diff", kbd: "D", title: "代码变更 Diff", desc: "查看未提交修改与逐行差异", icon: GitCompareArrows },
    { key: "browser", kbd: "B", title: "内置预览浏览器", desc: "预览本地开发服务与网页", icon: Globe, badge: "后续" },
    { key: "terminal", kbd: "T", title: "工作区终端", desc: "在当前 Worktree 中执行命令", icon: Terminal, badge: "后续" },
  ];

  return (
    <div className="flex h-full flex-col justify-center p-5">
      <div className="mx-auto w-full max-w-sm space-y-3">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-primary">打开工作面</h3>
          <p className="text-xs text-secondary">点击对话中的文件链接，或选择下方入口展开辅助视图。</p>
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
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-hairline bg-canvas px-2.5">
        <Badge tone="blue">预览</Badge>
        <div className="flex min-w-0 flex-1 items-center rounded-sm border border-hairline bg-surface px-2 py-1 font-mono text-[11px] text-secondary">
          <span className="truncate">{tab.url}</span>
        </div>
        <Button size="iconSm" aria-label="刷新页面" disabled>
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
}: {
  readonly tab: InspectorFileTab;
  readonly payload: InspectorFileContent | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onCopy?: (() => void) | undefined;
  readonly renderMarkdown?: ((content: string, basePath: string) => ReactNode) | undefined;
}) {
  if (!payload || payload.status === "loading") {
    return <FileLoadingSkeleton />;
  }
  if (payload.status === "error") {
    return (
      <FileErrorState
        path={tab.path}
        code={payload.errorCode ?? "LOAD_FAILED"}
        detail={payload.errorMessage}
        onRetry={onRetry}
        onCopy={onCopy}
      />
    );
  }

  const content = payload.content ?? "";

  if (tab.format === "html" && tab.viewMode === "preview") {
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
