import { Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

type Target = { kind: "unsent" } | { kind: "executed"; count: number; files: readonly string[]; conflict?: string };

interface Props {
  target: Target;
  prompt: string;
  hasDraft: boolean;
  pending: boolean;
  error?: string;
  confirmDisabled?: boolean;
  onPreview?: () => void;
  onConfirm: (restoreFiles: boolean) => void;
}

export function RewindAction({ target, prompt, hasDraft, pending, error, onPreview, confirmDisabled, onConfirm }: Props) {
  const { t } = useTranslation("workbench");
  const [open, setOpen] = useState(false);
  const [restore, setRestore] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const executed = target.kind === "executed";
  const canRestore = executed && target.files.length > 0 && !target.conflict;
  const blocked = pending || hasDraft;
  return <>
    <Button size="sm" disabled={blocked} onClick={() => {
      if (!executed) return onConfirm(false);
      onPreview?.();
      setRestore(false);
      setOpen(true);
    }}>
      <Undo2 aria-hidden />{t(pending ? "rewindPending" : "rewindAction")}
    </Button>
    {!open && (hasDraft || error) && <output className="text-xs text-secondary">{hasDraft ? t("rewindDraft") : error}</output>}
    {executed && <Dialog open={open} onOpenChange={setOpen} dismissDisabled={pending}
      initialFocus={cancel} title={t("rewindTitle")} closeLabel={t("rewindClose")}
      description={t("rewindScope", { count: target.count })}>
      <blockquote className="max-h-24 overflow-auto whitespace-pre-wrap rounded-md bg-hover p-3 text-sm [overflow-wrap:anywhere]">{prompt}</blockquote>
      <fieldset disabled={pending} className="space-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name="rewind" checked={!restore} onChange={() => setRestore(false)} />
          {t("rewindKeep")}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="rewind" disabled={!canRestore} checked={restore} onChange={() => setRestore(true)} />
          {t("rewindFiles")}
        </label>
        {!canRestore && <p className="text-xs text-secondary">{target.conflict || t("rewindMissing")}</p>}
        {restore && canRestore && <ul className="max-h-32 overflow-auto rounded-md bg-hover p-2 font-mono text-xs">
          {target.files.map(file => <li key={file} className="[overflow-wrap:anywhere]">{file}</li>)}
        </ul>}
      </fieldset>
      {(hasDraft || error) && <p role="alert" className="text-xs text-danger">{hasDraft ? t("rewindDraft") : error}</p>}
      <footer className="flex justify-end gap-2">
        <Button ref={cancel} disabled={pending} onClick={() => setOpen(false)}>{t("rewindCancel")}</Button>
        <Button variant="danger" disabled={blocked || confirmDisabled || (restore && !canRestore)} onClick={() => onConfirm(restore)}>
          {t(pending ? "rewindPending" : "rewindConfirm")}
        </Button>
      </footer>
    </Dialog>}
  </>;
}
