import { useTranslation } from "react-i18next";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ConversationLoading } from "./conversation-loading";

export type ConversationReadState =
  | { kind: "waiting" } | { kind: "reading" } | { kind: "revoked" }
  | { kind: "failed"; stage: "snapshot" | "access" | "records"; retry: () => void };

// Render only the affected read, leaving independently authorized data in its own surface.
export function ConversationReadFeedback({ state }: { state: ConversationReadState }) {
  const { t } = useTranslation("workbench");
  if (state.kind === "waiting") return null;
  if (state.kind === "reading") return <ConversationLoading className="block text-xs text-secondary" />;
  if (state.kind === "revoked") return <output className="text-xs text-secondary">{t("inspectUnavailable")}</output>;
  return <Banner tone="amber" role="alert">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <p>{t(state.stage === "snapshot" ? "snapshotReadFailed" : state.stage === "access" ? "snapshotAccessFailed" : "runRecordsReadFailed")}</p>
      <Button variant="outline" size="xs" onClick={state.retry}>{t("inspectRetry")}</Button>
    </div>
  </Banner>;
}
