import type { ThreadToolCall } from "@workloom/contracts";
import type { TFunction } from "i18next";
import type { ReviewActivity } from "./run-review-model";

const actions = {
  agent_read_result: "reviewReadResultAction", agent_read_thread: "reviewHistoryRead",
  agent_spawn: "reviewDelegate", agent_delegate: "reviewDelegate", delegate_task: "reviewDelegate", agent_wait: "reviewWaitMember",
  read: "reviewFileRead", read_file: "reviewFileRead", edit: "reviewFileEdit",
  search: "reviewSearchContent", web: "reviewWeb",
} as const;

export function actionLabel(tool: ThreadToolCall, t: TFunction<"workbench">) {
  const name = tool.name.split("__").at(-1)!;
  if (tool.title && tool.actionKind === "command") return tool.title;
  const action = Object.hasOwn(actions, name) ? name : tool.actionKind;
  if (action && Object.hasOwn(actions, action)) {
    const key = actions[action as keyof typeof actions];
    const file = tool.target?.split(/[/\\]/).at(-1);
    return t(key) + (file && (key === "reviewFileRead" || key === "reviewFileEdit") && /^[\p{L}\d._ -]{1,64}$/u.test(file) ? " · " + file : "");
  }
  if (name === "write") return t("processActionWrite");
  if (tool.actionKind !== "command" && !tool.detail?.command &&
    !["command", "commandExecution", "exec_command", "bash", "shell"].includes(name)) {
    const label = tool.title ?? tool.target ?? name;
    if (tool.actionKind === "mcp" || name === "mcp") return t("processActionMcp") + (label === "mcp" ? "" : " · " + label);
    return label && label !== "other" ? label : t("reviewGeneric");
  }
  const command = (tool.detail?.command ?? tool.title ?? "").trim()
    .replace(/^(?:\/bin\/)?(?:bash|sh|zsh) -lc (["'])(.*)\1$/s, "$2").replace(/^rtk /, "");
  if (!/[;&|$\n<>]/.test(command)) {
    if (/^git status(?: |$)/.test(command)) return t("reviewGitStatus");
    if (/^git diff(?: |$)/.test(command)) return t("reviewGitDiff");
    if (/^(?:npm|pnpm|yarn) (?:run )?test(?: |$)/.test(command)) return t("reviewTest");
    if (/^(?:npm|pnpm|yarn) (?:run )?build(?: |$)/.test(command)) return t("reviewBuild");
    if (/^(?:rg|grep) /.test(command)) return t("reviewSearchContent");
  }
  return t("reviewCommand");
}

export function activityGroups(items: readonly ReviewActivity[]) {
  const groups: ReviewActivity[][] = [];
  for (const item of items) {
    const last = groups.at(-1);
    const previous = last?.[0];
    const tool = item.kind === "tool" && item.tool;
    const before = previous?.kind === "tool" && previous.tool;
    if (last && tool && before && tool.status === "completed" && before.status === "completed"
      && tool.attemptId === before.attemptId && tool.providerTurnId === before.providerTurnId && tool.name === before.name
      && tool.actionKind === before.actionKind && tool.target === before.target && tool.title === before.title
      && tool.detail?.command === before.detail?.command && tool.detail?.inputSummary === before.detail?.inputSummary) {
      last.push(item);
    } else groups.push([item]);
  }
  return groups;
}
