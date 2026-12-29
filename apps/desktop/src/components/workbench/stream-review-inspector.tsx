import { SettingsSelect } from "@/components/ui/settings-control-rows";
import { ReviewFile } from "./review-file";
import { useRef, useState, useLayoutEffect } from "react";
import type { RunDiffSummary, DiffPatchResponse } from "@workloom/contracts";
import { parseUnifiedDiff, toSplitDiffRows } from "@/lib/diff-tree";
import { Button } from "@/components/ui/button";
import { DiffFileBody } from "@/features/inspector/diff-file-body";
import "./stream-review.css";

export interface ReviewScope {
  label: string;
  summary: RunDiffSummary;
  load: (path: string) => Promise<DiffPatchResponse>;
}
function Lines({
  patch,
  split,
  wrap,
}: {
  patch: string;
  split: boolean;
  wrap: boolean;
}) {
  const lines = parseUnifiedDiff(patch);
  const digits = Math.max(
    2,
    ...lines.map(
      (l) => String(Math.max(l.oldLine ?? 0, l.newLine ?? 0)).length,
    ),
  );
  const number = (n?: number) => (
    <td
      className="select-none border-r border-hairline text-right text-muted tabular-nums"
      style={{ width: `calc(${digits}ch + 12px)`, whiteSpace: "nowrap" }}
    >
      {n}
    </td>
  );
  function code(kind?: string, text?: string) {
    return (
      <td
        aria-label={text || "空行"}
        className={
          kind === "add"
            ? "bg-sage-soft/60"
            : kind === "del"
              ? "bg-danger-soft/60"
              : ""
        }
      >
        <div className="flex">
          <span className="w-[2ch] shrink-0 select-none text-muted">
            {kind === "add" ? "+" : kind === "del" ? "−" : ""}
          </span>
          <span className="min-w-0">{text || " "}</span>
        </div>
      </td>
    );
  }
  const header = (text?: string) => (
    <td colSpan={split ? 4 : 3} className="bg-subtle font-mono text-secondary">
      {text}
    </td>
  );
  return (
    <div className="overflow-x-auto">
      {!wrap && (
        <small className="sticky left-0 text-secondary">
          原行 · 长行可横向滚动 →
        </small>
      )}
      <table
        className={
          "review-lines " +
          (wrap ? "table-fixed whitespace-pre-wrap" : "whitespace-pre")
        }
      >
        <colgroup>
          {(split ? [true, false, true, false] : [true, true, false]).map(
            (num, i) => (
              <col
                key={i}
                style={num ? { width: `calc(${digits}ch + 12px)` } : undefined}
              />
            ),
          )}
        </colgroup>
        <tbody>
          {split
            ? toSplitDiffRows(lines).map((r, i) => (
                <tr key={i}>
                  {r.kind === "hunk" ? (
                    header(r.hunkText)
                  ) : (
                    <>
                      {number(r.left?.line)}
                      {code(r.left?.kind, r.left?.text)}
                      {number(r.right?.line)}
                      {code(r.right?.kind, r.right?.text)}
                    </>
                  )}
                </tr>
              ))
            : lines.map((l, i) => (
                <tr key={i}>
                  {l.kind === "hunk" ? (
                    header(l.text)
                  ) : (
                    <>
                      {number(l.oldLine)}
                      {number(l.newLine)}
                      {code(l.kind, l.text)}
                    </>
                  )}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}
function Patch({
  scope,
  path,
  split,
  wrap,
}: {
  scope: ReviewScope;
  path: string;
  split: boolean;
  wrap: boolean;
}) {
  const [result, set] = useState<DiffPatchResponse | "error">();
  const [attempt, retry] = useState(0);
  useLayoutEffect(() => {
    let active = true;

    scope.load(path).then(
      (value) => {
        if (active) set(value);
      },
      () => {
        if (active) set("error");
      },
    );
    return () => {
      active = false;
    };
  }, [scope, path, attempt]);
  const file = scope.summary.files.find((f) => f.path === path)!;
  return (
    <section>
      {result && result !== "error" && result.patch ? (
        <>
          {result.truncated && <p>仅显示部分补丁</p>}
          <Lines patch={result.patch} split={split} wrap={wrap} />
        </>
      ) : (
        <DiffFileBody
          file={file}
          viewMode="unified"
          payload={
            !result
              ? { status: "loading" }
              : result === "error"
                ? { status: "error", errorMessage: "读取差异失败" }
                : { ...result, status: "ready" }
          }
          onRetryPatch={() => {
            set(undefined);
            retry(attempt + 1);
          }}
        />
      )}
    </section>
  );
}
export function Inspector({
  scope,
  wide,
  path,
  select,
}: {
  scope: ReviewScope;
  wide: boolean;
  path: string;
  select: (path: string) => void;
}) {
  const files = scope.summary.files;

  const [split, mode] = useState(false);
  const [wrap, toggle] = useState<boolean>();
  const scroll = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const el = scroll.current!;
    const saved = positions.current;
    const offset = saved.get(path) ?? 0;
    const observer = new ResizeObserver(() => {
      if (el.scrollHeight - el.clientHeight >= offset) {
        el.scrollTop = offset;
        observer.disconnect();
      }
    });
    observer.observe(el.firstElementChild!);
    return () => {
      observer.disconnect();
      saved.set(path, el.scrollTop);
    };
  }, [path]);
  const wrapped =
    wrap ?? (/\.(md|txt)$/i.test(path) || (!wide && path.endsWith(".json")));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 p-2">
        {!wide ? (
          <SettingsSelect
            aria-label="文件"
            className="h-11 min-w-0 flex-1 [&_span[data-i18n-preserve]]:w-full [&_span[data-i18n-preserve]>span]:w-full"
            value={path}
            onValueChange={select}
            options={files.map((file) => ({
              value: file.path,
              textValue: file.path,
              preserveI18n: true,
              label: <ReviewFile file={file} />,
            }))}
          />
        ) : (
          <span className="mr-auto text-secondary">
            {files.length} 个变更文件
          </span>
        )}
        <Button size="sm" variant="ghost" onClick={() => toggle(!wrapped)}>
          {wrapped ? "原行" : "换行"}
        </Button>
        {wide && (
          <Button size="sm" variant="outline" onClick={() => mode(!split)}>
            {split ? "统一" : "并排"}
          </Button>
        )}
      </div>
      {scope.summary.total.truncated && (
        <p>
          已显示 {files.length} / 总量 {scope.summary.total.fileCount}
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        {wide && (
          <nav
            aria-label="变更文件"
            className="w-48 shrink-0 overflow-auto border-r border-hairline"
          >
            {files.map((f) => (
              <button
                key={f.path}
                aria-pressed={path === f.path}
                className="block w-full px-3 py-2 text-left hover:bg-hover aria-pressed:bg-active"
                onClick={() => select(f.path)}
              >
                <ReviewFile file={f} />
              </button>
            ))}
          </nav>
        )}
        <div ref={scroll} className="min-w-0 flex-1 overflow-auto">
          <Patch
            key={path}
            scope={scope}
            path={path}
            wrap={wrapped}
            split={split && wide}
          />
        </div>
      </div>
    </div>
  );
}
