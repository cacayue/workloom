import type { Meta, StoryObj } from "@storybook/react-vite";
import { Search } from "lucide-react";
import { Button } from "./button";
import { Tooltip, TooltipProvider } from "./tooltip";

const meta = {
  title: "UI/Tooltip",
  component: Tooltip,
  parameters: { layout: "centered" },
  args: {
    content: "搜索",
    shortcut: "Ctrl K",
    side: "bottom",
    children: <Button size="icon" aria-label="搜索"><Search aria-hidden="true" /></Button>,
  },
  decorators: [(Story) => <TooltipProvider><Story /></TooltipProvider>],
} satisfies Meta<typeof Tooltip>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
