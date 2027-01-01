import type { Meta, StoryObj } from "@storybook/react-vite";
import { UnifiedPermissionsWorkbench } from "@/stories/workbench/unified-permissions-workbench";

const meta = {
  title: "Design-Only/Unified Permissions",
  component: UnifiedPermissionsWorkbench,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof UnifiedPermissionsWorkbench>;

export default meta;
type Story = StoryObj<typeof meta>;

export const IsomorphicOverview: Story = {
  args: { initialScenario: "overview" },
};

export const MainComposerStandard: Story = {
  args: {
    initialScenario: "main-composer",
    initialSurface: "composer",
    initialMainInstanceId: "codex-main",
  },
};

export const PresetEditorFollowParent: Story = {
  args: {
    initialScenario: "preset-follow",
    initialSurface: "preset",
    initialPresetView: "editor",
    initialPresetId: "preset-frontend",
  },
};

export const PresetReselectionRequired: Story = {
  args: {
    initialScenario: "preset-reselect",
    initialSurface: "preset",
    initialPresetView: "editor",
    initialPresetId: "preset-legacy-unknown",
  },
};

export const PresetCatalogReselectBadge: Story = {
  args: {
    initialScenario: "preset-reselect",
    initialSurface: "preset",
    initialPresetView: "list",
  },
};

export const LegacyPartialApproval: Story = {
  args: {
    initialScenario: "legacy-partial",
    initialSurface: "member",
    initialMemberKey: "legacy-converted",
  },
};

export const MemberFollowUpCeiling: Story = {
  args: {
    initialScenario: "member-ceiling",
    initialSurface: "member",
    initialMemberKey: "follow-parent-demo",
  },
};

export const MemberFullAccessUnsupported: Story = {
  args: {
    initialScenario: "member-ceiling",
    initialSurface: "member",
    initialMemberKey: "full-access-unsupported",
  },
};

export const MemberParentReadOnly: Story = {
  args: {
    initialScenario: "member-ceiling",
    initialSurface: "member",
    initialMemberKey: "parent-readonly",
  },
};

export const MemberPresetFixedCeiling: Story = {
  args: {
    initialScenario: "member-ceiling",
    initialSurface: "member",
    initialMemberKey: "preset-fixed",
  },
};

export const MemberRunningSteerLocked: Story = {
  args: {
    initialScenario: "member-ceiling",
    initialSurface: "member",
    initialMemberKey: "running-steer",
  },
};

export const MemberMissingParentEvidence: Story = {
  args: {
    initialScenario: "member-ceiling",
    initialSurface: "member",
    initialMemberKey: "missing-parent",
  },
};

export const ReadOnlyAndUnavailable: Story = {
  args: {
    initialScenario: "readonly-unavailable",
    initialSurface: "composer",
    initialMainInstanceId: "codex-offline",
    initialReadonlySlot: true,
  },
};

export const NarrowWorkbench: Story = {
  args: {
    initialScenario: "narrow",
    initialSurface: "preset",
    initialPresetView: "editor",
    initialPresetId: "preset-long-name",
    initialLongNames: true,
  },
};

export const SameInstanceCapabilityChange: Story = {
  args: {
    initialScenario: "main-composer",
    initialSurface: "composer",
    initialMainInstanceId: "codex-main",
    initialMainMode: "auto",
    initialCapabilityProfile: "full-5",
  },
};
