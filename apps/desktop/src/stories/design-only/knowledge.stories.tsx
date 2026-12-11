import type { Meta, StoryObj } from "@storybook/react-vite";
import { Knowledge } from "./knowledge";
export default { title: "Design-Only/Knowledge Base", component: Knowledge, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Knowledge>;
type Story = StoryObj<typeof Knowledge>;
export const Domain: Story = { name: "领域概览与三级目录" };
export const Document: Story = { args: { initial: "预览" } };
export const Diff: Story = { args: { initial: "Diff" } };
export const Experience: Story = { args: { initial: "全局" } };
