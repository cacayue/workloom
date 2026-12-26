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

export function WorkspaceRecovery({ targets, receiptUnknown, pending, error, onConfirm, onReceipt, targetsLoading, onChooserChange }: {
  targets: readonly RecoveryTarget[];
  receiptUnknown: boolean;
  pending: boolean;
  error?: string | undefined;
  onConfirm: (target: RecoveryTarget) => Promise<boolean>;
  onReceipt: () => void;
  targetsLoading?: boolean;
  onChooserChange?: (open: boolean) => void;
}) {
  const { t } = useTranslation("workbench");
  const group = useId();
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  function changeOpen(next: boolean) {
    setOpen(next);
    onChooserChange?.(next);
  }
  const selected = targets.find(target => target.id === selectedId);

  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-surface px-3 py-2">
      <p role="alert" className="text-xs text-amber">{t(receiptUnknown ? "recoveryUnknownReceipt" : "recoveryWorkspaceUnavailable")}</p>
      <Button size="xs" variant="outline" onClick={receiptUnknown ? onReceipt : () => changeOpen(true)}>
        {t(receiptUnknown ? "recoveryCheckReceipt" : "recoveryChooseWorkspace")}
      </Button>
    </div>
    <Dialog open={open && !receiptUnknown} onOpenChange={changeOpen} dismissDisabled={pending}
      title={t("recoveryChooseWorkspace")} description={t("recoveryKeepsDraft")} closeLabel={t("recoveryBackDraft")}>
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
      </fieldset> : <output className="block text-xs text-secondary">{t(targetsLoading ? "loading" : "recoveryNoWorkspace")}</output>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <div className="flex justify-end">
        <Button size="sm" variant="ink" disabled={!selected || pending} onClick={async () => {
          if (selected && await onConfirm(selected)) changeOpen(false);
        }}>{t("recoveryConfirmWorkspace")}</Button>
      </div>
    </Dialog>
  </>;
}
