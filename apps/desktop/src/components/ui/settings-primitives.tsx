import { Switch } from "@base-ui/react/switch";
import { AlertTriangle, Lock, RotateCcw } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Badge } from "./badge";
import { Banner } from "./banner";
import { Button } from "./button";
import { SegmentedControl, type SegmentedControlOption } from "./segmented-control";
import { Select, type SelectOption } from "./select";
import { Tooltip } from "./tooltip";

export interface SettingsEnvLock {
  readonly varName: string;
  readonly label: string;
}

export interface SettingsSectionProps {
  readonly id?: string | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly icon?: ReactNode | undefined;
  readonly headerAction?: ReactNode | undefined;
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

export function SettingsSection({
  id,
  title,
  description,
  icon,
  headerAction,
  children,
  className,
}: SettingsSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-heading` : undefined}
      className={cn("space-y-2.5", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="min-w-0 space-y-0.5">
          <h2
            id={id ? `${id}-heading` : undefined}
            className="flex items-center gap-2 text-section font-semibold text-primary"
          >
            {icon ? (
              <span className="flex shrink-0 items-center text-secondary [&_svg]:size-4">
                {icon}
              </span>
            ) : null}
            <span className="truncate">{title}</span>
          </h2>
          {description ? (
            <p className="text-xs leading-relaxed text-secondary">{description}</p>
          ) : null}
        </div>
        {headerAction ? <div className="flex shrink-0 items-center gap-2">{headerAction}</div> : null}
      </div>
      <div className="divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-surface material-specular">
        {children}
      </div>
    </section>
  );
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

export function SettingsRow({
  id,
  title,
  titleFor,
  titleId,
  description,
  descriptionId,
  status,
  control,
  isModified = false,
  onReset,
  resetLabel = "Reset to default",
  envLocked,
  disabled = false,
  inlineControl = false,
  children,
  className,
}: SettingsRowProps) {
  const locked = Boolean(envLocked) || disabled;
  const showReset = Boolean(isModified && onReset && !locked);
  const resetAction = showReset ? (
    <Tooltip content={resetLabel} side="top">
      <Button
        size="iconSm"
        variant="ghost"
        aria-label={resetLabel}
        onClick={onReset}
        className="text-muted hover:text-primary"
      >
        <RotateCcw className="size-3.5" aria-hidden="true" />
      </Button>
    </Tooltip>
  ) : null;

  return (
    <div
      id={id}
      data-slot="settings-row"
      className={cn("@container/settings-row px-4 py-3.5", className)}
    >
      <div
        className={cn(
          "flex gap-3",
          inlineControl
            ? "flex-row items-center justify-between gap-4"
            : "flex-col @[30rem]/settings-row:flex-row @[30rem]/settings-row:items-center @[30rem]/settings-row:justify-between @[30rem]/settings-row:gap-6",
        )}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {titleFor ? (
              <label
                id={titleId}
                htmlFor={titleFor}
                className="cursor-pointer text-[13px] font-medium text-primary"
              >
                {title}
              </label>
            ) : (
              <h3 id={titleId} className="text-[13px] font-medium text-primary">
                {title}
              </h3>
            )}
            {envLocked ? (
              <Badge tone="amber">
                <span className="inline-flex items-center gap-1">
                  <Lock className="size-3 shrink-0" aria-hidden="true" />
                  <span>{envLocked.label}</span>
                  <code className="font-mono-code text-[11px]">{envLocked.varName}</code>
                </span>
              </Badge>
            ) : null}
          </div>
          {description ? (
            <p
              id={descriptionId}
              className="text-xs leading-relaxed text-secondary [overflow-wrap:anywhere]"
            >
              {description}
            </p>
          ) : null}
          {status ? (
            <div className="pt-0.5 text-xs text-muted [overflow-wrap:anywhere]">{status}</div>
          ) : null}
        </div>
        {control || resetAction ? (
          <div className="flex min-w-0 shrink-0 items-center justify-end gap-2 @[30rem]/settings-row:max-w-[58%]">
            {resetAction}
            {control ? (
              <div className={cn("min-w-0 flex-1 @[30rem]/settings-row:flex-initial", locked && "opacity-60")}>
                {locked ? <div inert>{control}</div> : control}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {children ? <div className="mt-3 border-t border-hairline/70 pt-3">{children}</div> : null}
    </div>
  );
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

export function SettingsSwitchRow({
  id,
  title,
  description,
  status,
  checked,
  onCheckedChange,
  isModified,
  onReset,
  resetLabel,
  envLocked,
  disabled = false,
  className,
}: SettingsSwitchRowProps) {
  const autoId = useId();
  const switchId = id ? `${id}-switch` : `${autoId}-switch`;
  const titleId = `${switchId}-title`;
  const descId = `${switchId}-desc`;
  const locked = Boolean(envLocked) || disabled;

  return (
    <SettingsRow
      id={id}
      title={title}
      titleFor={locked ? undefined : switchId}
      titleId={titleId}
      description={description}
      descriptionId={description ? descId : undefined}
      status={status}
      isModified={isModified}
      onReset={onReset}
      resetLabel={resetLabel}
      envLocked={envLocked}
      disabled={disabled}
      inlineControl
      className={className}
      control={
        <Switch.Root
          id={switchId}
          aria-labelledby={titleId}
          aria-describedby={description ? descId : undefined}
          disabled={locked}
          checked={checked}
          onCheckedChange={onCheckedChange}
          className="flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-hairline bg-canvas p-0.5 material-recessed motion-interactive disabled:cursor-not-allowed data-checked:border-ink data-checked:bg-ink data-checked:shadow-none"
        >
          <Switch.Thumb className="size-3.5 rounded-full bg-muted motion-safe:transition-transform data-checked:translate-x-4 data-checked:bg-ink-fg" />
        </Switch.Root>
      }
    />
  );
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

export function SettingsSelectRow<T extends string = string>({
  id,
  controlId,
  title,
  description,
  status,
  value,
  onValueChange,
  options,
  placeholder,
  size = "md",
  isModified,
  onReset,
  resetLabel,
  envLocked,
  disabled = false,
  className,
  controlClassName,
}: SettingsSelectRowProps<T>) {
  const autoId = useId();
  const selectId = controlId ?? (id ? `${id}-select` : `${autoId}-select`);
  const titleId = `${selectId}-title`;
  const descId = `${selectId}-desc`;
  const locked = Boolean(envLocked) || disabled;

  return (
    <SettingsRow
      id={id}
      title={title}
      titleFor={locked ? undefined : selectId}
      titleId={titleId}
      description={description}
      descriptionId={description ? descId : undefined}
      status={status}
      isModified={isModified}
      onReset={onReset}
      resetLabel={resetLabel}
      envLocked={envLocked}
      disabled={disabled}
      className={className}
      control={
        <Select<T>
          id={selectId}
          aria-labelledby={titleId}
          aria-describedby={description ? descId : undefined}
          value={value}
          onValueChange={onValueChange}
          options={options}
          placeholder={placeholder}
          size={size}
          disabled={locked}
          className={cn("w-full min-w-[180px] @[30rem]/settings-row:w-[216px]", controlClassName)}
        />
      }
    />
  );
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

export function SettingsSegmentedRow<T extends string = string>({
  id,
  title,
  description,
  status,
  value,
  onValueChange,
  options,
  size = "md",
  layoutId,
  isModified,
  onReset,
  resetLabel,
  envLocked,
  disabled = false,
  className,
  controlClassName,
}: SettingsSegmentedRowProps<T>) {
  const autoId = useId();
  const baseId = id ? `${id}-segmented` : `${autoId}-segmented`;
  const titleId = `${baseId}-title`;
  const descId = `${baseId}-desc`;
  const locked = Boolean(envLocked) || disabled;

  return (
    <SettingsRow
      id={id}
      title={title}
      titleId={titleId}
      description={description}
      descriptionId={description ? descId : undefined}
      status={status}
      isModified={isModified}
      onReset={onReset}
      resetLabel={resetLabel}
      envLocked={envLocked}
      disabled={disabled}
      className={className}
      control={
        <SegmentedControl<T>
          id={baseId}
          aria-labelledby={titleId}
          aria-describedby={description ? descId : undefined}
          value={value}
          onValueChange={onValueChange}
          options={options}
          size={size}
          layoutId={layoutId}
          disabled={locked}
          className={controlClassName}
        />
      }
    />
  );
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
