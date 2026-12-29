import { CircleAlert, CornerDownRight, Cpu, Download, FileCode2, FileText, Folder, Globe, Image, MessageSquare, User, Users, type LucideIcon } from "lucide-react";
import { inferInspectorFileFormat } from "@/lib/workspace-links";

const fileIcons = { html: Globe, markdown: FileText, code: FileCode2, image: Image, download: Download };

export const referenceClass = "inline-flex max-w-full items-baseline gap-1 rounded-sm px-1 align-baseline text-[1em]/[1.45] font-medium";
export const fileReferenceClass = "bg-active text-primary hover:bg-hover";

export function fileReferenceIcon(path: string) {
  return path.endsWith("/") ? Folder : fileIcons[inferInspectorFileFormat(path)];
}

export function referenceAppearance(kind: string, path: string, ambiguous: boolean, invalid = false) {
  if (invalid) return { Icon: CircleAlert, toneClass: kind === "file" || kind === "skill"
    ? "bg-amber-soft text-amber hover:bg-amber-soft" : "bg-danger-soft text-danger hover:bg-danger-soft" };
  switch (kind) {
    case "crew": return { Icon: Users, toneClass: "text-amber hover:bg-amber-soft" };
    case "preset": return { Icon: ambiguous ? User : null, toneClass: "text-amber hover:bg-amber-soft" };
    case "target": return { Icon: Cpu, toneClass: "text-blue hover:bg-blue-soft" };
    case "skill": return { Icon: null, toneClass: "font-mono-code text-stale hover:bg-stale-soft" };
    case "thread": return { Icon: MessageSquare, toneClass: "bg-accent/10 text-accent" };
    case "child_thread": return { Icon: CornerDownRight, toneClass: "bg-elevated text-primary" };
    case "file": return { Icon: fileReferenceIcon(path), toneClass: fileReferenceClass };
    default: return { Icon: null, toneClass: "bg-elevated text-primary" };
  }
}

export function ReferenceIcon({ icon: Icon, inline = false }: { icon: LucideIcon | null; inline?: boolean }) {
  return Icon && <Icon aria-hidden="true" className={inline
    ? "mr-1 inline size-3 shrink-0 -translate-y-[0.06em] align-middle"
    : "size-3 shrink-0 self-center"} />;
}
