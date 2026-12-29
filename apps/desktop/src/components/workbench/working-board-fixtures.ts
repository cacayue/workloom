import { delegationSummarySchema, errorEnvelopeSchema, proposalResponseBodySchema, proposalResponseRecordSchema, threadChangeSchema, threadsContract, threadStreamEventSchema, type BoardBlock, type BoardSourceQuery, type BoardView, type ProposalResponseBody, type ProposalResponseRecord } from "@workloom/contracts";
import type { DelegationEvent } from "@/features/thread/delegation-inline-card";
import { createStoryMemberData } from "./execution-presets-fixtures";

export type BoardScene = "long-name" | "same-chat" | "missing-time" | "namesakes" | "unknown" | "edited" | "ready" | "empty" | "loading" | "failure" | "conflict" | "revoked" | "pending-revocation" | "source-failure" | "long" | "proposal";
const parent = "thread-main";
const child = "child-timezone";
const filename = "child-filename";
const old = { threadId: parent, inputId: "use-utc", acceptedSeq: 1 };
const current = { threadId: parent, inputId: "store-day", acceptedSeq: 8 };
const late = { threadId: child, inputId: "input-task-timezone", acceptedSeq: 1 };

// Only the identity and creation time of inputs already received by the reader reach the board.
function inputTime({ threadId, inputId, acceptedSeq }: BoardBlock["sources"][number], prompt: string, createdAt: string) {
  const event = threadStreamEventSchema.parse({
    type: "sync.event", entry: { threadId, seq: acceptedSeq, at: createdAt, change: { kind: "inputUpdated", input: {
      threadId, id: inputId, createdAt, updatedAt: createdAt, prompt, sourceKind: "user", continuation: null,
      status: "queued", position: 0, deliveryMode: "auto", targetRunId: null, attachments: [],
      selection: null, policy: null, lastPreflightError: null,
    } } },
  });
  if (event.type !== "sync.event" || event.entry.change.kind !== "inputUpdated") throw new Error("Expected a complete input");
  const input = event.entry.change.input;
  return { threadId: input.threadId, id: input.id, createdAt: input.createdAt };
}

