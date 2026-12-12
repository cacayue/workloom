import { expect, it } from "vitest";
import { skillReceiptSchema } from "../run.ts";

it("does not interpret availability or draft selection as a native receipt", () => {
  for (const status of ["available", "selected", "adopted", "unknown"]) {
    expect(skillReceiptSchema.safeParse({ skills: [{ name: "demo", status }] }).success)
      .toBe(["adopted", "unknown"].includes(status));
  }
});
