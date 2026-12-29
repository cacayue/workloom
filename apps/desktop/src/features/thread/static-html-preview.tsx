import DOMPurify from "dompurify";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

export default function StaticHtmlPreview({
  source,
  className = "block h-52 w-full border-0 border-t border-hairline bg-white",
}: {
  source: string;
  className?: string;
}) {
  const { t } = useTranslation("workbench");
  const srcDoc = useMemo(() => {
    const html = DOMPurify.sanitize(source, {
      WHOLE_DOCUMENT: true,
      USE_PROFILES: { html: true, svg: true, svgFilters: true },
      FORBID_TAGS: ["a", "area", "base", "link", "meta", "form"],
    });
    return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;">${html}`;
  }, [source]);
  return <iframe title={t("streamStaticPreview")} sandbox="" referrerPolicy="no-referrer" srcDoc={srcDoc}
    className={className} style={{ colorScheme: "light" }} />;
}
