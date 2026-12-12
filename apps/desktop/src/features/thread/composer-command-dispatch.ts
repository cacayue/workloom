import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { composerApi } from "./api";
import type { ComposerSlashCommand } from "./composer-trigger";

export function useComposerCommands(target: { instanceId: string; cwd: string }, key: string,
  clear: () => void, openModel: () => void) {
  const { t } = useTranslation("workbench");
  const request = useMutation({
    mutationFn: ({ name }: { name: string; key: string }) => composerApi.command({ ...target, name }),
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
  return { dispatch, feedback, pending: request.isPending };
}
