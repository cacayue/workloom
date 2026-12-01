import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowUp, Copy } from "lucide-react";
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
  render: ({ children, ...args }) => <Button {...args}><Copy aria-hidden="true" />{children}</Button>,
};
export const Disabled: Story = { args: { disabled: true, variant: "ink", children: "发送" } };
export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="ink">发送</Button>
      <Button variant="ghost" size="xs">取消</Button>
      <Button variant="outline" size="sm">重试</Button>
      <Button variant="danger">删除</Button>
      <Button size="icon" aria-label="发送"><ArrowUp aria-hidden="true" /></Button>
      <Button size="iconSm" aria-label="复制"><Copy aria-hidden="true" /></Button>
    </div>
  ),
};
