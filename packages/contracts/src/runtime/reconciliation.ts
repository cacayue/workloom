import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import { attemptReleaseSchema } from "./attempt.ts";

export const confirmReleaseBodySchema = z.object({
  confirmed: z.literal(true),
  actorId: z.literal("local").exactOptional(),
});

export const confirmReleaseSuccessSchema = z.object({
  kind: z.literal("released"),
  release: attemptReleaseSchema,
});

export type ConfirmReleaseInput = DeepReadonly<Pick<z.infer<typeof confirmReleaseBodySchema>, "confirmed"> & {
  threadId: string;
  attemptId: string;
}>;
export type ConfirmReleaseSuccess = DeepReadonly<z.infer<typeof confirmReleaseSuccessSchema>>;
export type ConfirmReleaseResult =
  | ConfirmReleaseSuccess
  | { readonly kind: "notFound" }
  | { readonly kind: "notPending" };
