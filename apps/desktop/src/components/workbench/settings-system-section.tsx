import { Check, ChevronDown, Copy, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DelayedFeedback } from "@/components/ui/delayed-feedback";
import { SettingsRow, SettingsSection } from "@/components/ui/settings-primitives";
import type { SettingsDiagnosticState, SystemSettingsState } from "./settings-types";
import { downloadDrafts, previewDrafts, type TransferTargets } from "@/features/thread/draft-transfer";

function LocalDrafts({ targets, desktop }: { targets: TransferTargets; desktop: boolean }) {
  const { t } = useTranslation("workbench");
  const chooser = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewDrafts>>>();
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState("");
  async function read(file: File) {
    setChecking(true);
    setStatus("");
    try { setPreview(await previewDrafts(file, targets)); }
    catch { setStatus(t("transferInvalid")); }
    finally { setChecking(false); }
  }
  function save() {
    try { setStatus(t("transferExported", { total: downloadDrafts(targets) })); }
    catch { setStatus(t("transferExportError")); }
  }
  function merge() {
    if (!preview) return;
    try { preview.apply(); setStatus(t("transferDone", preview.summary)); }
    catch { setStatus(t("transferChanged")); }
    setPreview(undefined);
  }
  return <SettingsRow title={t("transferTitle")} description={t(desktop ? "transferImportHint" : "transferExportHint")}
    status={<output>{checking
      ? <DelayedFeedback>{t("transferChecking")}</DelayedFeedback>
      : preview ? t("transferPreview", preview.summary) : status}</output>}
    control={!desktop ? <Button variant="outline" onClick={save}>{t("transferExport")}</Button>
      : preview ? <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setPreview(undefined)}>{t("quitCancel")}</Button>
        <Button disabled={!preview.summary.added && !preview.summary.preferences} onClick={merge}>{t("transferImport")}</Button>
      </div> : <>
        <input type="file" accept=".json,application/json" hidden ref={chooser} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void read(file);
        }} />
        <Button variant="outline" disabled={checking || !window.workloomDesktop} onClick={() => chooser.current?.click()}>{t("transferChoose")}</Button>
      </>} />;
}

export interface SettingsSystemSectionProps {
  readonly onReload?: () => void;
  readonly state: SystemSettingsState;
  readonly diagnostic?: SettingsDiagnosticState | undefined;
  readonly onCopyPath: (path: string) => void;
}

