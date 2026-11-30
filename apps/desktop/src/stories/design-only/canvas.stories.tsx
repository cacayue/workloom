import type { Meta, StoryObj } from "@storybook/react-vite";
import { Canvas } from "./canvas";
export default { title: "Design-Only/Canvas Split", component: Canvas, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Canvas>;
type Story = StoryObj<typeof Canvas>;
export const Prototype: Story = {};
export const ComponentGallery: Story = { args: { source: "画廊", library: true } };
export const LivePage: Story = { args: { source: "实页" } };
export const Comments: Story = { args: { initialRail: "批注" } };
export const HandoffReady: Story = { args: { clean: true } };
