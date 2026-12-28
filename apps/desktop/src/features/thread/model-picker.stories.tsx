import type { Meta, StoryObj } from "@storybook/react-vite";
import { providersContract, type ModelSelection } from "@workloom/contracts";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { provider } from "@/stories/workbench/story-data";
import { Button } from "@/components/ui/button";
import { TiptapComposer, type ComposerFocusHandle } from "./tiptap-composer";
import { ModelPicker } from "./composer";

const catalog = providersContract.list["~orpc"].outputSchema!;
const model = provider.models[0]!;
const descriptors = model.capabilities?.optionDescriptors ?? [];
const providers = catalog.parse({ providers: [
  { ...provider, supportsSteer: true, models: [{ ...model, capabilities: { optionDescriptors: [...descriptors,
    { type: "select", id: "serviceTier", label: "Service tier", options: [
      { id: "default", label: "Standard", isDefault: true }, { id: "priority", label: "Priority" },
    ] },
  ] } }, { ...model, name: "GPT-5.4 Mini", slug: "gpt-5.4-mini", isDefault: false }] },
  { ...provider, driver: "pi", instanceId: "pi", displayName: "Pi", supportsSteer: false,
    models: [{ ...model, capabilities: { optionDescriptors: [{ type: "boolean", id: "fast", label: "Fast", currentValue: false }] } }] },
] }).providers;

type Scene = "failed-empty" | "error" | "multi" | "unsupported" | "steer" | "alert" | "empty" | "loading" | "long";
function Page({ scene }: { scene: Scene }) {
  const { t } = useTranslation("workbench");
  const anchor = useRef<HTMLDivElement>(null);
  const memory = useRef(new Map<string, ModelSelection>());
  const recovery = scene === "failed-empty";
  const draft = useRef<ComposerFocusHandle>(null);
  const [message, setMessage] = useState("D22");
  const [failed, setFailed] = useState(scene === "error" || recovery);
  const [open, setOpen] = useState(!recovery);
  function retry() {
    setFailed(false);
    if (recovery) draft.current?.focus();
  }
  const [preference, changePreference] = useState<"steer" | "queue">("steer");
  const [selection, setSelection] = useState<ModelSelection>({ instanceId: scene === "steer" ? "pi" : "codex", model: model.slug,
    options: scene === "steer" ? [{ id: "fast", value: true }] :
      [{ id: "reasoningEffort", value: scene === "unsupported" ? "xhigh" : "high" }, { id: "serviceTier", value: "default" }] });
  const list = catalog.parse({ providers: (recovery && failed) || scene === "empty" || scene === "loading" ? [] : scene === "long" ?
    [{ ...providers[0], displayName: "Studio ".repeat(8), models: [{ ...providers[0]!.models[0], name: "Research ".repeat(10) }] }] : providers }).providers;
  const key = (value: ModelSelection) => value.instanceId + ":" + value.model;
  const picker = <ModelPicker open={open} setOpen={setOpen} anchor={anchor} providers={list} selection={recovery && failed ? undefined : selection}
          onChange={value => { memory.current.set(key(selection), selection); setSelection(value); }}
          disabled={false} loading={scene === "loading"}
          capabilities={{ ...(failed && { retry }), preference, changePreference, restore: value => memory.current.get(key(value)) ?? value }} />;
  return <div className="flex min-h-screen items-end justify-center bg-canvas p-3">
    <div ref={anchor} className="w-full max-w-[760px]">
      {scene === "alert" && <p role="alert" className="mb-2 rounded-md border border-hairline bg-surface px-3 py-2 text-xs text-amber">{t("pickerAlert")}</p>}
      {recovery && failed && !open && <div role="alert" className="flex items-center justify-between gap-2 bg-surface px-3 py-2 text-xs text-secondary">
        {t("pickerLoadFailed")}<Button size="sm" variant="outline" onClick={retry}>{t("usageRetry")}</Button>
      </div>}
      {recovery ? <TiptapComposer editorRef={draft} value={message} onChange={setMessage} fileState={{ status: "unbound" }}
        footerRight={picker} primaryAction={<Button disabled variant="ink">发送</Button>} /> :
      <div className="flex justify-end rounded-composer border border-hairline bg-surface p-2 shadow-composer">
        {picker}
      </div>}
    </div>
  </div>;
}
export default { title: "Workbench/Model Picker", component: Page, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Page>;
type Story = StoryObj<typeof Page>;
export const MultiDriver: Story = { args: { scene: "multi" } };
export const UnsupportedOptions: Story = { args: { scene: "unsupported" } };
export const NoSteer: Story = { args: { scene: "steer" } };
export const AlertAvoidance: Story = { args: { scene: "alert" } };
export const Empty: Story = { args: { scene: "empty" } };
export const Loading: Story = { args: { scene: "loading" } };
export const LongText: Story = { args: { scene: "long" } };
export const EmptyCacheRecovery: Story = { args: { scene: "failed-empty" } };
export const ErrorRetry: Story = { args: { scene: "error" } };
