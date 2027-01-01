import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardFrame } from "./card-frame";

export function CopyText({ text, label, showLabel = false, icon, compact }: { icon?: ReactNode; compact?: boolean; text: string; label: string; showLabel?: boolean }) {
  const { t } = useTranslation("workbench");
  const [result, setResult] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return <span className="inline-flex items-center gap-1"><Button native size={showLabel ? "sm" : "iconSm"} title={compact && result ? result : label} aria-label={label} onClick={async () => {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setResult(t("streamCopied"));
      setCopied(true);
      timer.current = window.setTimeout(() => { setCopied(false); setResult(""); }, 1800);
    } catch {
      setCopied(false);
      setResult(t("streamCopyFailed"));
    }
  }}>{copied ? <Check className="motion-pop text-sage" aria-hidden="true" /> : (icon ?? <Copy aria-hidden="true" />)}{showLabel && label}</Button><output role={compact && !copied && result ? "alert" : undefined} className={compact ? copied ? "sr-only" : "text-xs text-danger" : undefined}>{result}</output></span>;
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
  return <CardFrame title={<code data-citation-ignore="" data-fence-language={language?.toLowerCase()}>{language || t("streamCode")}</code>} actions={<div data-citation-ignore="" className="flex items-center gap-2">{viewToggle}
    <CopyText text={source} label={t("streamCopyCode")} />
    {long && <Button native size="xs" aria-expanded={open} onClick={() => { setLocal(!open); onExpandedChange?.(!open); }}>{t(open ? "streamLess" : "streamMore")}</Button>}
  </div>}>{typeof children === "function" ? children(visible) : children ?? <pre className="overflow-x-auto p-3 text-xs"><code>{visible}</code></pre>}</CardFrame>;
}
