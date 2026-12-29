import { MaterialPortal } from "@/components/ui/material-portal";
import { Select as BaseSelect } from "@base-ui/react/select";
import { cva, type VariantProps } from "class-variance-authority";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SelectOption<T extends string = string> {
  readonly value: T;
  readonly label: ReactNode;
  readonly description?: ReactNode | undefined;
  readonly icon?: ReactNode | undefined;
  readonly disabled?: boolean | undefined;
  readonly group?: string | undefined;
  readonly lang?: string | undefined;
  readonly preserveI18n?: boolean | undefined;
  readonly textValue?: string | undefined;
}

const triggerStyles = cva(
  [
    "group/select-trigger motion-interactive inline-flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-hairline bg-elevated text-left text-primary",
    "material-specular",
    "hover:border-strong hover:bg-hover",
    "focus-visible:border-strong",
    "data-[popup-open]:border-strong data-[popup-open]:bg-hover",
    "disabled:cursor-not-allowed disabled:opacity-50",
  ].join(" "),
  {
    variants: {
      size: {
        sm: "h-[26px] px-2 text-meta",
        md: "h-[30px] px-2.5 text-xs",
      },
    },
    defaultVariants: {
      size: "md",
    },
  },
);

export interface SelectProps<T extends string = string> extends VariantProps<typeof triggerStyles> {
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly value?: T | undefined;
  readonly defaultValue?: T | undefined;
  readonly onValueChange?: ((value: T) => void) | undefined;
  readonly options: readonly SelectOption<T>[];
  readonly placeholder?: ReactNode | undefined;
  readonly disabled?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly open?: boolean | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
  readonly side?: "top" | "bottom" | undefined;
  readonly align?: "start" | "center" | "end" | undefined;
  readonly className?: string | undefined;
  readonly popupClassName?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
  readonly "aria-describedby"?: string | undefined;
}

interface OptionBucket<T extends string> {
  readonly group: string | undefined;
  readonly items: SelectOption<T>[];
}

function groupOptions<T extends string>(options: readonly SelectOption<T>[]): OptionBucket<T>[] {
  const buckets: OptionBucket<T>[] = [];
  for (const option of options) {
    const previous = buckets.at(-1);
    if (previous && previous.group === option.group) {
      previous.items.push(option);
    } else {
      buckets.push({ group: option.group, items: [option] });
    }
  }
  return buckets;
}

function renderOptionItem<T extends string>(option: SelectOption<T>) {
  const typeaheadLabel =
    option.textValue ?? (typeof option.label === "string" ? option.label : undefined);
  return (
    <BaseSelect.Item
      key={option.value}
      value={option.value}
      disabled={option.disabled}
      label={typeaheadLabel}
      className={cn(
        "motion-interactive relative flex cursor-pointer select-none items-start gap-2 rounded-sm px-2 py-1.5 text-xs text-primary outline-none",
        "data-[highlighted]:bg-hover data-[selected]:bg-active",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-45",
      )}
    >
      {option.icon ? (
        <span
          className="mt-0.5 flex shrink-0 items-center text-secondary [&_svg]:size-3.5"
          aria-hidden="true"
        >
          {option.icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <BaseSelect.ItemText
          lang={option.lang}
          data-i18n-preserve={option.preserveI18n ? "" : undefined}
          className="block truncate font-medium leading-4"
        >
          {option.label}
        </BaseSelect.ItemText>
        {option.description ? (
          <span className="mt-0.5 block text-micro leading-snug text-secondary">
            {option.description}
          </span>
        ) : null}
      </span>
      <BaseSelect.ItemIndicator
        keepMounted
        className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center text-primary opacity-0 data-[selected]:opacity-100"
      >
        <Check className="size-3.5" aria-hidden="true" />
      </BaseSelect.ItemIndicator>
    </BaseSelect.Item>
  );
}

export function Select<T extends string = string>({
  id,
  name,
  value,
  defaultValue,
  onValueChange,
  options,
  placeholder,
  disabled = false,
  required = false,
  open,
  defaultOpen,
  onOpenChange,
  side = "bottom",
  align = "start",
  size = "md",
  className,
  popupClassName,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: SelectProps<T>) {
  const optionByValue = new Map<T, SelectOption<T>>();
  const itemsRecord: Record<string, ReactNode> = {};
  for (const option of options) {
    optionByValue.set(option.value, option);
    itemsRecord[option.value] = option.label;
  }
  const buckets = groupOptions(options);

  return (
    <BaseSelect.Root<T>
      name={name}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      required={required}
      open={open}
      defaultOpen={defaultOpen}
      items={itemsRecord}
      onOpenChange={nextOpen => onOpenChange?.(nextOpen)}
      onValueChange={nextValue => {
        if (nextValue != null) {
          onValueChange?.(nextValue);
        }
      }}
    >
      <BaseSelect.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        className={cn(triggerStyles({ size }), className)}
      >
        <BaseSelect.Value className="flex min-w-0 flex-1 items-center gap-2 truncate">
          {(currentValue: T | null) => {
            const selected = currentValue != null ? optionByValue.get(currentValue) : undefined;
            if (!selected) {
              return <span className="truncate text-muted">{placeholder ?? ""}</span>;
            }
            return (
              <span
                lang={selected.lang}
                data-i18n-preserve={selected.preserveI18n ? "" : undefined}
                className="flex min-w-0 items-center gap-2 truncate"
              >
                {selected.icon ? (
                  <span
                    className="flex shrink-0 items-center text-secondary [&_svg]:size-3.5"
                    aria-hidden="true"
                  >
                    {selected.icon}
                  </span>
                ) : null}
                <span className="truncate">{selected.label}</span>
              </span>
            );
          }}
        </BaseSelect.Value>
        <BaseSelect.Icon className="motion-chevron flex shrink-0 items-center text-secondary group-data-[popup-open]/select-trigger:rotate-180">
          <ChevronDown className="size-3.5" aria-hidden="true" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>

      <MaterialPortal as={BaseSelect.Portal}>
        <BaseSelect.Positioner
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          alignItemWithTrigger={false}
          className="z-50 outline-none"
        >
          <BaseSelect.Popup
            className={cn(
              "workspace-popup motion-popover relative overflow-hidden rounded-lg border border-hairline bg-elevated text-primary shadow-popover outline-none",
              "before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-specular",
              "min-w-[var(--anchor-width)] max-w-[min(360px,calc(100vw-16px))]",
              popupClassName,
            )}
          >
            <BaseSelect.List className="workspace-select-list max-h-64 overflow-y-auto p-1 outline-none">
              {buckets.map((bucket, index) => {
                if (!bucket.group) {
                  return bucket.items.map(renderOptionItem);
                }
                return (
                  <BaseSelect.Group key={`${bucket.group}-${index}`}>
                    {index > 0 ? (
                      <BaseSelect.Separator className="my-1 h-px bg-hairline" />
                    ) : null}
                    <BaseSelect.GroupLabel className="px-2 py-1 text-micro font-medium text-muted">
                      {bucket.group}
                    </BaseSelect.GroupLabel>
                    {bucket.items.map(renderOptionItem)}
                  </BaseSelect.Group>
                );
              })}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </MaterialPortal>
    </BaseSelect.Root>
  );
}
