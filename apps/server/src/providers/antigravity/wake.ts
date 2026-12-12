import * as NodeFSP from "node:fs/promises";
import { Schema, Option } from "effect";
import { antigravityManagedPath } from "./paths.ts";
const MAX_STEP_BYTES = 1024 * 1024,
  MAX_MESSAGE_FILES = 256;
const HIGH_PRIORITY_MESSAGE = "MESSAGE_PRIORITY_HIGH";
const LOW_PRIORITY_MESSAGE = "MESSAGE_PRIORITY_LOW";

const decodeReadReceipts = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Boolean)),
);

const decodeInboxPriorityMessage = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optional(Schema.String),
      priority: Schema.optional(Schema.String),
    }),
  ),
);

async function hasUnreadWakingInboxMessage(
  profileRoot: string,
  sessionId: string,
): Promise<boolean> {
  const directory = [
    "antigravity-acp",
    "brain",
    sessionId,
    ".system_generated",
    "messages",
  ];
  const inbox = await antigravityManagedPath(
    profileRoot,
    directory,
    "directory",
  );
  if (inbox === undefined) return false;
  const entries = await NodeFSP.readdir(inbox.path).catch(() => undefined);
  if (entries === undefined) return false;
  const messageNames = entries.filter(
    (name) => name.endsWith(".json") && name !== "read.json",
  );
  if (messageNames.length === 0 || messageNames.length > MAX_MESSAGE_FILES)
    return false;
  let readReceipts: Readonly<Record<string, boolean>> = {};
  if (entries.includes("read.json")) {
    const receiptFile = await antigravityManagedPath(
      profileRoot,
      [...directory, "read.json"],
      "file",
    );
    if (receiptFile === undefined || receiptFile.info.size > MAX_STEP_BYTES)
      return false;
    const rawReceipts = await NodeFSP.readFile(receiptFile.path, "utf8").catch(
      () => undefined,
    );
    if (rawReceipts === undefined) return false;
    const decodedReceipts = decodeReadReceipts(rawReceipts);
    if (Option.isNone(decodedReceipts)) return false;
    readReceipts = decodedReceipts.value;
  }
  for (const name of messageNames) {
    const fileId = name.slice(0, -5);
    if (readReceipts[fileId] === true) continue;
    const file = await antigravityManagedPath(
      profileRoot,
      [...directory, name],
      "file",
    );
    if (file === undefined || file.info.size > MAX_STEP_BYTES) continue;
    const raw = await NodeFSP.readFile(file.path, "utf8").catch(
      () => undefined,
    );
    if (raw === undefined) continue;
    const decoded = decodeInboxPriorityMessage(raw);
    if (Option.isNone(decoded)) continue;
    if (
      decoded.value.id !== undefined &&
      readReceipts[decoded.value.id] === true
    )
      continue;
    if (decoded.value.priority === HIGH_PRIORITY_MESSAGE) return true;
  }
  return false;
}
const lineSchema = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      type: Schema.String,
      step_index: Schema.Int,
      model: Schema.optional(Schema.String),
      content: Schema.optional(Schema.String),
    }),
  ),
);
export async function transcript(root: string, id: string, tail: boolean) {
  if (!/^[\w-]+$/.test(id)) throw Error("Invalid session");
  const file = await antigravityManagedPath(
    root,
    [
      "antigravity-acp",
      "brain",
      id,
      ".system_generated",
      "logs",
      "transcript.jsonl",
    ],
    "file",
  );
  if (!file) return;
  const handle = await NodeFSP.open(
    file.path,
    NodeFSP.constants.O_RDONLY | NodeFSP.constants.O_NOFOLLOW,
  );
  try {
    const stat = await handle.stat();
    if (
      !stat.isFile() ||
      stat.dev !== file.info.dev ||
      stat.ino !== file.info.ino
    )
      throw Error("Foreign transcript");
    const start = tail ? Math.max(0, stat.size - 256 * 1024) : 0;
    if (stat.size - start > 32 * 1024 * 1024)
      throw Error("Transcript too large");
    const buffer = Buffer.alloc(stat.size - start);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
    return buffer
      .toString("utf8", 0, bytesRead)
      .split("\n")
      .flatMap((line) => Option.toArray(lineSchema(line)));
  } finally {
    await handle.close();
  }
}
export async function replyState(root: string, id: string, startIndex: number) {
  if (await hasUnreadWakingInboxMessage(root, id)) return { pending: true };
  const lines = await transcript(root, id, true);
  const last = lines?.at(-1);
  if (
    last?.type === "SYSTEM_MESSAGE" &&
    !last.content?.includes("priority=" + LOW_PRIORITY_MESSAGE)
  )
    return { pending: true };
  const planner = lines?.findLast(
    (step) => step.step_index > startIndex && step.type === "PLANNER_RESPONSE",
  );
  return { pending: false, model: planner?.model };
}
