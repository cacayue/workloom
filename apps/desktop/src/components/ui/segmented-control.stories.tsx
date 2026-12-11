import type { Meta, StoryObj } from "@storybook/react-vite";
import { Columns2, Layers, MessageSquare, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { SegmentedControl, type SegmentedControlOption } from "./segmented-control";
import { SettingsSection, SettingsSegmentedRow } from "./settings-primitives";
import { TooltipProvider } from "./tooltip";

const THEME_OPTIONS: readonly SegmentedControlOption<"dark" | "light">[] = [
  { value: "dark", label: "Loom Obsidian", icon: <Moon /> },
  { value: "light", label: "Loom Vellum", icon: <Sun /> },
];

const FOLLOW_UP_OPTIONS: readonly SegmentedControlOption<"steer" | "queue">[] = [
  { value: "steer", label: "立即引导" },
  { value: "queue", label: "排入队列" },
];

const CANVAS_MODE_OPTIONS: readonly SegmentedControlOption<"canvas" | "review" | "interact">[] = [
  { value: "canvas", label: "画布态", icon: <Layers /> },
  { value: "review", label: "审阅态", icon: <Columns2 /> },
  { value: "interact", label: "交互态", icon: <MessageSquare /> },
];

function DefaultSegmentedDemo() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  return (
    <SegmentedControl
      aria-label="工作台主题"
      value={theme}
      onValueChange={setTheme}
      options={THEME_OPTIONS}
    />
  );
}

function ThreeOptionsAndSizesDemo() {
  const [mode, setMode] = useState<"canvas" | "review" | "interact">("review");
  const [behavior, setBehavior] = useState<"steer" | "queue">("steer");
  return (
    <div className="flex flex-col items-start gap-4">
      <SegmentedControl
        aria-label="画布模式"
        size="md"
        value={mode}
        onValueChange={setMode}
        options={CANVAS_MODE_OPTIONS}
      />
      <SegmentedControl
        aria-label="运行中发送策略"
        size="sm"
        value={behavior}
        onValueChange={setBehavior}
        options={FOLLOW_UP_OPTIONS}
      />
    </div>
  );
}

function FullWidthAndDisabledDemo() {
  const [scope, setScope] = useState<"project" | "global" | "archive">("project");
  return (
    <div className="flex w-[320px] flex-col gap-3">
      <SegmentedControl
        aria-label="知识库范围"
        fullWidth
        value={scope}
        onValueChange={setScope}
        options={[
          { value: "project", label: "项目知识" },
          { value: "global", label: "全局经验库" },
          { value: "archive", label: "只读归档", disabled: true },
        ]}
      />
      <SegmentedControl
        aria-label="锁定主题"
        fullWidth
        disabled
        value="dark"
        onValueChange={() => {}}
        options={THEME_OPTIONS}
      />
    </div>
  );
}

function SegmentedInSettingsDemo() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [followUp, setFollowUp] = useState<"steer" | "queue">("steer");
  return (
    <TooltipProvider>
      <div className="w-[540px] max-w-[92vw]">
        <SettingsSection id="segmented-settings-demo" title="外观与对话行为">
          <SettingsSegmentedRow
            id="segmented-demo-theme"
            title="主题材质"
            description="Loom Obsidian 玄武岩暗房与 Loom Vellum 档案棉纸。"
            value={theme}
            onValueChange={setTheme}
            options={THEME_OPTIONS}
            isModified={theme !== "dark"}
            resetLabel="恢复默认"
            onReset={() => setTheme("dark")}
          />
          <SettingsSegmentedRow
            id="segmented-demo-followup"
            title="运行中发送"
            description="决定执行期间提交新消息时的调度方式。"
            value={followUp}
            onValueChange={setFollowUp}
            options={FOLLOW_UP_OPTIONS}
            size="sm"
            isModified={followUp !== "steer"}
            resetLabel="恢复默认"
            onReset={() => setFollowUp("steer")}
          />
        </SettingsSection>
      </div>
    </TooltipProvider>
  );
}

const meta = {
  title: "UI/SegmentedControl",
  component: SegmentedControl,
  parameters: { layout: "centered" },
  args: {
    value: "dark",
    options: THEME_OPTIONS,
    onValueChange: () => {},
    "aria-label": "工作台主题",
  },
} satisfies Meta<typeof SegmentedControl>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => <DefaultSegmentedDemo />,
};

export const ThreeOptionsAndSizes: Story = {
  render: () => <ThreeOptionsAndSizesDemo />,
};

export const FullWidthAndDisabled: Story = {
  render: () => <FullWidthAndDisabledDemo />,
};

export const InSettingsRow: Story = {
  render: () => <SegmentedInSettingsDemo />,
};
