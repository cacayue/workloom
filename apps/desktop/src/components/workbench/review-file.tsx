import type { RunDiffSummary } from "@workloom/contracts";

type File = RunDiffSummary["files"][number];

const states = {
  added: ["A", "新增", "text-sage"],
  deleted: ["D", "删除", "text-danger"],
  modified: ["M", "修改", "text-amber"],
  renamed: ["R", "重命名", "text-secondary"],
  untracked: ["?", "未跟踪", "text-secondary"],
} as const;

export function ReviewFile({ file }: { file: File }) {
  const [letter, label, tone] = states[file.status];
  const slash = file.path.lastIndexOf("/");
  const directory = file.path.slice(0, slash + 1);
  const title = file.oldPath ? file.oldPath + " → " + file.path : file.path;
  return (
    <span
      className="flex min-w-0 items-center gap-2"
      title={title}
    >
      <span
        className={"shrink-0 font-mono text-xs font-semibold " + tone}
        aria-label={label}
      >
        {letter}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{file.path.slice(slash + 1)}</span>
        {(file.oldPath || directory) && (
          <span className="block truncate text-xs font-normal text-secondary">
            {file.oldPath ? file.oldPath + " → " + file.path : directory}
          </span>
        )}
      </span>
      <span className="flex shrink-0 gap-1 font-mono text-xs tabular-nums">
        {!!file.additions && (
          <span className="text-sage">+{file.additions}</span>
        )}
        {!!file.deletions && (
          <span className="text-danger">−{file.deletions}</span>
        )}
      </span>
    </span>
  );
}
