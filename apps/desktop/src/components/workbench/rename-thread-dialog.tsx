import { useTranslation } from "react-i18next";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";

export function RenameThreadDialog({ title, onClose, onRename, pending, error }: { title: string; onClose: () => void; onRename: (title: string) => void; pending?: boolean; error?: string }) {
  const { t } = useTranslation("workbench");
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(title);
  const valid = !!value.trim() && [...value.trim()].length <= 80;
  return <Dialog open title={t("renameThread")} initialFocus={input} finalFocus={false} onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (valid && !pending) onRename(value.trim()); }}>
      <FormField ref={input} label={t("threadTitle")} required value={value} onFocus={event => event.currentTarget.select()} onValueChange={setValue} />
      {!valid && <p role="alert" className="text-xs text-danger">{t("renameInvalid")}</p>}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <div className="flex justify-end gap-2"><Button type="button" disabled={pending} onClick={onClose}>{t("cancelArchive")}</Button><Button variant="ink" type="submit" disabled={pending || !valid}>{t("saveProject")}</Button></div>
    </form>
  </Dialog>;
}
