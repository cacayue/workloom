export function piReadTarget(name: unknown, input: unknown) {
  if (name !== "read" || !input || typeof input !== "object") return;
  const { path, offset, limit, ...rest } = input as Record<string, unknown>;
  if (Object.keys(rest).length || typeof path !== "string" || !path ||
      (offset !== undefined && (typeof offset !== "number" || !Number.isSafeInteger(offset))) ||
      (limit !== undefined && (typeof limit !== "number" || !Number.isSafeInteger(limit)))) return;
  return { path, key: JSON.stringify([path, offset ?? null, limit ?? null]) };
}
