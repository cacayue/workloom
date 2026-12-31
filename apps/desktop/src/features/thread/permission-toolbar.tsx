import { MaterialPortal } from "@/components/ui/material-portal";
import { Menu } from "@base-ui/react/menu";
import type { RuntimeMode } from "@workloom/contracts";
import { Check, ChevronDown, Shield, ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { ComposerControl, ComposerPopupContent } from "./composer-control";
import type { ComposerContextStripProps } from "./composer-context-strip";
import { inputPermissionLabel, permissionCopy } from "./permission-copy";

const trigger = "h-auto min-h-6 max-w-full whitespace-normal [&>svg]:shrink-0 @max-[218px]/context:gap-1 @max-[218px]/context:px-1";

type Props = ComposerContextStripProps & { baseline?: RuntimeMode | undefined; projectDefault?: boolean };

export function PermissionMenu(props: Props) {
  const { t } = useTranslation("workbench");
  const { baseline, projectDefault, previousMode, mode, supported, allowed, onMode, providerState } = props;
  if (props.policyState) return (
    <ComposerControl disabled className={trigger}>
      <Shield aria-hidden />
      {t(props.policyState === "failed" ? "policyReadFailed" : "policyChecking")}
    </ComposerControl>
  );
  const readonly = props.slots.find(slot => slot.id === props.selectedSlotId)?.readonly;
  const title = t(previousMode && !props.contextDisabled ? "policyNext" : "policyTitle");
  const full = mode === "full-access" && allowed.includes(mode);
  const Icon = full ? ShieldAlert : Shield;
  const label = (value: RuntimeMode, short = false) => t(inputPermissionLabel(value, short));
  const source = t(projectDefault ? "inputProjectDefault" : "inputDefault");
  const item = (value: RuntimeMode) => {
    if (!supported.includes(value)) return null;
    const risk = value === "full-access";
    const hint = t(permissionCopy[value][1]);
    return <Menu.RadioItem key={value} value={value} closeOnClick
      disabled={!allowed.includes(value) || (props.permissionDisabled ?? props.contextDisabled) || !!readonly}
      onClick={risk && mode === value ? () => onMode(value) : undefined}
      aria-description={hint} title={risk ? undefined : hint}
      className={cn("group flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 outline-none data-highlighted:bg-hover data-highlighted:ring-1 data-highlighted:ring-inset data-highlighted:ring-secondary data-disabled:not-aria-checked:opacity-50",
        mode === value && "bg-active", risk && "text-amber")}>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2">
          {label(value)}
          {baseline === value && <span className="text-xs text-secondary">{source}</span>}
        </span>
        {risk && <span className="block text-xs text-secondary">{hint}</span>}
      </span>
      <Menu.RadioItemIndicator><Check className="size-4" aria-hidden /></Menu.RadioItemIndicator>
    </Menu.RadioItem>;
  };
  const caption = "px-2 py-1.5 text-xs text-secondary";
  const unavailable = providerState === "pending" ? t("policyChecking") : providerState === "failed" ? t("policyReadFailed") : undefined;
  return (
    <Menu.Root>
      <Menu.Trigger disabled={props.sending} render={<ComposerControl className={cn(trigger, full && "bg-amber/10 text-amber")} />}>
        <Icon aria-hidden />
        {allowed.length ? t("policyThis") + " · " + (full && props.scopedApproval ? t("policyScopedApproval") : label(mode, true)) : unavailable ?? t("policyNone")}
        <ChevronDown className="size-3" aria-hidden />
      </Menu.Trigger>
      <MaterialPortal as={Menu.Portal}>
        <ComposerPopupContent>{() => <Menu.Positioner side="top" align="end" sideOffset={6} className="z-20">
          <Menu.Popup aria-label={title} className={popoverSurfaceClass("max-h-[var(--available-height)] w-[min(292px,calc(100vw-24px))] overflow-auto p-1.5 text-[13px]")}>
            <p className={caption}>{title}</p>
            {readonly && <p className={caption}>{t("readOnlySlot")}</p>}
            {!allowed.length && <p className={caption}>{unavailable ?? t("inputNoModes")}</p>}
            {baseline && (!supported.includes(baseline) || (readonly && baseline !== mode)) && <p className={caption}>{source} · {label(baseline)}</p>}
            {!!allowed.length && <Menu.RadioGroup value={allowed.includes(mode) ? mode : ""} onValueChange={onMode}>
              {item("read-only")}
              {!readonly && item("approval-required")}
              {!readonly && (supported.includes("auto") || supported.includes("auto-accept-edits")) &&
                <Menu.Group className="my-1 border-t border-hairline pt-1">
                  <Menu.GroupLabel className={caption}>{t("policyWrite")}</Menu.GroupLabel>
                  {item("auto-accept-edits")}
                  {item("auto")}
                </Menu.Group>}
              {!readonly && supported.includes("full-access") && <div className="border-t border-hairline pt-1">{item("full-access")}</div>}
            </Menu.RadioGroup>}
            {previousMode && <p className={caption}>{t("inputPrevious")} · {label(previousMode)}</p>}
          </Menu.Popup>
        </Menu.Positioner>}</ComposerPopupContent>
      </MaterialPortal>
    </Menu.Root>
  );
}
