import { Check, ChevronRight, Copy, ExternalLink } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useTranslation } from "react-i18next";
import { diffPatchResponseSchema, runDiffSummarySchema, workspaceFileReadResponseSchema, type DiffFileStat } from "@workloom/contracts";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { buildTurnDiffTree } from "@/lib/diff-tree";
import { DiffFileBody } from "./diff-file-body";
import { DiffFileHeader } from "./diff-file-header";
import { diffDirectories } from "./diff-directories";
import { STATUS_BADGE } from "./diff-status";
import { MiniTree } from "./diff-mini-tree";
import { DiffTabView } from "./diff-tab-view";
import { InspectorPanel } from "./inspector-panel";
import { inferInspectorFileFormat } from "./types";

// The nine paths and line counts come from the isolated Git worktree.
const paths = [
  "apps/desktop/src/components/index.ts",
  "apps/desktop/src/features/usage/usage-metrics.tsx",
  "apps/desktop/src/features/usage/usage-panel.tsx",
  "apps/server/src/components/index.ts",
  "readme.md",
  "src/workspace/billing/components/formatters/formatted-computation-summary-chinese.ts",
  "src/workspace/billing/components/formatters/formatted-computation-summary-english.ts",
  "文档/读者体验/本周用量说明.md",
  "文档/读者体验/本周费用说明.md",
];
const edgeCases: DiffFileStat[] = [
  { path: "core/usage-panel.tsx", oldPath: "core/usage-view.tsx", status: "renamed", additions: 8, deletions: 3 },
  { path: "ui/zh/标题.tsx", oldPath: "ui/en/标题.tsx", status: "renamed", additions: 0, deletions: 0 },
  { path: "data/ledger-reconciliation-customer-monthly-report.json", status: "modified", additions: 12345, deletions: 3456 },
  { path: "data/ledger-reconciliation-supplier-monthly-report.json", status: "modified", additions: 12345, deletions: 3456 },
  { path: "index.ts", status: "added", additions: 1, deletions: 0 },
  { path: "lib/index.ts", status: "modified", additions: 12, deletions: 5 },
  { path: "src/lib/index.ts", status: "modified", additions: 12, deletions: 5 },
  { path: "configs/.env.example", status: "added", additions: 2, deletions: 0 },
  { path: "assets/界面 预览.png", status: "added", isBinary: true },
];

function summary(files: DiffFileStat[]) {
  return runDiffSummarySchema.parse({
    source: "git-working", files,
    total: {
      fileCount: files.length, truncated: false,
      additions: files.reduce((n, file) => n + (file.additions ?? 0), 0),
      deletions: files.reduce((n, file) => n + (file.deletions ?? 0), 0),
    },
  });
}
const working = summary(paths.map(path => ({ path, status: "added", additions: 2, deletions: 0 })));
const stress = summary(edgeCases);
const empty = summary([]);
const scenes = ["工作区", "改名与长名称", "加载中", "空列表", "读取失败"] as const;
type Scene = typeof scenes[number];
const widths = { "窄窗": 316, "默认": 400, "宽栏": 680, "最窄": 276 };
type Size = keyof typeof widths;

function sample(path: string) {
  const name = path.split("/").at(-1);
  const content = path.endsWith(".md") ? `## 阅读记录\n${path}\n` : `// ${path}\nexport const label = "${name}";\n`;
  return workspaceFileReadResponseSchema.parse({ path, content, mimeType: "text/plain", sizeBytes: new TextEncoder().encode(content).length });
}

function patch(file: DiffFileStat) {
  if (file.isBinary) return diffPatchResponseSchema.parse({ path: file.path, skipReason: "binary" });
  const lines = sample(file.path).content.trimEnd().split("\n").map(line => `+${line}`);
  return diffPatchResponseSchema.parse({ path: file.path, patch: ["@@ -0,0 +1,2 @@", ...lines].join("\n") });
}

// Frozen pre-V1 header for side-by-side review only.
function PreviousHeader({
  file, isCollapsed, copiedPath, toggleSection, onOpenSourceFile, handleCopy,
}: ComponentProps<typeof DiffFileHeader>) {
  const { t } = useTranslation("workbench");
  const statusMeta = STATUS_BADGE[file.status];
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-hairline bg-canvas px-2.5 py-1.5">
      <button
        type="button"
        aria-expanded={!isCollapsed}
        onClick={() => toggleSection(file.path)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn("size-3.5 shrink-0 text-muted transition-transform", !isCollapsed && "rotate-90")}
        />
        <Badge tone={statusMeta.tone}>{statusMeta.letter}</Badge>
        <span
          title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
          className="truncate font-mono text-xs font-medium text-primary"
        >
          {file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        </span>
        {file.status === "renamed" && (
          <Badge tone="amber">{t("diffRenamedBadge")}</Badge>
        )}
      </button>

      <div className="flex shrink-0 items-center gap-1.5">
        <span className="inline-flex gap-1 font-mono text-[11px] tabular-nums">
          {file.additions !== undefined && <span className="text-sage">+{file.additions}</span>}
          {file.deletions !== undefined && <span className="text-danger">-{file.deletions}</span>}
        </span>

        <Tooltip content={t("diffOpenSource")} side="bottom">
          <Button
            size="iconSm"
            aria-label={t("diffOpenPath", { path: file.path })}
            onClick={() => onOpenSourceFile(file.path)}
          >
            <ExternalLink aria-hidden="true" className="size-3" />
          </Button>
        </Tooltip>

        <Tooltip content={copiedPath === file.path ? t("diffCopyDone") : t("diffCopy")} side="bottom">
          <Button
            size="iconSm"
            aria-label={t("diffCopyPath", { path: file.path })}
            onClick={() => handleCopy(file.path)}
          >
            {copiedPath === file.path ? (
              <Check aria-hidden="true" className="size-3 text-sage" />
            ) : (
              <Copy aria-hidden="true" className="size-3" />
            )}
          </Button>
        </Tooltip>
      </div>
    </header>
  );
}

