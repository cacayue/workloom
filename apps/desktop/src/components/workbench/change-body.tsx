import { Fragment, useState } from "react";
import type { Change } from "./change-review";
import { ReviewText } from "./review-transcript";
import { Minus, Plus, RotateCcw } from "lucide-react";

function ImagePair() {
  const [scale, zoom] = useState(1);
  function adjust(delta: number) {
    zoom((s) => Math.max(0.5, Math.min(3, s + delta)));
  }
  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-end gap-3">
        <button aria-label="缩小" onClick={() => adjust(-0.25)}>
          <Minus size={16} />
        </button>
        {scale * 100}%
        <button aria-label="放大" onClick={() => adjust(0.25)}>
          <Plus size={16} />
        </button>
        <button aria-label="复位" onClick={() => zoom(1)}>
          <RotateCcw size={15} />
        </button>
      </div>
      <div className="grid gap-3 @lg:grid-cols-2">
        {["修改前", "修改后"].map((label, i) => (
          <figure
            key={label}
            className="overflow-hidden rounded-lg border border-hairline"
          >
            <figcaption className="bg-subtle px-3 py-2">{label}</figcaption>
            <div
              className="max-h-96 overflow-auto overscroll-contain"
              ref={(node) => {
                if (!node) return;
                const wheel = (e: WheelEvent) => {
                  e.preventDefault();
                  adjust(e.deltaY < 0 ? 0.25 : -0.25);
                };
                node.addEventListener("wheel", wheel, { passive: false });
                return () => node.removeEventListener("wheel", wheel);
              }}
            >
              <svg
                viewBox="0 0 320 200"
                style={{ width: scale * 100 + "%" }}

                aria-label={label + "活动图"}
                className="text-sage"
              >
                <path
                  d="M28 50H298 M28 100H298 M28 150H298"
                  stroke="currentColor"
                  opacity=".18"
                />
                {[32, 68, 47, 90, 61, 98, 72, 118].map((h, j) => (
                  <rect
                    key={j}
                    x={32 + j * 34}
                    y={165 - h}
                    width="22"
                    height={h}
                    rx={i ? 6 : 0}
                    fill="currentColor"
                    opacity={i && j === 7 ? 1 : 0.45}
                  />
                ))}
              </svg>
            </div>
          </figure>
        ))}
      </div>
    </div>
  );
}

