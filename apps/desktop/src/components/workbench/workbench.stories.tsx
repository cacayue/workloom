import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";

const meta = {
  title: "Workbench/Workspace", component: StoryWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ parameters, globals }) => storyTransport(parameters.scene as Scene ?? "sidebar", globals.theme, parameters.surface, parameters.settings),
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
async function showSidebar() {
  const ui = within(document.body);
  const toggle = await ui.findByRole("button", { name: "切换对话侧栏" });
  if (toggle.getAttribute("aria-expanded") === "false") await userEvent.click(toggle);
  return ui;
}
export const GroupedSidebar: Story = { play: async () => { const ui = await showSidebar(); await ui.findByRole("region", { name: "置顶对话" }); } };
export const FlatSidebar: Story = { play: async () => {
  const ui = await showSidebar();
  await userEvent.click(ui.getByRole("button", { name: "筛选与分组" }));
  await userEvent.click(await ui.findByRole("menuitemradio", { name: "按时间平铺" }));
} };
export const SettledDrawer: Story = { play: async () => {
  const ui = await showSidebar(); await userEvent.click(await ui.findByRole("button", { name: /已收尾/ }));
} };
export const SearchNoResults: Story = { play: async () => {
  const ui = await showSidebar(); await userEvent.type(ui.getByRole("searchbox"), "找不到的会话"); await ui.findByText("无匹配对话");
} };
export const EmptySidebar: Story = { parameters: { scene: "draft" }, play: async () => { const ui = await showSidebar(); await ui.findByText("暂无对话"); } };
export const SidebarCollapsed: Story = { play: async ({ canvas }) => {
  const toggle = await canvas.findByRole("button", { name: "切换对话侧栏" });
  if (toggle.getAttribute("aria-expanded") === "true") await userEvent.click(toggle);
  await canvas.findByRole("textbox", { name: "消息" });
} };
export const SurfaceOpen: Story = { parameters: { surface: true }, play: async ({ canvas }) => { await canvas.findByRole("separator"); } };
export const SettingsOpen: Story = { parameters: { settings: true }, play: async () => { await within(document.body).findByText("Host 可用"); } };
export const NotFound: Story = { args: { path: "/missing" }, play: async ({ canvas }) => { await canvas.findByRole("link", { name: "返回首页" }); } };
export const KeyboardResize: Story = { parameters: { surface: true }, play: async ({ canvas }) => {
  const separator = await canvas.findByRole("separator");
  separator.focus(); await userEvent.keyboard("{ArrowLeft}");
} };
