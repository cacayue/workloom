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
  const target = classifyLinkTarget(raw);
  const direct = resolveKnownFile(raw, files);
  const path = target.kind === "file" ? target.path : "";
  const guessed = !/\s/.test(raw) && /\/(?:[\w.\p{L}-]+\.[\w]+|Makefile|Dockerfile)$/u.test(path) && !path.split("/").includes("..");
  const resolved = direct ?? resolveKnownFile(path, files) ?? (guessed ? path : undefined);
  if (!resolved) return <code>{raw}</code>;
  const line = !direct && target.kind === "file" ? target.line : undefined;
  return <ResolvedFile raw={raw} resolved={resolved} line={line} onOpen={onOpen} />;
}

function ResolvedFile({ raw, resolved, line, onOpen }: {
  raw: string; resolved: string; line: number | undefined; onOpen: ((path: string, line?: number) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const Icon = /\.(tsx?|jsx?|css|json)$/.test(resolved) ? FileCode : /\.(md|txt)$/.test(resolved) ? FileText : File;
  const first = raw.search(/[\\/]/) + 1;
  const last = Math.max(raw.lastIndexOf("/"), raw.lastIndexOf("\\")) + 1;
  const label = first && last > first ? <>
    <span className="max-w-[30%] shrink-0 truncate">{raw.slice(0, first)}</span>
    <span className="min-w-0 truncate">{raw.slice(first, last)}</span>
    <span className="min-w-0 shrink-0 max-w-[70%] whitespace-normal [overflow-wrap:anywhere]">{raw.slice(last)}</span>
  </> : <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{raw}</span>;
  const content = <><Icon className="size-3.5 shrink-0" aria-hidden="true" /><span className="flex min-w-0 items-baseline text-left font-mono">{label}</span></>;
  return <span className="inline-flex max-w-full items-center rounded-md border border-hairline bg-subtle align-middle [&_output]:whitespace-nowrap" title={raw}>
    {onOpen ? <Button data-file-link="" size="xs" aria-label={raw} className="h-auto min-h-6 min-w-0 shrink py-0.5" onClick={() => onOpen(resolved, line)}>{content}</Button>
      : <span className="inline-flex min-w-0 items-center gap-1.5 px-2">{content}</span>}
    <CopyText text={raw} label={t("streamCopyPath")} />
  </span>;
}
