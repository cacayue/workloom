export function baseGitEnv(env: NodeJS.ProcessEnv) {
  return { ...Object.fromEntries(Object.entries(env).filter(([key]) => !/^(?:GIT|ELECTRON)_/i.test(key))),
    GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" };
}
