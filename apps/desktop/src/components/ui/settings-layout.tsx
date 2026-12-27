import type { SettingsSectionProps, SettingsRowProps } from "./settings-primitives";
import { Lock, RotateCcw } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge } from "./badge";
import { Button } from "./button";
import { Tooltip } from "./tooltip";

export interface SettingsEnvLock {
  readonly varName: string;
  readonly label: string;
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
      className={cn("space-y-1", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h2
            id={id ? `${id}-heading` : undefined}
            className="flex items-center gap-2 text-page-title font-semibold text-primary"
          >
            {icon ? (
              <span className="flex shrink-0 items-center text-secondary [&_svg]:size-4">
                {icon}
              </span>
            ) : null}
            <span className="min-w-0 text-balance [word-break:keep-all] [overflow-wrap:anywhere]">{title}</span>
          </h2>
          {description ? (
            <p className="text-xs leading-[18px] text-secondary">{description}</p>
          ) : null}
        </div>
        {headerAction ? <div className="flex shrink-0 items-center gap-2">{headerAction}</div> : null}
      </div>
      <div className="divide-y divide-hairline">
        {children}
      </div>
    </section>
  );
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
        className="settings-reset text-secondary hover:text-primary"
      >
        <RotateCcw className="size-3.5" aria-hidden="true" />
      </Button>
    </Tooltip>
  ) : null;

  return (
    <div
      id={id}
      data-slot="settings-row"
      className={cn("@container/settings-row py-2", className)}
    >
      <div
        className={cn(
          "flex min-h-8 gap-2",
          inlineControl
            ? "flex-row items-center justify-between gap-4"
            : "flex-col @[30rem]/settings-row:flex-row @[30rem]/settings-row:items-center @[30rem]/settings-row:justify-between @[30rem]/settings-row:gap-6",
        )}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {titleFor ? (
              <label
                id={titleId}
                htmlFor={titleFor}
                className="cursor-pointer text-sm font-medium text-primary"
              >
                {title}
              </label>
            ) : (
              <h3 id={titleId} className="text-sm font-medium text-primary">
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
              className="text-xs leading-[18px] text-secondary [overflow-wrap:anywhere]"
            >
              {description}
            </p>
          ) : null}
          {status ? (
            <div className="pt-0.5 text-xs text-muted [overflow-wrap:anywhere]">{status}</div>
          ) : null}
        </div>
        {control || resetAction ? (
          <div className="flex min-w-0 shrink-0 items-center justify-end gap-2 @[30rem]/settings-row:max-w-[58%] @[30rem]/settings-row:has-[.settings-reset]:w-72">
            {resetAction}
            {control ? (
              <div className={cn("min-w-0 flex-1 @[30rem]/settings-row:flex-initial @[30rem]/settings-row:ml-auto", locked && "opacity-60")}>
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
