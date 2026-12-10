export function baseGitEnv(env: NodeJS.ProcessEnv) {
  return { ...Object.fromEntries(Object.entries(env).filter(([key]) => !key.toUpperCase().startsWith("GIT_"))),
    GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" };
}
