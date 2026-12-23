import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { DiffFileBody } from "@/features/inspector/diff-file-body";
import { useDiffPatches } from "@/features/inspector/diff-review";
import type { PatchProps } from "@/features/thread/turn-evidence";
import type { DiffPatchPayload } from "@/lib/diff-tree";

export function LiveTurnPatch({ threadId, runId, files, all, open }: PatchProps) {
  const { patches, request } = useDiffPatches(threadId, { scope: "turn", runId }, 0);
  useEffect(() => {
    for (const file of files) request(file.path);
  }, [files, request]);
  return <TurnPatches files={files} all={all} patches={patches} open={open} />;
}

export function TurnPatches({ files, all, patches, open }: Pick<PatchProps, "files" | "all"> & {
  patches: Readonly<Record<string, DiffPatchPayload>>;
  open?: PatchProps["open"];
}) {
  const { t } = useTranslation("workbench");
  return <>{files.map(file => {
    const patch = patches[file.path];
    return <div key={file.path} className="overflow-hidden rounded-lg border border-hairline">
      {all && <p className="break-all bg-surface px-3 py-2 font-mono text-ui">{file.path}</p>}
      {!patch || patch.status === "loading" ? <output>{t("inspectReading")}</output>
        : patch.status === "ready" && patch.patch && !patch.truncated && !patch.skipReason
          ? <DiffFileBody file={file} payload={patch} viewMode="unified" onOpenSourceFile={open} />
          : <><output>{t("inspectUnavailable")}</output>
            {open && <Button onClick={() => open(file.path)}>{t("diffOpen")}</Button>}</>}
    </div>;
  })}</>;
}
