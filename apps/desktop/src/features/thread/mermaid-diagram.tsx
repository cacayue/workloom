import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useUiStore } from "@/stores/ui-store";
import { MermaidCodeBlock } from "./rich-code-previews";

function diagramImage(svg: string) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (doc.documentElement.localName !== "svg") throw new Error("Invalid SVG");
  for (const script of doc.querySelectorAll("script")) script.remove();
  for (const element of doc.querySelectorAll("*")) {
    for (const attr of Array.from(element.attributes)) {
      if (/^on/i.test(attr.localName) || (attr.localName === "href" && !attr.value.startsWith("#"))) {
        element.removeAttributeNode(attr);
      }
    }
  }
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(doc));
}

export function MermaidDiagram({ source }: { source: string }) {
  const theme = useUiStore(state => state.theme);
  const { t } = useTranslation("workbench");
  const [result, setResult] = useState<{ source: string; theme: string; image?: string; error?: boolean }>();
  useEffect(() => {
    let active = true;
    async function draw() {
      try {
        const { default: mermaid } = await import("mermaid");
        if (!active) return;
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true,
          theme: theme === "dark" ? "dark" : "default", htmlLabels: false });
        const { svg } = await mermaid.render("diagram-" + crypto.randomUUID(), source);
        if (active) setResult({ source, theme, image: diagramImage(svg) });
      } catch {
        if (active) setResult({ source, theme, error: true });
      }
    }
    void draw();
    return () => { active = false; };
  }, [source, theme]);
  const current = result?.theme === theme && result.source === source ? result : undefined;
  return <MermaidCodeBlock source={source} {...(current?.error && { error: true })}
    diagramSvg={current?.image && <img src={current.image} alt={t("streamShowDiagram")} className="max-w-full" />} />;
}
