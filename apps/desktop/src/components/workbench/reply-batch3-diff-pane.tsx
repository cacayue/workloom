import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import type { DiffPatchResponse } from "@workloom/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { DiffFileBody } from "@/features/inspector/diff-file-body";
import { cn } from "@/lib/cn";
import { parseUnifiedDiff, toSplitDiffRows } from "@/lib/diff-tree";
import type { Batch3TurnDiff } from "./reply-batch3-diff-fixtures";
import { ReviewFile } from "./review-file";
import "./stream-review.css";

function HistoricalImagePreview({
  image,
}: {
  image: NonNullable<Batch3TurnDiff["imagePreview"]>;
}) {
  return (
    <div className="space-y-3 p-3" data-image-diff={image.path}>
      <div className="grid gap-3 @md:grid-cols-2">
        {[
          { label: image.beforeLabel, after: false },
          { label: image.afterLabel, after: true },
        ].map(({ label, after }) => (
          <figure
            key={label}
            className="overflow-hidden rounded-lg border border-hairline bg-canvas"
          >
            <figcaption className="flex items-center justify-between border-b border-hairline bg-subtle px-2.5 py-1.5 text-xs text-secondary">
              <span>{label}</span>
              <span className="font-mono text-[10px] text-muted">
                {after ? "b42f891" : "a10c2e4"}
              </span>
            </figcaption>
            <svg
              viewBox="0 0 280 140"
              aria-label={`${label}：${image.path}`}
              className="block w-full bg-surface text-sage"
            >
              <rect x="14" y="14" width="252" height="22" rx="4" fill="currentColor" opacity="0.12" />
              <text x="24" y="29" fontSize="10" fill="currentColor" fontFamily="system-ui, sans-serif">
                {after ? "退款导出 · 游标分批（6.2s）" : "退款导出 · 全表拉取（48s 超时）"}
              </text>
              {after ? (
                <>
                  <rect x="14" y="46" width="120" height="32" rx="5" fill="currentColor" opacity="0.18" />
                  <rect x="146" y="46" width="120" height="32" rx="5" fill="currentColor" opacity="0.28" />
                  <rect x="14" y="88" width="252" height="38" rx="5" fill="currentColor" opacity="0.12" />
                </>
              ) : (
                <>
                  <rect x="14" y="46" width="252" height="18" rx="4" fill="currentColor" opacity="0.14" />
                  <rect x="14" y="72" width="252" height="18" rx="4" fill="currentColor" opacity="0.14" />
                  <rect x="14" y="98" width="180" height="18" rx="4" fill="currentColor" opacity="0.22" />
                </>
              )}
            </svg>
          </figure>
        ))}
      </div>
      <p className="text-[11px] text-muted">{image.caption}</p>
    </div>
  );
}

