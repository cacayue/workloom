import type { Meta, StoryObj } from "@storybook/react-vite";
import { within, userEvent } from "storybook/test";
import { i18n } from "@/i18n/start";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport } from "@/stories/workbench/story-transport";
import { SidebarSearchFallback } from "./thread-sidebar";
import { MessageLookup } from "./message-lookup";
import { sourceRound } from "./message-lookup-fixtures";

const source = sourceRound();
const sources = [source];
function LookupWorkspace() {
  return <SidebarSearchFallback.Provider value={(term, dismiss) => <MessageLookup key={term} term={term} sources={sources} dismiss={dismiss} />}>
    <StoryWorkspace />
  </SidebarSearchFallback.Provider>;
}

export default {
  title: "Design-Only/Message Lookup", component: LookupWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ id }) => storyTransport(id, "sidebar", {
    workspaceCatalog: true, history: true,
    exchange: { prompt: source.title, followUp: "另核一次到账情况。", answer: "已核对。" },
    replyText: source.detail.turns[0]!.messages[1]!.text,
  }),
} satisfies Meta<typeof LookupWorkspace>;

export const FindOriginal: StoryObj<typeof LookupWorkspace> = {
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
