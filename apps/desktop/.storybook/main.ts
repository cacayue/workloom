import type { StorybookConfig } from "@storybook/react-vite";

export default {
  framework: "@storybook/react-vite",
  staticDirs: [{ from: "./fixtures", to: "/api/attachments/stack.png" }],
  stories: ["../src/**/*.stories.tsx"],
  addons: ["@storybook/addon-a11y", "@storybook/addon-mcp"],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  features: { componentsManifest: true, experimentalReactComponentMeta: true },
} satisfies StorybookConfig;
