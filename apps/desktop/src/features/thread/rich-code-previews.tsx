import { lazy, Suspense, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Code2, Eye, ShieldCheck, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "./code-block";

import { FenceCode } from "./fence-code";

const TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:const|let|type|export|function|return|if|else|import|from|async|await|readonly|for|of)\b|\b\d+(?:\.\d+)?\b|--?[a-zA-Z0-9-]+)/g;

function highlightLine(line: string, lineIndex: number): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of line.matchAll(TOKEN_RE)) {
    const start = match.index ?? 0;
    const token = match[0];
    if (start > cursor) nodes.push(line.slice(cursor, start));
    const cls = token.startsWith("//") || token.startsWith("#")
      ? "text-muted italic"
      : token.startsWith("\"") || token.startsWith("'")
        ? "text-sage"
        : token.startsWith("-")
          ? "text-amber"
          : /^\d/.test(token)
            ? "text-blue"
            : "font-medium text-blue";
    nodes.push(<span key={`${lineIndex}-${start}`} className={cls}>{token}</span>);
    cursor = start + token.length;
  }
  if (cursor < line.length) nodes.push(line.slice(cursor));
  return nodes;
}

export function HighlightedCode({ source, collapsed = false }: { source: string; collapsed?: boolean }) {
  const lines = source.split("\n");
  const visible = collapsed && lines.length > 12 ? lines.slice(0, 6) : lines;
  return (
    <pre className="overflow-x-auto p-3 font-mono text-xs leading-5">
      <code>
        {visible.map((line, index) => (
          <span key={index} className="block">
            <span className="mr-3 inline-block w-5 select-none text-right text-[11px] text-muted tabular-nums">
              {index + 1}
            </span>
            {highlightLine(line, index)}
          </span>
        ))}
      </code>
    </pre>
  );
}

export function MermaidCodeBlock({
  source,
  diagramSvg,
  error,
  initialShowCode = false,
}: {
  source: string;
  diagramSvg?: ReactNode;
  error?: string;
  initialShowCode?: boolean;
}) {
  const { t } = useTranslation("workbench");
  const [showCode, setShowCode] = useState(initialShowCode || !!error);
  const canRenderDiagram = !error && !!diagramSvg;

  return (
    <CodeBlock
      source={source}
      language="mermaid"
      viewToggle={
        canRenderDiagram ? (
          <Button
            size="xs"
            onClick={() => setShowCode(prev => !prev)}
            aria-label={t(showCode ? "streamShowDiagram" : "streamShowCode")}
          >
            {showCode ? <Workflow className="size-3" aria-hidden="true" /> : <Code2 className="size-3" aria-hidden="true" />}
            <span>{t(showCode ? "streamShowDiagram" : "streamShowCode")}</span>
          </Button>
        ) : null
      }
    >
      {error ? (
        <div className="divide-y divide-hairline">
          <div className="flex items-center gap-2 bg-subtle/50 px-3 py-2 text-xs text-amber">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t("streamMermaidFallback", { reason: error })}</span>
          </div>
          <HighlightedCode source={source} />
        </div>
      ) : !showCode && diagramSvg ? (
        <div className="overflow-x-auto bg-canvas/40 p-4">{diagramSvg}</div>
      ) : (
        <HighlightedCode source={source} />
      )}
    </CodeBlock>
  );
}

function UnavailableHtmlPreview({ source }: { source: string }) {
  const { t } = useTranslation("workbench");
  return <>
    <output className="block px-3 py-2 text-xs text-secondary">{t("streamHtmlUnavailable")}</output>
    <FenceCode source={source} language="html" />
  </>;
}

// A missing preview chunk must not take down the transcript or its copy action.
const StaticHtmlPreview = lazy(async () => {
  try {
    return await import("./static-html-preview");
  } catch {
    return { default: UnavailableHtmlPreview };
  }
});

export function StaticHtmlCodeBlock({
  source,
  initialPreview = false,
}: {
  source: string;
  initialPreview?: boolean;
}) {
  const { t } = useTranslation("workbench");
  const [previewing, setPreviewing] = useState(initialPreview);

  return (
    <CodeBlock
      source={source}
      language="html"
      viewToggle={
        <div className="inline-flex items-center gap-1.5">
          {previewing && (
            <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface px-2 py-0.5 text-[11px] text-secondary">
              <ShieldCheck className="size-3 text-sage" aria-hidden="true" />
              {t("streamHtmlSandboxed")}
            </span>
          )}
          <Button
            size="xs"
            onClick={() => setPreviewing(prev => !prev)}
            aria-label={t(previewing ? "streamShowCode" : "streamStaticPreview")}
          >
            {previewing ? <Code2 className="size-3" aria-hidden="true" /> : <Eye className="size-3" aria-hidden="true" />}
            <span>{t(previewing ? "streamShowCode" : "streamStaticPreview")}</span>
          </Button>
        </div>
      }
    >
      {visible => previewing ? (
        <Suspense fallback={<FenceCode source={visible} language="html" />}>
          <StaticHtmlPreview source={source} />
        </Suspense>
      ) : <FenceCode source={visible} language="html" />}
    </CodeBlock>
  );
}
