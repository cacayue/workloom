import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { userEvent, within } from "storybook/test";
import { i18n } from "@/i18n/start";
import { storyTransport } from "@/stories/workbench/story-transport";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import type { WindowState, WindowAction } from "@/lib/desktop";
import { DesktopFrame } from "./desktop-frame";

function Preview({ initial }: { initial: WindowState }) {
  const [state, set] = useState(initial);
  return <DesktopFrame state={state} act={(action: WindowAction) => {
    if (action === "maximize") set({ ...state, maximized: !state.maximized });
    if (action === "quit" || action === "cancel") set({ ...state, confirming: action === "quit" });
    if (action === "retry") set({ ...state, running: 2 });
  }}><StoryWorkspace path={initial.running === 0 ? "/" : "/?threadId=refund"} /></DesktopFrame>;
}

const active: WindowState = { maximized: false, tray: true, running: 2, confirming: false };
const meta = {
  title: "Design-Only/Desktop Window", component: Preview, parameters: { layout: "fullscreen" },
  beforeEach: ({ id, args }) => storyTransport(id, args.initial.running === 0 ? "draft" : "conversation", { workspaceCatalog: true }),
  args: { initial: active },
} satisfies Meta<typeof Preview>;
export default meta;
type Story = StoryObj<typeof meta>;

async function menu() {
  const ui = within(document.body);
  await userEvent.click(await ui.findByRole("button", { name: i18n.t("appMenu") }));
  await ui.findByRole("menuitem", { name: /Workloom/ });
}

export const Running: Story = {};
export const Tray: Story = { play: menu };
export const NoTray: Story = { args: { initial: { ...active, tray: false } }, play: menu };
export const Quit: Story = { play: async () => {
  await menu();
  const ui = within(document.body);
  await userEvent.click(await ui.findByRole("menuitem", { name: /Workloom/ }));
  await ui.findByRole("dialog", { name: i18n.t("quitTitle") });
} };
export const Empty: Story = { args: { initial: { ...active, running: 0, maximized: true } } };
export const Connecting: Story = { args: { initial: { ...active, running: "connecting" } } };
export const Reconnect: Story = { args: { initial: { ...active, running: "offline" } } };
