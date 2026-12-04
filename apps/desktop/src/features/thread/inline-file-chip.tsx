import { File, FileCode, FileText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CopyText } from "./code-block";

export function InlineFileChip({ raw, files, onOpen }: {
  raw: string; files: readonly string[]; onOpen?: (path: string, line?: number) => void;
}) {
  const { t } = useTranslation("workbench");
  const match = /^(.*?):([1-9]\d*)$/.exec(raw);
  const path = files.includes(raw) ? raw : match?.[1];
  if (!path || !files.includes(path)) return <code>{raw}</code>;
  const Icon = /\.(tsx?|jsx?|css|json)$/.test(path) ? FileCode : /\.(md|txt)$/.test(path) ? FileText : File;
  return <span className="inline-flex max-w-full items-center rounded-full border border-hairline bg-subtle align-middle">
    {onOpen ? <Button size="xs" className="min-w-0 shrink rounded-full font-mono" onClick={() => onOpen(path, raw === path ? undefined : Number(match?.[2]))}><Icon /><span className="truncate">{raw}</span></Button> : <code className="truncate px-2">{raw}</code>}
    <CopyText text={raw} label={t("streamCopyPath")} />
  </span>;
}
