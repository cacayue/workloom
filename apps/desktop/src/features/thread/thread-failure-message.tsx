import { useTranslation } from "react-i18next";
import { formatThreadFailure, type ThreadFailure } from "./thread-failure";

export function ThreadFailureMessage({ failure }: { failure: ThreadFailure }) {
  const { t } = useTranslation("errors");
  return <>
    <span>{formatThreadFailure(failure, t)}</span>
    {failure.detail && <details>
      <summary>{t("details")}</summary>
      <pre className="whitespace-pre-wrap break-words">{[failure.code, failure.detail].filter(Boolean).join("\n")}</pre>
    </details>}
  </>;
}
