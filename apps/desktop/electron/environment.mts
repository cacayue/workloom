import { execFile } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function loginPath(inherited: string) {
  const shell = process.env.SHELL || userInfo().shell;
  if (!shell || !/^\/(?:usr\/)?bin\/(?:bash|sh|zsh|fish)$/.test(shell)) return "";
  try {
    // Only ask for PATH. Profile output and other login environment values are not imported.
    const { stdout } = await exec(shell, ["-ilc", "/usr/bin/printf '\\0%s\\0' \"$(/usr/bin/printenv PATH)\""], {
      cwd: homedir(), timeout: 1800, maxBuffer: 64 * 1024, killSignal: "SIGKILL",
      env: { HOME: homedir(), USER: process.env.USER, LOGNAME: process.env.LOGNAME, PATH: inherited, SHELL: shell, TERM: "dumb" },
    });
    return stdout.split("\0").at(1) ?? "";
  } catch {
    console.warn("Cannot read login PATH; check Settings → Providers for the instance executable path.");
    return "";
  }
}

export async function desktopEnvironment(home: string) {
  const env = { ...process.env };
  const bundle = env.APPDIR;
  function paths(path: string) {
    return path.split(delimiter).filter(dir => isAbsolute(dir) && !(bundle && (dir === bundle || dir.startsWith(bundle + "/"))));
  }
  const inherited = paths(env.PATH ?? "/usr/bin:/bin");
  // Keep explicit launcher overrides first, but let shell toolchains precede system binaries.
  const login = paths(await loginPath(inherited.join(delimiter)));
  const system = inherited.findIndex(dir => dir === "/usr/bin" || dir === "/bin" || dir === "/usr/local/bin");
  const split = system < 0 ? inherited.length : system;
  const dirs = new Set([...inherited.slice(0, split), ...login, ...inherited.slice(split)]);
  function installed(name: string) {
    for (const dir of dirs) {
      const file = join(dir, name);
      try {
        accessSync(file, constants.X_OK);
        if (statSync(file).isFile()) return true;
      } catch { /* Continue searching PATH. */ }
    }
    return false;
  }
  if (bundle) {
    for (const key of ["LD_LIBRARY_PATH", "XDG_DATA_DIRS"]) if (env[key]) env[key] = paths(env[key]).join(delimiter);
    for (const key of ["APPDIR", "APPIMAGE", "ARGV0", "OWD"]) delete env[key];
  }
  env.PATH = [...dirs].join(delimiter);
  env.WORKLOOM_HOME = home;
  for (const key of ["WORKLOOM_STATE_DIR", "WORKLOOM_SETTINGS_PATH"]) {
    if (env[key] !== undefined) env[key] = resolve(env[key]);
  }
  return { env, missingGit: !installed("git") };
}
