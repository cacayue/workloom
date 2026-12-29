import { runDetailsQuerySchema } from "@workloom/contracts";
import { Effect } from "effect";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import {
  closeSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, rmdirSync, type Stats, unlinkSync, writeFileSync,
} from "node:fs";
import { createServer, type Socket } from "node:net";
import type { QueryRunDetails } from "../../shared/ports/run-details.ts";
import { RuntimeError } from "../../shared/runtime-errors.ts";
import { type Discovery, endpoint, endpointPaths, lineReader, nonce, privateDirectory, PROTOCOL_VERSION } from "./protocol.ts";

const SESSION_MS = 120_000;

function stillOwned(path: string, original: Stats) {
  const current = lstatSync(path, { throwIfNoEntry: false });
  return current && current.dev === original.dev && current.ino === original.ino && current.birthtimeMs === original.birthtimeMs;
}

function publish(paths: ReturnType<typeof endpointPaths>, info: Discovery, key: Buffer) {
  // An occupied or stale directory is not ours to recover, even under the same UID.
  mkdirSync(paths.directory, { mode: 0o700 });
  const directory = privateDirectory(paths.directory);
  const files = new Map<string, Stats>();
  function write(path: string, contents: Buffer | string) {
    const fd = openSync(path, "wx", 0o600);
    try { writeFileSync(fd, contents); }
    finally {
      files.set(path, fstatSync(fd));
      closeSync(fd);
    }
  }
  function remove() {
    if (!stillOwned(paths.directory, directory)) return;
    for (const [path, original] of files) if (stillOwned(path, original)) unlinkSync(path);
    if (!readdirSync(paths.directory).length) rmdirSync(paths.directory);
  }
  try {
    write(paths.credential, key);
    write(paths.record, JSON.stringify(info));
    return remove;
  } catch (error) {
    remove();
    throw error;
  }
}

async function serve(socket: Socket, host: ReturnType<typeof endpoint>, queryRunDetails: QueryRunDetails) {
  const deadline = performance.now() + SESSION_MS;
  const live = () => !socket.destroyed && performance.now() < deadline;
  const read = lineReader(socket);
  const challenge = nonce();
  socket.write(challenge + "\n");
  const reply = await read(128);
  const response = reply.slice(0, 64);
  const pair = challenge + response;
  if (!live() || !/^[0-9a-f]{64}$/.test(response) || !host.verify("cli", pair, reply.slice(64))) return "3";

  // The authenticated socket is a one-page local capability. No reusable
  // bearer leaves the Host; a cursor on the next command grants no access.
  socket.write(host.sign("host", pair) + "\n");
  const request = await read(1024 * 1024);
  let body: unknown;
  try { body = JSON.parse(request); } catch { return "2"; }
  const query = runDetailsQuerySchema.safeParse(body);
  if (!query.success) return "2";
  if (!live()) return "3";
  try {
    const { data } = query;
    const page = JSON.stringify(await queryRunDetails(data, data.cursor, data.limit));
    return live() ? page : "3";
  } catch (error) {
    if (error instanceof RuntimeError && error.status === 404) return "3";
    return "4";
  }
}

async function listen(stateDir: string, info: Discovery, queryRunDetails: QueryRunDetails) {
  const paths = endpointPaths(stateDir);
  const key = randomBytes(32);
  const host = endpoint(info, paths.owner, key);
  const sockets = new Set<Socket>();
  const server = createServer(socket => {
    sockets.add(socket);
    const expiry = setTimeout(() => socket.destroy(), SESSION_MS).unref();
    socket.once("close", () => { clearTimeout(expiry); sockets.delete(socket); });
    void serve(socket, host, queryRunDetails).then(
      result => socket.end(result + "\n", () => socket.destroy()),
      () => socket.destroy(),
    );
  });
  server.listen(host.path);
  await once(server, "listening");
  function close() {
    for (const socket of sockets) socket.destroy();
    return new Promise<void>(resolve => server.close(() => resolve()));
  }
  try {
    const remove = publish(paths, info, key);
    return async () => {
      await close();
      remove();
    };
  } catch (error) {
    await close();
    throw error;
  }
}

export function serveDesktopRunDetails(stateDir: string, instance: string, buildId: string, queryRunDetails: QueryRunDetails) {
  return Effect.acquireRelease(
    Effect.promise(async () => {
      try { return await listen(stateDir, { version: PROTOCOL_VERSION, instance, buildId }, queryRunDetails); }
      catch { console.warn("Cannot establish private run-details access; desktop CLI disabled."); }
    }),
    close => Effect.promise(async () => {
      try { await close?.(); }
      catch { console.warn("Cannot remove private run-details registration."); }
    }),
  );
}
