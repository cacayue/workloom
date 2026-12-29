import type { Preview } from "@storybook/react-vite";
import { MotionProvider } from "../src/components/ui/motion";
import { initializeLocale } from "../src/i18n/start";
import { useUiStore } from "../src/stores/ui-store";
import "./preview.css";

const localeReady = initializeLocale();

const preview = {
  loaders: [async ({ globals }) => {
    await localeReady;
    const localePreference = globals.locale === "en" ? "en" : "zh-Hans";
    const theme = globals.theme === "light" ? "light" : "dark";
    window.workbenchFixture?.setAppearance(theme, localePreference);
    useUiStore.setState({ localePreference, theme });
    return {};
  }],
  globalTypes: {
    locale: {
      description: "界面语言", toolbar: { title: "Language", icon: "globe", dynamicTitle: true,
        items: [{ value: "zh-Hans", title: "简体中文" }, { value: "en", title: "English" }] },
    },
    theme: {
      description: "工作台主题",
      toolbar: {
        icon: "contrast",
        dynamicTitle: true,
        items: [
          { value: "dark", title: "Loom Obsidian" },
          { value: "light", title: "Loom Vellum" },
        ],
      },
    },
  },
  initialGlobals: { theme: "dark", locale: "zh-Hans" },
  decorators: [
    (Story, { globals }) => {
      const theme = globals.theme === "light" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", theme);
      document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
      return (
        <MotionProvider>
          <Story />
        </MotionProvider>
      );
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
