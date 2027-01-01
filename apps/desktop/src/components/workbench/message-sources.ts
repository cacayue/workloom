import { useQuery } from "@tanstack/react-query";
import { threads } from "@/features/thread/api";
import { formatPromptFragmentsText, resolveExactPromptFragments } from "@/features/thread/composer-review";
import { branchDefaults, historyOwner } from "@/features/thread/history-owner";

export type MessageSource = { id: string; projectId: string | null; project: string; title: string };
type Message = { role: "user" | "assistant"; messageId: string; text: string };
export type SourceRound = { project: string; title: string; key: string; messages: readonly Message[] };

async function readRounds(source: MessageSource, signal: AbortSignal) {
  const snapshot = await threads.snapshot(source.id, signal, true, null);
  if (snapshot.thread.id !== source.id || snapshot.thread.projectId !== source.projectId) throw new Error("Source changed");
  const resolve = historyOwner(snapshot.attempts);
  const rounds = new Map<string, Message[]>();
  const branched = Boolean(branchDefaults(snapshot));
  const inputs = new Map(snapshot.inputs?.map(input => [input.id, input]));
  const runsById = new Map(snapshot.runs.map(run => [run.id, run]));
  const inputForTurnMessage = (runId: string | undefined, messageId: string) => {
    if (!runId) return undefined;
    const candidate = inputs.get(messageId);
    const run = runsById.get(runId);
    if (!candidate || !run || candidate.sourceKind !== "user") return undefined;
    if (run.inputId === candidate.id) return candidate;
    if (candidate.deliveryMode === "steer" && candidate.status === "dispatched" && candidate.targetRunId === run.id) return candidate;
    return undefined;
  };
  let incomplete = false;
  for (const entry of snapshot.history ?? []) {
    if (entry.status !== "available") { incomplete = true; continue; }
    if (entry.value.gaps?.length || entry.value.conflicts?.length) incomplete = true;
    for (const message of entry.value.messages) {
      const run = resolve(entry.binding, message)?.runId;
      if (!run && branched) continue;
      const key = run ?? JSON.stringify([entry.binding.instanceId, entry.binding.providerThreadId, message.providerTurnId]);
      const messages = rounds.get(key) ?? [];
      const fragments = message.role === "user"
        ? resolveExactPromptFragments(inputForTurnMessage(run, message.messageId), message.text, message.source === "external")
        : undefined;
      messages.push({ role: message.role, messageId: message.messageId, text: fragments ? formatPromptFragmentsText(fragments) : message.text });
      rounds.set(key, messages);
    }
  }
  for (const run of snapshot.runs) {
    const input = inputs.get(run.inputId);
    const messages = rounds.get(run.id) ?? [];
    if (input?.sourceKind === "user" && !messages.some(message => message.role === "user")) {
      const fragments = resolveExactPromptFragments(input, input.prompt);
      messages.unshift({ role: "user", messageId: input.id, text: fragments ? formatPromptFragmentsText(fragments) : input.prompt });
      rounds.set(run.id, messages);
    }
  }
  return { rounds, incomplete };
}

// Keep full histories out of the search cache. Only the matching rounds live as long as the dialog.
export function useMessageSources(sources: readonly MessageSource[], term: string) {
  const needle = term.toLowerCase();
  return useQuery({
    queryKey: ["message-sources", needle, sources.map(s => [s.id, s.projectId])],
    gcTime: 0, retry: false, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const results: SourceRound[] = [];
      let incomplete = false;
      for (let i = 0; i < sources.length; i += 3) {
        signal.throwIfAborted();
        const batch = sources.slice(i, i + 3);
        const pages = await Promise.allSettled(batch.map(source => readRounds(source, signal)));
        signal.throwIfAborted();
        for (const [index, page] of pages.entries()) {
          if (page.status === "rejected") { incomplete = true; continue; }
          incomplete ||= page.value.incomplete;
          const source = batch[index]!;
          for (const [id, messages] of page.value.rounds) {
            if (!needle || messages.some(message => message.text.toLowerCase().includes(needle))) {
              results.push({ key: JSON.stringify([source.id, id]), title: source.title, project: source.project, messages });
            }
          }
        }
      }
      return { results, incomplete };
    },
  });
}
