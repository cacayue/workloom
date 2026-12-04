import type { Project } from "@workloom/contracts";
import { useTranslation } from "react-i18next";
import { Tabs } from "@base-ui/react/tabs";
import { Folder, GitBranch } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, ToggleField } from "@/components/ui/form-field";

export type AddProjectRequest = { mode: "register"; workspaceRoot: string; name: string } | { mode: "create"; parentDir: string; name: string; initGit: boolean };
export type DirectoryCheck = { path: string; state: "checking" | "git" | "directory" | "invalid"; message?: string };

const tabStyle = "border-b-2 border-transparent px-2 py-2 text-xs font-medium text-secondary data-active:border-strong data-active:text-primary";
export function AddProjectDialog({ onClose, onSubmit, onCheckDirectory, check, error, pending, archived, onSettings }: {
  archived?: readonly Project[]; onSettings?: (id: string) => void;
  onClose: () => void; onSubmit: (request: AddProjectRequest) => void;
  onCheckDirectory?: (path: string) => void; check?: DirectoryCheck | undefined; error?: string; pending?: boolean;
}) {
  const { t } = useTranslation("workbench");
  const [path, setPath] = useState("");
  const [override, setOverride] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [git, setGit] = useState(true);
  const root = path.trim();
  const inferred = root.split(/[\\/]/).filter(Boolean).at(-1) ?? "";
  const displayName = override ?? inferred;
  const verified = check?.path === root ? check : undefined;
  const canRegister = !!root && !!displayName.trim() && verified?.state !== "checking" && verified?.state !== "invalid";
  const leaf = name.trim();
  const dir = parent.trim();
  const target = dir && leaf ? dir.replace(/[\\/]+$/, "") + (dir.includes("\\") ? "\\" : "/") + leaf : "";
  const canCreate = !!dir && !!leaf && !/[\\/]/.test(leaf) && leaf !== "." && leaf !== ".." && leaf.toLowerCase() !== ".git";
  return <Dialog open title={t("addProject")} closeLabel={t("closeProjectDialog")} onOpenChange={open => { if (!open) onClose(); }}>
    <Tabs.Root defaultValue="register">
      <Tabs.List aria-label={t("addMethod")} className="mb-4 flex gap-3 border-b border-hairline">
        <Tabs.Tab value="register" className={tabStyle}>{t("registerExisting")}</Tabs.Tab>
        <Tabs.Tab value="create" className={tabStyle}>{t("createNewProject")}</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="register"><form className="space-y-4" onSubmit={event => {
        event.preventDefault(); if (canRegister && !pending) onSubmit({ mode: "register", workspaceRoot: root, name: displayName.trim() });
      }}>
        <FormField code label={t("localDirectory")} placeholder="/workspace/project" value={path} required onValueChange={value => { setPath(value); setOverride(null); onCheckDirectory?.(value.trim()); }} />
        {verified && <output className="flex items-center gap-1.5 text-xs text-secondary"><GitBranch className="size-3.5" />
          {verified.message ?? { checking: t("directoryChecking"), git: t("gitRepository"), directory: t("plainDirectory"), invalid: t("directoryInvalid") }[verified.state]}</output>}
        <FormField label={t("projectName")} value={displayName} maxLength={80} required onValueChange={setOverride} />
        <div className="flex justify-end"><Button variant="ink" type="submit" disabled={pending || !canRegister}>{t("registerProject")}</Button></div>
      </form></Tabs.Panel>
      <Tabs.Panel value="create"><form className="space-y-4" onSubmit={event => {
        event.preventDefault(); if (canCreate && !pending) onSubmit({ mode: "create", name: leaf, parentDir: dir, initGit: git });
      }}>
        <FormField label={t("parentDirectory")} code required placeholder="/workspace" value={parent} onValueChange={setParent} />
        <FormField label={t("projectName")} required maxLength={80} value={name} onValueChange={setName} />
        <div className="flex min-w-0 items-start gap-2 rounded-md bg-subtle p-2.5 text-xs text-secondary">
          <Folder className="size-4 shrink-0" /><output aria-label={t("projectPathPreview")} className="break-all font-mono-code">{target || t("projectPathPreview")}</output>
        </div>
        <ToggleField label={t("initializeGit")} checked={git} onChange={setGit} />
        <div className="flex justify-end"><Button variant="ink" type="submit" disabled={pending || !canCreate}>{t("createProject")}</Button></div>
      </form></Tabs.Panel>
    </Tabs.Root>
    {!!archived?.length && onSettings && <details className="border-t border-hairline pt-2 text-xs text-secondary">
      <summary>{t("archivedProjects")}</summary>
      <ul className="mt-1 max-h-32 overflow-auto">{archived.map(project => <li key={project.id}>
        <Button size="xs" disabled={pending} title={project.workspaceRoot} onClick={() => onSettings(project.id)}>
          <span className="truncate">{project.name}</span><span className="truncate font-mono-code text-muted">{project.workspaceRoot}</span>
        </Button>
      </li>)}</ul>
    </details>}
    {error && <p role="alert" className="text-xs text-danger">{error}</p>}
  </Dialog>;
}
