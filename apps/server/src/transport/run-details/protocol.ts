import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { lstatSync, realpathSync } from "node:fs";
import type { Socket } from "node:net";
import { join } from "node:path";
import { z } from "zod";

export const PROTOCOL_VERSION = 1;
export const discoverySchema = z.strictObject({
  version: z.literal(PROTOCOL_VERSION), instance: z.uuid(), buildId: z.uuid(),
});
export type Discovery = z.infer<typeof discoverySchema>;
export class AccessDenied extends Error {}

export function privateDirectory(path: string) {
  const directory = lstatSync(path);
  if (!directory.isDirectory() || directory.uid !== process.geteuid!() ||
      (directory.mode & 0o777) !== 0o700 || realpathSync(path) !== path) throw new AccessDenied();
  return directory;
}

export function endpointPaths(stateDir: string) {
  const state = lstatSync(stateDir);
  if (!state.isDirectory() || state.uid !== process.geteuid!() || (state.mode & 0o022) ||
      realpathSync(stateDir) !== stateDir) throw new AccessDenied();
  const directory = join(stateDir, "run-details");
  return {
    directory, record: join(directory, "host.json"), credential: join(directory, "cli.key"),
    owner: [state.uid, state.dev, state.ino],
  };
}

// Linux abstract sockets have no pathname to unlink or truncate. Reachability
// is public; both peers must prove possession of this instance's separate key.
export function endpoint(info: Discovery, owner: number[], key: Buffer) {
  const context = JSON.stringify(["workloom/run-details", info.version, info.instance, info.buildId, ...owner]);
  const sign = (role: "host" | "cli", challenge: string) =>
    createHmac("sha256", key).update(context).update(role).update(challenge).digest("hex");
  return {
    path: "\0workloom-run-details-" + info.instance,
    sign,
    verify(role: "host" | "cli", challenge: string, proof: string) {
      return /^[0-9a-f]{64}$/.test(proof) && timingSafeEqual(Buffer.from(proof), Buffer.from(sign(role, challenge)));
    },
  };
}

export function nonce() {
  return randomBytes(32).toString("hex");
}

// Handshake fields are fixed-size hex; the single request and response are JSON lines.
export function lineReader(socket: Socket) {
  const input = socket.setEncoding("utf8")[Symbol.asyncIterator]();
  let pending = "";
  return async (limit: number) => {
    let end = pending.indexOf("\n");
    while (end < 0) {
      if (pending.length > limit) throw new Error("Frame too large");
      const chunk = await input.next();
      if (chunk.done) throw new Error("Connection closed");
      pending += chunk.value;
      end = pending.indexOf("\n");
    }
    if (end > limit) throw new Error("Frame too large");
    const line = pending.slice(0, end);
    pending = pending.slice(end + 1);
    return line;
  };
}
