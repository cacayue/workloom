type Dictionary = Record<string, Record<string, string>>;
type Locale = "zh-Hans" | "en";

function semantics(locale: Locale, dictionary: Dictionary) {
  const result = new Map<string, string>();
  const forms = new Map<string, Set<string>>();
  const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
  for (const ns of ["workbench", "settings", "errors"]) {
    if (!Object.hasOwn(dictionary, ns)) throw new Error(`${locale}: missing ${ns}`);
  }
  for (const [ns, entries] of Object.entries(dictionary)) {
    for (const [key, value] of Object.entries(entries)) {
      const match = /^([a-z][a-zA-Z0-9]*)(?:_(one|two|few|many|zero|other))?$/.exec(key);
      if (!match || !value.trim()) throw new Error(`${locale}: invalid ${ns}.${key}`);
      const [, base, form] = match;
      const path = `${ns}.${base}`;
      const names = new Set(Array.from(value.matchAll(/{{\s*([^{}]+?)\s*}}/g), m => m[1]));
      if (Boolean(form) !== names.has("count") || (form && !categories.some(c => c === form))) {
        throw new Error(`${locale}: invalid plural ${ns}.${key}`);
      }
      const signature = JSON.stringify([...names].sort());
      if (result.has(path) && result.get(path) !== signature) throw new Error(`${locale}: inconsistent placeholders in ${ns}.${key}`);
      result.set(path, signature);
      if (form) {
        const found = forms.get(path) ?? new Set<string>();
        found.add(form);
        forms.set(path, found);
      }
    }
  }
  for (const [path, found] of forms) {
    for (const category of categories) if (!found.has(category)) throw new Error(`${locale}: missing ${path}_${category}`);
  }
  return result;
}

export function validateResources(resources: Record<Locale, Dictionary>) {
  const zh = semantics("zh-Hans", resources["zh-Hans"]);
  const en = semantics("en", resources.en);
  for (const [key, signature] of zh) {
    if (!en.has(key)) throw new Error(`en: missing ${key}`);
    if (en.get(key) !== signature) throw new Error(`en: placeholders differ at ${key}`);
  }
  for (const key of en.keys()) if (!zh.has(key)) throw new Error(`zh-Hans: missing ${key}`);
}
