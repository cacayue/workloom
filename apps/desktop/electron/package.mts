import { finishStage, publishDevelopment } from "./retention.mts";
import { buildInfo, checkReleaseTag } from "../../../scripts/version.mts";
import builder, { type PackagerOptions } from "electron-builder";
import { build } from "esbuild";
import { chmodSync, cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { constants } from "node:os";
import { dirname, join, resolve } from "node:path";

process.umask(0o022);
const desktop = resolve(import.meta.dirname, "..");
const server = resolve(desktop, "../server/dist");
const output = resolve(desktop, "../../.local/desktop");
mkdirSync(output, { recursive: true });
const pkg = JSON.parse(readFileSync(join(desktop, "package.json"), "utf8"));
const info = buildInfo();
const { version } = info;
const candidate = process.argv.find(arg => arg.startsWith("--deb-candidate="))?.slice("--deb-candidate=".length);
if (candidate !== undefined && (candidate !== version || info.stage === "stable"))
  throw Error("Candidate must match version.json: " + version);
const distribution = candidate !== undefined || process.argv.includes("--linux");
if (info.stage !== "dev" && info.dirty) throw Error("Release builds require a clean checkout");
for (const dir of [server, join(desktop, "dist")]) {
  if (readFileSync(join(dir, "version.json"), "utf8") !== JSON.stringify(info))
    throw Error("Stale build: " + dir + "; run pnpm build");
}
const destination = join(output, version);
if (distribution && info.stage !== "dev") {
  checkReleaseTag(info);
  mkdirSync(destination);
}
// Let active build steps settle before moving their files into the failure archive.
const interruption = new AbortController();
function interrupt(signal: NodeJS.Signals) {
  if (interruption.signal.aborted) return;
  const code = 128 + constants.signals[signal];
  process.exitCode = code;
  // Builder cleanup can call process.exit(0) even after a failed build.
  process.once("exit", () => { process.exitCode = code; });
  interruption.abort(new Error("Packaging interrupted by " + signal));
}
if (info.stage === "dev") {
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  process.on("SIGHUP", interrupt);
}
// A distribution must never reuse the runnable directory from desktop:unpacked.
const staging = mkdtempSync(join(output, "stage-"));
function secureDistribution(directory: string) {
  chmodSync(directory, 0o755);
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    const stat = lstatSync(path);
    if (stat.isDirectory()) secureDistribution(path);
    else {
      if (!stat.isFile() || stat.nlink !== 1) throw new Error("Expected a standalone distribution file: " + name);
      chmodSync(path, stat.mode & 0o100 ? 0o755 : 0o644);
    }
  }
}

