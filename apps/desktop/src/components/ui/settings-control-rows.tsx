import type { SettingsSwitchRowProps, SettingsSelectRowProps, SettingsSegmentedRowProps } from "./settings-primitives";
import { Switch } from "@base-ui/react/switch";
import { useId } from "react";
import { cn } from "@/lib/cn";
import { SegmentedControl } from "./segmented-control";
import { Select } from "./select";
import { SettingsRow } from "./settings-layout";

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
