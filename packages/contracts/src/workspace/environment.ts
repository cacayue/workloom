export const THREAD_ENV_MODES = ["local", "worktree"] as const;
export type ThreadEnvMode = (typeof THREAD_ENV_MODES)[number];
