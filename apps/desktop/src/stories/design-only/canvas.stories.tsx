import type { Meta, StoryObj } from "@storybook/react-vite";
import { Canvas } from "./canvas";
export default { title: "Design-Only/Canvas Split", component: Canvas, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Canvas>;
type Story = StoryObj<typeof Canvas>;
export const Prototype: Story = {};
export const PngComparison: Story = { args: { initialBoard: "PNG 对比", initialMode: "交互态" } };
export const Interaction: Story = { args: { initialMode: "交互态" } };
export const Comments: Story = { args: { initialMode: "审阅态" } };
export const HandoffReady: Story = { args: { initialHandoff: true } };
