import type { Attempt, MemberRunAttemptDetail, Run } from "@workloom/contracts";
import type { TFunction } from "i18next";

const nativeLabelKeys = { completed: "completed", interrupted: "interrupted", cancelled: "cancelled", failed: "runFailed" } as const;
const lossLabelKeys = { ackLost: "lossAckLost", streamLost: "lossStreamLost", hostRestart: "lossHostRestart" } as const;

export function missingAttemptLabel(run: Run | MemberRunAttemptDetail, t: TFunction<"workbench">) {
  const known = "id" in run && run.status === "failed" && run.error.params?.dispatch === "notSent";
  return t("inspectDispatch") + " · " + t(known ? "attemptNotSent" : "usageUnknown");
}

export function attemptLabel(attempt: Pick<Attempt, "dispatch" | "native" | "cancellation">, t: TFunction<"workbench">) {
  const { dispatch, native, cancellation } = attempt;
  const delivery = dispatch.kind === "notSent" ? t("attemptNotSent") : dispatch.kind === "rejected" ? t("attemptRejected")
    : native.kind !== "unobserved" ? t("attemptIdentified") : t("usageUnknown");
  const terminal = native.kind === "terminal" ? t(nativeLabelKeys[native.outcome]) : t("usageUnknown");
  return [
    t("inspectDispatch") + " · " + delivery,
    dispatch.kind === "possiblyDelivered" && dispatch.loss && t(lossLabelKeys[dispatch.loss.reason]),
    t("providerTerminal") + " · " + terminal,
    cancellation?.delivery === "rejected" && t("attemptStopRejected"),
    cancellation?.delivery === "unconfirmed" && t("attemptStopUnconfirmed"),
  ].filter(Boolean).join(" / ");
}
