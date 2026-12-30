import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { presetCatalogSnapshotSchema, projectsContract } from "@workloom/contracts";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { apiQuery } from "@/api/orpc-client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ModelPreferencesContext, usePreferences } from "./model-preferences-context";
import { ProjectSettingsReview } from "./project-settings-review";
import { buildInitialProjectAssets, initialProviderInstances } from "./settings-page.stories";

function fixtureClient() {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  for (const {
    project: { id },
  } of buildInitialProjectAssets()) {
    const key = apiQuery.projects.listBranches.queryOptions({ input: { params: { projectId: id } } }).queryKey;
    client.setQueryData(
      key,
      projectsContract.listBranches["~orpc"].outputSchema!.parse({
        currentBranch: "main",
        dirty: false,
        items: ["main", "dev", "milestone/m1.11"].map((name) => ({
          name,
          isCurrent: name === "main",
          occupiedSlotId: null,
        })),
      }),
    );
    client.setQueryData(
      ["execution-presets", "catalog", id],
      presetCatalogSnapshotSchema.parse({
        presets: [],
        presetSummaries: [],
        crews: [{ id: "dev", name: "Workloom", description: "", presetCount: 3 }],
      }),
    );
  }
  return client;
}

function Review({ long = false }: { long?: boolean }) {
  const { t } = useTranslation("settings");
  const [client] = useState(fixtureClient);
  const [assets, setAssets] = useState(() =>
    buildInitialProjectAssets().map((item, i) =>
      i === 0
        ? {
            ...item,
            busy: true,
            project: { ...item.project, name: long ? "Workloom-".repeat(8) : item.project.name },
          }
        : item,
    ),
  );
  const [id, setId] = useState("myagent");
  const [copied, setCopied] = useState<string | null>(null);
  const [teams, setTeams] = useState<Record<string, string | null | undefined>>({ myagent: "dev" });
  const prefs = usePreferences({
    instances: initialProviderInstances,
    defaultModel: { instanceId: "codex", model: "gpt-5.4" },
    availableModels: [
      { key: "codex:gpt-5.4", instanceId: "codex", model: "gpt-5.4", label: "GPT-5.4", descriptors: [] },
    ],
    defaultRuntimeMode: "auto",
    supportedRuntimeModes: ["auto", "read-only"],
  });
  const asset = assets.find((item) => item.project.id === id)!;
  function update(patch: Partial<typeof asset>) {
    setAssets((current) => current.map((item) => (item.project.id === id ? { ...item, ...patch } : item)));
  }
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <ModelPreferencesContext.Provider
          value={{
            ...prefs,
            teams: {
              global: null,
              projects: teams,
              change: (key, value) => {
                if (key) setTeams((previous) => ({ ...previous, [key]: value }));
              },
            },
          }}
        >
          <main className="min-h-screen bg-canvas p-2 text-ui text-primary sm:p-8">
            <div className="mx-auto max-w-3xl rounded-xl border border-hairline bg-surface p-4 sm:p-8">
              <h1 className="mb-4 border-b border-hairline pb-3 text-page-title">{t("projectScope")}</h1>
              <ProjectSettingsReview
                key={id + asset.project.status}
                projects={assets}
                asset={asset}
                onSelectProject={setId}
                globalEnv="local"
                globalMode="auto"
                copiedPath={copied}
                onCopy={setCopied}
                onRename={(name) => update({ project: { ...asset.project, name } })}
                onPin={(pinned) => update({ pinned })}
                onArchive={() => update({ project: { ...asset.project, status: "archived" } })}
                onRestore={() => update({ project: { ...asset.project, status: "active" } })}
                onCleanWorktree={(request) =>
                  update({
                    slots: asset.slots.filter((slot) =>
                      "slotId" in request ? slot.id !== request.slotId : !request.staleIds.includes(slot.id),
                    ),
                  })
                }
              />
            </div>
          </main>
        </ModelPreferencesContext.Provider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

const meta = {
  title: "Design-Only/Project Settings",
  component: Review,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Review>;
export default meta;
export const Project: StoryObj<typeof meta> = {};
export const LongName: StoryObj<typeof meta> = { args: { long: true } };
