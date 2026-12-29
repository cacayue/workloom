import { runDetailsPageSchema, type RunDetailsPage, type RunDetailsQuery } from "@workloom/contracts";
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync } from "node:fs";
import { createConnection } from "node:net";
import { runtimePaths } from "../../shared/runtime-paths.ts";
import { AccessDenied, discoverySchema, endpoint, endpointPaths, lineReader, nonce, privateDirectory } from "./protocol.ts";

function readPrivate(file: string) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.geteuid!() || (stat.mode & 0o777) !== 0o600 ||
        stat.nlink !== 1 || stat.size > 1024 || realpathSync("/proc/self/fd/" + fd) !== file) throw new AccessDenied();
    return readFileSync(fd);
  } finally { closeSync(fd); }
}

function discover(buildId: string) {
  const paths = endpointPaths(runtimePaths().stateDir);
  privateDirectory(paths.directory);
  const info = discoverySchema.parse(JSON.parse(readPrivate(paths.record).toString()));
  if (info.buildId !== buildId) throw new Error("Host version mismatch");
  let key: Buffer;
  try { key = readPrivate(paths.credential); } catch { throw new AccessDenied(); }
  if (key.length !== 32) throw new AccessDenied();
  return endpoint(info, paths.owner, key);
}

export async function queryDesktopRunDetails(query: RunDetailsQuery, buildId: string):
  Promise<{ page: RunDetailsPage } | { error: 2 | 3 | 4 }> {
  if (process.platform !== "linux") return { error: 4 };
  try {
    const host = discover(buildId);
    const socket = createConnection({ path: host.path, signal: AbortSignal.timeout(10_000) });
    try {
      const read = lineReader(socket);
      const challenge = await read(64);
      if (!/^[0-9a-f]{64}$/.test(challenge)) return { error: 4 };
      const response = nonce();
      const pair = challenge + response;
      socket.write(response + host.sign("cli", pair) + "\n");
      if (!host.verify("host", pair, await read(64))) return { error: 3 };
      socket.write(JSON.stringify(query) + "\n");
      const reply: unknown = JSON.parse(await read(Infinity));
      if (reply === 2 || reply === 3 || reply === 4) return { error: reply };
      return { page: runDetailsPageSchema.parse(reply) };
    } finally { socket.destroy(); }
  } catch (error) {
    if (error instanceof AccessDenied || ["EACCES", "EPERM", "ELOOP"].includes((error as NodeJS.ErrnoException).code ?? ""))
      return { error: 3 };
    return { error: 4 };
  }
}
