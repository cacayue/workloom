import { RUNTIME_MODES, type MemberFollowUpPolicy, type MemberFollowUpPolicyReason, type RuntimeMode } from "@workloom/contracts";
import type { TFunction } from "i18next";

type RuntimeModeGroup = "restricted" | "write" | "unrestricted";

interface RuntimeModeMeta {
  readonly labelKey: string;
  readonly shortLabelKey: string;
  readonly hintKey: string;
  readonly group: RuntimeModeGroup;
  readonly risk?: "high" | undefined;
}

const RUNTIME_MODE_GROUP_ORDER: readonly RuntimeModeGroup[] = [
  "restricted",
  "write",
  "unrestricted",
];

const RUNTIME_MODE_GROUP_LABEL_KEYS: Readonly<Partial<Record<RuntimeModeGroup, string>>> = {
  write: "policyWrite",
};

export const RUNTIME_MODE_META = {
  "read-only": {
    labelKey: "runtimeRead",
    shortLabelKey: "runtimeRead",
    hintKey: "runtimeReadHint",
    group: "restricted",
  },
  "approval-required": {
    labelKey: "policyAsk",
    shortLabelKey: "policyAsk",
    hintKey: "runtimeAskHint",
    group: "restricted",
  },
  "auto-accept-edits": {
    labelKey: "policyUser",
    shortLabelKey: "policyUserShort",
    hintKey: "runtimeEditHint",
    group: "write",
  },
  auto: {
    labelKey: "policyCodex",
    shortLabelKey: "policyAutoShort",
    hintKey: "runtimeAutoHint",
    group: "write",
  },
  "full-access": {
    labelKey: "runtimeFull",
    shortLabelKey: "runtimeFull",
    hintKey: "runtimeFullHint",
    group: "unrestricted",
    risk: "high",
  },
} as const satisfies Record<RuntimeMode, RuntimeModeMeta>;

export function isHighRiskRuntimeMode(mode: RuntimeMode): boolean {
  return (RUNTIME_MODE_META[mode] as RuntimeModeMeta).risk === "high";
}

export function groupVisibleRuntimeModes(
  modes: readonly RuntimeMode[],
): readonly { readonly group: RuntimeModeGroup; readonly labelKey: string | undefined; readonly modes: readonly RuntimeMode[] }[] {
  const visible = RUNTIME_MODES.filter(mode => modes.includes(mode));
  return RUNTIME_MODE_GROUP_ORDER
    .map(group => ({
      group,
      labelKey: RUNTIME_MODE_GROUP_LABEL_KEYS[group],
      modes: visible.filter(mode => RUNTIME_MODE_META[mode].group === group),
    }))
    .filter(section => section.modes.length > 0);
}

export const permissionCopy = {
  "read-only": ["runtimeRead", "runtimeReadHint"],
  "approval-required": ["runtimeAsk", "runtimeAskHint"],
  "auto-accept-edits": ["runtimeEdit", "runtimeEditHint"],
  auto: ["runtimeAuto", "runtimeAutoHint"],
  "full-access": ["runtimeFull", "runtimeFullHint"],
} as const;

export function inputPermissionLabel(mode: RuntimeMode, short = false) {
  return short ? RUNTIME_MODE_META[mode].shortLabelKey : RUNTIME_MODE_META[mode].labelKey;
}

const FOLLOW_UP_REASON_KEYS: Record<MemberFollowUpPolicyReason, string> = {
  parent_policy_missing: "policyFollowParentMissing",
  original_identity_unknown: "policyLegacyBlocked",
  member_unavailable: "policyReasonMemberUnavailable",
  workspace_unavailable: "policyReasonWorkspaceUnavailable",
  target_unavailable: "policyReasonTargetUnavailable",
  capabilities_unavailable: "policyReasonCapabilitiesUnavailable",
  mode_above_ceiling: "policyReasonModeAboveCeiling",
  mode_not_supported: "policyReasonModeNotSupported",
  policy_not_enforceable: "policyFollowParentUnsupported",
  preview_changed: "policyReasonPreviewChanged",
};

export function formatFollowUpPolicyReason(
  reason: MemberFollowUpPolicyReason,
  t: TFunction<"workbench">,
): string {
  return t(FOLLOW_UP_REASON_KEYS[reason] as "policyFollowParentMissing");
}

export function formatFollowUpPolicySources(
  sources: MemberFollowUpPolicy["sources"],
  t: TFunction<"workbench">,
): readonly string[] {
  const modeText = (mode: RuntimeMode) => t(inputPermissionLabel(mode, true) as "runtimeRead");
  return sources.map(source => {
    switch (source.kind) {
      case "parent":
        return source.maxRuntimeMode
          ? t("policyBoundParentMaxSource", { mode: modeText(source.runtimeMode), max: modeText(source.maxRuntimeMode) })
          : t("policyBoundParentSource", { mode: modeText(source.runtimeMode) });
      case "preset":
        return source.runtimeMode
          ? t("policyPresetLimitSource", { mode: modeText(source.runtimeMode) })
          : t("policyPresetFollowSource");
      case "explicit_read_only":
        return t("policySourceExplicitReadOnly", { mode: modeText(source.runtimeMode) });
      case "workspace_read_only":
        return t("policyWorkspaceReadOnlySource");
      case "legacy_continuation":
        return t("policySourceLegacyContinuation", { mode: modeText(source.runtimeMode) });
      case "previous_run":
        return t("policyLastRunNote", { mode: modeText(source.runtimeMode) });
    }
  });
}
