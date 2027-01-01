import type { Meta, StoryObj } from "@storybook/react-vite";
import { CitationReview, type Excerpt, type ReviewMessage, type SentMessage } from "./citation-review";

type SceneArgs = {
  scene:
    | "review"
    | "reading"
    | "streaming"
    | "long"
    | "stale"
    | "retry"
    | "readonly";
};

function buildBaseMessages(en: boolean): ReviewMessage[] {
  if (en) {
    return [
      {
        id: "u1",
        role: "user",
        turnLabel: "Turn 1 · Question",
        paragraphs: ["How can we speed up the inventory page?"],
      },
      {
        id: "a1",
        role: "assistant",
        turnLabel: "Turn 1",
        paragraphs: [
          "Cache the catalog, not the stock count",
          "The inventory page combines two kinds of data. Separate them before changing the cache policy.",
          "01   Product details",
          "Cache names and thumbnails for 30 minutes. Invalidate the entry whenever an editor publishes a change.",
          "02   Available stock",
          "A delay of 30 minutes here could lead to overselling. Refresh the count after each order and verify it at checkout.",
          "03   Rollout",
          "Start with one warehouse. Track page load time and inventory discrepancies before expanding.",
        ],
      },
    ];
  }
  return [
    {
      id: "u1",
      role: "user",
      turnLabel: "第 1 轮 · 提问",
      paragraphs: ["库存页有点慢，怎么调整缓存策略？"],
    },
    {
      id: "a1",
      role: "assistant",
      turnLabel: "第 1 轮",
      paragraphs: [
        "把商品资料和可售库存分开缓存",
        "库存页慢，主要是因为每次刷新数量时，页面都要重新加载商品资料。建议把两类数据拆开处理。",
        "01   商品资料",
        "商品名称、规格和缩略图可以缓存 30 分钟。运营人员修改商品资料后，主动清除对应商品的缓存。",
        "02   可售库存",
        "这里如果也等 30 分钟才刷新，就可能出现超卖。订单提交后立即更新可售数量，结算前再校验一次。",
        "03   灰度上线",
        "先选一个仓库试运行，对比首屏加载时间和库存差异率。确认两项指标都符合预期，再推广到其他仓库。",
      ],
    },
  ];
}

