import type * as Threads from "node:worker_threads";
import type * as Path from "node:path";
import type * as Fs from "node:fs";
// The entry is self-contained so the same Node worker runs from tsc output and
// the Host/Electron single-file bundles, without a second packaged entrypoint.
export function segmentWorker(load: NodeRequire) {
  const fs: typeof Fs = load("node:fs");
  const { join }: typeof Path = load("node:path");
  const { parentPort, workerData }: typeof Threads = load("node:worker_threads");
  const port = parentPort!;
  const { directory, generation } = workerData as { directory: string; generation: string };
  const segmentLimit = 256 * 1024;
  const retentionBytes = 10 * 1024 * 1024;
  const retentionMs = 7 * 86_400_000;
  let expiredSegments = 0;
  let serial = 0;
  let fd: number | undefined;
  let bytes = 0;
  let opened = 0;

  function seal() {
    if (fd !== undefined) {
      const previous = fd;
      fd = undefined;
      fs.closeSync(previous);
    }
  }

  function prune(reserve: number) {
    const cutoff = Date.now() - retentionMs;
    if (fd !== undefined && opened <= cutoff) seal();
    const segments = fs.readdirSync(directory, { withFileTypes: true })
      .filter(entry => entry.isFile() && /^\d{13}-[0-9a-f-]{36}-\d+\.jsonl$/.test(entry.name))
      .map(entry => {
        const path = join(directory, entry.name);
        return { name: entry.name, path, bytes: fs.statSync(path).size };
      }).sort((a, b) => a.name.localeCompare(b.name));
    let total = segments.reduce((sum, segment) => sum + segment.bytes, 0);
    for (const segment of segments) {
      if (Number(segment.name.slice(0, 13)) > cutoff && total + reserve <= retentionBytes) break;
      fs.unlinkSync(segment.path);
      total -= segment.bytes;
      expiredSegments++;
    }
  }

  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(directory).isDirectory()) throw new Error("Invalid diagnostics directory");
  fs.chmodSync(directory, 0o700);
  prune(0);
  let lastSweep = Date.now();
  port.on("message", (batch: string[] | null) => {
    if (batch === null) { seal(); port.close(); return; }
    if (Date.now() - lastSweep >= 60_000) {
      prune(0);
      lastSweep = Date.now();
    }
    for (const line of batch) {
      const body = Buffer.from(line);
      if (fd === undefined || bytes + body.length > segmentLimit || opened <= Date.now() - retentionMs) {
        seal();
        prune(segmentLimit);
        opened = Date.now();
        fd = fs.openSync(join(directory, `${opened}-${generation}-${++serial}.jsonl`), "wx", 0o600);
        bytes = 0;
      }
      for (let offset = 0; offset < body.length;) {
        const written = fs.writeSync(fd, body, offset, body.length - offset);
        if (written <= 0) throw new Error("Diagnostic segment write stalled");
        offset += written;
      }
      bytes += body.length;
    }
    port.postMessage({ expiredSegments, lastWriteAtMs: Date.now() });
  });
}
