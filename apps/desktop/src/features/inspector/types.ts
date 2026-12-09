import type { DiffScope, DiffViewMode } from "@/lib/diff-tree";
import type { InspectorFileFormat } from "@/lib/workspace-links";
export { inferInspectorFileFormat, type InspectorFileFormat } from "@/lib/workspace-links";

export type InspectorFileViewMode = "preview" | "source";

export type InspectorErrorCode = "OUT_OF_SCOPE" | "TOO_LARGE" | "BINARY" | "NOT_FOUND" | "LOAD_FAILED";

export interface InspectorFileContent {
  readonly status: "loading" | "ready" | "error";
  readonly imageUrl?: string;
  readonly downloadUrl?: string;
  readonly content?: string;
  readonly sizeBytes?: number;
  readonly mimeType?: string;
  readonly errorCode?: InspectorErrorCode;
  readonly errorMessage?: string;
}

export interface InspectorFileTab {
  readonly id: `file:${string}`;
  readonly kind: "file";
  readonly path: string;
  readonly title: string;
  readonly format: InspectorFileFormat;
  readonly viewMode: InspectorFileViewMode;
  readonly revealLine?: number | undefined;
}

export interface InspectorBrowserTab {
  readonly id: `browser:${string}`;
  readonly kind: "browser";
  readonly url: string;
  readonly title: string;
  readonly previewHtml?: string;
}

export interface InspectorDiffTab {
  readonly id: `diff:${string}`;
  readonly kind: "diff";
  readonly title: string;
  readonly scope: DiffScope;
  readonly runId?: string | undefined;
  readonly focusPath?: string | undefined;
  readonly revealRequestId: number;
  readonly viewMode: DiffViewMode;
}

export type InspectorTab = InspectorFileTab | InspectorBrowserTab | InspectorDiffTab;

export function supportsPreviewToggle(format: InspectorFileFormat): boolean {
  return format === "html" || format === "markdown";
}

export function formatByteSize(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