function buildSceneData(scene: SceneArgs["scene"], en: boolean): {
  messages: ReviewMessage[];
  initial: Excerpt[];
  initialSent: SentMessage[];
  readOnly?: boolean | undefined;
  historyRetryFault?: boolean | undefined;
} {
  const base = buildBaseMessages(en);
  const reply = base[1]!;
  const target = en ? "30 minutes" : "30 分钟";

  if (scene === "reading") {
    return { messages: base, initial: [], initialSent: [] };
  }

  if (scene === "review") {
    const initial: Excerpt[] = [
      {
        id: "r1",
        messageId: "a1",
        paragraph: 3,
        start: reply.paragraphs[3]!.indexOf(target),
        text: target,
        note: en ? "Try 5 minutes first." : "先改成 5 分钟，观察命中率。",
        turnLabel: reply.turnLabel,
        sectionLabel: en ? "01 Product details" : "01 商品资料",
        sourceState: "ok",
      },
      {
        id: "r2",
        messageId: "a1",
        paragraph: 5,
        start: reply.paragraphs[5]!.indexOf(target),
        text: target,
        note: en ? "What happens if the update fails?" : "如果更新失败，怎么避免超卖？",
        turnLabel: reply.turnLabel,
        sectionLabel: en ? "02 Available stock" : "02 可售库存",
        sourceState: "ok",
      },
    ];
    return { messages: base, initial, initialSent: [] };
  }

  if (scene === "streaming") {
    const streamingReply: ReviewMessage = en
      ? {
          id: "a2",
          role: "assistant",
          turnLabel: "Turn 2",
          streaming: true,
          paragraphs: [
            "Cache invalidation checklist",
            "Even though this opening paragraph is complete, commenting stays locked until the entire reply finishes. You can still select and comment on Turn 1 above.",
            "01   Product edits",
            "Purge the catalog key immediately after the save commits, then warm the thumbnail variant in the background.",
            "02   Order deduction",
            "Treat stock count as authoritative in the database and never let stale edge cache override checkout checks.",
          ],
        }
      : {
          id: "a2",
          role: "assistant",
          turnLabel: "第 2 轮",
          streaming: true,
          paragraphs: [
            "缓存失效检查清单",
            "虽然首段文字已经完整输出，但整条回答结束前仍不能批注；上一条已结束的第 1 轮回答不受影响，仍可继续批注。",
            "01   商品编辑",
            "资料落库后立即清除对应商品缓存，并在后台预热常用缩略图规格。",
            "02   订单扣减",
            "可售库存以数据库为准，结账前再校验一次，不允许旧边缘缓存覆盖扣减结果。",
          ],
        };
    const u2: ReviewMessage = en
      ? { id: "u2", role: "user", turnLabel: "Turn 2 · Question", paragraphs: ["What should we check before turning this on?"] }
      : { id: "u2", role: "user", turnLabel: "第 2 轮 · 提问", paragraphs: ["上线前还需要核对哪些失效细节？"] };
    return { messages: [...base, u2, streamingReply], initial: [], initialSent: [] };
  }

  if (scene === "long") {
    const longParagraph = en
      ? "Cache names, specifications, and thumbnails for 30 minutes across the catalog edge layer. Whenever an editor publishes a change, immediately invalidate the corresponding product key and log the invalidation latency.\nMeanwhile, keep available stock separate with direct database verification at checkout so concurrent orders never oversell."
      : "商品名称、规格、卖点文案和缩略图可以在目录缓存层统一缓存 30 分钟，运营人员修改商品资料并发布后，立即清除对应商品的缓存键，并记录失效传播耗时。\n与此同时，可售库存必须与商品资料拆分存储，订单提交后立即更新数量，结算前再次核对数据库真值，避免高并发下出现超卖。";
    const msgs: ReviewMessage[] = [
      base[0]!,
      {
        ...reply,
        paragraphs: [
          reply.paragraphs[0]!,
          reply.paragraphs[1]!,
          reply.paragraphs[2]!,
          longParagraph,
          reply.paragraphs[4]!,
          reply.paragraphs[5]!,
        ],
      },
    ];
    const initial: Excerpt[] = [
      {
        id: "l1",
        messageId: "a1",
        paragraph: 3,
        start: 0,
        text: longParagraph,
        note: en
          ? "Split this paragraph into two concrete rollout gates and confirm the latency budget."
          : "建议拆成两条独立上线门禁，并明确失效传播耗时的告警阈值。",
        turnLabel: reply.turnLabel,
        sectionLabel: en ? "01 Product details" : "01 商品资料",
        sourceState: "ok",
      },
      {
        id: "l2",
        messageId: "a1",
        paragraph: 5,
        start: reply.paragraphs[5]!.indexOf(target),
        text: target,
        note: en ? "Zero delay for stock." : "库存不能等 30 分钟。",
        turnLabel: reply.turnLabel,
        sectionLabel: en ? "02 Available stock" : "02 可售库存",
        sourceState: "ok",
      },
    ];
    const initialSent: SentMessage[] = [
      {
        id: "ls1",
        body: en ? "Saved earlier for comparison." : "已发出的长摘录同样支持展开全文。",
        items: [{ ...initial[0]!, id: "ls1-i1" }],
      },
    ];
    return { messages: msgs, initial, initialSent };
  }

  if (scene === "stale") {
    const initial: Excerpt[] = [
      {
        id: "s-ok",
        messageId: "a1",
        paragraph: 3,
        start: reply.paragraphs[3]!.indexOf(target),
        text: target,
        note: en ? "This citation still matches and jumps accurately." : "这条出处正常，点击仍可精确高亮。",
        turnLabel: reply.turnLabel,
        sectionLabel: en ? "01 Product details" : "01 商品资料",
        sourceState: "ok",
      },
      {
        id: "s-rewritten",
        messageId: "a1",
        paragraph: 5,
        start: 0,
        text: en ? "Keep stock cached for 15 minutes during flash sales." : "大促期间可售库存可暂缓 15 分钟刷新。",
        note: en ? "Too risky even during flash sales." : "大促期间更不能延迟 15 分钟刷新。",
        turnLabel: reply.turnLabel,
        sourceState: "rewritten",
      },
      {
        id: "s-ambiguous",
        messageId: "a1",
        paragraph: 3,
        start: 0,
        text: target,
        note: en ? "Clarify which 30-minute threshold this refers to." : "重复出现且缺少上下文锚点，不能猜位置。",
        turnLabel: reply.turnLabel,
        sourceState: "ambiguous",
      },
      {
        id: "s-unavail",
        messageId: "a0",
        paragraph: 0,
        start: 0,
        text: en ? "Legacy settlement cutoff window: 02:00 UTC." : "旧结算对账窗口：每日 02:00。",
        note: en ? "Keep the original excerpt visible even after access changes." : "撤权后保留我已发出的摘录，不泄露原回答。",
        turnLabel: en ? "Earlier thread" : "原来源会话",
        sourceState: "unavailable",
      },
    ];
    const initialSent: SentMessage[] = [
      {
        id: "ss1",
        body: en ? "Sent snapshots stay read-only." : "已发送的失效快照只读保留，不被后续草稿改写。",
        items: [
          {
            ...initial[1]!,
            id: "ss1-i1",
            note: en ? "Please drop the 15-minute delay." : "请删掉 15 分钟缓冲的建议。",
          },
        ],
      },
    ];
    return { messages: base, initial, initialSent };
  }

  if (scene === "retry") {
    const earlierMsgs: ReviewMessage[] = [
      {
        ...base[0]!,
        hiddenUntilLoaded: true,
        historyPage: "page-0",
      },
      {
        ...base[1]!,
        hiddenUntilLoaded: true,
        historyPage: "page-0",
      },
      en
        ? { id: "u2", role: "user", turnLabel: "Turn 2 · Question", paragraphs: ["What metrics should we watch during rollout?"] }
        : { id: "u2", role: "user", turnLabel: "第 2 轮 · 提问", paragraphs: ["灰度期间重点盯哪几个指标？"] },
      en
        ? {
            id: "a2",
            role: "assistant",
            turnLabel: "Turn 2",
            paragraphs: [
              "Rollout monitoring",
              "Track p95 page load time, catalog cache hit rate, and stock discrepancy rate across the pilot warehouse.",
              "If discrepancy rate rises above zero for two consecutive intervals, roll back the stock cache switch immediately.",
              "Keep product catalog caching enabled during rollback so the page stays responsive while stock queries return to direct reads.",
            ],
          }
        : {
            id: "a2",
            role: "assistant",
            turnLabel: "第 2 轮",
            paragraphs: [
              "灰度监控指标",
              "重点对比试点仓库的首屏 p95 加载耗时、商品资料缓存命中率，以及库存差异率。",
              "若连续两个采样窗口库存差异率大于零，立即关闭库存缓存开关并保留商品资料缓存，避免回滚导致整体雪崩。",
              "等库存直查恢复稳定后，再逐项排查失效事件积压和重试队列。",
            ],
          },
    ];
    const initial: Excerpt[] = [
      {
        id: "rt1",
        messageId: "a1",
        paragraph: 5,
        start: reply.paragraphs[5]!.indexOf(target),
        text: target,
        note: en ? "Confirm the fallback when stock refresh lags." : "回看第 1 轮：确认刷新延迟时的兜底逻辑。",
        turnLabel: reply.turnLabel,
        sectionLabel: en ? "02 Available stock" : "02 可售库存",
        sourceState: "unloaded",
      },
    ];
    return { messages: earlierMsgs, initial, initialSent: [], historyRetryFault: true };
  }

  // readonly
  const archivedSent: SentMessage[] = [
    {
      id: "ro1",
      body: en ? "Archived review notes remain readable." : "归档后仍可查看并回源定位历史批注。",
      items: [
        {
          id: "ro-i1",
          messageId: "a1",
          paragraph: 3,
          start: reply.paragraphs[3]!.indexOf(target),
          text: target,
          note: en ? "Verified after changing to 5 minutes." : "已改为 5 分钟并确认命中率。",
          turnLabel: reply.turnLabel,
          sectionLabel: en ? "01 Product details" : "01 商品资料",
          sourceState: "ok",
        },
      ],
    },
  ];
  return { messages: base, initial: [], initialSent: archivedSent, readOnly: true };
}

const meta = {
  title: "Design-Only/Citation Review",
  parameters: { layout: "fullscreen" },
  render: (args: SceneArgs, { globals }) => {
    const en = globals.locale === "en";
    const data = buildSceneData(args.scene, en);
    return (
      <CitationReview
        key={`${args.scene}-${en ? "en" : "zh"}`}
        messages={data.messages}
        initial={data.initial}
        initialSent={data.initialSent}
        readOnly={data.readOnly}
        historyRetryFault={data.historyRetryFault}
        en={en}
      />
    );
  },
} satisfies Meta<SceneArgs>;

export default meta;
type Story = StoryObj<SceneArgs>;

export const Review: Story = { args: { scene: "review" } };
export const Reading: Story = { args: { scene: "reading" } };
export const Streaming: Story = { args: { scene: "streaming" } };
export const LongExcerpt: Story = { args: { scene: "long" } };
export const StaleSnapshots: Story = { args: { scene: "stale" } };
export const HistoryRetry: Story = { args: { scene: "retry" } };
export const ReadOnly: Story = { args: { scene: "readonly" } };
