import { resolveProbeBudgetMs } from "@workloom/provider-core";

export const instanceProbeTimeoutMs = (raw = process.env.WORKLOOM_PROBE_TIMEOUT_MS) => resolveProbeBudgetMs(raw) + 5_000;
