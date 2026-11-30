import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge, StatusDot } from "./badge";

const meta = {
  title: "UI/Badge",
  component: Badge,
  args: { tone: "neutral", children: "草稿" },
} satisfies Meta<typeof Badge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Tones: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Badge>草稿</Badge>
      <Badge tone="sage">已连接</Badge>
      <Badge tone="amber">待确认</Badge>
      <Badge tone="danger">失败</Badge>
      <Badge tone="stale">已过期</Badge>
      <Badge tone="blue">同步中</Badge>
    </div>
  ),
};
export const PulsingStatus: Story = {
  render: () => <span className="inline-flex items-center gap-2 text-sm"><StatusDot tone="sage" pulse />运行中</span>,
};
