import { parseArgs } from "node:util";
import { runDetailsPageSchema, runDetailsQuerySchema, type RunDetailsPage } from "@workloom/contracts";

const usage = "node apps/server/scripts/run-details.mts <command|thread|input|run> <id> [--limit 1..500] [--cursor <cursor>] [--json]";

function argumentsForQuery() {
  const { values, positionals, tokens } = parseArgs({
    allowPositionals: true, tokens: true,
    options: { json: { type: "boolean" }, cursor: { type: "string" }, limit: { type: "string" } },
  });
  const options = tokens.filter(t => t.kind === "option");
  if (positionals.length !== 2 || new Set(options.map(t => t.name)).size !== options.length ||
      (values.limit !== undefined && !/^[1-9]\d*$/.test(values.limit))) throw new Error(usage);
  const query = runDetailsQuerySchema.parse({
    by: positionals[0], id: positionals[1],
    ...(values.cursor !== undefined && { cursor: values.cursor }),
    ...(values.limit !== undefined && { limit: Number(values.limit) }),
  });
  return { query, json: values.json };
}

function summary(page: RunDetailsPage) {
  const lines = [`${page.mode} · 水位 ${page.throughSeq} · 本页 ${page.entries.length} 条`];
  const unknown = "未知";
  for (const entry of page.entries) {
    if (!("fact" in entry)) continue;
    const f = entry.fact;
    switch (entry.key.split(":")[0]) {
      case "command": lines.push(`已受理 ${f.command_id} → 输入 ${f.input_id ?? unknown}`); break;
      case "rejection": lines.push(`拒绝：${f.reason} · 观察时间 ${f.observed_at_ms} ms`); break;
      case "input": lines.push(`输入 ${f.id}：${f.status} · 投递 ${f.delivery ?? unknown}`); break;
      case "run": lines.push(`运行 ${f.id}：${f.status}${f.awaiting_request ? " · 等待响应：" + (f.wait_kind ?? unknown) : ""}`); break;
      case "attempt": lines.push(`尝试 ${f.id} · 派发 ${f.dispatch_kind ?? unknown} · ${f.dispatched_at ?? unknown}`); break;
      case "selection": lines.push(`执行配置变化 ${f.previous_run_id} → ${f.id}`); break;
      case "sync": lines.push(`同步 #${f.seq} · ${f.event_type} · ${f.created_at}`); break;
      case "disposition": lines.push(`处置 ${f.delegation_id} · ${f.disposition} · ${f.created_at}`); break;
      case "collaborationRun":
        lines.push(`协作运行 ${f.id} · ${f.elapsed_ms ?? unknown} ms · ${f.total_tokens ?? unknown} tokens (${f.usage_status}) · 尝试 ${f.attempt_count}`);
        break;
      case "delegation":
        lines.push(`成员 ${f.child_thread_id} · 读取 ${f.read_count ?? unknown} · 消费 ${f.consume_count ?? unknown} · 处置 ${f.disposition ?? unknown}`);
        break;
      case "history":
        lines.push(`${f.delegation_id} · ${f.kind} · ${f.at} · 关联运行 ${f.parent_run_id ?? unknown}` +
          (f.claimed_at ? ` · 领取 ${f.claimed_at} · 唤醒 ${f.wake_run_id ?? unknown}` : "") +
          (f.ended_at ? ` · 结束 ${f.ended_at} · ${f.reason ?? unknown}` : ""));
        break;
      case "continuity":
        lines.push(`${f.marker_kind} · ${f.material_mode ?? f.phase ?? unknown} · 前轮 ${f.previous_run_id ?? unknown} · 覆盖至 ${f.covered_through_input_id ?? unknown}`);
        break;
    }
  }
  for (const t of page.timings) {
    const stage = t.stage === "combined_wait" ? "等待并集" : t.stage;
    lines.push(`${t.runId ?? "—"} / ${t.attemptId ?? "—"} · ${t.source}:${stage} ${t.wallMs} ms`);
  }
  for (const v of page.clickToVisible) lines.push(`首次可见 ${v.commandId ?? v.requestId}：${v.gap ?? v.durationMs + " ms"}`);
  for (const t of page.firstToken) lines.push(`首 token ${t.attemptId}：${t.evidence}`);
  const points = page.entries.filter(e => "point" in e);
  for (const { point, gap, evidence } of points) {
    lines.push(`${point.source}:${point.stage} · ${point.edge} · ${gap ?? evidence} · ${point.eventId}`);
  }
  if (page.gaps.length) lines.push("缺口：" + page.gaps.join(", "));
  lines.push((page.hasMore ? "下一页" : "查询增量") + "：--cursor " + page.cursor);
  return lines.join("\n");
}

function fail(code: number, message: string) {
  process.exitCode = code;
  console.error(message);
}

async function main() {
  let args;
  try { args = argumentsForQuery(); } catch { return fail(2, usage); }
  try {
    const port = Number(process.env.PORT ?? 3775);
    const response = await fetch(`http://127.0.0.1:${port}/api/run-details/query`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args.query),
      redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (response.status === 400) return fail(2, usage);
    if ([401, 403, 404].includes(response.status)) return fail(3, "运行详情不可访问");
    if (!response.ok) return fail(4, "Host 查询服务不可用");
    const page = runDetailsPageSchema.parse(await response.json());
    console.log(args.json ? JSON.stringify(page) : summary(page));
  } catch {
    fail(4, "Host 查询服务不可用");
  }
}

await main();
