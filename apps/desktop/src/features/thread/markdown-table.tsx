import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Table2 } from "lucide-react";
import { CardFrame } from "./card-frame";
import { CopyText } from "./code-block";

export function MarkdownTable(props: {
  headers: readonly string[];
  rows: readonly (readonly string[])[];
  markdown: string; children?: never;
} | { children: ReactNode; markdown: string; headers?: never; rows?: never }) {
  const { headers, rows, markdown, children } = props;
  const { t } = useTranslation("workbench");
  const scroller = useRef<HTMLDivElement>(null);
  const [hasMoreRight, setHasMoreRight] = useState(false);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const sync = () => setHasMoreRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    // ResizeObserver delivers the initial size after layout as well as later changes.
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    el.addEventListener("scroll", sync, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", sync);
    };
  }, []);

  return (
    <CardFrame
      title={
        <span className="inline-flex items-center gap-1.5 font-medium text-primary">
          <Table2 className="size-3.5 text-secondary" aria-hidden="true" />
          <span>{t("streamTable")}</span>
          {rows && <span className="font-mono text-[11px] font-normal text-muted tabular-nums">
            {rows.length} × {headers.length}
          </span>}
        </span>
      }
      actions={
        <div className="flex items-center gap-2">
          {hasMoreRight && <span className="text-[11px] text-muted">{t("streamScrollMore")}</span>}
          <CopyText text={markdown} label={t("streamCopyTable")} />
        </div>
      }
    >
      <div className="relative">
        <div ref={scroller} className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs tabular-nums [&_:is(th,td)]:whitespace-nowrap [&_:is(th,td)]:px-3 [&_:is(th,td)]:py-2 [&_thead]:bg-subtle [&_tr]:border-b [&_tr]:border-hairline">
            {rows ? <><thead>
              <tr className="border-b border-hairline bg-subtle/60 text-secondary">
                {headers.map(header => (
                  <th key={header} className="whitespace-nowrap px-3 py-2 font-mono text-[11px] font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {rows.map((cells, rowIndex) => (
                <tr key={rowIndex} className="hover:bg-hover/40">
                  {cells.map((cell, cellIndex) => (
                    <td key={cellIndex} className="whitespace-nowrap px-3 py-2 text-primary">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody></> : children}
          </table>
        </div>
        {hasMoreRight && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-1.5 border-r-2 border-strong bg-subtle/70"
          />
        )}
      </div>
    </CardFrame>
  );
}
