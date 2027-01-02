import { MaterialPortal } from "@/components/ui/material-portal";
import { Menu } from "@base-ui/react/menu";
import { isRuntimeModeAbove, type RuntimeMode } from "@workloom/contracts";
import { Check, ChevronDown, Shield, ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { popoverSurfaceClass } from "@/components/ui/popover-surface";
import { cn } from "@/lib/cn";
import { ComposerControl, ComposerPopupContent } from "./composer-control";
import type { ComposerContextStripProps } from "./composer-context-strip";
import { groupVisibleRuntimeModes, inputPermissionLabel, isHighRiskRuntimeMode, RUNTIME_MODE_META } from "./permission-copy";

const trigger = "h-auto min-h-6 max-w-full whitespace-normal [&>svg]:shrink-0 @max-[218px]/context:gap-1 @max-[218px]/context:px-1";
const FOLLOW_PARENT_VALUE = "__follow_parent__";

export interface PermissionMenuExtraProps {
  readonly baseline?: RuntimeMode | undefined;
  readonly projectDefault?: boolean | undefined;
  readonly triggerPrefix?: string | undefined;
  readonly menuTitle?: string | undefined;
  readonly menuSide?: "top" | "bottom" | undefined;
  readonly menuAlign?: "start" | "end" | undefined;
  readonly menuZIndexClassName?: string | undefined;
  readonly triggerId?: string | undefined;
  readonly triggerAriaLabel?: string | undefined;
  readonly triggerAriaLabelledBy?: string | undefined;
  readonly triggerClassName?: string | undefined;
  readonly allowFollowParent?: boolean | undefined;
  readonly followParentSelected?: boolean | undefined;
  readonly followParentDisabled?: boolean | undefined;
  readonly followParentLabel?: string | undefined;
  readonly followParentHint?: string | undefined;
  readonly missingParentEvidence?: boolean | undefined;
  readonly manualOverride?: boolean | undefined;
  readonly sourceLines?: readonly string[] | undefined;
  readonly onFollowParent?: (() => void) | undefined;
  readonly reselectionRequired?: boolean | undefined;
  readonly effectiveMode?: RuntimeMode | undefined;
  readonly explicitSelected?: boolean | undefined;
  readonly ceilingMode?: RuntimeMode | undefined;
  readonly statusNote?: string | undefined;
  readonly footerNote?: string | undefined;
  readonly showSameSelectionHint?: boolean | undefined;
}

type Props = ComposerContextStripProps & PermissionMenuExtraProps;

export function PermissionMenu(props: Props) {
  const { t } = useTranslation("workbench");
  const {
    baseline, projectDefault, previousMode, mode, supported, allowed, onMode, providerState,
    triggerPrefix, menuTitle, menuSide = "top", menuAlign = "end", menuZIndexClassName = "z-20",
    triggerId, triggerAriaLabel, triggerAriaLabelledBy, triggerClassName,
    allowFollowParent = false, followParentSelected = false, followParentDisabled = false, followParentLabel, followParentHint,
    missingParentEvidence = false, manualOverride = false, sourceLines, onFollowParent,
    reselectionRequired = false, effectiveMode, explicitSelected, ceilingMode, statusNote,
    footerNote, showSameSelectionHint = false,
  } = props;
  if (props.policyState === "pending") return (
    <ComposerControl disabled className={cn(trigger, triggerClassName)}>
      <Shield aria-hidden />
      {t("policyTitle")}
    </ComposerControl>
  );
  const readonly = props.slots.find(slot => slot.id === props.selectedSlotId)?.readonly;
  const prefix = triggerPrefix ?? t("policyThis");
  const title = menuTitle ?? t(previousMode && !props.contextDisabled ? "policyNext" : "policyTitle");
  const label = (value: RuntimeMode, short = false) => t(inputPermissionLabel(value, short));
  const source = t(projectDefault ? "inputProjectDefault" : "inputDefault");
  const needsModeChoice = (reselectionRequired || followParentDisabled) && followParentSelected;
  const effectiveForWarning = followParentSelected && effectiveMode ? effectiveMode : mode;
  const unsupportedCurrent = !missingParentEvidence && !followParentSelected && !needsModeChoice && allowed.length > 0 && !allowed.includes(mode);
  const isHighRisk = !missingParentEvidence && !needsModeChoice && isHighRiskRuntimeMode(effectiveForWarning) && allowed.includes(effectiveForWarning);
  const warning = missingParentEvidence || isHighRisk || needsModeChoice || unsupportedCurrent;
  const Icon = warning ? ShieldAlert : Shield;
  const permissionLocked = props.policyState === "failed" || (props.permissionDisabled ?? props.contextDisabled);
  const disabledMenu = missingParentEvidence || permissionLocked || !!readonly;
  const radioValue = missingParentEvidence || needsModeChoice
    ? ""
    : followParentSelected
      ? FOLLOW_PARENT_VALUE
      : allowed.includes(mode) ? mode : "";
  const groupedModes = groupVisibleRuntimeModes(readonly ? allowed : supported);
  const item = (value: RuntimeMode) => {
    const meta = RUNTIME_MODE_META[value];
    const risk = isHighRiskRuntimeMode(value);
    const aboveCeiling = !readonly && isRuntimeModeAbove(value, ceilingMode);
    const hint = t(meta.hintKey);
    return <Menu.RadioItem key={value} value={value} closeOnClick
      disabled={!allowed.includes(value) || disabledMenu}
      aria-description={hint} title={risk ? undefined : hint}
      className={cn("group flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 outline-none data-highlighted:bg-hover data-highlighted:ring-1 data-highlighted:ring-inset data-highlighted:ring-secondary data-disabled:not-aria-checked:opacity-50",
        !followParentSelected && !needsModeChoice && mode === value && "bg-active", risk && "text-amber")}>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2">
          {label(value)}
          {baseline === value && <span className="text-xs text-secondary">{source}</span>}
          {aboveCeiling && ceilingMode && <span className="text-xs text-secondary">{t("policyAboveCeiling", { ceiling: label(ceilingMode, true) })}</span>}
        </span>
        {risk && <span className="block text-xs text-secondary">{hint}</span>}
      </span>
      <Menu.RadioItemIndicator><Check className="size-4" aria-hidden /></Menu.RadioItemIndicator>
    </Menu.RadioItem>;
  };
  const caption = "px-2 py-1.5 text-xs text-secondary";
  const unavailable = providerState === "pending" ? t("policyTitle") : providerState === "failed" ? t("policyReadFailed") : undefined;
  const triggerText = missingParentEvidence
    ? t("policyFollowParentUnknown")
    : !allowed.length && unavailable
      ? unavailable
      : needsModeChoice
        ? (followParentLabel ?? `${prefix} · ${t("policyReselectShort")}`)
        : unsupportedCurrent
          ? `${prefix} · ${t("policyReselectShort")}`
          : !allowed.length && !followParentSelected
            ? t("policyNone")
            : followParentSelected
              ? (followParentLabel ?? `${prefix} · ${t("policyFollowParent")}`)
              : `${prefix} · ${label(mode, true)}`;
  return (
    <Menu.Root>
      <Menu.Trigger data-composer-permission="" id={triggerId} aria-label={triggerAriaLabel} aria-labelledby={triggerAriaLabelledBy}
        disabled={props.sending} render={<ComposerControl className={cn(trigger, warning && "bg-amber/10 text-amber", triggerClassName)} />}>
        <span className="flex min-w-0 items-center gap-1.5">
          <Icon className="size-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 truncate">{triggerText}</span>
        </span>
        {explicitSelected !== undefined && (
          <span className="sr-only">
            {" · "}{t(explicitSelected ? "policyExplicitBadge" : "policyInheritedBadge")}
          </span>
        )}
        <ChevronDown className="size-3 shrink-0" aria-hidden />
      </Menu.Trigger>
      <MaterialPortal as={Menu.Portal}>
        <ComposerPopupContent>{() => <Menu.Positioner side={menuSide} align={menuAlign} sideOffset={6} collisionPadding={8} className={menuZIndexClassName}>
          <Menu.Popup aria-label={title} className={popoverSurfaceClass("max-h-[var(--available-height)] w-[min(292px,calc(100vw-24px))] overflow-auto p-1.5 text-[13px]")}>
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <p className="text-xs text-secondary">{title}</p>
              {!missingParentEvidence && explicitSelected !== undefined && (
                <span className="shrink-0 rounded bg-active px-1.5 py-0.5 text-[11px] text-secondary">
                  {t(manualOverride ? "policyManualOverrideBadge" : explicitSelected ? "policyExplicitBadge" : "policyInheritedBadge")}
                </span>
              )}
            </div>
            {readonly && <p className={caption}>{t("policyReadOnlyEnforced")}</p>}
            {statusNote && <p className="px-2 py-1.5 text-xs text-amber">{statusNote}</p>}
            {sourceLines && sourceLines.length > 0 && (
              <div className="space-y-0.5 px-2 pb-1.5 text-xs text-secondary">
                {sourceLines.map(line => <p key={line}>{line}</p>)}
              </div>
            )}
            {unsupportedCurrent && (
              <p className="px-2 py-1.5 text-xs text-amber">
                {t("policyModeUnsupportedDraft", { mode: label(mode) })}
              </p>
            )}
            {!missingParentEvidence && !allowed.length && <p className={caption}>{unavailable ?? t("inputNoModes")}</p>}
            {baseline && (!supported.includes(baseline) || (readonly && baseline !== mode) || (explicitSelected && baseline !== mode && !followParentSelected)) && (
              <p className={caption}>{source} · {label(baseline)}</p>
            )}
            {ceilingMode && !sourceLines?.length && <p className={caption}>{t("policyCeilingNote", { mode: label(ceilingMode, true) })}</p>}
            {effectiveMode && !missingParentEvidence && <p className={caption}>{t("policyPlannedEffective", { mode: label(effectiveMode, true) })}</p>}
            {!missingParentEvidence && (!!allowed.length || allowFollowParent) && <Menu.RadioGroup value={radioValue} onValueChange={next => {
              if (permissionLocked || next === radioValue) return;
              if (next === FOLLOW_PARENT_VALUE) {
                if (!reselectionRequired && !followParentDisabled) onFollowParent?.();
                return;
              }
              onMode(next as RuntimeMode);
            }}>
              {allowFollowParent && (
                <div className="mb-1 border-b border-hairline pb-1">
                  <Menu.RadioItem value={FOLLOW_PARENT_VALUE} closeOnClick
                    disabled={reselectionRequired || followParentDisabled || !allowed.length || permissionLocked}
                    aria-description={followParentHint ?? t(reselectionRequired ? "policyFollowParentBlocked" : "policyFollowParentHint")}
                    className={cn("group flex min-h-8 items-center gap-2 rounded-md px-2 py-1.5 outline-none data-highlighted:bg-hover data-highlighted:ring-1 data-highlighted:ring-inset data-highlighted:ring-secondary data-disabled:not-aria-checked:opacity-50",
                      followParentSelected && !needsModeChoice && "bg-active")}>
                    <span className="min-w-0 flex-1">
                      <span className="block">{t("policyFollowParent")}</span>
                      <span className="block text-xs text-secondary">
                        {followParentHint ?? t(reselectionRequired ? "policyFollowParentBlocked" : "policyFollowParentHint")}
                      </span>
                    </span>
                    <Menu.RadioItemIndicator><Check className="size-4" aria-hidden /></Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                </div>
              )}
              {!!allowed.length && groupedModes.map((section, index) => (
                section.labelKey ? (
                  <Menu.Group key={section.group} className={cn(index > 0 && "mt-1 border-t border-hairline pt-1")}>
                    <Menu.GroupLabel className={caption}>{t(section.labelKey as "policyWrite")}</Menu.GroupLabel>
                    {section.modes.map(item)}
                  </Menu.Group>
                ) : (
                  <div key={section.group} className={cn(index > 0 && "mt-1 border-t border-hairline pt-1")}>
                    {section.modes.map(item)}
                  </div>
                )
              ))}
            </Menu.RadioGroup>}
            {previousMode && !sourceLines?.length && <p className={caption}>{t("inputPrevious")} · {label(previousMode)}</p>}
            {footerNote && <p className={caption}>{footerNote}</p>}
            {showSameSelectionHint && <p className={caption}>{t("policySameSelectionNote")}</p>}
          </Menu.Popup>
        </Menu.Positioner>}</ComposerPopupContent>
      </MaterialPortal>
    </Menu.Root>
  );
}
