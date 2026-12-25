import { Code2, Download, FileCode2, FileText, Globe, Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { inferInspectorFileFormat, type InspectorFileFormat } from "./types";

const FORMAT_ICON: Record<InspectorFileFormat, typeof FileText> = {
  html: Globe,
  markdown: FileText,
  code: FileCode2,
  image: ImageIcon,
  download: Download,
};

export interface FileLinkChipProps {
  readonly label: string;
  readonly path: string;
  readonly line?: number;
  readonly active?: boolean;
  readonly memberSourceThreadId?: string | undefined;
  readonly onOpen: (path: string, line?: number) => void;
  readonly className?: string;
}

export function FileLinkChip({ label, path, line, active, memberSourceThreadId, onOpen, className }: FileLinkChipProps) {
  const format = inferInspectorFileFormat(path);
  const Icon = FORMAT_ICON[format] ?? Code2;
  const fullLocation = line ? `${path}:${line}` : path;

  return (
    <button
      type="button"
      data-file-link={format === "download" ? undefined : ""}
      data-member-report-link={format === "download" ? undefined : memberSourceThreadId}
      title={fullLocation}
      aria-pressed={active || undefined}
      onClick={() => onOpen(path, line)}
      className={cn(
        "motion-interactive motion-press inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-0.5 align-middle text-xs leading-5 transition-colors",
        active
          ? "border-strong bg-active text-primary"
          : "border-hairline bg-subtle text-primary hover:border-strong hover:bg-hover",
        className,
      )}
    >
      <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", format === "html" ? "text-blue" : "text-secondary")} />
      <span className="truncate font-medium">{label}</span>
      {line !== undefined && (
        <span className="shrink-0 font-mono text-[11px] text-muted tabular-nums">:{line}</span>
      )}
    </button>
  );
}
