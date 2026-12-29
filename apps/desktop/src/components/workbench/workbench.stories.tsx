import { i18n } from "@/i18n/start";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { StoryWorkspace } from "@/stories/workbench/story-workspace";
import { project, providersByState } from "@/stories/workbench/story-data";
import { storyTransport, type Scene } from "@/stories/workbench/story-transport";

const meta = {
  title: "Workbench/Workspace", component: StoryWorkspace, parameters: { layout: "fullscreen" },
  beforeEach: ({ parameters, id }) => storyTransport(id, parameters.scene as Scene ?? "sidebar", parameters),
} satisfies Meta<typeof StoryWorkspace>;
export default meta;
type Story = StoryObj<typeof meta>;
async function showSidebar() {
  const ui = within(document.body);
  const toggle = await ui.findByRole("button", { name: i18n.t("sidebar") });
  if (toggle.getAttribute("aria-expanded") === "false") await userEvent.click(toggle);
  return ui;
}
export const GroupedSidebar: Story = { play: async () => { const ui = await showSidebar(); await ui.findByRole("region", { name: i18n.t("pins") }); } };
export const FlatSidebar: Story = { play: async () => {
  const ui = await showSidebar();
  await userEvent.click(ui.getByRole("button", { name: i18n.t("menu") }));
  await userEvent.click(await ui.findByRole("menuitemradio", { name: i18n.t("byTime") }));
  await userEvent.click(ui.getByRole("button", { name: i18n.t("menu") }));
  await ui.findByRole("menuitemradio", { name: i18n.t("byTime"), checked: true });
  await userEvent.keyboard("{Escape}");
} };
export const SettledDrawer: Story = { play: async () => {
  const ui = await showSidebar(); await userEvent.click(await ui.findByRole("button", { name: name => name.startsWith(i18n.t("settled")) }));
  await ui.findByRole("button", { name: name => name.startsWith("核对历史凭证") });
} };
export const SearchNoResults: Story = { play: async () => {
  const ui = await showSidebar(); await userEvent.type(ui.getByRole("searchbox"), "找不到的会话"); await ui.findByText(i18n.t("noMatches"));
} };
export const EmptySidebar: Story = { parameters: { scene: "draft" }, play: async () => { const ui = await showSidebar(); await ui.findByRole("button", { name: i18n.t("newInProject", { project: project.name }) }); } };
export const SidebarCollapsed: Story = { play: async ({ canvas }) => {
  const toggle = await canvas.findByRole("button", { name: i18n.t("sidebar") });
  if (toggle.getAttribute("aria-expanded") === "false") await userEvent.click(toggle);
  await userEvent.click(await canvas.findByRole("button", { name: i18n.t("sidebar"), expanded: true }));
  await canvas.findByRole("button", { name: i18n.t("sidebar"), expanded: false });
  await canvas.findByRole("textbox", { name: i18n.t("composer") });
} };
export const InspectorOpen: Story = {
  args: { path: "/?threadId=refund" }, parameters: { scene: "conversation", inspectorFile: true },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "退款规则文件" }));
    await canvas.findByRole("button", { name: "refund.md", pressed: true });
    await canvas.findByText("预览中的退款说明");
  },
};
export const SettingsOpen: Story = { parameters: { settings: true, providers: providersByState }, play: async () => {
  const ui = within(document.body);
  await userEvent.click(await ui.findByRole("button", { name: i18n.t("settings:sectionSystem") }));
  await ui.findByText(i18n.t("registered", { count: 4 }));
} };
export const NotFound: Story = { args: { path: "/missing" }, play: async ({ canvas }) => { await canvas.findByRole("link", { name: i18n.t("backHome") }); } };
export const KeyboardResize: Story = { parameters: { surface: true }, play: async ({ canvas }) => {
  const separator = await canvas.findByRole("separator");
  separator.focus(); await userEvent.keyboard("{ArrowLeft}");
  await canvas.findByRole("separator", { value: { now: 416 } });
} };
