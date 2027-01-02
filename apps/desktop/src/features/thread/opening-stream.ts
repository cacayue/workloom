import { CITATION_VERSION, THREAD_STREAM_PATH, threadStreamEventSchema } from "@workloom/contracts";
import { appendConnectionId, createStreamDiagnostic, newDiagnosticId } from "@/api/session-diagnostics";
import { markOpen } from "./open-timing";

export function openStream(id: string, cursor: number, diag: ReturnType<typeof createStreamDiagnostic>) {
  const connectionId = newDiagnosticId() ?? (import.meta.env.DEV ? crypto.randomUUID() : undefined);
  const url = appendConnectionId(
    `${THREAD_STREAM_PATH.replace(":threadId", encodeURIComponent(id))}?afterSeq=${cursor}&citationVersion=${CITATION_VERSION}`,
    connectionId,
  );
  markOpen(id, "connect", true, connectionId);
  const stream = new EventSource(url);
  diag.open(connectionId, cursor);
  return { stream, connectionId };
}

// Start after admission, before mounting the transcript. The mounted reader
// decodes every frame, including those delivered during React's first commit.
export function prepareStream(id: string, cursor: number, signal: AbortSignal) {
  const diag = createStreamDiagnostic(id);
  const source = openStream(id, cursor, diag);
  const frames: MessageEvent<string>[] = [];
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    source.stream.close();
    frames.length = 0;
    diag.close(source.connectionId, signal.aborted ? "switch" : "reconnect");
  };
  const enqueue = (frame: MessageEvent<string>) => {
    // A delayed mount must resubscribe from its cursor rather than drop a delta.
    if (frames.length >= 64) close();
    else if (!closed) frames.push(frame);
  };
  signal.addEventListener("abort", close, { once: true });
  source.stream.onerror = close;
  for (const schema of threadStreamEventSchema.options) source.stream.addEventListener(schema.shape.type.value, enqueue);
  return {
    diag,
    claim(afterSeq: number) {
      signal.removeEventListener("abort", close);
      for (const schema of threadStreamEventSchema.options) source.stream.removeEventListener(schema.shape.type.value, enqueue);
      if (cursor !== afterSeq) close();
      if (!closed) return { ...source, frames };
    },
  };
}
