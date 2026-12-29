// #150 历史证据，不再作为可运行入口：第 85 行动态导入的 stream-replay.browser.jsx 已由 #161 阶段 1 清退。
import http from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright-core"
);
const home = await mkdtemp(join(tmpdir(), "workloom-replay-"));
const children = [];
async function freePort() {
  const server = http.createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function start(args, cwd, env, url) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: "inherit" });
  children.push(child);
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    if ((await fetch(url).catch(() => null))?.ok) return;
    await delay(100);
  }
  throw Error("Service did not start: " + url);
}
let browser, proxy;
try {
  const port = await freePort();
  const host = "http://127.0.0.1:" + port;
  await mkdir(join(home, "state"));
  await start(
    ["apps/server/src/main.ts"],
    ".",
    {
      HOME: home,
      PATH: "/usr/bin:/bin",
      PORT: String(port),
      WORKLOOM_HOME: home,
    },
    host + "/healthz",
  );
  const db = new DatabaseSync(join(home, "state/host-state.db"));
  try {
    const seed = db.prepare(
      "insert into threads(id,title,created_at,updated_at) values(?,?,?,?)",
    );
    const at = "2026-11-30T00:00:00.000Z";
    for (const id of ["A", "B"]) seed.run(id, "initial-" + id, at, at);
  } finally {
    db.close();
  }
  const vitePort = await freePort();
  const desktop = "http://127.0.0.1:" + vitePort;
  await start(
    [
      "node_modules/vite/bin/vite.js",
      "--port",
      String(vitePort),
      "--strictPort",
      "--host",
      "127.0.0.1",
    ],
    "apps/desktop",
    { ...process.env, PORT: String(port) },
    desktop,
  );
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  });
  const page = await browser.newPage();
  await page.goto(desktop);
  for (let i = 0; i < 2; i++) {
    const reset = await page.request.patch(host + "/api/threads/A/title", {
      data: { title: "initial-A" },
    });
    if (!reset.ok()) throw Error(await reset.text());
    console.log(
      await page.evaluate(async () =>
        (
          await import("/src/features/thread/__tests__/stream-replay.browser.jsx")
        ).replay(),
      ),
    );
  }
  await page.close();
  let offline = false,
    socket;
  proxy = http.createServer((req, res) => {
    if (offline) {
      res.destroy();
      return;
    }
    const stream = req.url === "/api/threads/A/stream";
    const up = http.request(
      {
        host: "127.0.0.1",
        port: req.url.startsWith("/api/") ? port : vitePort,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
        if (stream) socket = res.socket;
      },
    );
    up.on("error", () => res.destroy());
    res.on("close", () => up.destroy());
    req.pipe(up);
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");

  {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      window.log = [];
      const Native = EventSource;
      window.EventSource = class extends Native {
        constructor(url) {
          super(url);
          for (const name of ["open", "error", "live.snapshot"])
            this.addEventListener(name, () => window.log.push([url, name]));
        }
      };
    });
    await page.goto(
      "http://127.0.0.1:" + proxy.address().port + "/threads?threadId=A",
    );
    const event = (name, n) =>
      page.waitForFunction(
        ([name, n]) =>
          window.log.filter(
            ([url, e]) => url.endsWith("/A/stream") && e === name,
          ).length >= n,
        [name, n],
        { timeout: 15000 },
      );
    await event("live.snapshot", 1);
    offline = true;
    socket.destroy();
    await event("error", 1);
    const api = host + "/api/threads/A";
    const result = await fetch(api + "/title", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "reconnected-A" }),
    });
    if (!result.ok) throw Error(await result.text());
    const title = (await (await fetch(api)).json()).thread.title;
    if (title !== "reconnected-A") throw Error(title);
    offline = false;
    await event("open", 2);
    await event("live.snapshot", 2);
    await page
      .getByRole("heading", { name: title, exact: true })
      .waitFor({ timeout: 8000 });
    console.log(title, await page.evaluate(() => window.log));
  }
} finally {
  await browser?.close();
  proxy?.closeAllConnections();
  proxy?.close();
  for (const child of children.reverse())
    if (child.exitCode === null && child.signalCode === null) {
      const stopped = once(child, "exit");
      child.kill("SIGTERM");
      await stopped;
    }
  await rm(home, { recursive: true, force: true });
}
