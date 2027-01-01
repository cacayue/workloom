import type { CSSProperties } from "react";

export const CITATION_HIGHLIGHT_NAMES = {
  markPlain: "wl-citation-mark-plain",
  markNote: "wl-citation-mark-note",
  active: "wl-citation-active",
} as const;

const CITATION_HIGHLIGHT_SPEC = {
  plain: {
    accent: "var(--text-secondary)",
    lightTint: 17,
    darkTint: 23,
    linePx: 1,
  },
  note: {
    accent: "var(--accent-amber)",
    lightTint: 25,
    darkTint: 36,
    linePx: 2,
  },
  active: {
    bg: "var(--ink-bg)",
    fg: "var(--ink-fg)",
  },
} as const;

export function citationAccent(annotated: boolean) {
  return (annotated ? CITATION_HIGHLIGHT_SPEC.note : CITATION_HIGHLIGHT_SPEC.plain).accent;
}

function citationTint(annotated: boolean, theme: "light" | "dark") {
  const spec = annotated ? CITATION_HIGHLIGHT_SPEC.note : CITATION_HIGHLIGHT_SPEC.plain;
  return `color-mix(in srgb, ${spec.accent} ${theme === "light" ? spec.lightTint : spec.darkTint}%, transparent)`;
}

export function citationHighlight(annotated: boolean): CSSProperties {
  const spec = annotated ? CITATION_HIGHLIGHT_SPEC.note : CITATION_HIGHLIGHT_SPEC.plain;
  return {
    backgroundColor: `light-dark(${citationTint(annotated, "light")}, ${citationTint(annotated, "dark")})`,
    boxShadow: `inset 0 -${spec.linePx}px ${spec.accent}`,
    borderRadius: 3,
    boxDecorationBreak: "clone",
  };
}

function buildCitationHighlightCss(): string {
  const { plain, note, active } = CITATION_HIGHLIGHT_SPEC;
  return `
::highlight(${CITATION_HIGHLIGHT_NAMES.markPlain}) {
  background-color: light-dark(${citationTint(false, "light")}, ${citationTint(false, "dark")});
  text-decoration-line: underline;
  text-decoration-style: solid;
  text-decoration-color: ${plain.accent};
  text-decoration-thickness: ${plain.linePx}px;
  text-underline-offset: 2px;
}

::highlight(${CITATION_HIGHLIGHT_NAMES.markNote}) {
  background-color: light-dark(${citationTint(true, "light")}, ${citationTint(true, "dark")});
  text-decoration-line: underline;
  text-decoration-style: solid;
  text-decoration-color: ${note.accent};
  text-decoration-thickness: ${note.linePx}px;
  text-underline-offset: 2px;
}

::highlight(${CITATION_HIGHLIGHT_NAMES.active}) {
  background-color: ${active.bg};
  color: ${active.fg};
  text-decoration-line: none;
}
`.trim();
}

const STYLE_ELEMENT_ID = "wl-citation-highlight-styles";

export function ensureCitationHighlightStyles() {
  if (typeof document === "undefined" || document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ELEMENT_ID;
  style.textContent = buildCitationHighlightCss();
  document.head.appendChild(style);
}
