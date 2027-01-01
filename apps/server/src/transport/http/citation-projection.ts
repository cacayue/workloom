import { projectCitationFragments, type ThreadInput, type ThreadSnapshotWithHistory } from "@workloom/contracts";

export function legacyCitationInput(input: ThreadInput): ThreadInput {
  const { citationSource, promptFragments, ...rest } = input;
  if (!citationSource && !promptFragments?.some(fragment => fragment.kind === "citation")) return input;
  return { ...rest, ...(promptFragments && { promptFragments: projectCitationFragments(promptFragments) }) };
}

export function legacyCitationSnapshot(snapshot: ThreadSnapshotWithHistory): ThreadSnapshotWithHistory {
  return {
    ...snapshot,
    ...(snapshot.inputs && { inputs: snapshot.inputs.map(legacyCitationInput) }),
    history: snapshot.history?.map(entry => entry.status === "available" ? {
      ...entry, value: { ...entry.value, messages: entry.value.messages.map(message => {
        if (!message.citationSource) return message;
        const { citationSource: _citationSource, ...visible } = message;
        return visible;
      }) },
    } : entry) ?? null,
  };
}
