import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export type RecoveryTarget = {
  id: string;
  project: string;
  branch: string | null;
  path: string;
};

export function WorkspaceRecovery<T extends RecoveryTarget>({ targets, pending, error, onConfirm, onReceipt, targetsLoading, onChooserChange, retryTargets, probeFailed }: {
  targets: readonly T[];
  pending: boolean;
  error?: React.ReactNode | undefined;
  onConfirm: (target: T) => Promise<boolean>;
  onReceipt?: (() => void) | undefined;
  retryTargets?: (() => void) | undefined;
  targetsLoading?: boolean;
  probeFailed?: boolean;
  onChooserChange?: (open: boolean) => void;
}) {
  const { t } = useTranslation("workbench");
  const group = useId();
  const [open, setOpen] = useState<boolean>();
  const [selectedId, setSelectedId] = useState<string>();
  function changeOpen(next: boolean) {
    setOpen(next);
    onChooserChange?.(next);
  }
  const selected = targets.find(target => target.id === selectedId);

  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-surface px-3 py-2">
      <p role="alert" className="text-xs text-amber">{t(onReceipt ? "recoveryUnknownReceipt" : probeFailed ? "recoveryWorkspaceProbeFailed" : "recoveryWorkspaceUnavailable")}</p>
      <Button size="xs" variant="outline" onClick={onReceipt ? onReceipt : () => changeOpen(true)}>
        {t(onReceipt ? "recoveryCheckReceipt" : "recoveryChooseWorkspace")}
      </Button>
    </div>
    {open !== undefined && <Dialog open={open && !onReceipt} onOpenChange={changeOpen} dismissDisabled={pending}
      title={t("recoveryChooseWorkspace")} description={t("recoveryKeepsDraft")} closeLabel={t("recoveryBackDraft")}>
      {retryTargets && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber">
        <p role="alert">{t("projectsReadError")}</p>
        <Button size="xs" variant="outline" onClick={retryTargets}>{t("inspectRetry")}</Button>
      </div>}
      {targets.length ? <fieldset className="space-y-2" disabled={pending}>
        <legend className="sr-only">{t("recoveryChooseWorkspace")}</legend>
        {targets.map(target => <label key={target.id} aria-label={[target.project, target.branch, target.path].filter(Boolean).join(" · ")}
          className="flex cursor-pointer items-start gap-3 rounded-md border border-hairline p-3 has-[:checked]:bg-active">
          <input type="radio" name={group} className="mt-1 accent-current" checked={selectedId === target.id}
            onChange={() => setSelectedId(target.id)} />
          <span className="min-w-0 space-y-1">
            <strong className="block text-xs">{target.project}{target.branch && " · " + target.branch}</strong>
            <code className="block break-all text-meta text-secondary">{target.path}</code>
          </span>
        </label>)}
      </fieldset> : (!retryTargets || targetsLoading) && <output className="block text-xs text-secondary">{t(targetsLoading ? "loading" : "recoveryNoWorkspace")}</output>}
      {error && <div role="alert" className="text-xs text-danger">{error}</div>}
      <div className="flex justify-end">
        <Button size="sm" variant="ink" disabled={!selected || pending} onClick={async () => {
          if (selected && await onConfirm(selected)) changeOpen(false);
        }}>{t("recoveryConfirmWorkspace")}</Button>
      </div>
    </Dialog>}
  </>;
}
