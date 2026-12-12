import type { Meta, StoryObj } from "@storybook/react-vite";
import { PanelLeftClose, Search } from "lucide-react";
import { useRef } from "react";
import { Button } from "./button";
import { Tooltip, TooltipProvider } from "./tooltip";

function ProgrammaticFocusDemo() {
  const targetRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" size="sm" onClick={() => targetRef.current?.focus()}>
        模拟抽屉程序化首焦
      </Button>
      <Tooltip content="折叠侧栏（仅悬停或显式 Tab 聚焦时显示）" shortcut="⌘B" side="bottom">
        <Button ref={targetRef} size="icon" variant="ghost" aria-label="折叠侧栏">
          <PanelLeftClose aria-hidden="true" />
        </Button>
      </Tooltip>
    </div>
  );
}

const meta = {
  title: "UI/Tooltip",
  component: Tooltip,
  parameters: { layout: "centered" },
  args: {
    content: "搜索",
    shortcut: "Ctrl K",
    side: "bottom",
    children: (
      <Button size="icon" aria-label="搜索">
        <Search aria-hidden="true" />
      </Button>
    ),
  },
  decorators: [
    Story => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof Tooltip>;
export default meta;
export const Default: StoryObj<typeof meta> = {};

export const ProgrammaticFocusSuppressed: StoryObj<typeof meta> = {
  render: () => <ProgrammaticFocusDemo />,
};
