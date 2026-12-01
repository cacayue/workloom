import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";

export function NotFoundView() {
  const { t } = useTranslation("workbench");
  return (
    <main className="space-y-3 p-4">
      <h1 className="text-sm font-semibold">{t("notFound")}</h1>
      <Link className="text-xs text-blue underline" to="/">
        {t("backHome")}
      </Link>
    </main>
  );
}
