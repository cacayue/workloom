import { FileCode2, FileWarning } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";

export interface V3FileOpenRequest {
  readonly path: string;
  readonly threadId: string;
  readonly line?: number | undefined;
  readonly trigger?: HTMLButtonElement | null | undefined;
}

export type V3OfflineFileLookup =
  | {
      readonly status: "ready";
      readonly title: string;
      readonly content: string;
      readonly sourceNote: string;
    }
  | {
      readonly status: "unavailable";
      readonly code?: "auth_expired" | "unsafe" | "missing" | undefined;
      readonly reason: string;
    };

/**
 * Offline Story file preview dialog opened via `MessageMarkdown`'s `MarkdownLinks.open`
 * context and `InlineFileChip`'s `onOpen`. Shows thread ownership, path, optional line
 * highlight, and honest errors for unavailable/unsafe paths—never fabricating permissions.
 */
export function V3FilePreviewDialog({
  request,
  lookup,
  onClose,
}: {
  readonly request: V3FileOpenRequest | null;
  readonly lookup: V3OfflineFileLookup | null;
  readonly onClose: () => void;
}) {
  const title = request
    ? `${request.path.split(/[\\/]/).at(-1) || request.path}${request.line ? `:${request.line}` : ""}`
    : "文件预览";
  const lines = lookup?.status === "ready" ? lookup.content.split("\n") : [];

  return (
    <Dialog
      size="md"
      open={Boolean(request)}
      title={title}
      finalFocus={() => request?.trigger ?? true}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {request && (
        <div data-v3-file-preview="" className="space-y-3 text-sm text-secondary">
          <div className="space-y-1 border-b border-hairline pb-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted">
              <span className="inline-flex items-center gap-1 text-primary">
                {lookup?.status === "ready" ? (
                  <FileCode2 className="size-3.5 shrink-0 text-sage" aria-hidden="true" />
                ) : (
                  <FileWarning className="size-3.5 shrink-0 text-danger" aria-hidden="true" />
                )}
                <span>所属线程：{request.threadId}</span>
              </span>
              {request.line !== undefined && (
                <span className="tabular-nums text-blue">定位行号：L{request.line}</span>
              )}
            </div>
            <p className="break-all font-mono-code text-[12px] text-primary">{request.path}</p>
          </div>

          {lookup?.status === "ready" ? (
            <div className="space-y-2">
              <p className="text-[11.5px] text-muted">{lookup.sourceNote}</p>
              <div className="max-h-[45vh] overflow-auto rounded-lg bg-subtle p-3 font-mono-code text-[12px] leading-6">
                {lines.map((lineText, idx) => {
                  const lineNo = idx + 1;
                  const active = request.line === lineNo;
                  return (
                    <div
                      key={lineNo}
                      data-preview-line={lineNo}
                      data-active-line={active ? "true" : undefined}
                      className={cn(
                        "flex gap-3 whitespace-pre-wrap break-all px-1",
                        active && "rounded-sm bg-blue-soft text-primary",
                      )}
                    >
                      <span className="w-6 shrink-0 select-none text-right tabular-nums text-muted">
                        {lineNo}
                      </span>
                      <span className="min-w-0 flex-1 text-primary">{lineText || " "}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <Banner tone="danger" role="alert">
              <div className="space-y-1 text-xs leading-5 [overflow-wrap:anywhere]">
                <p className="font-medium">
                  {lookup?.code === "auth_expired" ? "权限已失效" : "无法打开该文件"}
                </p>
                <p>
                  {lookup?.reason ??
                    "当前离线示例未提供该路径内容，且未连接真实 Host，不能伪造文件内容或访问权限。"}
                </p>
              </div>
            </Banner>
          )}
        </div>
      )}
    </Dialog>
  );
}
