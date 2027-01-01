import { Button } from "@/components/ui/button";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { DiffFileStat } from "@/lib/diff-tree";
import { workspaceAssetUrl } from "@/lib/workspace-links";

function CheckpointImageCard({
  label,
  src,
  path,
  missingText,
}: {
  readonly label: string;
  readonly src: string;
  readonly path: string;
  readonly missingText: string;
}) {
  const { t } = useTranslation("workbench");
  const [failed, setFailed] = useState(false);
  return (
    <figure className="overflow-hidden rounded-lg border border-hairline bg-canvas">
      <figcaption className="flex items-center justify-between gap-2 border-b border-hairline bg-subtle px-2.5 py-1.5 text-xs text-secondary">
        <span>{label}</span>
        <span className="truncate font-mono text-[10px] text-muted" title={path}>
          {path}
        </span>
      </figcaption>
      {failed ? (
        <p className="px-3 py-6 text-center text-xs text-muted">{missingText} <Button size="xs" onClick={() => setFailed(false)}>{t("inspectorRetry")}</Button></p>
      ) : (
        <div className="flex min-h-28 items-center justify-center bg-surface p-2">
          <img
            src={src}
            alt={`${label}: ${path}`}
            onError={() => setFailed(true)}
            className="max-h-64 max-w-full rounded-xs object-contain"
          />
        </div>
      )}
    </figure>
  );
}

export function HistoricalImageDiff({
  threadId,
  runId,
  file,
}: {
  readonly threadId: string;
  readonly runId: string;
  readonly file: DiffFileStat;
}) {
  const { t } = useTranslation("workbench");
  const beforePath = file.oldPath ?? file.path;
  const showBefore = file.status !== "added" && file.status !== "untracked";
  const showAfter = file.status !== "deleted";
  const beforeUrl = `${workspaceAssetUrl(threadId, beforePath, "workspace-image")}&${new URLSearchParams({ runId, phase: "before" })}`;
  const afterUrl = `${workspaceAssetUrl(threadId, file.path, "workspace-image")}&${new URLSearchParams({ runId, phase: "after" })}`;

  return (
    <div className="grid gap-3 p-3 @md:grid-cols-2" data-image-diff={file.path}>
      {showBefore && (
        <CheckpointImageCard
          key={beforeUrl}
          label={t("diffImageBefore")}
          src={beforeUrl}
          path={beforePath}
          missingText={t("diffImageMissing")}
        />
      )}
      {showAfter && (
        <CheckpointImageCard
          key={afterUrl}
          label={t("diffImageAfter")}
          src={afterUrl}
          path={file.path}
          missingText={t("diffImageMissing")}
        />
      )}
    </div>
  );
}
