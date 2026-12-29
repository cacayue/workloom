import { SquareDashed } from "lucide-react";
import { cn } from "@/lib/cn";

const projectBadgeTones = [
  "bg-danger-soft text-danger",
  "bg-blue-soft text-blue",
  "bg-sage-soft text-sage",
  "bg-amber-soft text-amber",
  "bg-stale-soft text-stale",
] as const;

function projectCode(name: string) {
  const trimmed = name.trim();
  if (!trimmed) return "PR";
  const chars = [...trimmed].slice(0, 2).join("");
  return /^[a-zA-Z]{2}$/.test(chars) ? chars.toUpperCase() : chars;
}

function projectTone(projectId: string) {
  let hash = 0;
  for (let i = 0; i < projectId.length; i++) hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0;
  return projectBadgeTones[hash % projectBadgeTones.length];
}

export function ProjectBadge({ projectId, name, compact = false }: {
  projectId: string | null;
  name: string;
  compact?: boolean;
}) {
  if (!projectId) {
    return <SquareDashed className="size-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />;
  }
  return (
    <span data-i18n-preserve
      aria-hidden="true"
      className={cn(
        "workspace-project-badge inline-flex shrink-0 items-center justify-center font-mono-code font-bold tracking-tight",
        compact ? "size-[15px] rounded-[3.5px] text-[8.5px]/none" : "size-[17px] rounded-[4px] text-[9px]/none",
        projectTone(projectId),
      )}
    >
      {projectCode(name)}
    </span>
  );
}