export function boardFixture(en: boolean, scene: BoardScene) {
  // MissingTime has a matching ID in the wrong conversation and a different ID in the right one.
  const extension = { threadId: filename, inputId: scene === "missing-time" ? current.inputId : "keep-extension", acceptedSeq: 3 };
  const first = en ? "Use UTC for the date in exported order filenames. Keep the store name and the .csv extension."
    : "订单导出的文件名先按 UTC 日期命名，保留门店名和 .csv 扩展名。";
  const correction = en ? "No UTC dates in filenames. Stores reconcile by local day. Use the store’s time zone, but leave the timestamps in the file alone."
    : "不要用 UTC 日期命名了，门店按当地营业日对账。文件名改用门店时区，表里的时间戳别动。";
  const evidence = en ? "Compare Shanghai and London in batch E-1216. Do both files have the same date at 00:30 Shanghai time?"
    : "请核查批次 E-1216：上海时间 00:30 同时导出上海店和伦敦店，两份文件的日期是否相同？";
  const filenameTask = en ? "Check filenames when store names are too long." : "请检查门店名过长时生成的文件名。";
  const supplement = en ? "Shorten the store name if needed, but keep the full date and .csv so I can still open the file."
    : "门店名太长可以截短，日期和 .csv 要留全，不然文件打不开。";
  const times = [
    inputTime(old, first, "2026-12-15T15:52:18Z"),
    inputTime(extension, supplement, "2026-12-16T07:50:41Z"),
    ...(scene === "missing-time" ? [] : [
      inputTime(current, correction, "2026-12-16T07:42:09Z"),
      inputTime(late, evidence, "2026-12-16T07:47:35Z"),
    ]),
  ];
  const messages = [
    first,
    en ? "For an order at 00:30 in Shanghai on Dec 16, that would put Dec 15 in the filename. Is that what the store expects?"
      : "上海门店 12 月 16 日凌晨 00:30 的订单，按这个规则会写成 12 月 15 日。门店对账时也用前一天的日期吗？",
    correction,
    en ? "The export will use the store’s local date. For the Shanghai order, the filename is now `Shanghai_2026-12-16.csv`.\n\nI’ll check the midnight boundary and whether long store names preserve the extension."
      : "文件名按门店当地日期生成。上面这笔订单会导出为 `上海店_2026-12-16.csv`，表内时间戳保持不变。\n\n我会再核对跨日边界，以及门店名过长时能否保留扩展名。",
  ];

  const team = createStoryMemberData();
  const tasks = team.tasks.filter(task => task.childThreadId === child || task.childThreadId === filename).map(task => {
    const timezone = task.childThreadId === child;
    const title = timezone && scene === "long-name"
      ? (en ? "CrossRegionReconciliationAndBusinessDayVerification" : "跨地区门店结算与营业日边界核对专员林澈")
      : timezone || scene === "namesakes" ? (en ? "Lin Chen" : "林澈") : (en ? "Zhou Ning" : "周宁");
    const role = timezone ? (en ? "Time zones" : "时区核对") : (en ? "Filenames" : "文件命名");
    return delegationSummarySchema.parse({ ...task, title, role });
  });
  const directory = threadsContract.listMembers["~orpc"];
  directory.inputSchema!.parse({ params: { threadId: parent }, query: { includeTerminal: "true" } });
  const taskByChild = new Map(tasks.map(task => [task.childThreadId, task]));
  const members = team.members
    .filter(member => taskByChild.has(member.childThreadId))
    .map(member => {
      const task = taskByChild.get(member.childThreadId)!;
      return {
        ...member,
        displayName: task.title ?? member.displayName,
        tasks: member.tasks.map(entry => ({ ...entry, ...(task.title && { title: task.title }), ...(task.role && { role: task.role }) })),
      };
    });
  const shared = {
    revision: 1, ownerThreadId: parent, authorThreadId: parent, authorRunId: "run-parent-1",
    visibility: "shared", superseded: false,
  } as const;
  const blocks: BoardBlock[] = [
    { ...shared, blockId: "utc", kind: "decision", sources: [old], superseded: true, updatedAt: "2026-12-16T07:40:00Z",
      title: en ? "Use UTC dates for all stores" : "所有门店统一用 UTC 日期",
      markdown: en ? "The user rejected this rule. Early orders could appear under the previous day, unlike the store ledger."
        : "用户已否决。凌晨的订单可能落到前一天，和门店日账对不上。" },
    { ...shared, blockId: "local", kind: "decision", sources: scene === "same-chat" ? [current, old] : [current], updatedAt: "2026-12-16T07:45:00Z",
      supersedes: { blockId: "utc", revision: 1 },
      title: en ? "Name exports by the store’s local date" : "文件名按门店当地日期生成",
      markdown: en ? "For example, `Shanghai_2026-12-16.csv`. Leave timestamps inside the file **unchanged**."
        : "例如 `上海店_2026-12-16.csv`。表内时间戳**保持不变**。" },
    { ...shared, blockId: "midnight", kind: "counterexample", ownerThreadId: child, authorThreadId: child,
      authorRunId: "run-timezone", sources: [late], updatedAt: "2026-12-16T07:52:00Z",
      title: en ? "One batch, two dates" : "同一批次，上海和伦敦的日期不同",
      markdown: en ? "At 00:30 on Dec 16 in Shanghai, it is still Dec 15 in London. Dates alone cannot identify a batch."
        : "上海店 12 月 16 日凌晨 00:30 导出时，伦敦店还是 12 月 15 日。跨店汇总不能只靠日期匹配。" },
    // In Edited the parent revises a member-owned note without changing its owner.
    { ...shared, blockId: "extension", kind: "note", ownerThreadId: filename,
      title: en ? "Shorten only the store name" : "文件名过长时，只截短门店名",
      ...(scene === "edited" ? {
        revision: 2, authorRunId: "run-parent-2", sources: [extension, current], updatedAt: "2026-12-16T07:56:00Z",
        markdown: en ? "Keep both the local date and `.csv`. Shorten the store name only if needed."
          : "门店当地日期和 `.csv` 必须完整保留，长度超限时再截短门店名。",
      } : {
        authorThreadId: filename, authorRunId: "run-filename", sources: [extension], updatedAt: "2026-12-16T07:54:00Z",
        markdown: en ? "Reserve space for the full date and the `.csv` extension." : "完整保留日期和 `.csv` 扩展名。",
      }) },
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

  if (scene === "proposal") {
    blocks.push({
      ...shared,
      blockId: "export-proposal",
      kind: "proposal",
      revision: 1,
      authorRunId: "run-parent-proposal-1",
      sources: [current],
      updatedAt: "2026-12-16T07:57:00Z",
      title: en ? "Filename migration plan" : "导出文件名改造方案",
      markdown: en
        ? "1. Switch export filenames to the store’s local date.\n2. Keep row timestamps unchanged.\n3. Truncate only the store name when over length."
        : "1. 导出文件名改为门店当地日期。\n2. 表内时间戳保持不变。\n3. 长度超限时仅截短门店名，保留日期与 `.csv`。",
    });
  }

  let proposalResponses: ProposalResponseRecord[] = [];
  let proposalRevision = 1;
  let proposalNote = "";

  function proposalHistory(): Record<string, BoardBlock[]> | undefined {
    if (scene !== "proposal") return undefined;
    const base = blocks.find(block => block.blockId === "export-proposal");
    if (!base) return undefined;
    if (proposalRevision === 1) return { [base.blockId]: [base] };
    return {
      [base.blockId]: [
        { ...base, superseded: true },
        {
          ...base,
          revision: 2,
          authorRunId: "run-parent-proposal-2",
          updatedAt: "2026-12-16T07:59:00Z",
          superseded: false,
          markdown: (en
            ? "1. Switch export filenames to the store’s local date.\n2. Keep row timestamps unchanged.\n3. Include batch ID for cross-region reconciliation.\n"
            : "1. 导出文件名改为门店当地日期。\n2. 表内时间戳保持不变。\n3. 增加批次号便于跨地区对账。\n")
            + (proposalNote ? `\n> ${en ? "Revised per feedback" : "已按意见修订"}：${proposalNote}` : ""),
        },
      ],
    };
  }

  function projection(restricted = false): BoardView {
    const history = proposalHistory();
    const viewBlocks = scene === "empty" ? [] : blocks.map(block => {
      if (scene === "proposal" && block.blockId === "export-proposal" && history) {
        return history[block.blockId]!.at(-1)!;
      }
      return restricted && block.blockId === "midnight" ? { ...block, sources: [] } : block;
    });
    threadsContract.board["~orpc"].inputSchema!.parse({ params: { threadId: parent } });
    return threadsContract.board["~orpc"].outputSchema!.parse({
      cursor: scene === "empty" ? 0 : blocks.length + Number(scene === "edited") + Number(proposalRevision > 1),
      removedBlockIds: [],
      blocks: viewBlocks,
      ...(history && { proposalHistory: history }),
      ...(proposalResponses.length > 0 && { proposalResponses }),
    });
  }

  function segment(source: BoardBlock["sources"][number]) {
    const { threadId, inputId, acceptedSeq } = source;
    threadsContract.readThreadSegment["~orpc"].inputSchema!.parse({
      params: { threadId: parent }, body: { threadId, inputId, view: "input" },
    });
    const member = tasks.find(task => task.childThreadId === threadId);
    const prompt = member ? (threadId === child ? evidence : filenameTask) : inputId === old.inputId ? first : correction;
    const offset = inputId === old.inputId ? 0 : 2;
    const initialId = member ? "input-" + member.id : inputId;
    const seq = member ? 1 : acceptedSeq;
    const extra = threadId === filename ? [{ inputId, task: supplement, attachments: [], acceptedSeq,
      deliverySeq: acceptedSeq + 1, delivery: "delivered", sourceKind: "user" }] : [];
    const page = threadsContract.readThreadSegment["~orpc"].outputSchema!.parse({
      threadId, view: "input", attempts: [], supplements: extra,
      tasks: member ? [{ delegationId: member.id, handle: member.handle, parentRunId: member.parentRunId,
        childThreadId: threadId, boundRunId: member.boundRunId, boundAttemptId: member.boundAttemptId,
        resultAccess: member.resultReady ? "available" : "pending" }] : [],
      resultAccess: threadId === child ? "unavailable" : "available",
      run: { id: member?.boundRunId ?? "run-" + inputId, status: threadId === child ? "running" : "succeeded" },
      first: { inputId: initialId, task: prompt, attachments: [], acceptedSeq: seq, deliverySeq: seq + 1, delivery: "delivered",
        ...(member ? { sourceKind: "delegation", delegationId: member.id } : { sourceKind: "user" }) },
      inputs: [{ inputId: initialId, prompt }, ...extra.map(item => ({ inputId: item.inputId, prompt: item.task }))],
      turns: member ? [] : [{ attemptId: "attempt-" + inputId, gap: null, messages: messages.slice(offset, offset + 2).map((text, index) => ({
        messageId: inputId + "-" + index, providerTurnId: "turn-" + inputId, role: index ? "assistant" : "user", text,
      })) }],
    });
    if (!("view" in page) || page.view !== "input") throw new Error("Expected input detail");
    return page;
  }

  const events: DelegationEvent[] = [old, current].flatMap(source => segment(source).turns.flatMap(turn =>
    turn.messages.map(message => ({ kind: "message" as const, message: { ...message, threadId: parent, instance: "codex-main" } }))));
  return {
    events, parentThreadId: parent, conversations: team.conversations, results: team.results,
    participants(view: BoardView | "loading" | "error") {
      const restricted = typeof view !== "string" && view.blocks.some(block => block.blockId === "midnight" && !block.sources.length);
      const visible = ({ childThreadId }: { childThreadId: string }) =>
        scene !== "empty" && (childThreadId !== child || (!restricted && scene !== "unknown"));
      const response = directory.outputSchema!.parse({ parentThreadId: parent, members: members.filter(visible) });
      return { tasks: tasks.filter(visible), members: response.members };
    },
    async readSource(source: BoardSourceQuery, attempt: number) {
      const page = segment(source);
      if (scene === "source-failure" && !attempt && source.inputId === current.inputId) {
        throw errorEnvelopeSchema.parse({ error: { message: "Input request timed out" } });
      }
      if (scene === "pending-revocation" && source.threadId === child) {
        await new Promise(resolve => window.setTimeout(resolve, 1400));
      }
      const entry = [page.first, ...page.supplements].find(i => i.inputId === source.inputId && i.acceptedSeq === source.acceptedSeq);
      const createdAt = times.find(i => i.threadId === source.threadId && i.id === source.inputId)?.createdAt;
      return threadsContract.boardSource["~orpc"].outputSchema!.parse({
        ...source, sourceKind: entry?.sourceKind, supplement: entry !== page.first,
        prompt: page.inputs.find(i => i.inputId === source.inputId)?.prompt, ...(createdAt && { createdAt }),
      });
    },
    async read(attempt: number) {
      if (scene === "loading") return new Promise<BoardView>(() => {});
      if (scene === "failure" && !attempt) {
        throw errorEnvelopeSchema.parse({ error: { message: "Board request timed out" } });
      }
      return projection((scene === "revoked" || scene === "pending-revocation") && attempt > 0);
    },
    respondProposal(blockId: string, rawBody: ProposalResponseBody) {
      const body = proposalResponseBodySchema.parse(rawBody);
      const record = proposalResponseRecordSchema.parse({
        blockId,
        revision: body.revision,
        action: body.action,
        requestKey: body.requestKey,
        ...(body.note !== undefined ? { note: body.note } : {}),
        decidedAt: "2026-12-16T07:58:00Z",
        ...(body.action === "revision_requested" ? {
          delivery: {
            status: "queued",
            commandId: `story-proposal-${body.requestKey}`,
            inputId: `story-input-${body.requestKey}`,
            runId: "run-parent-proposal-2",
            queuedAt: "2026-12-16T07:58:00Z",
          },
        } : {}),
      });
      proposalResponses = [...proposalResponses, record];
      if (body.action === "revision_requested") {
        proposalNote = body.note ?? "";
      }
      return record;
    },
    advanceProposalRevision() {
      if (scene === "proposal" && proposalRevision === 1) proposalRevision = 2;
    },
    change: threadChangeSchema.parse({ kind: "boardChanged" }),
  };
}
