import type { ThreadToolCall } from "@workloom/contracts";
function groupCalls(calls: readonly ThreadToolCall[]) {
  const groups: { start: number; items: ThreadToolCall[] }[] = [];
  calls.forEach((call, i) => {
    const group = groups.at(-1);
    const previous = group?.items.at(-1);
    if (
      group &&
      previous?.name === call.name &&
      previous.providerTurnId === call.providerTurnId &&
      previous.status === "completed" &&
      (call.status === "completed" || call.status === "running")
    )
      group.items.push(call);
    else groups.push({ start: i + 1, items: [call] });
  });
  return groups;
}

function CallRow({ call, step }: { call: ThreadToolCall; step: number }) {
  const detail = call.detail;
  return (
    <details className="review-fold" data-call={call.toolCallId}>
      <summary className="cursor-pointer break-all rounded-sm px-2 py-0.5 hover:bg-subtle">
        第 {step} 步　{call.name}　{call.target}{" "}
        {call.status === "failed" && <span className="text-danger">失败</span>}
        {call.status === "declined" && "已拒绝"}
        {call.status === "running" && "执行中"}
      </summary>
      <div className="space-y-1 rounded-md bg-subtle px-3 py-2">
        {detail?.command && (
          <code className="break-all">$ {detail.command}</code>
        )}
        {detail?.inputSummary && <p>输入：{detail.inputSummary}</p>}
        {detail?.output && (
          <pre className="whitespace-pre-wrap break-all text-primary">
            {detail.output}
          </pre>
        )}
        {detail?.exitCode !== undefined && <p>退出码 {detail.exitCode}</p>}
        {detail?.diff && (
          <pre className="whitespace-pre-wrap break-all">{detail.diff}</pre>
        )}
      </div>
    </details>
  );
}

export function ReviewCalls({ calls }: { calls: readonly ThreadToolCall[] }) {
  return (
    <>
      {groupCalls(calls).map(({ start, items }) => {
        const first = items[0]!;
        const key = first.toolCallId;
        const rows = items.map((call, index) => (
          <CallRow key={call.toolCallId} call={call} step={start + index} />
        ));
        if (first.status === "failed" || first.status === "declined")
          return rows;
        return (
          <details className="review-fold" key={key}>
            <summary className="cursor-pointer rounded-sm px-2 py-0.5 hover:bg-subtle">
              <span className="inline-block w-20 tabular-nums">
                {items.length === 1
                  ? "第 " + start + " 步"
                  : start + "–" + (start + items.length - 1) + " 步"}
              </span>
              <span className="text-primary">
                {{
                  read: "读取文件",
                  bash: "执行命令",
                  write: "写入文件",
                  edit: "编辑文件",
                }[first.name] ?? first.name}
              </span>{" "}
              · {items.length} 次
            </summary>
            <div className="pl-5">{rows}</div>
          </details>
        );
      })}
    </>
  );
}
