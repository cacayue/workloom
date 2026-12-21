import { desktopMeasurementBatch, LOCAL_COMMAND_SCOPE, type CommandReceipt, type DesktopMeasurementPoint, type ThreadSnapshotWithHistory } from "@workloom/contracts";

const enabled = import.meta.env.VITE_WORKLOOM_MEASUREMENTS === "1";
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
const originals = new Map<string, RequestKeys>();
const replies = new Map<string, Reply>();
function remember<T>(entries: Map<string, T>, id: string, value: T) {
  if (entries.size >= 128) entries.delete(entries.keys().next().value!);
  entries.set(id, value);
  setTimeout(() => {
    if (entries.get(id) === value) entries.delete(id);
  }, 86_400_000);
}

function publish(reply: Reply, stage: ReplyStage, { delivery, runId, at }: Observation) {
  if (!reply.keys) return;
  const keys = { ...reply.keys, inputId: reply.inputId, ...(runId && { runId }), delivery };
  record(keys, stage, at);
}

function replyFor(threadId: string, inputId: string) {
  const existing = replies.get(inputId);
  if (existing) return existing.threadId === threadId ? existing : undefined;
  const reply: Reply = { threadId, inputId, observed: new Map() };
  remember(replies, inputId, reply);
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
    if (click && !click.replay) remember(originals, commandId, keys);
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

function observe(reply: Reply, runId: string | undefined, delivery: Delivery, stage: ReplyStage) {
  if (reply.observed.has(stage)) return;
  const observation = { at: now(), runId, delivery };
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

export function replyReceived(snapshot: ThreadSnapshotWithHistory, runId: string, delivery: "stream" | "replay") {
  if (!enabled) return;
  const threadId = snapshot.thread.id;
  const run = snapshot.runs.find(r => r.id === runId);
  if (!run || (!replies.has(run.inputId) && ![...originals.values()].some(item => item.threadId === threadId))) return;
  const reply = replyFor(threadId, run.inputId);
  if (reply) observe(reply, runId, delivery, delivery);
}

export function renderReply(threadId: string, inputId: string, runId: string, streaming: boolean) {
  if (!enabled) return;
  const reply = replies.get(inputId);
  if (!reply || reply.threadId !== threadId || reply.observed.has("visible")) return;
  const delivery = streaming ? (reply.observed.has("stream") ? "stream" : "replay") : "snapshot";
  observe(reply, runId, delivery, "render");
  return () => {
    if (replies.get(inputId) === reply) observe(reply, runId, delivery, "visible");
  };
}
