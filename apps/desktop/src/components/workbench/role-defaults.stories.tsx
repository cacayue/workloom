import type { Crew } from "@workloom/contracts";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { STORY_PROJECTS, STORY_FILES, STORY_SKILLS, validateSaveCrew, validateSavePreset, INITIAL_CREWS, INITIAL_PRESETS, STORY_PROVIDERS, validateCatalogSnapshot } from "./execution-presets-fixtures";
import { RoleDefaults } from "./role-defaults";

function Preview({ view, state = "ready" }: Pick<Parameters<typeof RoleDefaults>[0], "view" | "state">) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { enabled: false } } }));
  const [presets, setPresets] = useState(() => INITIAL_PRESETS.slice(0, 3));
  const [crews, setCrews] = useState<readonly Crew[]>(() => state === "empty" ? [] : [
    { ...INITIAL_CREWS[0]!, projectId: "orders", name: state === "long" ? "跨工作树架构契约与多端产品体验联合发布检查团队" : "研发团队" },
    { ...INITIAL_CREWS[0]!, id: "crew-review", name: "设计评审", presetIds: [presets[0]!.id, presets[2]!.id] },
  ]);
  const catalog = validateCatalogSnapshot(presets, crews, STORY_PROVIDERS);
  return <QueryClientProvider client={client}><TooltipProvider>
    <RoleDefaults key={state} catalog={{
      ...catalog, presets, crews: catalog.crewSummaries, providers: STORY_PROVIDERS,
      projects: STORY_PROJECTS.map(item => item.id === "orders" ? { ...item, name: "MyAgent" } : item),
      activeProjectId: "orders", activeMainPresetId: null, availableFiles: STORY_FILES, availableSkills: STORY_SKILLS,
      onSavePreset: async body => {
        const saved = validateSavePreset(body, presets);
        setPresets(items => [...items.filter(item => item.id !== saved.id), saved]);
        return saved;
      },
      onDeletePreset: async id => setPresets(items => items.filter(item => item.id !== id)),
      onSaveCrew: async body => {
        const saved = validateSaveCrew(body, crews);
        setCrews(items => [...items.filter(item => item.id !== saved.id), saved]);
        return saved;
      },
    }} view={view ?? "composer"} state={state}/>
  </TooltipProvider></QueryClientProvider>;
}

export default { title: "Workbench/RoleDefaults", component: Preview, parameters: { layout: "fullscreen" } } satisfies Meta<typeof Preview>;
type Story = StoryObj<typeof Preview>;
export const Composer: Story = {};
export const Picker: Story = { args: { view: "picker" } };
export const Project: Story = { args: { view: "settings" } };
export const Selected: Story = { args: { view: "picker", state: "selected" } };
export const Global: Story = { args: { view: "global" } };
export const LongNames: Story = { args: { view: "picker", state: "long" } };
export const Empty: Story = { args: { view: "picker", state: "empty" } };
export const Loading: Story = { args: { view: "picker", state: "loading" } };
export const Retry: Story = { args: { view: "picker", state: "failed" } };
