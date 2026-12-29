import {
  computeRecordedFileLabels,
  deriveThreadTitle,
  formatPromptFragmentLabel,
  formatPromptFragmentsText,
  serializePromptFragments,
  type PromptFragment,
} from "@workloom/contracts";
import { ReferenceIcon, referenceAppearance, referenceClass } from "@/components/ui/inline-reference";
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
  const display = formatPromptFragmentLabel(part, fileLabels);
  if (!display) return null;

  const showPresetUserIcon = part.kind === "preset" && crewLabels.has(part.label);
  const { Icon, toneClass } = referenceAppearance(part.kind, part.kind === "file" ? part.path : "", showPresetUserIcon);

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
        referenceClass, "mx-0.5 inline [overflow-wrap:anywhere]",
        display.length <= 24 && "whitespace-nowrap",
        toneClass,
      )}
    >
      {Icon ? (
        display.length <= 24 ? (
          <>
            <ReferenceIcon icon={Icon} inline />
            <span data-i18n-preserve>{display}</span>
          </>
        ) : (
          <span data-i18n-preserve>
            <span className="whitespace-nowrap">
              <ReferenceIcon icon={Icon} inline />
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
