import { useCopiedValue } from "@/lib/use-copied-value";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardFrame } from "./card-frame";

export function CopyText({ text, label, showLabel = false, icon }: { icon?: ReactNode; compact?: boolean; text: string; label: string; showLabel?: boolean }) {
  const { t } = useTranslation("workbench");
  const { copied, copy } = useCopiedValue(text);
  return <span className="inline-flex items-center gap-1">
    <Button native size={showLabel ? "sm" : "iconSm"} className="[&_svg]:pointer-events-none"
      title={label} aria-label={label} onClick={() => void copy(text)}>
      {copied === text ? <Check className="motion-pop text-sage" aria-hidden="true" /> : (icon ?? <Copy aria-hidden="true" />)}
      {showLabel && label}
    </Button>
    <output className="sr-only">{copied === text && t("streamCopied")}</output>
  </span>;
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
