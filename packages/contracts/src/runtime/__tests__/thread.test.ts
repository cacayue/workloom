import { expect, it } from "vitest";
import { deriveThreadTitle } from "../thread.ts";

it.each(["\u2028", "\u2029", "\r"])("uses the first nonblank line with separator %j", separator => {
  expect(deriveThreadTitle(separator + " one" + separator + "two")).toBe("one");
});
it("counts Unicode code points rather than UTF-16 units", () => {
  expect(deriveThreadTitle("😀".repeat(81))).toBe("😀".repeat(80));
});
it("collapses internal whitespace", () => {
  expect(deriveThreadTitle("  one\t  two ")).toBe("one two");
});
it("trims whitespace left by truncation", () => {
  expect(deriveThreadTitle("a".repeat(79) + " b")).toBe("a".repeat(79));
});
it("uses the protocol title for a blank prompt", () => {
  expect(deriveThreadTitle(" \r\n\u2028\t")).toBe("新对话");
});
