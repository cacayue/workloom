import { desktopMeasurementBatch, LOCAL_COMMAND_SCOPE, type CommandReceipt, type DesktopMeasurementPoint, type ThreadSnapshotWithHistory, type ThreadStreamEvent, type ThreadLiveSnapshot } from "@workloom/contracts";

const enabled = window.workloomDesktop?.measurements ?? (import.meta.env.VITE_WORKLOOM_MEASUREMENTS === "1");
type Stamp = Pick<DesktopMeasurementPoint, "monotonicMs" | "sourceAtMs">;
type RequestKeys = { threadId: string; commandId: string; requestId: string };
type Delivery = NonNullable<DesktopMeasurementPoint["delivery"]>;
type ReplyStage = Delivery | "render" | "visible";
export type SendClick = { keys: RequestKeys; prepareSpan: string; replay: boolean; requested: boolean };
export type SendContext = { measurement?: { keys: RequestKeys; click: SendClick | undefined } };
const now = (): Stamp => ({ monotonicMs: performance.now(), sourceAtMs: Date.now() });
let generation: string;
const pending: DesktopMeasurementPoint[] = [];
let sending = false;

// One POST in flight, at most one batch waiting. A diagnostic failure never retries a send.
async function flush() {
  const batch = pending.splice(0);
  try {
    await fetch("/api/measurements/desktop", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Workloom-Local": "1" },
      body: JSON.stringify(batch), redirect: "error", signal: AbortSignal.timeout(2000),
    });
  } catch {
    // Best effort only. Missing observations stay missing.
  } finally {
    if (pending.length) setTimeout(flush, 16);
    else sending = false;
  }
}

function record(keys: RequestKeys, stage: DesktopMeasurementPoint["stage"], at: Stamp,
  edge: DesktopMeasurementPoint["edge"] = "point", spanId?: string) {
  if (pending.length >= 32) return;
  try {
    generation ??= crypto.randomUUID();
    const point = desktopMeasurementBatch.element.safeParse({
      eventVersion: 1, eventId: crypto.randomUUID(), generation, spanId: spanId ?? crypto.randomUUID(),
      source: "desktop", edge, stage, ...keys, ...at,
    });
    if (!point.success) return;
    pending.push(point.data);
    if (!sending) { sending = true; setTimeout(flush, 16); }
  } catch {
    // No diagnostics error may enter the business request's catch branch.
  }
}

export function withSendClick<T>(threadId: string, commandId: string, replay: boolean,
  action: (click?: SendClick) => Promise<T>) {
  if (!enabled) return action();
  let click: SendClick;
  try {
    const at = now();
    const keys = { threadId, commandId, requestId: crypto.randomUUID() };
    click = { keys, prepareSpan: crypto.randomUUID(), replay, requested: false };
    record(keys, "click", at);
    record(keys, "prepare", at, "start", click.prepareSpan);
  } catch {
    return action();
  }
  return action(click).finally(() => {
    if (click.requested) return;
    const end = now();
    record(click.keys, "prepare", end, "end", click.prepareSpan);
    record(click.keys, "prepare_failed", end);
  });
}

export function requestStarted(request: Request, context: SendContext) {
  if (!context.measurement) return;
  const { keys, click } = context.measurement;
  if (click) click.requested = true;
  try {
    request.headers.set("x-workloom-request-id", keys.requestId);
    const at = now();
    if (click) record(keys, "prepare", at, "end", click.prepareSpan);
    const span = crypto.randomUUID();
    record(keys, "request", at, "start", span);
    return (outcome: "response" | "network_failure") => {
      const end = now();
      record(keys, "request", end, "end", span);
      record(keys, outcome, end);
    };
  } catch {
    return;
  }
}

// SSE can beat the HTTP receipt. Buffer stamps, not text. Publish only after matching
// the exact input from a local command; never assign the next Run in the thread.
type Observation = { delivery: Delivery; runId: string | undefined; at: Stamp };
type Reply = {
  threadId: string; inputId: string; keys?: RequestKeys;
  observed: Map<ReplyStage, Observation>;
};
class Recent<T> extends Map<string, T> {
  private timers = new Map<string, number>();

  override set(id: string, value: T) {
    if (this.has(id)) this.delete(id);
    if (this.size >= 128) this.delete(this.keys().next().value!);
    this.timers.set(id, window.setTimeout(() => this.delete(id), 86_400_000));
    return super.set(id, value);
  }

  override delete(id: string) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    return super.delete(id);
  }
}
const originals = new Recent<RequestKeys>();
const replies = new Recent<Reply>();