export function SettingsSystemSection({
  state, onReload,
  diagnostic,
  onCopyPath,
}: SettingsSystemSectionProps) {
  const { t } = useTranslation(["settings", "workbench"]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const directory = diagnostic?.filePath.replace(/[/\\][^/\\]+$/u, "");
  const { total, ready } = state.providerCounts;
  const hostDotTone =
    state.hostStatus === "online" ? "sage" : state.hostStatus === "checking" ? "muted" : "danger";
  const hostStatusText =
    state.hostStatus === "online"
      ? t("hostAvailable")
      : state.hostStatus === "checking"
        ? t("hostChecking")
        : t("hostUnavailable");

  const [expandedPath, setExpandedPath] = useState<string>();
  const [copyFailed,setCopyFailed] = useState(false);
  async function copy(id: string, path: string) {
    try { await onCopyPath(path); setCopyFailed(false); } catch { setCopyFailed(true); return; }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1500);
  }

  return (
    <div className="space-y-6">
      {diagnostic?.errorDetail && !diagnostic.corrupt && <p role="alert">{diagnostic.errorDetail}</p>}
      {copyFailed && <p role="alert">{t("workbench:attCopyFailed")}</p>}
      <SettingsSection title={t("dataGroup")} headerAction={diagnostic && !diagnostic.corrupt && (
        <Button size="sm" variant="ghost" onClick={onReload}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {t("diagnosticReload")}
        </Button>
      )}>
        {Object.entries(state.envLocks ?? {}).map(([key, env]) => (
          <SettingsRow key={key}
            title={key === "baseDir" || key === "stateDir" || key === "settingsPath" ? t(key) : key}
            status={<>{t("envLockedLabel")} · <code className="font-mono-code">{env}</code></>}
          />
        ))}
      {state.transfer && <LocalDrafts targets={state.transfer} desktop={state.transferMode ? state.transferMode === "import" : Boolean(window.workloomDesktop)} />}
      {directory && <SettingsRow title={t("settingsDirectory")} control={
        <Button variant="outline" onClick={() => copy("directory", directory)}>
          {t(copiedId === "directory" ? "systemCopiedPath" : "systemCopyPath")}
        </Button>
      } />}
      </SettingsSection>
      <details className="settings-disclosure"><summary className="settings-fold text-page-title">{t("systemStorageGroup")}</summary>
      <div id="settings-system-storage" className="divide-y divide-hairline">
        {state.storageEntries.map((entry) => {
          const expanded = expandedPath === entry.id;
          const copied = copiedId === entry.id;
          return (
            <SettingsRow
              key={entry.id}
              id={`settings-storage-${entry.id}`}
              title={<button type="button" aria-expanded={expanded}
                aria-label={entry.title + " · " + t(expanded ? "hidePath" : "showPath")}
                onClick={() => setExpandedPath(expanded ? undefined : entry.id)}
                className="flex min-w-0 cursor-pointer items-center gap-2 text-left font-mono-code hover:underline">
                <span className="break-all">{entry.title}</span>
                <ChevronDown aria-hidden="true" className={expanded ? "size-4 rotate-180" : "size-4"} />
              </button>}
              description={t(entry.descriptionKey)}
              status={expanded && <code className="block break-all font-mono-code text-xs text-secondary">{entry.path}</code>}
              control={
                <div className="flex items-center gap-2">
                  <span className="font-mono-code text-xs text-secondary">
                    {entry.sizeLabel ?? t(entry.status === "missing" ? "systemPathNotCreated"
                      : entry.status === "measuring" ? "systemMeasuring" : "systemSizeUnavailable")}
                  </span>
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={copied ? t("systemCopiedPath") : `${t("systemCopyPath")} ${entry.path}`}
                    onClick={() => copy(entry.id, entry.path)}
                  >
                    {copied ? (
                      <Check className="size-3.5 text-sage" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3.5" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              }
            />
          );
        })}
      </div>
      </details>
      <details className="settings-disclosure"><summary className="settings-fold text-page-title">{t("diagnosticDetails")}</summary>
      <SettingsSection
        id="settings-system-host"
        title={t("systemHostGroup")}
        className="[&_h2]:sr-only"
      >
        <SettingsRow
          title={t("systemHostStatusTitle")}
          status={
            <span className="font-mono-code">
              {state.hostEndpoint} · {state.hostVersion}
            </span>
          }
          inlineControl
          control={
            <span className="inline-flex items-center gap-2 text-xs font-medium text-primary">
              <StatusDot tone={hostDotTone} pulse={state.hostStatus === "checking"} />
              <span>{hostStatusText}</span>
            </span>
          }
        />

        <SettingsRow
          title={t("systemProviderHealthTitle")}
          control={
            <div className="flex flex-wrap gap-1.5">
              {total === 0 && <span className="text-secondary">{t("noProviders")}</span>}
              {ready > 0 && <Badge tone="sage">{t("workbench:ready", { count: ready })}</Badge>}
              {state.providerCounts.warning > 0 && <Badge tone="amber">{t("workbench:warning", { count: state.providerCounts.warning })}</Badge>}
              {state.providerCounts.error > 0 && <Badge tone="danger">{t("workbench:failed", { count: state.providerCounts.error })}</Badge>}
              {state.providerCounts.disabled > 0 && <Badge tone="neutral">{t("workbench:disabled", { count: state.providerCounts.disabled })}</Badge>}
            </div>
          }
        />
      </SettingsSection>

      <SettingsSection id="settings-system-config" title={t("systemConfigGroup")} className="[&_h2]:sr-only">
        <SettingsRow
          title={t("systemConfigGroup")}
          description={diagnostic?.corrupt ? diagnostic.errorDetail ?? t("diagnosticCorruptDesc") : undefined}
          status={
            diagnostic ? (
              <code className="block break-all font-mono-code text-xs text-secondary">{diagnostic.filePath}</code>
            ) : undefined
          }
          inlineControl
          control={
            diagnostic?.corrupt ? (
              <Badge tone="danger">
                <span className="font-mono-code">INVALID</span>
              </Badge>
            ) : (
              <Badge tone="sage">
                {t("systemConfigHealthyTitle")} · <span className="font-mono-code">v{diagnostic?.schemaVersion ?? 1}</span>
              </Badge>
            )
          }
        />
      </SettingsSection>

      </details>
    </div>
  );
}
