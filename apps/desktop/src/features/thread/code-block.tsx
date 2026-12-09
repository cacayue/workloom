import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardFrame } from "./card-frame";

export function CopyText({ text, label }: { text: string; label: string }) {
  const { t } = useTranslation("workbench");
  const [result, setResult] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return <span className="inline-flex items-center gap-1"><Button size="iconSm" title={label} aria-label={label} onClick={async () => {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setResult(t("streamCopied"));
      setCopied(true);
      timer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setResult(t("streamCopyFailed"));
    }
  }}>{copied ? <Check className="motion-pop text-sage" aria-hidden="true" /> : <Copy aria-hidden="true" />}</Button><output>{result}</output></span>;
}

export function CodeBlock({ source, language, viewToggle, children, expanded, onExpandedChange }: {
  source: string; language?: string; viewToggle?: ReactNode; children?: ReactNode | ((visible: string) => ReactNode); expanded?: boolean; onExpandedChange?: (value: boolean) => void;
}) {
  const { t } = useTranslation("workbench");
  const [local, setLocal] = useState(false);
  const open = expanded ?? local;
  const lines = source.split("\n", 13);
  const long = lines.length > 12;
  const visible = long && !open ? lines.slice(0, 6).join("\n") : source;
  return <CardFrame title={<code>{language || t("streamCode")}</code>} actions={<div className="flex items-center gap-2">{viewToggle}
    <CopyText text={source} label={t("streamCopyCode")} />
    {long && <Button size="xs" aria-expanded={open} onClick={() => { setLocal(!open); onExpandedChange?.(!open); }}>{t(open ? "streamLess" : "streamMore")}</Button>}
  </div>}>{typeof children === "function" ? children(visible) : children ?? <pre className="overflow-x-auto p-3 text-xs"><code>{visible}</code></pre>}</CardFrame>;
}

export function MessageOutput({ markdown, preview, children, expanded, onExpandedChange }: {
  markdown: string; preview?: ReactNode; children: ReactNode; expanded: boolean; onExpandedChange: (value: boolean) => void;
}) {
  const { t } = useTranslation("workbench");
  return <div className="min-w-0 space-y-2">{preview && !expanded ? preview : children}
    <div className="flex items-center gap-2"><CopyText text={markdown} label={t("streamCopyMessage")} />
      {preview && <Button size="xs" aria-expanded={expanded} onClick={() => onExpandedChange(!expanded)}>{t(expanded ? "streamLess" : "streamMore")}</Button>}</div>
  </div>;
}
