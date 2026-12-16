import type { SkillAdoptionEntry } from "@workloom/contracts";

export interface SelectedSkillInput {
  readonly name: string;
  readonly source: "explicit" | "preset" | "prompt";
}

const SKILL_MENTION_RE = /(?:^|\s)\$((?!\d)[\p{L}\p{N}_.-]+)/gu;

export function extractSkillMentions(text: string): string[] {
  const names = new Set<string>();
  for (const match of text.matchAll(SKILL_MENTION_RE)) {
    if (match[1]) names.add(match[1]);
  }
  return [...names];
}

// A mention or preset selection is not evidence of adoption. Only a matching native report can confirm it.
export function skillReceipt(
  prompt: string,
  adopted: readonly string[] = [],
  selected: readonly SelectedSkillInput[] = [],
): {
  readonly skills: { readonly name: string; readonly status: "adopted" | "unknown" }[];
  readonly entries: SkillAdoptionEntry[];
} | null {
  const byName = new Map<string, { selected: boolean; source: "explicit" | "preset" | "prompt" | "native" }>();
  for (const item of selected) {
    const name = item.name.trim();
    if (!name || byName.has(name)) continue;
    byName.set(name, { selected: true, source: item.source });
  }
  for (const name of extractSkillMentions(prompt)) {
    if (!byName.has(name)) {
      byName.set(name, { selected: true, source: "prompt" });
    }
  }
  const adoptedSet = new Set(adopted.map(item => item.trim()).filter(Boolean));
  for (const name of adoptedSet) {
    if (!byName.has(name)) {
      byName.set(name, { selected: false, source: "native" });
    }
  }
  if (!byName.size) return null;
  const entries: SkillAdoptionEntry[] = Array.from(byName.entries(), ([name, meta]) => ({
    name,
    selected: meta.selected,
    source: meta.source,
    status: adoptedSet.has(name) ? "adopted" : "unknown",
  }));
  return {
    skills: entries.map(({ name, status }) => ({ name, status })),
    entries,
  };
}
