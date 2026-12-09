export interface ProjectScript {
  readonly id: string;
  readonly name: string;
  readonly command: string;
  readonly runOnWorktreeCreate: boolean;
  readonly runOnSettle?: boolean;
  readonly stopOnSettle?: boolean;
  readonly async?: boolean;
  readonly previewUrl?: string;
  readonly autoOpenPreview?: boolean;
}
