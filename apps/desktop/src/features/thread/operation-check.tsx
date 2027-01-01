import { useTranslation } from "react-i18next";
import { OutcomeDialog } from "./pending-outcome";

export function OperationCheck({ target, label, subject, requested, dismiss, check }: {
  target: HTMLElement; label: string; subject?: string | undefined;
  requested: boolean; dismiss: () => void; check: () => unknown;
}) {
  const { t } = useTranslation("workbench");
  return <OutcomeDialog target={target} label={label} title={subject ? label + " · " + subject : label}
    initialOpen={false} requested={requested} dismiss={dismiss} check={check} description={t("readOriginal")} />;
}
