import { Search } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export type RecoveryTarget = {
  id: string;
  project: string;
  branch: string | null;
  path: string;
};

type WorkspacePickerProps<T extends RecoveryTarget> = {
  finalFocus?: () => boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: readonly T[];
  pending: boolean;
  error?: React.ReactNode | undefined;
  onConfirm: (target: T) => Promise<boolean>;
  retryTargets?: (() => void) | undefined;
  targetsLoading?: boolean;
};

function shortPath(path: string) {
  return path.replace(/^.+[\\/]([^/\\]+[/\\][^/\\]+)$/, "…/$1");
}

function matches(target: RecoveryTarget, query: string) {
  return [target.project, target.branch, target.path].some(value => value?.toLowerCase().includes(query.trim().toLowerCase()));
}

export function WorkspacePicker<T extends RecoveryTarget>({
  targets, pending, error, onConfirm, open, onOpenChange, targetsLoading, retryTargets, finalFocus,
}: WorkspacePickerProps<T>) {
  const { t } = useTranslation("workbench");
  const group = useId();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
  const visible = targets.filter(target => matches(target, query));
  const selected = visible.find(target => target.id === selectedId);
  const paths = targets.map(target => shortPath(target.path));
  const unique = new Set(paths).size === paths.length;
  const displayPath = (path: string) => unique ? shortPath(path) : path;

  return <Dialog chrome="centered" open={open} onOpenChange={onOpenChange} dismissDisabled={pending}
    {...(finalFocus && { finalFocus })} {...(targets.length > 0 && { initialFocus: search })}
    title={t("recoveryChooseWorkspace")} description={t("recoveryKeepsDraft")}>
    <header className="shrink-0 space-y-2 px-4 pt-4 pb-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t("recoveryChooseWorkspace")}</h2>
        <Button size="xs" disabled={pending} onClick={() => onOpenChange(false)}>{t("recoveryBackDraft")}</Button>
      </div>
      <p className="text-xs text-secondary">{t("recoveryKeepsDraft")}</p>
      {targets.length > 0 && <label className="flex items-center gap-2 rounded-md border border-strong bg-surface px-2 focus-within:ring-2 focus-within:ring-primary">
        <Search aria-hidden className="size-4 text-secondary" />
        <input ref={search} type="search" className="h-8 min-w-0 flex-1 bg-transparent text-xs outline-none"
          aria-label={t("recoverySearch")} placeholder={t("recoverySearch")} disabled={pending} value={query}
          onChange={event => {
            const next = event.currentTarget.value;
            if (selected && !matches(selected, next)) setSelectedId(undefined);
            setQuery(next);
          }} />
      </label>}
      {retryTargets && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber">
        <p role="alert">{t("projectsReadError")}</p>
        <Button size="xs" variant="outline" disabled={pending} onClick={retryTargets}>{t("inspectRetry")}</Button>
      </div>}
    </header>
    <div data-long={targets.length > 6} className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-3 data-[long=true]:h-[min(60dvh,500px)]">
      {visible.length ? <fieldset className="min-w-0 space-y-1" disabled={pending}>
        <legend className="sr-only">{t("recoveryChooseWorkspace")}</legend>
        {visible.map(target => <label key={target.id} title={target.path}
          className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 hover:bg-hover has-[:checked]:bg-active">
          <input type="radio" name={group} className="mt-1 accent-current" checked={selectedId === target.id}
            aria-label={[target.project, target.branch, target.path].filter(Boolean).join(" · ")}
            onChange={() => setSelectedId(target.id)} />
          <span className="min-w-0 space-y-1">
            <strong className="block text-xs [overflow-wrap:anywhere]">{target.project}{target.branch && " · " + target.branch}</strong>
            <code className="block break-all text-meta text-secondary">{displayPath(target.path)}</code>
          </span>
        </label>)}
      </fieldset> : (!retryTargets || targetsLoading || targets.length > 0) && <output className="block text-xs text-secondary">
        {t(targets.length ? "recoveryNoMatches" : targetsLoading ? "recoveryLoading" : "recoveryNoWorkspace")}
      </output>}
    </div>
    <footer className="shrink-0 space-y-2 border-t border-hairline px-4 py-3">
      {error && <div role="alert" className="max-h-[16dvh] overflow-auto text-xs text-danger [overflow-wrap:anywhere]">{error}</div>}
      <div className="flex min-h-8 items-center justify-between gap-2 max-[380px]:flex-col max-[380px]:items-stretch">
        <div className="min-w-0 text-xs max-[380px]:min-h-8" title={selected?.path}>
          {selected && <>
            <strong className="block truncate">{selected.branch || selected.project}</strong>
            <code dir="rtl" className="block truncate text-left text-meta text-secondary"><bdi>{displayPath(selected.path)}</bdi></code>
          </>}
        </div>
        <div className="flex shrink-0 justify-end gap-2">
          <Button size="sm" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("recoveryCancel")}
          </Button>
          <Button size="sm" variant="ink" disabled={!selected || pending} onClick={async () => {
            if (selected && await onConfirm(selected)) onOpenChange(false);
          }}>{t("recoveryConfirmWorkspace")}</Button>
        </div>
      </div>
    </footer>
  </Dialog>;
}
