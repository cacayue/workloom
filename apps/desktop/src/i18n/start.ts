import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";
import { useUiStore } from "@/stores/ui-store";
import { isPreference, resolveUiLocale } from "./locale";
import { resources } from "./resources";

const key = "workloom:locale-preference";
export const i18n = createInstance();

export async function initializeLocale() {
  try {
    const saved = localStorage.getItem(key);
    if (isPreference(saved)) useUiStore.setState({ localePreference: saved });
  } catch { /* Use the default system preference. */ }
  const effective = () => resolveUiLocale(useUiStore.getState().localePreference, navigator.languages);
  i18n.on("languageChanged", lang => { document.documentElement.lang = lang; });
  await i18n.use(initReactI18next).init({
    resources, lng: effective(), supportedLngs: ["zh-Hans", "en"], fallbackLng: "zh-Hans",
    load: "currentOnly", ns: ["workbench", "settings", "errors"], defaultNS: "workbench",
    initAsync: false, interpolation: { escapeValue: false },
  });
  function apply() {
    const lang = effective();
    if (lang !== i18n.language) void i18n.changeLanguage(lang);
  }
  useUiStore.subscribe((state, previous) => {
    if (state.localePreference === previous.localePreference) return;
    try { localStorage.setItem(key, state.localePreference); } catch { /* Keep this window's preference. */ }
    apply();
  });
  window.addEventListener("languagechange", () => {
    if (useUiStore.getState().localePreference === "system") apply();
  });
}
