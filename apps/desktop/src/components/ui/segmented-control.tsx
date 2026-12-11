import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cva, type VariantProps } from "class-variance-authority";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { MotionMenuHighlight } from "./motion";

export interface SegmentedControlOption<T extends string = string> {
  readonly value: T;
  readonly label: ReactNode;
  readonly icon?: ReactNode | undefined;
  readonly disabled?: boolean | undefined;
  readonly title?: string | undefined;
}

const trackStyles = cva(
  [
    "inline-flex items-center rounded-lg border border-hairline bg-canvas p-0.5",
    "material-recessed",
  ].join(" "),
  {
    variants: {
      size: {
        sm: "h-[26px]",
        md: "h-[30px]",
      },
      fullWidth: {
        true: "flex w-full",
        false: "inline-flex",
      },
    },
    defaultVariants: {
      size: "md",
      fullWidth: false,
    },
  },
);

const itemStyles = cva(
  [
    "motion-interactive relative inline-flex h-full cursor-pointer select-none items-center justify-center gap-1.5 rounded-md font-medium outline-none",
    "text-secondary hover:text-primary data-[checked]:text-primary",
    "data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45",
    "[&_svg:not([class*='size-'])]:size-3.5",
  ].join(" "),
  {
    variants: {
      size: {
        sm: "px-2 text-meta",
        md: "px-2.5 text-xs",
      },
      fullWidth: {
        true: "min-w-0 flex-1",
        false: "shrink-0",
      },
    },
    defaultVariants: {
      size: "md",
      fullWidth: false,
    },
  },
);

export interface SegmentedControlProps<T extends string = string>
  extends VariantProps<typeof trackStyles> {
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly value: T;
  readonly onValueChange: (value: T) => void;
  readonly options: readonly SegmentedControlOption<T>[];
  readonly disabled?: boolean | undefined;
  readonly layoutId?: string | undefined;
  readonly className?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
  readonly "aria-describedby"?: string | undefined;
}

export function SegmentedControl<T extends string = string>({
  id,
  name,
  value,
  onValueChange,
  options,
  size = "md",
  fullWidth = false,
  disabled = false,
  layoutId,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: SegmentedControlProps<T>) {
  const autoLayoutId = useId();
  const resolvedLayoutId = layoutId ?? `segmented-${autoLayoutId}`;

  return (
    <RadioGroup<T>
      id={id}
      name={name}
      value={value}
      disabled={disabled}
      onValueChange={nextValue => {
        if (nextValue !== value) {
          onValueChange(nextValue);
        }
      }}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      data-slot="segmented-control"
      className={cn(trackStyles({ size, fullWidth }), disabled && "opacity-60", className)}
    >
      {options.map(option => {
        const selected = option.value === value;
        return (
          <Radio.Root<T>
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            title={option.title}
            className={itemStyles({ size, fullWidth })}
          >
            {selected ? (
              <MotionMenuHighlight
                layoutId={resolvedLayoutId}
                className="rounded-md border border-hairline bg-elevated material-specular [[data-theme=light]_&]:bg-surface"
              />
            ) : null}
            <span className="relative z-10 inline-flex min-w-0 items-center gap-1.5 truncate">
              {option.icon ? (
                <span className="flex shrink-0 items-center" aria-hidden="true">
                  {option.icon}
                </span>
              ) : null}
              <span className="truncate">{option.label}</span>
            </span>
          </Radio.Root>
        );
      })}
    </RadioGroup>
  );
}
