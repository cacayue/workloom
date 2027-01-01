import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { composerApi } from "./api";
import type { ComposerSlashCommand } from "./composer-trigger";

export function useComposerCommands(target: { instanceId: string; cwd: string }, key: string,
  clear: () => void, openModel: () => void) {
  const { t } = useTranslation("workbench");
  const request = useMutation({
    mutationFn: async ({ name }: { name: string; key: string }) => {
      const receipt = await composerApi.command({ ...target, name });
      if (receipt.name !== name || receipt.cwd !== target.cwd || receipt.instanceId !== target.instanceId)
        throw new Error("Command target mismatch");
      return receipt;
    },
    retry: false,
  });
  function dispatch(command: ComposerSlashCommand) {
    if (command.routing === "provider") {
      if (!request.isPending) request.mutate({ name: command.name, key });
    } else {
      request.reset();
      if (command.id === "clear") clear();
      else openModel();
    }
  }
  const receipt = request.data;
  const feedback = request.variables?.key !== key ? "" : request.isError ? t("commandFailed")
    : request.isPending ? t("commandRunning")
    : receipt ? receipt.name + " · " + receipt.result : "";
  const retry = request.isError && request.variables.key === key && request.variables.name === "/status"
    ? () => request.mutate(request.variables) : undefined;
  return { dispatch, feedback, retry, pending: request.isPending };
}
