export type ExecutionEnvironmentPlatformOs = "linux" | "windows" | "unknown";

export type ExecutionEnvironmentPlatformArch = "arm64" | "x64" | "other";

export const ENVIRONMENT_MACHINE_KINDS = [
  "server",
  "linux",
  "desktop",
  "laptop",
] as const;

export type EnvironmentMachineKind = (typeof ENVIRONMENT_MACHINE_KINDS)[number];

export function isEnvironmentMachineKind(value: unknown): value is EnvironmentMachineKind {
  return (
    typeof value === "string" &&
    (ENVIRONMENT_MACHINE_KINDS as ReadonlyArray<string>).includes(value)
  );
}

export interface ExecutionEnvironmentPlatform {
  readonly os: ExecutionEnvironmentPlatformOs;
  readonly arch: ExecutionEnvironmentPlatformArch;
  readonly machine?: EnvironmentMachineKind;
}

export const THREAD_ENV_MODES = ["local", "worktree"] as const;
export type ThreadEnvMode = (typeof THREAD_ENV_MODES)[number];

export type WorktreeSubmodules = "recursive" | "top-level" | "none";
