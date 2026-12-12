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
  const segments = ["conversations", id + ".db"];
  const before = await antigravityManagedPath(root, segments, "file");
  function query(path: string, index: number) {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      return db
        .prepare(
          `SELECT idx, step_type, status,
             CASE WHEN step_type=17 THEN instr(step_payload, 'QUOTA_EXHAUSTED') END AS quota,
             CASE WHEN step_type=132 AND status=7 THEN instr(step_payload, 'user denied permission') END AS denied
           FROM steps WHERE idx > ? ORDER BY idx DESC LIMIT 1`,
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
    if (step?.denied) return { failure: "已拒绝工具执行，原生回合已结束" };
    if (step?.step_type === 17)
      return {
        failure: step.quota
          ? "当前模型额度已用尽，请用 agy usage 查看恢复时间。重试前请核对已执行的操作。"
          : "原生回合报告失败",
      };
    if (step?.step_type !== 15 || step.status !== 3) return "unknown";
    const reply = await replyState(root, id, index);
    if (reply.pending) return "pending";
    if (reply.model) report(reply.model);
    return "completed";
  };
}
