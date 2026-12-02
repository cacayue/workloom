import { expect, it } from "vitest";
import { queueActionSchema } from "../thread-contract.ts";

it("accepts editable input fields and only nonnegative integral queue positions", () => {
  const edit = { kind: "edit", prompt: "next", attachments: [{ id: "file" }], policy: { runtimeMode: "read-only" } };
  expect(queueActionSchema.parse(edit)).toEqual(edit);
  for (const position of [-1, 0.5]) expect(queueActionSchema.safeParse({ kind: "reorder", position }).success).toBe(false);
  for (const kind of ["cancel", "promote_to_steer"]) expect(queueActionSchema.parse({ kind })).toEqual({ kind });
});
