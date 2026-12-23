import { Fragment, useEffect, useState } from "react";
import type { ThemedToken } from "shiki/types";
import { useUiStore } from "@/stores/ui-store";

const aliases = new Map(Object.entries({
  htm: "html", ts: "typescript", js: "javascript", bash: "shellscript", sh: "shellscript",
  shell: "shellscript", md: "markdown", py: "python", rs: "rust", yml: "yaml",
}));

export function FenceCode({ source, language }: { source: string; language: string }) {
  const mode = useUiStore(state => state.theme);
  const theme = `${mode}-high-contrast` as const;
  const name = language.toLowerCase();
  const lang = aliases.get(name) ?? name;
  const [result, setResult] = useState<{ source: string; lang: string; theme: string; lines: ThemedToken[][] }>();
  useEffect(() => {
    if (!lang) return;
    const pending = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { tokenize } = await import("./fence-highlighter");
        if (pending.signal.aborted) return;
        const lines = await tokenize(source, lang, theme);
        if (!pending.signal.aborted && lines) setResult({ source, lang, theme, lines });
      } catch { /* Keep the source readable if a grammar cannot load. */ }
    }, 180);
    return () => { pending.abort(); clearTimeout(timer); };
  }, [source, lang, theme]);

  const lines = result?.source === source && result.lang === lang && result.theme === theme ? result.lines : undefined;
  return <pre className="overflow-x-auto p-3 text-xs"><code>{lines ? lines.map((line, i) =>
    <Fragment key={i}>{i > 0 && "\n"}{line.map(token =>
      <span key={token.offset} style={{ color: token.color }}>{token.content}</span>
    )}</Fragment>
  ) : source}</code></pre>;
}
