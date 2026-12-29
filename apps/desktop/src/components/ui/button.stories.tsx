import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowUp, Check, Copy, ShieldAlert } from "lucide-react";
import { Button } from "./button";

const meta = {
  title: "UI/Button",
  component: Button,
  args: { children: "复制", variant: "ghost", size: "md", disabled: false },
} satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithIcon: Story = {
  render: ({ children, ...args }) => (
    <Button {...args}>
      <Copy aria-hidden="true" />
      {children}
    </Button>
  ),
};
export const Disabled: Story = { args: { disabled: true, variant: "ink", children: "发送" } };
export const Variants: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ink">
          <Check aria-hidden="true" />
          允许本次 (ink)
        </Button>
        <Button variant="primary">主操作 (primary)</Button>
        <Button variant="secondary">次级仪器 (secondary)</Button>
        <Button variant="outline">本会话允许 (outline)</Button>
        <Button variant="ghost">取消 (ghost)</Button>
        <Button variant="danger">
          <ShieldAlert aria-hidden="true" />
          拒绝 (danger)
        </Button>
        <Button variant="destructive">回滚文档 (destructive)</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="xs">
          极简 xs
        </Button>
        <Button variant="outline" size="sm">
          紧凑 sm
        </Button>
        <Button variant="outline" size="md">
          常规 md
        </Button>
        <Button variant="ink" size="icon" aria-label="发送">
          <ArrowUp aria-hidden="true" />
        </Button>
        <Button size="iconSm" aria-label="复制">
          <Copy aria-hidden="true" />
        </Button>
      </div>
    </div>
  ),
};
