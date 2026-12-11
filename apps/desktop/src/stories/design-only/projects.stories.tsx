import type { Meta, StoryObj } from "@storybook/react-vite";
import { Projects } from "./projects";
export default { title: "Design-Only/PM", component: Projects, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Projects>;
export const GoalsAndInbox: StoryObj<typeof Projects> = {};
export const DispatchAgent: StoryObj<typeof Projects> = { args: { dispatchOpen: true } };
export const Evidence: StoryObj<typeof Projects> = { args: { initialFilter: "待验收" } };