function publish(reply: Reply, stage: ReplyStage, { delivery, runId, at }: Observation) {
  if (!reply.keys) return;
  const keys = { ...reply.keys, inputId: reply.inputId, ...(runId && { runId }), delivery };
  record(keys, stage, at);
}

function replyFor(threadId: string, inputId: string) {
  const existing = replies.get(inputId);
  if (existing) return existing.threadId === threadId ? existing : undefined;
  const reply: Reply = { threadId, inputId, observed: new Map() };
  replies.set(inputId, reply);
  return reply;
}

export function measureSend<T extends { kind: string; receipt?: CommandReceipt }>(
  threadId: string, commandId: string, click: SendClick | undefined,
  send: (options?: { context: SendContext }) => Promise<T>,
) {
  if (!enabled) return send();
  let keys: RequestKeys;
  try {
    keys = click?.keys ?? { threadId, commandId, requestId: crypto.randomUUID() };
    if (click && !click.replay) originals.set(commandId, keys);
  } catch {
    return send();
  }
  return send({ context: { measurement: { keys, click } } }).then(result => {
    const original = originals.get(commandId);
    const receipt = result.receipt;
    if (original?.threadId === threadId && result.kind === "accepted" && receipt?.scope === LOCAL_COMMAND_SCOPE &&
        receipt.commandId === commandId && receipt.threadId === threadId) {
      const reply = replyFor(threadId, receipt.inputId);
      if (reply && !reply.keys) {
        reply.keys = original;
        for (const [stage, observation] of reply.observed) publish(reply, stage, observation);
      }
      originals.delete(commandId);
    }
    return result;
  });
}

function observe(reply: Reply, runId: string | undefined, delivery: Delivery, stage: ReplyStage, at = now()) {
  if (reply.observed.has(stage)) return;
  const observation = { at, runId, delivery };
  reply.observed.set(stage, observation);
  publish(reply, stage, observation);
}

export function snapshotReceived(snapshot: ThreadSnapshotWithHistory) {
  if (!enabled) return;
  for (const run of snapshot.runs) {
    const reply = replies.get(run.inputId);
    if (reply?.threadId === snapshot.thread.id) observe(reply, run.id, "snapshot", "snapshot");
  }
}

type LiveMessage = ThreadLiveSnapshot["streamingMessages"][number];
// Weak identity follows a specific incoming message through buffering and rerenders.
// A later snapshot can contain the same message ID without being a live delta.
const frames = new WeakMap<LiveMessage, { delivery: "stream" | "snapshot"; at: Stamp }>();
export function receiveFrame(event: ThreadStreamEvent) {
  if (!enabled) return;
  if (event.type === "live.message") frames.set(event.message, { delivery: "stream", at: now() });
  if (event.type === "live.snapshot" && event.snapshot) {
    const at = now();
    for (const message of event.snapshot.streamingMessages) frames.set(message, { delivery: "snapshot", at });
  }
}

export function messageDelivery(message: LiveMessage) {
  return frames.get(message)?.delivery;
}

function incoming(threadId: string, inputId: string) {
  if (!replies.has(inputId) && ![...originals.values()].some(item => item.threadId === threadId)) return;
  return replyFor(threadId, inputId);
}

export function replayReceived(threadId: string, inputId: string, runId?: string) {
  if (!enabled) return;
  const reply = incoming(threadId, inputId);
  if (reply) observe(reply, runId, "replay", "replay");
}

export function liveReceived(snapshot: ThreadSnapshotWithHistory, live: ThreadLiveSnapshot, update?: LiveMessage) {
  if (!enabled) return;
  const run = snapshot.runs.find(r => r.id === live.runId);
  if (!run) return;
  const reply = incoming(snapshot.thread.id, run.inputId);
  if (!reply) return;
  for (const message of update ? [update] : live.streamingMessages) {
    const frame = frames.get(message);
    if (frame && !reply.observed.has(frame.delivery) && /\S/.test(message.text)) {
      observe(reply, run.id, frame.delivery, frame.delivery, frame.at);
    }
  }
}

export function renderReply(threadId: string, inputId: string, runId: string, delivery: Delivery) {
  if (!enabled) return;
  const reply = replies.get(inputId);
  if (!reply || reply.threadId !== threadId || reply.observed.has("visible")) return;
  observe(reply, runId, delivery, "render");
  return () => {
    if (replies.get(inputId) === reply) observe(reply, runId, delivery, "visible");
  };
}
