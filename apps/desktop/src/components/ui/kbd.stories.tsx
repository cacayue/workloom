import type { Meta, StoryObj } from "@storybook/react-vite";
import { Kbd } from "./kbd";

const meta = { title: "UI/Kbd", component: Kbd, args: { children: "Esc" } } satisfies Meta<typeof Kbd>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Shortcut: Story = {
  render: () => <span className="inline-flex items-center gap-1 text-sm">搜索 <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd></span>,
};
