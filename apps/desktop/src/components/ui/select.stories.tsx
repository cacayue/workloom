import type { Meta, StoryObj } from "@storybook/react-vite";
import { Globe, Lock, Shield, ShieldCheck, ShieldOff, Sparkles } from "lucide-react";
import { useState } from "react";
import { Select, type SelectOption } from "./select";
import { SettingsSection, SettingsSelectRow } from "./settings-primitives";
import { TooltipProvider } from "./tooltip";

const PERMISSION_OPTIONS: readonly SelectOption[] = [
  {
    value: "read-only",
    label: "只读模式",
    description: "仅浏览文件与检索，禁止写入或执行命令",
    icon: <Lock />,
  },
  {
    value: "ask",
    label: "每次询问",
    description: "写入文件或执行命令前请求确认",
    icon: <Shield />,
  },
  {
    value: "auto-edit",
    label: "自动编辑",
    description: "允许编辑工作区文件，命令仍需审批",
    icon: <Sparkles />,
  },
  {
    value: "auto",
    label: "自动执行",
    description: "在当前工作树内自动完成读写与验证",
    icon: <ShieldCheck />,
  },
  {
    value: "full-access",
    label: "完全访问",
    description: "受限环境已禁用",
    icon: <ShieldOff />,
    disabled: true,
  },
];

const LONG_GROUPED_OPTIONS: readonly SelectOption[] = [
  { value: "codex-5.4", label: "gpt-5.4", description: "主力推理与代码修改", group: "Codex" },
  { value: "codex-5.3", label: "gpt-5.3-codex", description: "高吞吐代码审查", group: "Codex" },
  { value: "codex-mini", label: "gpt-5.3-mini", description: "快速检索与轻量问答", group: "Codex" },
  { value: "claude-opus", label: "claude-opus-4-6", description: "长上下文架构推演", group: "Claude" },
  { value: "claude-sonnet", label: "claude-sonnet-4-6", description: "均衡编码与重构", group: "Claude" },
  { value: "claude-haiku", label: "claude-haiku-4-5", description: "瞬时草稿与摘要", group: "Claude" },
  { value: "pi-default", label: "pi-coder-default", description: "本地工作流编排", group: "Pi" },
  { value: "pi-review", label: "pi-reviewer", description: "差量与规范复核", group: "Pi" },
  { value: "agy-pro", label: "gemini-4-pro", description: "多模态与全局分析", group: "Antigravity" },
  { value: "agy-flash", label: "gemini-4-flash", description: "低延迟日常响应", group: "Antigravity" },
  { value: "agy-lite", label: "gemini-4-lite", description: "批量分类与索引", group: "Antigravity" },
  { value: "local-qwen", label: "qwen3-coder-32b", description: "离线回环模型", group: "本地回环" },
  { value: "local-deepseek", label: "deepseek-r1-32b", description: "本地深度推理", group: "本地回环" },
  { value: "local-llama", label: "llama-4-scout", description: "本地实验通道", group: "本地回环", disabled: true },
];

const LANGUAGE_OPTIONS: readonly SelectOption<"system" | "zh-Hans" | "en">[] = [
  { value: "system", label: "跟随系统 / Follow system", icon: <Globe />, preserveI18n: true },
  { value: "zh-Hans", label: "简体中文", lang: "zh-Hans", preserveI18n: true },
  { value: "en", label: "English", lang: "en", preserveI18n: true },
];

function DefaultSelectDemo() {
  const [value, setValue] = useState("ask");
  return (
    <div className="w-[260px]">
      <Select
        aria-label="运行权限"
        value={value}
        onValueChange={setValue}
        options={PERMISSION_OPTIONS}
      />
    </div>
  );
}

function ExpandedSelectDemo() {
  const [value, setValue] = useState("auto-edit");
  return (
    <div className="min-h-[300px] w-[280px] pt-2">
      <Select
        aria-label="运行权限"
        value={value}
        onValueChange={setValue}
        options={PERMISSION_OPTIONS}
        defaultOpen
      />
    </div>
  );
}

function LongListSelectDemo() {
  const [value, setValue] = useState("claude-sonnet");
  return (
    <div className="min-h-[320px] w-[280px] pt-2">
      <Select
        aria-label="默认模型"
        value={value}
        onValueChange={setValue}
        options={LONG_GROUPED_OPTIONS}
        defaultOpen
      />
    </div>
  );
}

function CompactSelectDemo() {
  const [lang, setLang] = useState<"system" | "zh-Hans" | "en">("zh-Hans");
  const [perm, setPerm] = useState("ask");
  return (
    <div className="flex w-[260px] flex-col gap-3">
      <Select
        aria-label="紧凑语言选择"
        size="sm"
        value={lang}
        onValueChange={setLang}
        options={LANGUAGE_OPTIONS}
      />
      <Select
        aria-label="常规权限选择"
        size="md"
        value={perm}
        onValueChange={setPerm}
        options={PERMISSION_OPTIONS}
      />
    </div>
  );
}

function SelectInSettingsDemo() {
  const [language, setLanguage] = useState<"system" | "zh-Hans" | "en">("zh-Hans");
  return (
    <TooltipProvider>
      <div className="w-[540px] max-w-[92vw]">
        <SettingsSection id="select-settings-demo" title="界面与偏好">
          <SettingsSelectRow
            id="select-demo-lang"
            title="界面语言"
            description="使用 Base UI Select 替换原生下拉，支持键盘导航与主题一致性。"
            value={language}
            onValueChange={setLanguage}
            options={LANGUAGE_OPTIONS}
            isModified={language !== "system"}
            resetLabel="恢复默认"
            onReset={() => setLanguage("system")}
          />
        </SettingsSection>
      </div>
    </TooltipProvider>
  );
}

const meta = {
  title: "UI/Select",
  component: Select,
  parameters: { layout: "centered" },
  args: {
    options: PERMISSION_OPTIONS,
    defaultValue: "ask",
    "aria-label": "运行权限",
  },
} satisfies Meta<typeof Select>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => <DefaultSelectDemo />,
};

export const Expanded: Story = {
  render: () => <ExpandedSelectDemo />,
};

export const LongList: Story = {
  render: () => <LongListSelectDemo />,
};

export const Disabled: Story = {
  render: () => (
    <div className="flex w-[260px] flex-col gap-3">
      <Select
        aria-label="已锁定权限"
        value="read-only"
        options={PERMISSION_OPTIONS}
        disabled
      />
      <Select
        aria-label="未选择占位"
        options={PERMISSION_OPTIONS}
        placeholder="请选择策略…"
      />
    </div>
  ),
};

export const Compact: Story = {
  render: () => <CompactSelectDemo />,
};

export const InSettingsRow: Story = {
  render: () => <SelectInSettingsDemo />,
};
