export type UiLocale = "zh-Hans" | "en";
export type LocalePreference = UiLocale | "system";

export function isPreference(value: unknown): value is LocalePreference {
  return value === "system" || value === "zh-Hans" || value === "en";
}

export function resolveUiLocale(preference: LocalePreference, systemLanguages: readonly string[]): UiLocale {
  if (preference !== "system") return preference;
  for (const tag of systemLanguages) {
    try {
      const { language, script, region } = new Intl.Locale(Intl.getCanonicalLocales(tag)[0]);
      if (language === "en") return "en";
      if (language === "zh" && (script === "Hans" || (!script && (region === "CN" || region === "SG")))) return "zh-Hans";
    } catch { /* Skip invalid system tags. */ }
  }
  return "zh-Hans";
}
