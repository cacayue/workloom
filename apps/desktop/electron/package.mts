import builder from "electron-builder";
import { build } from "esbuild";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const desktop = resolve(import.meta.dirname, "..");
const server = resolve(desktop, "../server/dist");
const output = resolve(desktop, "../../.local/desktop");
mkdirSync(output, { recursive: true });
const projectDir = mkdtempSync(join(output, "stage-"));
const host = join(projectDir, "host");
const pkg = JSON.parse(readFileSync(join(desktop, "package.json"), "utf8"));
const version = "1.6.1";
const electronDist = dirname(createRequire(import.meta.url)("electron"));
writeFileSync(join(projectDir, "package.json"), JSON.stringify({
  name: "workloom", version, type: "module", main: "main.js",
  description: "Workloom local agent workbench", author: "cacayue", homepage: "https://github.com/cacayue/workloom",
}));
cpSync(join(desktop, "dist/electron/main.js"), join(projectDir, "main.js"));
cpSync(join(desktop, "dist/electron/preload.cjs"), join(projectDir, "preload.cjs"));
cpSync(join(desktop, "electron/workloom.png"), join(projectDir, "workloom.png"));
cpSync(join(desktop, "dist"), join(projectDir, "renderer"), {
  recursive: true, filter: path => path !== join(desktop, "dist/electron"),
});

// Keep the Pi extension as an actual module: Pi loads it by its absolute path.
await build({
  entryPoints: [join(server, "main.js")], outfile: join(host, "bin/main.js"),
  bundle: true, platform: "node", format: "esm", target: "node24", minifyWhitespace: true,
  banner: { js: "import {createRequire as nodeRequire} from 'node:module';const require=nodeRequire(import.meta.url);" },
  plugins: [{
    name: "pi-extension",
    setup(context) {
      context.onResolve({ filter: /^\.\/policy\.js$/ }, args =>
        args.importer === join(server, "providers/pi/rpc.js") ? { path: args.path, external: true } : undefined);
    },
  }],
});
cpSync(join(server, "providers/pi/policy.js"), join(host, "bin/policy.js"));
writeFileSync(join(host, "package.json"), '{"type":"module"}');
cpSync(join(server, "build-id"), join(host, "build-id"));
cpSync(join(server, "drizzle"), join(host, "drizzle"), { recursive: true });
await builder.build({
  projectDir, targets: builder.Platform.LINUX.createTarget(["dir"], builder.Arch.x64), publish: "never",
  config: {
    appId: "io.workloom.desktop", productName: "Workloom", electronVersion: pkg.devDependencies.electron, electronDist,
    npmRebuild: false,
    directories: { output: join(output, version) }, files: ["main.js", "preload.cjs", "workloom.png", "renderer/**/*"],
    extraResources: [{ from: host, to: "host" }], linux: { icon: "workloom.png", executableName: "workloom", category: "Development" },
  },
});
