import type { SegmentedControlOption } from "./segmented-control";
import type { SelectOption } from "./select";
import type { SettingsEnvLock } from "./settings-layout";
import { AlertTriangle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Banner } from "./banner";
import { Button } from "./button";

export { SettingsRow, SettingsSection, type SettingsEnvLock } from "./settings-layout";
export { SettingsSwitchRow, SettingsSelectRow, SettingsSegmentedRow } from "./settings-control-rows";

export interface SettingsSectionProps {
  readonly id?: string | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly icon?: ReactNode | undefined;
  readonly headerAction?: ReactNode | undefined;
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

export interface SettingsRowProps {
  readonly id?: string | undefined;
  readonly title: ReactNode;
  readonly titleFor?: string | undefined;
  readonly titleId?: string | undefined;
  readonly description?: ReactNode | undefined;
  readonly descriptionId?: string | undefined;
  readonly status?: ReactNode | undefined;
  readonly control?: ReactNode | undefined;
  readonly isModified?: boolean | undefined;
  readonly onReset?: (() => void) | undefined;
  readonly resetLabel?: string | undefined;
  readonly envLocked?: SettingsEnvLock | undefined;
  readonly disabled?: boolean | undefined;
  readonly inlineControl?: boolean | undefined;
  readonly children?: ReactNode | undefined;
  readonly className?: string | undefined;
}

export interface SettingsSwitchRowProps {
  readonly id?: string | undefined;
  readonly title: ReactNode;
  readonly description?: ReactNode | undefined;
  readonly status?: ReactNode | undefined;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly isModified?: boolean | undefined;
  readonly onReset?: (() => void) | undefined;
  readonly resetLabel?: string | undefined;
  readonly envLocked?: SettingsEnvLock | undefined;
  readonly disabled?: boolean | undefined;
  readonly className?: string | undefined;
}

export interface SettingsSelectRowProps<T extends string = string> {
  readonly id?: string | undefined;
  readonly controlId?: string | undefined;
  readonly title: ReactNode;
  readonly description?: ReactNode | undefined;
  readonly status?: ReactNode | undefined;
  readonly value: T;
  readonly onValueChange: (value: T) => void;
  readonly options: readonly SelectOption<T>[];
  readonly placeholder?: ReactNode | undefined;
  readonly size?: "sm" | "md" | undefined;
  readonly isModified?: boolean | undefined;
  readonly onReset?: (() => void) | undefined;
  readonly resetLabel?: string | undefined;
  readonly envLocked?: SettingsEnvLock | undefined;
  readonly disabled?: boolean | undefined;
  readonly className?: string | undefined;
  readonly controlClassName?: string | undefined;
}

export interface SettingsSegmentedRowProps<T extends string = string> {
  readonly id?: string | undefined;
  readonly title: ReactNode;
  readonly description?: ReactNode | undefined;
  readonly status?: ReactNode | undefined;
  readonly value: T;
  readonly onValueChange: (value: T) => void;
  readonly options: readonly SegmentedControlOption<T>[];
  readonly size?: "sm" | "md" | undefined;
  readonly layoutId?: string | undefined;
  readonly isModified?: boolean | undefined;
  readonly onReset?: (() => void) | undefined;
  readonly resetLabel?: string | undefined;
  readonly envLocked?: SettingsEnvLock | undefined;
  readonly disabled?: boolean | undefined;
  readonly className?: string | undefined;
  readonly controlClassName?: string | undefined;
}

export interface SettingsDiagnosticBannerProps {
  readonly title: string;
  readonly description: string;
  readonly filePath?: string | undefined;
  readonly errorDetail?: string | undefined;
  readonly reloadLabel: string;
  readonly resetLabel: string;
  readonly confirmResetLabel?: string | undefined;
  readonly cancelLabel?: string | undefined;
  readonly pending?: boolean | undefined;
  readonly onReload: () => void;
  readonly onResetOverwrite: () => void;
}

export function SettingsDiagnosticBanner({
  title,
  description,
  filePath,
  errorDetail,
  reloadLabel,
  resetLabel,
  confirmResetLabel = resetLabel,
  cancelLabel = "Cancel",
  pending = false,
  onReload,
  onResetOverwrite,
}: SettingsDiagnosticBannerProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <Banner tone="danger" role="alert">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="text-[13px] font-semibold text-danger">{title}</p>
            <p className="text-xs leading-relaxed text-primary">{description}</p>
            {filePath ? (
              <code className="block break-all font-mono-code text-[11px] text-secondary">
                {filePath}
              </code>
            ) : null}
            {errorDetail ? (
              <code className="block break-all font-mono-code text-[11px] text-danger">
                {errorDetail}
              </code>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button size="xs" variant="outline" disabled={pending} onClick={onReload}>
            {reloadLabel}
          </Button>
          {confirming ? (
            <>
              <Button
                size="xs"
                variant="ghost"
                disabled={pending}
                onClick={() => setConfirming(false)}
              >
                {cancelLabel}
              </Button>
              <Button
                size="xs"
                variant="danger"
                disabled={pending}
                onClick={() => {
                  setConfirming(false);
                  onResetOverwrite();
                }}
              >
                {confirmResetLabel}
              </Button>
            </>
          ) : (
            <Button
              size="xs"
              variant="danger"
              disabled={pending}
              onClick={() => setConfirming(true)}
            >
              {resetLabel}
            </Button>
          )}
        </div>
      </div>
    </Banner>
  );
}
