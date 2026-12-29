import { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

// The native window controls precede the workbench in the desktop tab order.
export const SkipLinkTarget = createContext<HTMLDivElement | null>(null);

export function ComposerSkipLink({ blocked }: { blocked: boolean }) {
  const { t } = useTranslation("workbench");
  const target = useContext(SkipLinkTarget);
  const link = <nav aria-label={t("skip")} className="contents">
    <a inert={blocked} href="#message-input"
      onClick={event => {
        // A jump within the current conversation must not push a history slot.
        event.preventDefault();
        document.getElementById("message-input")?.focus();
      }}
      className="absolute left-2 top-2 z-50 hidden max-w-[calc(100%-1rem)] rounded-md bg-surface px-3 py-2 text-balance group-has-[#message-input]/workbench:block not-focus:sr-only"
    >{t("skip")}</a>
  </nav>;
  return target ? createPortal(link, target) : link;
}