async function packageDesktop() {
  const projectDir = join(staging, "app");
  mkdirSync(projectDir);
  const host = join(projectDir, "host");
  const packageOutput = distribution || info.stage === "dev" ? join(staging, "dist") : join(output, "unpacked", version);
  const electronDist = dirname(createRequire(import.meta.url)("electron"));
  cpSync(join(desktop, "dist/electron/main.js"), join(projectDir, "main.js"));
  cpSync(join(desktop, "dist/electron/preload.cjs"), join(projectDir, "preload.cjs"));
  cpSync(join(desktop, "electron/workloom.png"), join(projectDir, "workloom.png"));
  chmodSync(join(projectDir, "workloom.png"), 0o644);
  cpSync(join(desktop, "dist"), join(projectDir, "renderer"), {
    recursive: true, filter: path => path !== join(desktop, "dist/electron"),
  });

  await build({
    entryPoints: {
      main: join(server, "main.js"),
      "diagnostic-recorder": join(server, "diagnostics/recorder.js"),
      ...(info.stage !== "stable" && {
        "run-details": join(server, "../scripts/run-details-deb.mts"),
        doctor: join(server, "../scripts/doctor.mts"),
      }),
    },
    outdir: join(host, "bin"),
    bundle: true, platform: "node", format: "esm", target: "node24", minifyWhitespace: true,
    banner: { js: "import {createRequire as nodeRequire} from 'node:module';const require=nodeRequire(import.meta.url);" },
  });
  interruption.signal.throwIfAborted();
  cpSync(join(server, "../src/providers/acp/protocol/LICENSE"), join(host, "LICENSE.acp.txt"));
  writeFileSync(join(host, "package.json"), '{"type":"module"}');
  cpSync(join(server, "version.json"), join(host, "version.json"));
  cpSync(join(server, "build-id"), join(host, "build-id"));
  cpSync(join(server, "drizzle"), join(host, "drizzle"), { recursive: true });

  const debName = `workloom_${version}_amd64.deb`;
  writeFileSync(join(projectDir, "package.json"), JSON.stringify({
    name: "workloom", version, type: "module", main: "main.js", desktopName: "workloom.desktop",
    description: "Workloom local agent workbench", homepage: "https://github.com/cacayue/workloom",
    author: { name: "cacayue", email: "cacayue@users.noreply.github.com" },
  }));
  const options: PackagerOptions = {
    projectDir,
    targets: builder.Platform.LINUX.createTarget(candidate ? ["deb"] : distribution ? ["deb", "AppImage"] : ["dir"], builder.Arch.x64),
    config: {
      appId: "io.workloom.desktop", productName: "Workloom", electronVersion: pkg.devDependencies.electron, electronDist,
      npmRebuild: false, toolsets: { appimage: "1.0.3" },
      directories: { output: packageOutput }, files: ["main.js", "preload.cjs", "workloom.png", "renderer/**/*"],
      extraResources: [{ from: host, to: "host" }],
      linux: { icon: "workloom.png", executableName: "workloom", syncDesktopName: true, category: "Development", executableArgs: [] },
      afterPack: async ({ appOutDir }) => {
        rmSync(join(appOutDir, "resources/default_app.asar"), { force: true });
        // The builder's stock AppRun disables Chromium sandboxing when its userns probe fails.
        // The static image tool overlays the app directory on top of the launcher template.
        if (distribution) {
          const launcher = readFileSync(join(desktop, "electron/AppRun"), "utf8");
          writeFileSync(join(appOutDir, "AppRun"), launcher.replaceAll("@DEB_PACKAGE@", debName), { mode: 0o755 });
        }
        if (info.stage !== "stable") {
          for (const client of ["run-details", "doctor"]) writeFileSync(join(appOutDir, `workloom-${client}`), `#!/bin/sh
set -eu
appdir=$(dirname "$(readlink -f -- "$0")")
export ELECTRON_RUN_AS_NODE=1
exec "$appdir/workloom" "$appdir/resources/host/bin/${client}.js" "$@"
`, { mode: 0o755 });
        }
        secureDistribution(appOutDir);
      },
      appImage: { artifactName: "Workloom-${version}-x86_64.AppImage" },
      deb: { artifactName: debName },
    },
  };
  // The publish wrapper cancels on SIGINT before pending file copies settle.
  // Development builds only need the packager; we own interruption and publication.
  if (info.stage === "dev") await new builder.Packager(options).build();
  else await builder.build({ ...options, publish: "never" });
  interruption.signal.throwIfAborted();
  if (distribution) {
    const files = candidate ? [debName] : [debName, `Workloom-${version}-x86_64.AppImage`];
    for (const name of files) {
      const stat = lstatSync(join(packageOutput, name));
      if (!stat.isFile() || !stat.size) throw Error("Invalid package: " + name);
    }
    if (info.stage === "dev") await publishDevelopment(output, version, packageOutput, files, interruption.signal);
    else for (const name of files) renameSync(join(packageOutput, name), join(destination, name));
    for (const name of files) console.log("Packaged:", join(destination, name));
  } else if (info.stage === "dev") {
    await publishDevelopment(output, version, packageOutput, ["linux-unpacked"], interruption.signal);
  }
}

let failure: { error: unknown } | undefined;
try {
  await packageDesktop();
} catch (error) {
  failure = { error: interruption.signal.reason ?? error };
} finally {
  try {
    if (info.stage === "dev") await finishStage(output, staging, failure);
    else if (!failure) rmSync(staging, { recursive: true });
  } catch (error) {
    console.warn("Check packaging stage:", staging, error);
    failure ??= { error };
  }
}
if (failure) {
  if (!interruption.signal.aborted) throw failure.error;
  console.error(failure.error);
}
