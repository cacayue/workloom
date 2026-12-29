import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { userEvent, within } from "storybook/test";
import { Button } from "@/components/ui/button";
import { i18n } from "@/i18n/start";
import { storyTransport } from "@/stories/workbench/story-transport";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import originalLayout from "./short-window-original.story.css?inline";

const sizes = [[320, 270], [360, 300], [598, 374], [700, 480]] as const;
const samples = { reading: "阅读", draft: "长草稿", open: "打开设置", settings: "语言焦点", failure: "失败", empty: "新对话", loading: "加载中" };
type Sample = keyof typeof samples;
const exchange = {
  prompt: "四月对账与交易明细",
  followUp: "北区门店 A07 的差额来自哪一笔？",
  answer: "差额是 50.00 元。4 月 30 日的退款已冲回，银行回执要到 5 月 2 日才能核对。\n\n先保留这条记录，收到回执后再标记为已完成。",
};
const replyText = [
  "四月到账 12,438.50 元，其中北区门店 A07 有一笔退款需要复核。",
  "| 交易编号 | 金额 | 入账时间 | 核对依据 | 状态 |\n|---|---:|---|---|---|\n| `NORTH-20260430-0083` | 50.00 元 | 2026-04-30 18:15 | [退款规则文件](./refund.md) | 待验收 |",
  "请对照银行流水，优先核对交易号与退款金额，再检查入账日期。",
].join("\n\n");

function Example({ next, sample }: { next: boolean; sample: Sample }) {
  return <>
    {!next && <style>{originalLayout}</style>}
    <StoryWorkspace path={sample === "empty" ? "/" : "/?threadId=refund"} />
  </>;
}

function Compare({ theme, locale, initial }: { theme: string; locale: string; initial: Sample }) {
  const [size, setSize] = useState<(typeof sizes)[number]>(sizes[0]);
  const [sample, setSample] = useState<Sample>(initial);
  const [width, height] = size;
  return <main className="h-dvh overflow-auto bg-canvas px-4 py-6 text-primary">
    <div className="mx-auto flex max-w-[1424px] flex-wrap items-center justify-between gap-4">
      <h1 className="text-heading">放大后的工作台</h1>
      <div className="flex flex-wrap gap-1">
        {sizes.map(pair => <Button key={pair[0]} size="sm" aria-pressed={pair === size}
          variant={pair === size ? "secondary" : "ghost"} onClick={() => setSize(pair)}>{pair.join(" × ")}</Button>)}
      </div>
      <div className="flex flex-wrap gap-1">
        {(Object.keys(samples) as Sample[]).map(key => <Button key={key} size="sm" aria-pressed={sample === key}
          variant={sample === key ? "secondary" : "ghost"} onClick={() => setSample(key)}>{samples[key]}</Button>)}
      </div>
    </div>
    <div className="mt-8 flex flex-wrap justify-center gap-6">
      {(["original", "candidate"] as const).map(version => {
        const candidate = sample === "settings" || sample === "open" ? "设置 V2" : "阅读 V1";
        const title = version === "candidate" ? candidate : "优化前";
        const frameTitle = `${title} · ${samples[sample]}`;
        const query = new URLSearchParams({
          id: "design-only-short-window-reading--" + version, viewMode: "story",
          globals: "theme:" + theme + ";locale:" + locale, args: "sample:" + sample,
        });
        return <section key={version} aria-label={title} className="max-w-full">
          <h2 className="mb-3 text-page-title font-semibold">{title}</h2>
          <div className="overflow-x-auto ring-1 ring-hairline">
            <iframe title={frameTitle} width={width} height={height}
              className="block border-0" src={"./iframe.html?" + query} />
          </div>
        </section>;
      })}
    </div>
  </main>;
}

const meta = {
  title: "Design-Only/Short Window Reading",
  component: Example,
  parameters: { layout: "fullscreen" },
  args: { next: false, sample: "reading" },
  argTypes: { sample: { control: "select", options: Object.keys(samples) } },
  beforeEach: ({ args, id }) => {
    if (id.endsWith("--before-after")) return;
    const { sample } = args;
    const scene = sample === "failure" ? "failure" : sample === "empty" ? "draft" : "sidebar";
    const restore = storyTransport(id, scene, {
      replyText, exchange, inspectorFile: true, settings: sample === "settings" || sample === "open", providers: [], loadingProviders: sample === "loading",
    });
    if (!restore) return;
    // Changing a comparison frame's URL leaves the document before Storybook can tear it down.
    window.addEventListener("pagehide", restore, { once: true });
    return () => {
      window.removeEventListener("pagehide", restore);
      restore();
    };
  },
  play: async ({ args, canvas, canvasElement, id }) => {
    if (id.endsWith("--before-after")) {
      await Promise.all(Array.from(canvasElement.querySelectorAll("iframe"), async frame => {
        if (frame.contentDocument?.URL === "about:blank" || frame.contentDocument?.readyState !== "complete") {
          await new Promise(resolve => frame.addEventListener("load", resolve, { once: true }));
        }
        const ui = within(frame.contentDocument!.body);
        if (args.sample === "open" || args.sample === "settings") {
          await ui.findByRole("dialog", {}, { timeout: 8000 });
        } else if (args.sample === "reading" || args.sample === "draft") {
          await ui.findByText(/^差额是 50\.00 元/, {}, { timeout: 8000 });
        }
      }));
      return;
    }
    if (args.sample === "settings") {
      const ui = within(document.body);
      const language = await ui.findByRole("combobox", { name: i18n.t("settings:language") }, { timeout: 8000 });
      language.focus();
    } else if (args.sample === "reading" || args.sample === "draft") {
      const line = await canvas.findByText(/^差额是 50\.00 元/, {}, { timeout: 8000 });
      if (args.sample === "draft") {
        const editor = await canvas.findByRole("textbox", { name: i18n.t("composer") });
        editor.focus();
        await userEvent.paste("核对北区 A07 门店与华东门店的入账凭证。按交易号逐笔核对退款方向和银行入账日。".repeat(4));
      }
      const reader = line.closest("[data-reading-viewport]");
      if (reader) reader.scrollBy(0, line.getBoundingClientRect().top - reader.getBoundingClientRect().top);
    }
  },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BeforeAfter: Story = {
  render: ({ sample }, { globals }) => <Compare key={sample} initial={sample} theme={globals.theme} locale={globals.locale} />,
};
export const Original: Story = {};
export const Candidate: Story = { args: { next: true } };
