import type { StorybookConfig } from "@storybook/react-vite";

export default {
  framework: "@storybook/react-vite",
  viteFinal(config) {
    config.resolve ??= {};
    config.resolve.dedupe = [...new Set([...(config.resolve.dedupe ?? []), "react", "react-dom"])];
    return config;
  },
  staticDirs: [{ from: "./fixtures", to: "/api/attachments/stack.png" }],
  stories: ["../src/**/*.stories.tsx"],
  addons: ["@storybook/addon-a11y", "@storybook/addon-mcp"],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  features: { componentsManifest: true, experimentalReactComponentMeta: true },
} satisfies StorybookConfig;
