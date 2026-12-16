import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

const id = z.string().min(1).max(256).regex(/\S/);
const revision = z.int().positive();
const position = z.strictObject({ threadId: id, inputId: id });
const source = position.extend({ acceptedSeq: revision });
const kind = z.enum(["proposal", "decision", "counterexample", "question", "note"]);
const visibility = z.enum(["parent", "members", "shared"]);
const reference = z.strictObject({ blockId: id, revision });

export const boardReadSchema = z.strictObject({
  blockId: id.exactOptional(),
  after: z.int().nonnegative().exactOptional(),
}).refine(q => q.blockId === undefined || q.after === undefined);

export const boardWriteSchema = z.strictObject({
  requestKey: id,
  blockId: id.exactOptional(),
  baseRevision: revision.exactOptional(),
  title: z.string().max(256).regex(/\S/),
  markdown: z.string().max(32768).regex(/\S/),
  kind,
  visibility: visibility.exactOptional(),
  memberThreadIds: z.array(id).min(1).max(128).exactOptional(),
  sources: z.array(position).max(32).exactOptional(),
  checkedThrough: z.array(position).max(32).exactOptional(),
  supersedes: reference.exactOptional(),
}).refine(v => (v.blockId === undefined) === (v.baseRevision === undefined))
  .refine(v => (v.visibility === "members") === (v.memberThreadIds !== undefined))
  .refine(v => v.kind !== "decision" || !!v.sources?.length);

const block = z.object({
  blockId: id, revision, title: z.string(), markdown: z.string(), kind,
  ownerThreadId: id, authorThreadId: id, authorRunId: id, updatedAt: z.string(),
  visibility, memberThreadIds: z.array(id).exactOptional(),
  sources: z.array(source), supersedes: reference.exactOptional(),
  superseded: z.boolean(),
});
export const boardViewSchema = z.object({
  cursor: z.int().nonnegative(), blocks: z.array(block),
  checkedThrough: z.array(source), removedBlockIds: z.array(id),
});
export type BoardRead = DeepReadonly<z.infer<typeof boardReadSchema>>;
export type BoardWrite = DeepReadonly<z.infer<typeof boardWriteSchema>>;
export type BoardBlock = DeepReadonly<z.infer<typeof block>>;
export type BoardView = DeepReadonly<z.infer<typeof boardViewSchema>>;
