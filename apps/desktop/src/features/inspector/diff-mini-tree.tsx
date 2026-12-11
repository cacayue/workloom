import type { DiffTreeNode } from "@/lib/diff-tree";
import { cn } from "@/lib/cn";

export function MiniTree({
  nodes,
  depth,
  activePath,
  onSelectFile,
}: {
  readonly nodes: readonly DiffTreeNode[];
  readonly depth: number;
  readonly activePath?: string | undefined;
  readonly onSelectFile: (path: string) => void;
}) {
  return (
    <ul className="space-y-0.5">
      {nodes.map(node => {
        const paddingLeft = 8 + depth * 12;
        if (node.kind === "directory") {
          return (
            <li key={node.id}>
              <div
                style={{ paddingLeft }}
                className="truncate py-1 pr-2 font-mono text-[11px] text-muted"
                title={node.id}
              >
                {node.label}
              </div>
              <MiniTree
                nodes={node.children}
                depth={depth + 1}
                activePath={activePath}
                onSelectFile={onSelectFile}
              />
            </li>
          );
        }
        const selected = activePath === node.file.path;
        return (
          <li key={node.id}>
            <button
              type="button"
              onClick={() => onSelectFile(node.file.path)}
              style={{ paddingLeft }}
              aria-current={selected ? "location" : undefined}
              title={node.file.path}
              className={cn(
                "flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-xs py-1 pr-2 text-left font-mono text-[11px] transition-colors",
                selected ? "bg-active text-primary" : "text-secondary hover:bg-hover hover:text-primary",
              )}
            >
              <span className="truncate">{node.label}</span>
              <span className="shrink-0 text-[10px] tabular-nums">
                {node.file.additions !== undefined && <span className="text-sage">+{node.file.additions}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