function highlight(text: string, other: string | null) {
  if (!other || text === other)
    return text
      .split(
        /(\b(?:export|function|return|const|import|from|number|string)\b)/g,
      )
      .map((part, i) =>
        i % 2 ? (
          <span className="text-amber" key={i}>
            {part}
          </span>
        ) : (
          part
        ),
      );
  let a = 0,
    b = 0;
  while (a < text.length && text[a] === other[a]) a++;
  while (
    b < Math.min(text.length, other.length) - a &&
    text.at(-1 - b) === other.at(-1 - b)
  )
    b++;
  return (
    <>
      {text.slice(0, a)}
      <strong className="rounded-sm px-px font-medium">
        {text.slice(a, text.length - b)}
      </strong>
      {text.slice(text.length - b)}
    </>
  );
}
export function ChangeBody({
  file,
  split,
  wrap,
  preview,
}: {
  file: Change;
  split: boolean;
  wrap: boolean;
  preview: boolean;
}) {
  const [expanded, expand] = useState(false);
  const [state, set] = useState(file.kind);
  const { rows } = file;
  if (state === "image") return <ImagePair />;
  if (state === "error" || state === "loading")
    return (
      <div className="p-6">
        {state === "loading" ? (
          "正在读取差异…"
        ) : (
          <>
            读取失败。
            <button
              className="underline"
              onClick={() => {
                set("loading");
                setTimeout(() => set("ready"), 700);
              }}
            >
              重试
            </button>
          </>
        )}
      </div>
    );
  if (!rows.length)
    return (
      <p className="p-6 text-secondary">
        {file.oldPath
          ? file.oldPath + " → " + file.path + " · 仅重命名"
          : ({
              binary: "二进制文件，无法显示文本差异",
              large: "文件过大，未加载内容",
              missing: "文件已不存在，无法读取",
              empty: "没有可显示的文本差异",
            }[state ?? ""] ?? "无文本改动")}
      </p>
    );
  if (preview && file.path.endsWith(".md"))
    return (
      <div className="p-5">
        <ReviewText
          text={rows.flatMap(([, b]) => (b === null ? [] : [b])).join("\n")}
        />
      </div>
    );
  const { lines, left, right } = numberLines(rows);
  const fold = lines.map(
    ({ a, b }, i) =>
      i >= 3 &&
      a === b &&
      lines.slice(Math.max(0, i - 2), i + 3).every((x) => x.a === x.b),
  );
  return (
    <div className="overflow-x-auto">
      {state === "partial" && (
        <p className="p-3 text-amber">仅显示部分补丁，后续内容已截断</p>
      )}
      <div className="bg-subtle px-4 py-1 font-mono text-xs text-secondary">
        @@ -{left ? 1 : 0},{left} +{right ? 1 : 0},{right} @@
      </div>
      <table
        className={
          "w-full border-collapse font-mono text-[13px] leading-[23px] " +
          (wrap ? "table-fixed" : "w-max min-w-full")
        }
      >
        <colgroup>
          <col className="w-9" />
          {split && <col />}
          <col className="w-9" />
          <col />
        </colgroup>
        <tbody>
          {lines.map(({ a, b, l, r }, i) => {
            if (!expanded && fold[i]) {
              if (fold[i - 1]) return null;
              let end = i;
              while (fold[end]) end++;
              if (end - i >= 2)
                return (
                  <tr key={i}>
                    <td colSpan={split ? 4 : 3}>
                      <button
                        className="w-full bg-subtle/70 py-1 text-xs text-secondary hover:bg-hover"
                        onClick={() => expand(true)}
                      >
                        展开 {end - i} 行未修改内容
                      </button>
                    </td>
                  </tr>
                );
            }
            function num(n: number | null) {
              return (
                <td className="select-none border-r border-hairline px-2 text-right align-top text-xs leading-[23px] text-muted">
                  {n}
                </td>
              );
            }
            function cell(
              t: string | null,
              other: string | null,
              del: boolean,
            ) {
              const changed = t !== other && t !== null;
              return (
                <td
                  aria-label={t ?? "空行"}
                  className={
                    "align-top " +
                    (changed
                      ? del
                        ? "bg-danger/10 [&_strong]:bg-danger/25"
                        : "bg-sage/10 [&_strong]:bg-sage/25"
                      : "")
                  }
                >
                  <div className="flex">
                    <span
                      className={
                        "w-6 shrink-0 select-none text-center " +
                        (del ? "text-danger" : "text-sage")
                      }
                    >
                      {changed ? (del ? "−" : "+") : ""}
                    </span>
                    <span
                      className={
                        wrap
                          ? "min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]"
                          : "whitespace-pre"
                      }
                    >
                      {highlight(t ?? "", other)}
                    </span>
                  </div>
                </td>
              );
            }
            if (split)
              return (
                <tr key={i}>
                  {num(l)}
                  {cell(a, b, true)}
                  {num(r)}
                  {cell(b, a, false)}
                </tr>
              );
            return (
              <Fragment key={i}>
                {a !== null && (
                  <tr>
                    {num(l)}
                    {num(a === b ? r : null)}
                    {cell(a, b, true)}
                  </tr>
                )}
                {a !== b && b !== null && (
                  <tr>
                    {num(null)}
                    {num(r)}
                    {cell(b, a, false)}
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function numberLines(rows: Change["rows"]) {
  let left = 0,
    right = 0;
  const lines = [];
  for (const [a, b] of rows)
    lines.push({
      a,
      b,
      l: a === null ? null : ++left,
      r: b === null ? null : ++right,
    });
  return { lines, left, right };
}
