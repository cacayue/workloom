import { classifyLinkTarget, inferInspectorFileFormat } from "@/lib/workspace-links";
import { ReferenceIcon, fileReferenceClass, fileReferenceIcon, referenceClass } from "@/components/ui/inline-reference";
import { cn } from "@/lib/cn";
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

export function InlineFileChip({ raw, files, allowSource, onOpen }: {
  raw: string; allowSource?: boolean; files: readonly string[]; onOpen?: (path: string, line?: number, source?: boolean) => void;
}) {
  const target = classifyLinkTarget(raw);
  const direct = resolveKnownFile(raw, files);
  const path = target.kind === "file" ? target.path : "";
  const guessed = !/\s/.test(raw) && /\/(?:[\w.\p{L}-]+\.[\w]+|Makefile|Dockerfile)$/u.test(path) && !path.split("/").includes("..");
  const resolved = direct ?? resolveKnownFile(path, files) ?? (guessed ? path : undefined);
  if (!resolved) return <code>{raw}</code>;
  const line = !direct && target.kind === "file" ? target.line : undefined;
  return <ResolvedFile allowSource={!!allowSource} raw={raw} resolved={resolved} line={line} onOpen={onOpen} />;
}

function ResolvedFile({ raw, resolved, line, allowSource, onOpen }: {
  raw: string; allowSource: boolean; resolved: string; line: number | undefined; onOpen: ((path: string, line?: number, source?: boolean) => void) | undefined;
}) {
  const { t } = useTranslation("workbench");
  const first = raw.search(/[\\/]/) + 1;
  const last = Math.max(raw.lastIndexOf("/"), raw.lastIndexOf("\\")) + 1;
  const label = first && last > first ? <>
    <span className="max-w-[30%] shrink-0 truncate">{raw.slice(0, first)}</span>
    <span className="min-w-0 truncate">{raw.slice(first, last)}</span>
    <span className="min-w-0 shrink-0 max-w-[70%] whitespace-normal [overflow-wrap:anywhere]">{raw.slice(last)}</span>
  </> : <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{raw}</span>;
  const content = <><ReferenceIcon icon={fileReferenceIcon(resolved)} /><span className="flex min-w-0 items-baseline text-left">{label}</span></>;
  return <span data-file-reference="" className={cn(referenceClass, fileReferenceClass, "mx-0.5 [&_output]:whitespace-nowrap")} title={raw}>
    {onOpen ? <Button data-file-link="" size="xs" aria-label={raw} className={cn(referenceClass, "h-auto min-h-0 min-w-0 shrink border-0 p-0 text-primary hover:underline")}
      onClick={async () => {
        try { await onOpen(resolved, line); } catch { /* B4: download feedback. */ }
      }}>{content}</Button>
      : <span className="inline-flex min-w-0 items-center gap-1">{content}</span>}
    {allowSource && onOpen && !line && inferInspectorFileFormat(resolved) === "html" &&
      <Button size="xs" data-file-link="" onClick={() => onOpen(resolved, undefined, true)}>{t("inspectorSource")}</Button>}
    <CopyText text={raw} label={t("streamCopyPath")} />
  </span>;
}
