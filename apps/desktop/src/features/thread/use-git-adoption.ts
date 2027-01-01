import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@workloom/contracts";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, apiQuery } from "@/api/orpc-client";
import type { RecoveryMessage } from "./project-recovery-notice";

export function useGitAdoption(project: Project | undefined, active: boolean): RecoveryMessage | undefined {
  const { t } = useTranslation("workbench");
  const client = useQueryClient();
  const projectId = project?.id ?? "";
  const enabled = active && project?.status === "active" && project.repositoryIdentity === null;
  const probe = useQuery({
    ...apiQuery.projects.gitAdoption.queryOptions({ input: { params: { projectId } } }),
    enabled, staleTime: 2000, retry: false, refetchInterval: enabled ? 2500 : false,
  });
  const candidate = probe.data;
  const attempted = useRef<string | undefined>(undefined);
  const previous = useRef<string | undefined>(undefined);
  const [saved, setSaved] = useState<string>();
  const refresh = async () => {
    await Promise.all([apiQuery.projects.key(), ["composer-target"]].map(queryKey =>
      client.invalidateQueries({ queryKey })));
  };
  const operation = useMutation({
    mutationFn: (body: { target: string; action: "confirm" | "automatic" | "cancel" }) =>
      api.projects.adoptGit({ params: { projectId }, body }),
    onSuccess: result => {
      if (result === "saved") setSaved(projectId);
    },
    onSettled: refresh,
  });
  const { mutate, isPending } = operation;
  useEffect(() => {
    if (!enabled || probe.isError || isPending) return;
    if (candidate === null && previous.current === projectId) {
      previous.current = undefined;
      void client.invalidateQueries({ queryKey: apiQuery.projects.list.key() });
    }
    if (!candidate) return;
    previous.current = projectId;
    if (saved === projectId) setSaved(undefined);
    if (candidate.state === "automatic" && attempted.current !== candidate.target) {
      attempted.current = candidate.target;
      mutate({ target: candidate.target, action: "automatic" });
    }
  }, [candidate, enabled, projectId, client, mutate, isPending, probe.isError, saved]);
  if (saved === projectId && active && !isPending && !candidate && !project?.repositoryIdentity && project?.status === "active") {
    return { title: t("gitSaved"), detail: t("gitRetryHint"), action: t("workspaceRetry"), run: () => void refresh() };
  }
  if (!enabled || !candidate || !project) return;
  const { state, target } = candidate;
  const waiting = state === "waiting";
  const failed = probe.isError || (operation.isError && operation.variables.target === target);
  return {
    title: failed ? t("gitCheckFailed") : waiting ? t("gitWaiting") :
      state === "changed" ? t("gitChanged") : t("gitDetected", { name: project.name }),
    detail: failed ? t("gitRetryHint") : waiting ? t("gitWaitHint") : t("gitConfirmHint"),
    action: failed ? t("workspaceRetry") : waiting ? t("gitRevoke") : t("gitAccept"),
    pending: waiting,
    run: () => {
      if (isPending) return;
      if (failed) {
        operation.reset();
        void refresh();
      } else mutate({ target, action: waiting ? "cancel" : "confirm" });
    },
  };
}
