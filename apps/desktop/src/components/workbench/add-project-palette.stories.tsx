import type { Meta, StoryObj } from "@storybook/react-vite";
import { directoryBrowseResultSchema, projectsContract } from "@workloom/contracts";
import { useState } from "react";
import { project as sampleProject } from "@/stories/workbench/story-data";
import { AddProjectPalette } from "./add-project-palette";
import type { AddProjectRequest, DirectoryBrowseResult } from "./add-project-palette-logic";

const projectsSchema = projectsContract.list["~orpc"].outputSchema!;
const sampleProjects = projectsSchema.parse([
  { ...sampleProject, id: "p-workloom", name: "MyAgent", workspaceRoot: "/home/dev/Workspaces/MyAgent", status: "active", repositoryIdentity: "/home/dev/Workspaces/MyAgent/.git" },
  { ...sampleProject, id: "p-archived", name: "LegacyBilling", workspaceRoot: "/home/dev/Workspaces/LegacyBilling", status: "archived", repositoryIdentity: "/home/dev/Workspaces/LegacyBilling/.git" },
]);

const HOME = "/home/dev";
const PROJECTS_ROOT = "/home/dev/Workspaces";
const MOCK_FS: Record<string, DirectoryBrowseResult> = {
  "~": {
    status: "ready",
    currentPath: HOME,
    canonicalPath: HOME,
    parentPath: "/home",
    separator: "/",
    defaultRoot: HOME,
    projectsRoot: PROJECTS_ROOT,
    entries: [
      { name: "Applications", fullPath: "/home/dev/Applications" },
      { name: "Desktop", fullPath: "/home/dev/Desktop" },
      { name: "Documents", fullPath: "/home/dev/Documents" },
      { name: "Downloads", fullPath: "/home/dev/Downloads" },
      { name: "Workspaces", fullPath: "/home/dev/Workspaces" },
      { name: ".config", fullPath: "/home/dev/.config" },
    ],
  },
  [HOME]: {
    status: "ready",
    currentPath: HOME,
    canonicalPath: HOME,
    parentPath: "/home",
    separator: "/",
    defaultRoot: HOME,
    projectsRoot: PROJECTS_ROOT,
    entries: [
      { name: "Applications", fullPath: "/home/dev/Applications" },
      { name: "Desktop", fullPath: "/home/dev/Desktop" },
      { name: "Documents", fullPath: "/home/dev/Documents" },
      { name: "Downloads", fullPath: "/home/dev/Downloads" },
      { name: "Workspaces", fullPath: "/home/dev/Workspaces" },
      { name: ".config", fullPath: "/home/dev/.config" },
    ],
  },
  "~/Workspaces": {
    status: "ready",
    currentPath: "/home/dev/Workspaces",
    canonicalPath: "/home/dev/Workspaces",
    parentPath: HOME,
    separator: "/",
    defaultRoot: HOME,
    projectsRoot: PROJECTS_ROOT,
    entries: [
      { name: "MyAgent", fullPath: "/home/dev/Workspaces/MyAgent" },
      { name: "LegacyBilling", fullPath: "/home/dev/Workspaces/LegacyBilling" },
      { name: "design-tokens-playground", fullPath: "/home/dev/Workspaces/design-tokens-playground" },
      { name: "super-long-repository-name-for-narrow-viewport-truncation-verification-2026", fullPath: "/home/dev/Workspaces/super-long-repository-name-for-narrow-viewport-truncation-verification-2026" },
    ],
  },
  "/home/dev/Workspaces": {
    status: "ready",
    currentPath: "/home/dev/Workspaces",
    canonicalPath: "/home/dev/Workspaces",
    parentPath: HOME,
    separator: "/",
    defaultRoot: HOME,
    projectsRoot: PROJECTS_ROOT,
    entries: [
      { name: "MyAgent", fullPath: "/home/dev/Workspaces/MyAgent" },
      { name: "LegacyBilling", fullPath: "/home/dev/Workspaces/LegacyBilling" },
      { name: "design-tokens-playground", fullPath: "/home/dev/Workspaces/design-tokens-playground" },
      { name: "super-long-repository-name-for-narrow-viewport-truncation-verification-2026", fullPath: "/home/dev/Workspaces/super-long-repository-name-for-narrow-viewport-truncation-verification-2026" },
    ],
  },
  "/home/dev/Workspaces/design-tokens-playground": {
    status: "ready",
    currentPath: "/home/dev/Workspaces/design-tokens-playground",
    canonicalPath: "/home/dev/Workspaces/design-tokens-playground",
    parentPath: "/home/dev/Workspaces",
    separator: "/",
    defaultRoot: HOME,
    projectsRoot: PROJECTS_ROOT,
    entries: [],
  },
  "~/Workspaces/design-tokens-playground": {
    status: "ready",
    currentPath: "/home/dev/Workspaces/design-tokens-playground",
    canonicalPath: "/home/dev/Workspaces/design-tokens-playground",
    parentPath: "/home/dev/Workspaces",
    separator: "/",
    defaultRoot: HOME,
    projectsRoot: PROJECTS_ROOT,
    entries: [],
  },
};

