import { errorEnvelopeSchema, threadChangeSchema, threadsContract, type BoardBlock, type BoardView } from "@workloom/contracts";
import type { DelegationEvent } from "@/features/thread/delegation-inline-card";

export type BoardScene = "ready" | "empty" | "loading" | "failure" | "conflict" | "revoked" | "pending-revocation" | "source-failure" | "long";
const parent = "thread-main";
const child = "child-timezone";
const old = { threadId: parent, inputId: "use-utc", acceptedSeq: 1 };
const current = { threadId: parent, inputId: "store-day", acceptedSeq: 8 };
const late = { threadId: child, inputId: "input-task-timezone", acceptedSeq: 1 };

export function boardFixture(en: boolean, scene: BoardScene) {
  const first = en ? "Use UTC for the date in exported order filenames. Keep the store name and the .csv extension."
    : "订单导出的文件名先按 UTC 日期命名，保留门店名和 .csv 扩展名。";
  const correction = en ? "No UTC dates in filenames. Stores reconcile by local day. Use the store’s time zone, but leave the timestamps in the file alone."
    : "不要用 UTC 日期命名了，门店按当地营业日对账。文件名改用门店时区，表里的时间戳别动。";
  const evidence = en ? "Compare Shanghai and London in batch E-1216. Do both files have the same date at 00:30 Shanghai time?"
    : "请核查批次 E-1216：上海时间 00:30 同时导出上海店和伦敦店，两份文件的日期是否相同？";
  const messages = [
    first,
    en ? "For an order at 00:30 in Shanghai on Dec 16, that would put Dec 15 in the filename. Is that what the store expects?"
      : "上海门店 12 月 16 日凌晨 00:30 的订单，按这个规则会写成 12 月 15 日。门店对账时也用前一天的日期吗？",
    correction,
    en ? "The export will use the store’s local date. For the Shanghai order, the filename is now `Shanghai_2026-12-16.csv`.\n\nI’ll check the midnight boundary and whether long store names preserve the extension."
      : "文件名按门店当地日期生成。上面这笔订单会导出为 `上海店_2026-12-16.csv`，表内时间戳保持不变。\n\n我会再核对跨日边界，以及门店名过长时能否保留扩展名。",
  ];


  const shared = {
    revision: 1, ownerThreadId: parent, authorThreadId: parent, authorRunId: "run-parent-1",
    visibility: "shared", superseded: false,
  } as const;
  const blocks: BoardBlock[] = [
    { ...shared, blockId: "utc", kind: "decision", sources: [old], superseded: true, updatedAt: "2026-12-16T07:40:00Z",
      title: en ? "Previous rule: UTC dates" : "原方案：所有门店统一用 UTC 日期",
      markdown: en ? "The user rejected this rule. Early orders could appear under the previous day, unlike the store ledger."
        : "用户已否决。凌晨的订单可能落到前一天，和门店日账对不上。" },
    { ...shared, blockId: "local", kind: "decision", sources: [current], updatedAt: "2026-12-16T07:45:00Z",
      supersedes: { blockId: "utc", revision: 1 },
      title: en ? "Name exports by the store’s local date" : "文件名按门店当地日期生成",
      markdown: en ? "Use **the store’s time zone** for the date in the filename. Keep the store name and `.csv` extension. Timestamps inside the file stay unchanged."
        : "以**门店所在时区**计算文件名中的日期，保留门店名和 `.csv` 扩展名。表内时间戳不变。" },
    { ...shared, blockId: "midnight", kind: "counterexample", ownerThreadId: child, authorThreadId: child,
      authorRunId: "run-timezone", sources: [late], updatedAt: "2026-12-16T07:52:00Z",
      title: en ? "Late report: one batch, two dates" : "迟到的反馈：同一批次有两个日期",
      markdown: en ? "At 00:30 on Dec 16 in Shanghai, it is still Dec 15 in London. Dates alone cannot identify a batch across stores. Keep local dates and verify how to match the files."
        : "上海店已是 12 月 16 日，伦敦店仍是 12 月 15 日。跨店汇总不能只靠日期识别批次。\n\n仍按当地日期命名，批次如何关联待确认。" },
  ];
  if (scene === "conflict") blocks.push({
    ...shared, kind: "question", blockId: "cutoff", sources: [], updatedAt: "2026-12-16T07:56:00Z",
    title: en ? "Conflicting cutoffs for overnight stores" : "通宵门店的分日口径有冲突",
    markdown: en ? "The ledger rolls over at 04:00, but the export changes dates at midnight. Until the user clarifies, keep the local calendar date."
      : "日账按凌晨 4 点分日，导出按零点换日。两种口径尚未统一，确认前仍按门店当地自然日命名。",
  });
  if (scene === "long") {
    const samples = ["Asia/Shanghai", "America/New_York", "Europe/Berlin", "Pacific/Auckland", "Asia/Tokyo", "America/Chicago"];
    blocks.push({ ...shared, kind: "note", blockId: "notes", sources: [current], updatedAt: "2026-12-16T07:58:00Z",
      title: en ? "Reconciliation checklist" : "跨时区对账记录",
      markdown: samples.map(zone => "## " + zone + "\n\n" + (en
        ? "- Compare orders at 23:59 and 00:01 against local dates.\n- Verify that timestamps in exported rows still match the original order.\n- Check that the filename still ends in `.csv` after truncation."
        : "- 分别对照 23:59 与 00:01 的两笔订单，核对文件名日期。\n- 对比原始订单与表内时间戳，确保没有二次换算。\n- 门店名过长时，截断后仍须保留 `.csv` 扩展名。")).join("\n\n")
        + "\n\n`" + "store_identifier_".repeat(8) + ".csv`",
    });
  }

  function projection(restricted = false): BoardView {
    threadsContract.board["~orpc"].inputSchema!.parse({ params: { threadId: parent } });
    return threadsContract.board["~orpc"].outputSchema!.parse({
      cursor: scene === "empty" ? 0 : blocks.length, removedBlockIds: [], checkedThrough: [],
      blocks: scene === "empty" ? [] : blocks.map(block =>
        restricted && block.blockId === "midnight" ? { ...block, sources: [] } : block),
    });
  }

  function segment(source: BoardBlock["sources"][number]) {
    const { threadId, inputId, acceptedSeq } = source;
    threadsContract.readThreadSegment["~orpc"].inputSchema!.parse({
      params: { threadId: parent }, body: { threadId, inputId, view: "input" },
    });
    const delegated = threadId === child;
    const prompt = delegated ? evidence : inputId === old.inputId ? first : correction;
    const offset = inputId === old.inputId ? 0 : 2;
    const page = threadsContract.readThreadSegment["~orpc"].outputSchema!.parse({
      threadId, view: "input", tasks: [], attempts: [], supplements: [],
      resultAccess: delegated ? "unavailable" : "available",
      run: { id: delegated ? "run-timezone" : "run-" + inputId, status: delegated ? "running" : "succeeded" },
      first: { inputId, task: prompt, attachments: [], acceptedSeq, deliverySeq: acceptedSeq + 1, delivery: "delivered",
        ...(delegated ? { sourceKind: "delegation", delegationId: "task-timezone" } : { sourceKind: "user" }) },
      inputs: [{ inputId, prompt }],
      turns: delegated ? [] : [{ attemptId: "attempt-" + inputId, gap: null, messages: messages.slice(offset, offset + 2).map((text, index) => ({
        messageId: inputId + "-" + index, providerTurnId: "turn-" + inputId, role: index ? "assistant" : "user", text,
      })) }],
    });
    if (!("view" in page) || page.view !== "input") throw new Error("Expected input detail");
    return page;
  }

  const events: DelegationEvent[] = [old, current].flatMap(source => segment(source).turns.flatMap(turn =>
    turn.messages.map(message => ({ kind: "message" as const, message: { ...message, threadId: parent, instance: "codex-main" } }))));
  return {
    events,
    async readSource(source: BoardBlock["sources"][number], attempt: number) {
      const page = segment(source);
      if (scene === "source-failure" && !attempt && source.inputId === current.inputId) {
        throw errorEnvelopeSchema.parse({ error: { message: "Input request timed out" } });
      }
      if (scene === "pending-revocation" && source.threadId === child) {
        await new Promise(resolve => window.setTimeout(resolve, 1400));
      }
      return page;
    },
    async read(attempt: number) {
      if (scene === "loading") return new Promise<BoardView>(() => {});
      if (scene === "failure" && !attempt) {
        throw errorEnvelopeSchema.parse({ error: { message: "Board request timed out" } });
      }
      return projection((scene === "revoked" || scene === "pending-revocation") && attempt > 0);
    },
    change: threadChangeSchema.parse({ kind: "boardChanged" }),
  };
}
