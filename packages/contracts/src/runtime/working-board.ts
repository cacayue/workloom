import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

const id = z.string().min(1).max(256).regex(/\S/);
const revision = z.int().positive();
const position = z.strictObject({ threadId: id, inputId: id });
const source = position.extend({ acceptedSeq: revision });
export const boardSourceQuerySchema = source.extend({ blockId: id });
export const boardQuoteSchema = boardSourceQuerySchema.extend({
  prompt: z.string(), createdAt: z.iso.datetime({ offset: true }).exactOptional(),
  sourceKind: z.enum(["user", "delegation", "delegation_follow_up", "continuation", "delegation_result"]),
  supplement: z.boolean(),
});
export type BoardSourceQuery = DeepReadonly<z.infer<typeof boardSourceQuerySchema>>;
export type BoardQuote = DeepReadonly<z.infer<typeof boardQuoteSchema>>;

const kind = z.enum(["proposal", "decision", "counterexample", "question", "note"]);
const visibility = z.enum(["parent", "members", "shared"]);
const reference = z.strictObject({ blockId: id, revision });

export const boardReadSchema = z.strictObject({
  blockId: id.exactOptional(),
  after: z.int().nonnegative().exactOptional(),
}).refine(q => q.blockId === undefined || q.after === undefined);

const nextAction = z.strictObject({
  label: z.string().min(1).max(40).regex(/^\S(?:[^\r\n]*\S)?$/),
  scope: z.string().min(1).max(500).regex(/^\S(?:[^\r\n]*\S)?$/),
});

export const boardWriteSchema = z.strictObject({
  requestKey: id,
  blockId: id.exactOptional(),
  baseRevision: revision.exactOptional(),
  title: z.string().max(256).regex(/\S/),
  markdown: z.string().max(32768).regex(/\S/),
  nextAction: nextAction.exactOptional(),
  kind: kind.exclude(["decision"]),
  visibility: visibility.exactOptional(),
  memberThreadIds: z.array(id).min(1).max(128).exactOptional(),
  sources: z.array(position).max(32).exactOptional(),
}).refine(v => !v.nextAction || (v.kind === "proposal" && Boolean(v.sources?.length)))
  .refine(v => (v.blockId === undefined) === (v.baseRevision === undefined))
  .refine(v => (v.visibility === "members") === (v.memberThreadIds !== undefined));

const block = z.object({
  nextAction: nextAction.exactOptional(),
  blockId: id, revision, title: z.string(), markdown: z.string(), kind,
  ownerThreadId: id, authorThreadId: id, authorHidden: z.literal(true).exactOptional(), authorRunId: id, updatedAt: z.string(),
  visibility, memberThreadIds: z.array(id).exactOptional(),
  sources: z.array(source), supersedes: reference.exactOptional(),
  superseded: z.boolean(),
});
export const PROPOSAL_RESPONSE_KINDS = ["confirmed", "revision_requested", "execution_requested"] as const;
export type ProposalResponseKind = (typeof PROPOSAL_RESPONSE_KINDS)[number];

export const proposalResponseBodySchema = z.strictObject({
  requestKey: id,
  revision,
  nextAction: nextAction.exactOptional(),
  action: z.enum(PROPOSAL_RESPONSE_KINDS),
  note: z.string().trim().min(1).max(2000).exactOptional(),
}).refine(v => (v.action === "execution_requested") === Boolean(v.nextAction))
  .refine(v => v.action !== "revision_requested" || v.note !== undefined, {
  path: ["note"],
  message: "Revision request requires feedback note",
});

export const proposalRevisionDeliverySchema = z.object({
  status: z.literal("queued"),
  commandId: id,
  inputId: id,
  runId: id.nullable(),
  queuedAt: z.string(),
});

export const proposalResponseRecordSchema = z.object({
  blockId: id,
  revision,
  nextAction: nextAction.exactOptional(),
  action: z.enum(PROPOSAL_RESPONSE_KINDS),
  requestKey: id,
  note: z.string().max(2000).exactOptional(),
  decidedAt: z.string(),
  delivery: proposalRevisionDeliverySchema.exactOptional(),
});

export type ProposalRevisionDelivery = DeepReadonly<z.infer<typeof proposalRevisionDeliverySchema>>;
export type ProposalResponseBody = DeepReadonly<z.infer<typeof proposalResponseBodySchema>>;
export type ProposalResponseRecord = DeepReadonly<z.infer<typeof proposalResponseRecordSchema>>;

export const boardViewSchema = z.object({
  cursor: z.int().nonnegative(), blocks: z.array(block),
  removedBlockIds: z.array(id),
  proposalHistory: z.record(id, z.array(block)).exactOptional(),
  proposalResponses: z.array(proposalResponseRecordSchema).exactOptional(),
});
export type BoardRead = DeepReadonly<z.infer<typeof boardReadSchema>>;
export type BoardWrite = DeepReadonly<z.infer<typeof boardWriteSchema>>;
export type BoardBlock = DeepReadonly<z.infer<typeof block>>;
export type BoardView = DeepReadonly<z.infer<typeof boardViewSchema>>;
