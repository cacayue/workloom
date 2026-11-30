import type { Preview } from "@storybook/react-vite";
import { initializeLocale } from "../src/i18n/start";
import { useUiStore } from "../src/stores/ui-store";
import "./preview.css";

const localeReady = initializeLocale();

const preview = {
  loaders: [async () => {
    await localeReady;
    useUiStore.setState({ localePreference: "zh-Hans" });
    return {};
  }],
  globalTypes: {
    theme: {
      description: "工作台主题",
      toolbar: {
        icon: "contrast",
        dynamicTitle: true,
        items: [
          { value: "dark", title: "Orca Dark" },
          { value: "light", title: "T3 Light" },
        ],
      },
    },
  },
  initialGlobals: { theme: "dark" },
  decorators: [
    (Story, { globals }) => {
      const theme = globals.theme === "light" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", theme);
      document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
      return <Story />;
    },
  ],
  parameters: {
    backgrounds: { disable: true },
    viewport: {
      options: {
        desktop: { name: "桌面", styles: { width: "1440px", height: "900px" } },
        panel: { name: "右侧面板", styles: { width: "400px", height: "900px" } },
        mobile: { name: "手机", styles: { width: "390px", height: "844px" } },
        narrow: { name: "窄屏手机", styles: { width: "320px", height: "640px" } },
      },
    },
  },
} satisfies Preview;

export default preview;
