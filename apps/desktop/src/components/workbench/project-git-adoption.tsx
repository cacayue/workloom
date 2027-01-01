import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ProjectRecoveryNotice, type RecoveryMessage } from "@/features/thread/project-recovery-notice";
import { SettingsSwitch } from "@/components/ui/settings-control-rows";

export function ProjectManagementRows(props: {
  name: string;
  path: string;
  pinned: boolean;
  archived?: boolean;
  onPin: (value: boolean) => void;
  rename: ReactNode;
  directory: ReactNode;
  recovery: RecoveryMessage | undefined;
  worktrees: ReactNode;
  archive: ReactNode;
}) {
  const { t } = useTranslation(["workbench", "settings"]);
  const row = "flex flex-wrap items-center justify-between gap-3 py-4 text-ui";
  return (
    <section className="divide-y divide-hairline text-primary">
      <div className={row}>
        <span>{t("workbench:projectName")}</span>
        <div className="flex min-w-0 items-center gap-3"><span className="break-all">{props.name}</span>{props.rename}</div>
      </div>
      {!props.archived && <label className={row}>
        {t("workbench:pinInSidebar")}
        <SettingsSwitch checked={props.pinned} onCheckedChange={props.onPin} />
      </label>}
      <div className="space-y-4 py-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-ui">{t("settings:projectDirectory")}</h3>
            <p className="break-all text-meta text-secondary" dir="auto">{props.path}</p>
          </div>
          {props.directory}
        </div>
        {props.recovery && <ProjectRecoveryNotice message={props.recovery} />}
      </div>
      <div className="py-4">{props.worktrees}</div>
      <div className={row}>{props.archive}</div>
    </section>
  );
}
