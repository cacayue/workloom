import { ORPCError } from "@orpc/server";

export function booleanQuery(value: string | undefined, fallback = false) {
  if (value === undefined) return fallback;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new ORPCError("BAD_REQUEST");
}

export function integerQuery(value: string | undefined, fallback: number) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number)) throw new ORPCError("BAD_REQUEST");
  return number;
}
