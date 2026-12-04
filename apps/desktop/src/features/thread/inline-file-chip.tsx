import { File, FileCode, FileText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CopyText } from "./code-block";

function normalizeCandidate(value: string) {
  return value.replace(/\\/g, "/").replace(/^\.\//, "");
}

function resolveKnownFile(candidate: string | undefined, files: readonly string[]): string | undefined {
  if (!candidate) return undefined;
  if (files.includes(candidate)) return candidate;
  const clean = normalizeCandidate(candidate);
  if (!clean) return undefined;
  return files.find(file => {
    const normalized = normalizeCandidate(file);
    return normalized === clean || normalized.endsWith(`/${clean}`);
  });
}

export function InlineFileChip({ raw, files, onOpen }: {
  raw: string; files: readonly string[]; onOpen?: (path: string, line?: number) => void;
}) {
  const { t } = useTranslation("workbench");
  const match = /^(.*?):([1-9]\d*)$/.exec(raw);
  const direct = resolveKnownFile(raw, files);
  const resolved = direct ?? resolveKnownFile(match?.[1], files);
  if (!resolved) return <code>{raw}</code>;
  const line = direct ? undefined : Number(match?.[2]);
  const Icon = /\.(tsx?|jsx?|css|json)$/.test(resolved) ? FileCode : /\.(md|txt)$/.test(resolved) ? FileText : File;
  return <span className="inline-flex max-w-full items-center rounded-full border border-hairline bg-subtle align-middle">
    {onOpen ? <Button size="xs" className="min-w-0 shrink rounded-full font-mono" onClick={() => onOpen(resolved, line)}><Icon /><span className="truncate">{raw}</span></Button> : <code className="truncate px-2">{raw}</code>}
    <CopyText text={raw} label={t("streamCopyPath")} />
  </span>;
}
