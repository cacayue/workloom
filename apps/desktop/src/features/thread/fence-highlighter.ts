import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

const grammars = {
  typescript: () => import("shiki/langs/typescript.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  shellscript: () => import("shiki/langs/shellscript.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
};

const engine = createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
  themes: [import("shiki/themes/github-dark-high-contrast.mjs"), import("shiki/themes/github-light-high-contrast.mjs")],
  langs: [],
});

export async function tokenize(source: string, language: string, theme: "light-high-contrast" | "dark-high-contrast") {
  if (!Object.hasOwn(grammars, language)) return;
  const highlighter = await engine;
  const palette = `github-${theme}`;
  if (!highlighter.getLoadedLanguages().includes(language)) {
    await highlighter.loadLanguage(grammars[language as keyof typeof grammars]());
  }
  return highlighter.codeToTokensBase(source, { lang: language, theme: palette });
}
