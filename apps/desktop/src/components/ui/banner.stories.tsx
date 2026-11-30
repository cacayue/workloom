import type { Meta, StoryObj } from "@storybook/react-vite";
import { Banner } from "./banner";

const meta = {
  title: "UI/Banner",
  component: Banner,
  args: { role: "note", tone: "neutral", children: "更改只保存在本机。" },
} satisfies Meta<typeof Banner>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Success: Story = { args: { tone: "sage", children: "更改已保存。" } };
export const Warning: Story = { args: { tone: "amber", children: "关闭前请先保存更改。" } };
export const Alert: Story = { args: { role: "alert", tone: "danger", children: "保存失败，请重试。" } };
