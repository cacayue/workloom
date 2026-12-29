import type { RuntimeMode } from "@workloom/contracts";

export const RUNTIME_MODE_LABEL_KEYS = {
  "read-only": "workbench:runtimeRead",
  "approval-required": "workbench:runtimeAsk",
  "auto-accept-edits": "workbench:runtimeEdit",
  auto: "workbench:runtimeAuto",
  "full-access": "workbench:runtimeFull",
} as const satisfies Record<RuntimeMode, string>;
