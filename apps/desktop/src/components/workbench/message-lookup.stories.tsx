import type { Meta, StoryObj } from "@storybook/react-vite";
import { within, userEvent } from "storybook/test";
import { i18n } from "@/i18n/start";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport } from "@/stories/workbench/story-transport";
import { sourceRound } from "./message-lookup-fixtures";

const source = sourceRound();

export default {
  title: "Design-Only/Message Lookup", component: StoryWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ id }) => storyTransport(id, "sidebar", {
    workspaceCatalog: true, history: true,
    exchange: { prompt: source.title, followUp: "另核一次到账情况。", answer: "已核对。" },
    replyText: source.messages[1]!.text,
  }),
} satisfies Meta<typeof StoryWorkspace>;

export const FindOriginal: StoryObj<typeof StoryWorkspace> = {
  play: async () => {
    const sidebar = within(document.body);
    const toggle = await sidebar.findByRole("button", { name: i18n.t("sidebar") });
    if (toggle.getAttribute("aria-expanded") === "false") await userEvent.click(toggle);
    await userEvent.click(await sidebar.findByText("整理下一轮验收清单"));
    const next = await sidebar.findByRole("button", { name: i18n.t("sidebar") });
    if (next.getAttribute("aria-expanded") === "false") await userEvent.click(next);
    await userEvent.type(await sidebar.findByRole("searchbox"), "North-718");
  },
};