async function browseFixture(path?: string): Promise<DirectoryBrowseResult> {
  const key = path?.trim() || "~";
  if (key === "/restricted") {
    return directoryBrowseResultSchema.parse({ status: "unreadable", currentPath: "/restricted", parentPath: "/", separator: "/", defaultRoot: HOME, projectsRoot: PROJECTS_ROOT, entries: [] });
  }
  if (key === "/incomplete") {
    return directoryBrowseResultSchema.parse({
      status: "ready",
      currentPath: "/incomplete",
      parentPath: "/",
      separator: "/",
      defaultRoot: HOME,
      projectsRoot: PROJECTS_ROOT,
      entries: [{ name: "local-repo", fullPath: "/incomplete/local-repo" }],
      incomplete: true,
    });
  }
  const hit = MOCK_FS[key];
  if (hit) return directoryBrowseResultSchema.parse(hit);
  return directoryBrowseResultSchema.parse({ status: "missing", currentPath: key, parentPath: HOME, separator: "/", defaultRoot: HOME, projectsRoot: PROJECTS_ROOT, entries: [] });
}

function Harness({
  initialView = "sources",
  initialPath = "~/",
  pending = false,
  error,
  browse = browseFixture,
}: {
  readonly initialView?: "sources" | "browse" | "new-project";
  readonly initialPath?: string;
  readonly pending?: boolean;
  readonly error?: string;
  readonly browse?: (path?: string) => Promise<DirectoryBrowseResult>;
}) {
  const [lastAction, setLastAction] = useState<string>("");
  return (
    <main className="min-h-dvh bg-canvas p-6 text-xs text-secondary">
      {lastAction ? <output className="font-mono-code text-primary">{lastAction}</output> : null}
      <AddProjectPalette
        open
        projects={sampleProjects}
        initialView={initialView}
        initialPath={initialPath}
        pending={pending}
        error={error}
        onBrowse={browse}
        onClose={() => setLastAction("closed")}
        onSettings={id => setLastAction(`settings:${id}`)}
        onSubmit={(req: AddProjectRequest) => setLastAction(JSON.stringify(req))}
      />
    </main>
  );
}

const meta: Meta<typeof Harness> = {
  title: "Workbench/AddProjectPalette",
  component: Harness,
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj<typeof Harness>;

export const Sources: Story = {
  args: { initialView: "sources" },
};

export const BrowseLocalFolder: Story = {
  args: { initialView: "browse", initialPath: "~/Workspaces/" },
};

export const NewProject: Story = {
  args: { initialView: "new-project" },
};

export const CreateAndAddInBrowse: Story = {
  args: { initialView: "browse", initialPath: "~/Workspaces/fresh-app" },
};

export const EmptyDirectory: Story = {
  args: { initialView: "browse", initialPath: "~/Workspaces/design-tokens-playground/" },
};

export const UnreadableDirectory: Story = {
  args: { initialView: "browse", initialPath: "/restricted/" },
};

export const IncompleteSymlinkDirectory: Story = {
  args: { initialView: "browse", initialPath: "/incomplete/" },
};

export const MissingDirectory: Story = {
  args: { initialView: "browse", initialPath: "/does-not-exist/" },
};

export const PendingAndError: Story = {
  args: {
    initialView: "browse",
    initialPath: "~/Workspaces/",
    error: "该项目目录已登记，请选择其他目录。",
  },
};

export const NarrowViewport: Story = {
  args: { initialView: "browse", initialPath: "~/Workspaces/" },
  globals: { viewport: { value: "mobile1", isRotated: false } },
};
