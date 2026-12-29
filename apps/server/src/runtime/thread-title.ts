import { deriveRawThreadTitle, parseThreadPaste } from "@workloom/contracts";
import { z } from "zod";
import type { ProviderRegistry } from "../providers/provider-registry.ts";
import type { SendCommandStore } from "../shared/ports/runtime-stores.ts";

const reply = z.strictObject({ title: z.string().trim().min(1).max(80).regex(/^[^\r\n\u2028\u2029]+$/u) });

// Keep the searchable excerpt when the one-shot summary drops an explicit
// issue number. Compare whole identifiers: e.g. #470 does not preserve #47.
function issueNumbers(line: string) {
  return line.toLowerCase().match(/(?<![a-z0-9_-])(?:#|[a-z][a-z0-9]*-)\d+(?![a-z0-9_-])/g) ?? [];
}

export function createThreadTitles(store: SendCommandStore, composer: (typeof ProviderRegistry.Service)["composer"], now: () => string) {
  const pending = new Map<string, AbortController>();

  async function generate({ command, firstContext }: Parameters<SendCommandStore["acceptLaunch"]>[0], inputId: string) {
    const { threadId, prompt, promptFragments } = command;
    const parts = promptFragments?.length ? promptFragments : parseThreadPaste(undefined, prompt);
    const text = parts.flatMap(part => part.kind === "text" ? [part.text] : []).join(" ").trim();
    if (!text) return;
    const controller = new AbortController();
    pending.set(threadId, controller);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
    let failure = "provider_unavailable";
    try {
      const { selection } = firstContext;
      const { instance } = await composer(selection.instanceId);
      if (!instance.generateThreadTitle || signal.aborted) return;
      const output = await instance.generateThreadTitle(selection, text.slice(0, 4096), signal);
      failure = "invalid_response";
      const { title } = reply.parse(JSON.parse(output));
      const generated = new Set(issueNumbers(title));
      const excerpt = deriveRawThreadTitle(prompt, promptFragments);
      if (!signal.aborted && issueNumbers(excerpt).every(number => generated.has(number))) {
        failure = "write_failed";
        store.applyGeneratedTitle(inputId, prompt, title, now());
      }
    } catch {
      if (!controller.signal.aborted) console.warn("thread_title", signal.aborted ? "timeout" : failure);
    } finally {
      pending.delete(threadId);
    }
  }

  return {
    acceptLaunch(input: Parameters<SendCommandStore["acceptLaunch"]>[0]) {
      let created = false;
      const result = store.acceptLaunch(input, () => { created = true; });
      // Only the winning transaction owns this optional work. Never retry on replay.
      if (created && result.kind === "accepted") void generate(input, result.receipt.inputId).catch(() => console.warn("thread_title", "preparation_failed"));
      return result;
    },
    cancel(id: string) { pending.get(id)?.abort(); },
    close() { for (const controller of pending.values()) controller.abort(); },
  };
}
