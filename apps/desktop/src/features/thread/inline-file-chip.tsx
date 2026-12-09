import { classifyLinkTarget } from "@/lib/workspace-links";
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
  const target = classifyLinkTarget(raw);
  const direct = resolveKnownFile(raw, files);
  const path = target.kind === "file" ? target.path : "";
  const guessed = !/\s/.test(raw) && /\/(?:[\w.\p{L}-]+\.[\w]+|Makefile|Dockerfile)$/u.test(path) && !path.split("/").includes("..");
  const resolved = direct ?? resolveKnownFile(path, files) ?? (guessed ? path : undefined);
  if (!resolved) return <code>{raw}</code>;
  const line = !direct && target.kind === "file" ? target.line : undefined;
  const Icon = /\.(tsx?|jsx?|css|json)$/.test(resolved) ? FileCode : /\.(md|txt)$/.test(resolved) ? FileText : File;
  return <span className="inline-flex max-w-full items-center rounded-full border border-hairline bg-subtle align-middle">
    {onOpen ? <Button size="xs" className="min-w-0 shrink rounded-full font-mono" onClick={() => onOpen(resolved, line)}><Icon className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{raw}</span></Button> : <span className="inline-flex min-w-0 items-center gap-1.5 px-2"><Icon className="size-3.5 shrink-0 text-secondary" aria-hidden="true" /><code className="truncate">{raw}</code></span>}
    <CopyText text={raw} label={t("streamCopyPath")} />
  </span>;
}
