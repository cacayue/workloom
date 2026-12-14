import type { DelegationTarget } from "@workloom/contracts";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ProviderGlyph } from "@/components/ui/provider-glyph";
import { formatDelegationTarget } from "@/lib/delegation-format";

export interface DelegationTargetChipProps {
  readonly target: DelegationTarget;
  readonly driver?: string | undefined;
  readonly displayLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly onClear: () => void;
}

export function DelegationTargetChip({
  target,
  driver,
  displayLabel,
  disabled = false,
  onClear,
}: DelegationTargetChipProps) {
  const { t } = useTranslation("workbench");
  const label = displayLabel ?? formatDelegationTarget(target);

  return (
    <output
      aria-live="polite"
      className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border border-hairline bg-subtle px-2.5 py-1.5 text-xs"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-primary">
          <ProviderGlyph driver={driver} className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
          <span data-i18n-preserve className="truncate font-mono-code text-[12px]" title={label}>
            @{label}
          </span>
        </span>
        <span className="text-[11px] text-secondary">{t("delegationChipHint")}</span>
      </div>
      <Button
        size="iconSm"
        variant="ghost"
        disabled={disabled}
        aria-label={t("delegationChipClear")}
        onClick={onClear}
      >
        <X className="size-3.5" aria-hidden="true" />
      </Button>
    </output>
  );
}
