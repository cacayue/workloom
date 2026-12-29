import { access, constants, stat } from "node:fs/promises";
import { delimiter, resolve } from "node:path";

// A replacement at the same path must not inherit the old process's initialize response.
export async function resolveExecutable(binary: string, path: string, cwd: string) {
  const names = process.platform === "win32" && !binary.endsWith(".exe") ? [binary + ".exe", binary] : [binary];
  const dirs = /[/\\]/u.test(binary) ? [cwd] : path.split(delimiter);
  for (const dir of dirs) {
    for (const name of names) {
      const file = resolve(cwd, dir, name);
      try {
        await access(file, constants.X_OK);
        const info = await stat(file, { bigint: true });
        if (info.isFile()) return { file, identity: [file, info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(":") };
      } catch {
        // Continue the executable search in PATH order.
      }
    }
  }
  return undefined;
}

export async function executableIdentity(binary: string, path: string, cwd: string) {
  return (await resolveExecutable(binary, path, cwd))?.identity;
}