function Batch3PatchLines({
  patch,
  split,
  wrap,
  anchorSentence,
}: {
  patch: string;
  split: boolean;
  wrap: boolean;
  anchorSentence: string;
}) {
  const lines = useMemo(() => parseUnifiedDiff(patch), [patch]);
  const headerLines = useMemo(
    () =>
      patch
        .split("\n")
        .filter((line) => line.startsWith("rename ") || line.startsWith("similarity ")),
    [patch],
  );
  const digits = Math.max(
    2,
    ...lines.map((l) => String(Math.max(l.oldLine ?? 0, l.newLine ?? 0)).length),
  );
  const anchorToken = anchorSentence.trim();
  const numCell = (n?: number) => (
    <td
      className="select-none border-r border-hairline text-right text-muted tabular-nums"
      style={{ width: `calc(${digits}ch + 12px)`, whiteSpace: "nowrap" }}
    >
      {n ?? ""}
    </td>
  );
  const codeCell = (kind?: string, text?: string) => {
    const isAnchor = !!anchorToken && !!text && text.includes(anchorToken);
    return (
      <td
        aria-label={text || "空行"}
        className={cn(
          kind === "add" && "bg-sage-soft/60",
          kind === "del" && "bg-danger-soft/60",
          isAnchor && "ring-1 ring-inset ring-amber/50",
        )}
      >
        <div className="flex">
          <span className="w-[2ch] shrink-0 select-none text-muted">
            {kind === "add" ? "+" : kind === "del" ? "−" : ""}
          </span>
          <span className={cn("min-w-0", wrap && "break-words")}>{text || " "}</span>
        </div>
      </td>
    );
  };
  const hunkCell = (text?: string) => (
    <td colSpan={split ? 4 : 3} className="bg-subtle font-mono text-secondary">
      {text}
    </td>
  );

  return (
    <div className="overflow-x-auto">
      {headerLines.length > 0 && (
        <div className="border-b border-hairline bg-subtle/70 px-2.5 py-1 font-mono text-[11px] text-secondary">
          {headerLines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      )}
      {!wrap && (
        <small className="sticky left-0 block bg-canvas px-2 py-0.5 text-[11px] text-secondary">
          原行 · 可横向滚动 →
        </small>
      )}
      <table
        className={cn(
          "review-lines",
          wrap ? "table-fixed whitespace-pre-wrap" : "whitespace-pre",
        )}
      >
        <colgroup>
          {(split ? [true, false, true, false] : [true, true, false]).map((num, i) => (
            <col key={i} style={num ? { width: `calc(${digits}ch + 12px)` } : undefined} />
          ))}
        </colgroup>
        <tbody>
          {split
            ? toSplitDiffRows(lines).map((row, idx) => (
                <tr key={idx}>
                  {row.kind === "hunk" ? (
                    hunkCell(row.hunkText)
                  ) : (
                    <>
                      {numCell(row.left?.line)}
                      {codeCell(row.left?.kind, row.left?.text)}
                      {numCell(row.right?.line)}
                      {codeCell(row.right?.kind, row.right?.text)}
                    </>
                  )}
                </tr>
              ))
            : lines.map((line, idx) => (
                <tr key={idx}>
                  {line.kind === "hunk" ? (
                    hunkCell(line.text)
                  ) : (
                    <>
                      {numCell(line.oldLine)}
                      {numCell(line.newLine)}
                      {codeCell(line.kind, line.text)}
                    </>
                  )}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}

export function Batch3DiffPane({
  turn,
  truncated,
  selectedPath,
  onSelectPath,
  simulateError,
  onRetryError,
  onSwitchTurn,
  otherTurn,
  onOpenTurnReport,
  scrollPositions,
}: {
  turn: Batch3TurnDiff;
  truncated: boolean;
  selectedPath: string;
  onSelectPath: (path: string) => void;
  simulateError: boolean;
  onRetryError: () => void;
  onSwitchTurn: (runId: string) => void;
  otherTurn: Batch3TurnDiff;
  onOpenTurnReport?: (() => void) | undefined;
  scrollPositions: React.MutableRefObject<Map<string, number>>;
}) {
  const paneRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const [split, setSplit] = useState(false);
  const [wrap, setWrap] = useState(true);

  const summary = truncated ? turn.truncatedSummary : turn.summary;
  const activePath = summary.files.some((f) => f.path === selectedPath)
    ? selectedPath
    : summary.files[0]!.path;
  const activeFile = summary.files.find((f) => f.path === activePath)!;
  const patchPayload: DiffPatchResponse | undefined = turn.patches[activePath];
  const scrollKey = `${turn.runId}:${activePath}`;

  useLayoutEffect(() => {
    const node = paneRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWide(node.offsetWidth >= 560));
    observer.observe(node);
    setWide(node.offsetWidth >= 560);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = scrollPositions.current.get(scrollKey) ?? 0;
  }, [scrollKey, scrollPositions]);

  const isImage = turn.imagePreview?.path === activePath;
  const isTurnReport = !!turn.reportFile && activePath === turn.reportFile.path;

  return (
    <div
      ref={paneRef}
      data-diff-pane={turn.runId}
      data-diff-path={activePath}
      className="flex min-h-0 flex-1 flex-col bg-surface"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline bg-subtle/60 px-2.5 py-1.5 text-[11px]">
        <Badge tone={turn.runId === "run-turn-1" ? "amber" : "blue"}>
          {turn.shortLabel}
        </Badge>
        <span className="font-mono text-muted">
          {turn.baseRef}..{turn.headRef}
        </span>
        <Button
          type="button"
          size="xs"
          variant="outline"
          className="ml-auto"
          onClick={() => onSwitchTurn(otherTurn.runId)}
        >
          切到{otherTurn.shortLabel}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline px-2.5 py-1.5 text-xs">
        {!wide ? (
          <SettingsSelect
            aria-label="定位变更文件"
            className="h-9 min-w-0 flex-1 [&_span[data-i18n-preserve]]:w-full [&_span[data-i18n-preserve]>span]:w-full"
            value={activePath}
            onValueChange={onSelectPath}
            options={summary.files.map((file) => ({
              value: file.path,
              textValue: file.oldPath ? `${file.oldPath} -> ${file.path}` : file.path,
              preserveI18n: true,
              label: <ReviewFile file={file} />,
            }))}
          />
        ) : (
          <span className="mr-auto text-secondary tabular-nums">
            {summary.files.length} 个文件
          </span>
        )}
        <Button type="button" size="xs" variant="ghost" onClick={() => setWrap((v) => !v)}>
          {wrap ? "原行" : "换行"}
        </Button>
        {wide && (
          <Button type="button" size="xs" variant="outline" onClick={() => setSplit((v) => !v)}>
            {split ? "统一" : "并排"}
          </Button>
        )}
        {isTurnReport && onOpenTurnReport && (
          <Button type="button" size="xs" variant="secondary" onClick={onOpenTurnReport}>
            预览报告
          </Button>
        )}
      </div>

      {summary.total.truncated && (
        <div
          role="note"
          className="flex flex-wrap items-center gap-2 border-b border-hairline bg-amber-soft/35 px-2.5 py-1 text-[11px] text-amber"
        >
          <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
          <span>
            已显示 {summary.files.length} / {summary.total.fileCount} 个变更文件
          </span>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {wide && (
          <nav
            aria-label={`${turn.shortLabel}变更文件`}
            className="w-48 shrink-0 overflow-auto border-r border-hairline bg-canvas/40 p-1"
          >
            {summary.files.map((file) => (
              <button
                key={file.path}
                type="button"
                aria-pressed={activePath === file.path}
                onClick={() => onSelectPath(file.path)}
                className="block w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-hover aria-pressed:bg-active focus-visible:outline-1 focus-visible:outline-offset-1"
              >
                <ReviewFile file={file} />
              </button>
            ))}
          </nav>
        )}

        <div
          ref={scrollRef}
          onScroll={(e) => scrollPositions.current.set(scrollKey, e.currentTarget.scrollTop)}
          className="@container min-w-0 flex-1 overflow-auto"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-hairline bg-canvas/60 px-2.5 py-1.5 text-[11px] text-secondary">
            <span className="font-mono font-medium text-primary">
              {activeFile.oldPath ? `${activeFile.oldPath} → ${activeFile.path}` : activeFile.path}
            </span>
            {activeFile.status === "renamed" && <Badge tone="amber">改名</Badge>}
            {activeFile.isBinary && <Badge tone="neutral">二进制</Badge>}
            {patchPayload?.truncated && <Badge tone="amber">截断</Badge>}
          </div>

          {simulateError ? (
            <div role="alert" className="flex items-center justify-between gap-2 bg-danger-soft/40 px-3 py-3 text-xs">
              <span className="flex items-center gap-1.5 text-danger">
                <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
                无法读取该文件补丁，请重试。
              </span>
              <Button type="button" size="xs" variant="outline" onClick={onRetryError}>
                <RefreshCw aria-hidden className="size-3" />
                重试
              </Button>
            </div>
          ) : isImage && turn.imagePreview ? (
            <HistoricalImagePreview image={turn.imagePreview} />
          ) : patchPayload?.patch ? (
            <Batch3PatchLines
              patch={patchPayload.patch}
              split={split && wide}
              wrap={wrap}
              anchorSentence={turn.anchorSentence}
            />
          ) : (
            <DiffFileBody
              file={activeFile}
              viewMode="unified"
              payload={
                patchPayload
                  ? { ...patchPayload, status: "ready" }
                  : { status: "ready", skipReason: "not_found" }
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}
