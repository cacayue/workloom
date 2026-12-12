import { replyState } from "./wake.ts";
import { DatabaseSync } from "node:sqlite";
import { realpath, lstat } from "node:fs/promises";
import { join } from "node:path";
import { antigravityManagedPath } from "./paths.ts";
export async function observe(
  profile: string,
  id: string,
  report: (model: string) => void,
) {
  if (!/^[\w-]+$/.test(id)) throw Error("Invalid native id");
  const root = await realpath(profile);
  const segments = ["antigravity-acp", "conversations", id + ".db"];
  const before = await antigravityManagedPath(root, segments, "file");
  function query(path: string, index: number) {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      return db
        .prepare(
          "SELECT idx,step_type,status FROM steps WHERE idx > ? ORDER BY idx DESC LIMIT 1",
        )
        .get(index);
    } finally {
      db.close();
    }
  }
  if (!before && (await lstat(join(root, ...segments)).catch(() => undefined)))
    throw Error("Foreign trajectory");
  const index = before ? Number(query(before.path, -1)?.idx ?? -1) : -1;
  return async () => {
    const after = await antigravityManagedPath(root, segments, "file");
    if (
      !after ||
      (before &&
        (after.info.dev !== before.info.dev ||
          after.info.ino !== before.info.ino))
    )
      return "unknown";
    const step = query(after.path, index);
    if (step?.step_type === 17) return "failed";
    if (step?.step_type !== 15 || step.status !== 3) return "unknown";
    const reply = await replyState(root, id, index);
    if (reply.pending) return "pending";
    if (reply.model) report(reply.model);
    return "completed";
  };
}