function Comparison({ width, scene, retry }: { width: number; scene: Scene; retry: () => void }) {
  const { t } = useTranslation("workbench");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [picked, setPicked] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [source, setSource] = useState("");
  const pair = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!picked) return;
    for (const row of pair.current?.querySelectorAll<HTMLElement>("[data-picked]") ?? []) {
      const pane = row.parentElement!;
      pane.scrollTop += row.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    }
  }, [picked]);
  const { files } = scene === "改名与长名称" ? stress : working;
  const directories = diffDirectories(files);
  const select = (path: string) => {
    setPicked(path);
    setExpanded(prev => new Set(prev).add(path));
  };
  const toggle = (path: string) => {
    const next = new Set(expanded);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setExpanded(next);
  };
  const copy = async (path: string) => {
    await navigator.clipboard.writeText(path);
    setCopied(path);
    window.setTimeout(() => setCopied(prev => prev === path ? null : prev), 1500);
  };

  if (source) {
    const file = sample(source);
    return <div className="relative mx-auto flex h-[580px] max-w-full" style={{ width }}>
      <InspectorPanel open width={width}
        tabs={[{ kind: "diff", id: "diff:working", title: "Diff", scope: "working", viewMode: "unified", revealRequestId: 0 },
          { kind: "file", id: `file:${source}`, path: source, title: source.split("/").at(-1)!, viewMode: "source", format: inferInspectorFileFormat(source) }]}
        activeTabId={`file:${source}`} fileContents={{ [source]: { status: "ready", ...file } }}
        onSelectTab={id => { if (id === "diff:working") setSource(""); }}
        onClosePanel={() => setSource("")} onCloseTab={() => setSource("")} onChangeViewMode={() => {}} onCopyPath={copy} />
    </div>;
  }

  return <div ref={pair} className="flex flex-wrap items-start justify-center gap-4">
    {["当前版", "候选版"].map(version => (
      <section key={version} aria-label={version} className="min-w-0 max-w-full" style={{ width }}>
        <h2 className="mb-2 text-ui text-secondary">{version}</h2>
        <div className="flex h-[602px] flex-col overflow-hidden border-l border-hairline bg-surface">
          {scene === "加载中" || scene === "空列表" || scene === "读取失败" ? (
            <DiffTabView scope="working" allowTurn={false} viewMode="unified"
              summaryStatus={scene === "加载中" ? "loading" : scene === "读取失败" ? "error" : "ready"}
              summary={scene === "空列表" ? empty : undefined} patches={{}} onRefresh={retry}
              onChangeScope={() => {}} onChangeViewMode={() => {}} onOpenSourceFile={setSource} />
          ) : <>
            {width < 560 && <div className="shrink-0 border-b border-hairline px-2.5 py-1">
              <Select size="sm" aria-label={t("diffTree")} placeholder={t("diffTree")} value={picked} onValueChange={select}
                options={files.map(file => ({ value: file.path, label: file.path.split("/").at(-1), description: file.path, preserveI18n: true }))} />
            </div>}
            <div className="flex min-h-0 flex-1">
              {width >= 560 && <aside aria-label={`${version} · ${t("diffTree")}`} className="w-44 shrink-0 overflow-y-auto border-r border-hairline bg-canvas/50 p-1.5">
                <MiniTree nodes={buildTurnDiffTree(files)} depth={0} activePath={picked} onSelectFile={select} />
              </aside>}
              <div className="min-w-0 flex-1 space-y-2.5 overflow-y-auto p-2.5">
                {files.map(file => {
                  const props = { file, isCollapsed: !expanded.has(file.path), copiedPath: copied, toggleSection: toggle, onOpenSourceFile: setSource, handleCopy: copy };
                  return <section key={file.path} data-picked={picked === file.path || undefined} className={cn("overflow-hidden rounded-md border bg-surface",
                    picked === file.path ? "border-strong" : "border-hairline")}>
                    {version === "当前版" ? <PreviousHeader {...props} /> : <DiffFileHeader {...props} directory={directories.get(file.path)} />}
                    {!props.isCollapsed && <DiffFileBody file={file} payload={{ ...patch(file), status: "ready" }} viewMode="unified" onOpenSourceFile={setSource} />}
                  </section>;
                })}
              </div>
            </div>
          </>}
        </div>
      </section>
    ))}
  </div>;
}

function Review() {
  const [size, setSize] = useState<Size>("窄窗");
  const [scene, setScene] = useState<Scene>("工作区");
  const width = widths[size];
  return <TooltipProvider>
    <main className="min-h-screen bg-canvas px-1 py-5 text-primary sm:px-4">
      <header className="mx-auto mb-4 flex max-w-full flex-wrap items-center justify-between gap-3" style={{ width: width * 2 + 16 }}>
        <h1 className="text-heading">Diff 文件名</h1>
        <div className="w-36">
          <Select size="sm" aria-label="场景" value={scene} onValueChange={setScene}
            options={scenes.map(value => ({ value, label: value }))} />
        </div>
        <SegmentedControl size="sm" aria-label="面板宽度" value={size} onValueChange={setSize}
          options={(Object.keys(widths) as Size[]).map(value => ({ value, label: `${value} ${widths[value]}` }))} />
      </header>
      <Comparison key={scene} width={width} scene={scene} retry={() => setScene("工作区")} />
    </main>
  </TooltipProvider>;
}

export default { title: "Design-Only/Diff File Identity", component: Review, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Review>;
export const BeforeAfter: StoryObj<typeof Review> = {};
