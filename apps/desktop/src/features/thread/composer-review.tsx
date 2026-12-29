import {
  computeRecordedFileLabels,
  deriveThreadTitle,
  formatPromptFragmentLabel,
  formatPromptFragmentsText,
  serializePromptFragments,
  type PromptFragment,
} from "@workloom/contracts";
import { CornerDownRight, Cpu, FileText, Folder, MessageSquare, User, Users } from "lucide-react";
import { cn } from "@/lib/cn";
import { extractPromptFragments } from "./composer-ergonomics";
import type { DraftSession } from "./draft-store";

export { computeRecordedFileLabels, formatPromptFragmentLabel, formatPromptFragmentsText };

type NonTextFragment = Exclude<PromptFragment, { readonly kind: "text" }>;

/** Bind historical fragments only on exact input identity and wire-text equality. */
export function resolveExactPromptFragments(
  input: {
    readonly sourceKind: string;
    readonly prompt: string;
    readonly promptFragments?: readonly PromptFragment[] | undefined;
  } | undefined,
  text: string,
  isExternal = false,
): readonly PromptFragment[] | undefined {
  if (isExternal || !input || input.sourceKind !== "user" || !input.promptFragments?.length) return undefined;
  if (input.prompt !== text) return undefined;
  if (serializePromptFragments(input.promptFragments) !== input.prompt) return undefined;
  return input.promptFragments;
}

export function RecordedReferenceChip({
  part,
  fileLabels,
  crewLabels,
}: {
  part: NonTextFragment;
  fileLabels: ReadonlyMap<string, string>;
  crewLabels: ReadonlySet<string>;
}) {
  const isFile = part.kind === "file";
  const isDirectory = isFile && part.path.endsWith("/");
  const display = formatPromptFragmentLabel(part, fileLabels);
  if (!display) return null;

  const showPresetUserIcon = part.kind === "preset" && crewLabels.has(part.label);
  const Icon = isDirectory
    ? Folder
    : isFile
      ? FileText
      : part.kind === "crew"
        ? Users
        : part.kind === "target"
          ? Cpu
          : part.kind === "child_thread"
            ? CornerDownRight
            : part.kind === "thread"
              ? MessageSquare
              : showPresetUserIcon
                ? User
                : null;

  const toneClass = part.kind === "crew" || part.kind === "preset"
    ? "bg-elevated text-amber"
    : part.kind === "skill"
      ? "bg-elevated font-mono-code text-stale"
      : part.kind === "target"
        ? "bg-elevated text-blue"
        : part.kind === "thread"
          ? "bg-accent/10 text-accent"
          : "bg-elevated text-primary";

  const title = part.kind === "file"
    ? part.path
    : part.kind === "skill"
      ? (part.path ? `${display} · ${part.path}` : display)
      : "meta" in part && part.meta
        ? `${display} · ${part.meta}`
        : display;

  return (
    <span
      data-recorded-ref-kind={part.kind}
      title={title}
      className={cn(
        "mx-0.5 inline rounded-sm px-1 py-px font-medium [overflow-wrap:anywhere]",
        display.length <= 24 && "whitespace-nowrap",
        toneClass,
      )}
    >
      {Icon ? (
        display.length <= 24 ? (
          <>
            <Icon className="mr-1 inline size-3 shrink-0 -translate-y-[0.06em] align-middle" aria-hidden="true" />
            <span data-i18n-preserve>{display}</span>
          </>
        ) : (
          <span data-i18n-preserve>
            <span className="whitespace-nowrap">
              <Icon className="mr-1 inline size-3 shrink-0 -translate-y-[0.06em] align-middle" aria-hidden="true" />
              {Array.from(display)[0]}
            </span>
            {Array.from(display).slice(1).join("")}
          </span>
        )
      ) : (
        <span data-i18n-preserve>{display}</span>
      )}
    </span>
  );
}

export function RecordedReferences({ parts }: { parts: readonly PromptFragment[] }) {
  const fileLabels = computeRecordedFileLabels(parts);
  const crewLabels = new Set(parts.flatMap(part => part.kind === "crew" && part.label ? [part.label] : []));
  return (
    <p data-i18n-preserve>
      {parts.map((part, index) => (
        part.kind === "text"
          ? part.text
          : <RecordedReferenceChip key={index} part={part} fileLabels={fileLabels} crewLabels={crewLabels} />
      ))}
    </p>
  );
}

export function reviewDraftLabel(
  draft: DraftSession,
  formatMore: (name: string, remaining: number) => string,
): string | undefined {
  const prompt = draft.pending ? draft.pending.prompt : draft.prompt;
  const parts = draft.pending
    ? draft.pending.promptFragments
    : draft.chipDoc ? extractPromptFragments(draft.chipDoc) : undefined;
  if (!parts?.length) return undefined;
  return deriveThreadTitle(prompt, parts, { formatMore });
}
