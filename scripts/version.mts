import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const file = resolve(root, "version.json");
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const config = JSON.parse(readFileSync(file, "utf8"));
const { version, stage, revision } = config;
if (typeof version !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)
  || !["dev", "rc", "stable"].includes(stage) || !Number.isSafeInteger(revision) || revision < 0
  || (stage === "rc" && !revision)) throw Error("Invalid version.json");
const milestone = "M" + version.split(".").slice(0, 2).join(".");
const branch = git("branch", "--show-current");
if (branch.startsWith("milestone/") && branch !== "milestone/" + milestone.toLowerCase())
  throw Error(branch + " does not match " + version);

export function buildInfo() {
  const commit = git("rev-parse", "HEAD");
  const dirty = Boolean(git("status", "--porcelain"));
  const suffix = stage === "stable" ? "" : stage === "rc" ? "-rc." + revision
    : "-dev." + git("rev-list", "--count", "HEAD") + ".g" + commit.slice(0, 8) + (dirty ? ".dirty" : "");
  return { version: version + suffix, milestone, stage, commit, dirty };
}

export function checkReleaseTag(info: ReturnType<typeof buildInfo>) {
  const tag = "v" + info.version;
  if (git("tag", "--list", tag) && git("rev-list", "-1", "refs/tags/" + tag) !== info.commit)
    throw Error(tag + " already identifies another commit");
}

if (import.meta.main) {
  const action = process.argv[2];
  if (action === "host") {
    writeFileSync(resolve(root, "apps/server/dist/version.json"), JSON.stringify(buildInfo()));
  } else if (action === "show") {
    console.log(buildInfo());
  } else {
    if (buildInfo().dirty) throw Error("Commit changes before switching release stage");
    if (action === "rc" && stage !== "stable") {
      config.stage = "rc";
      config.revision++;
    } else if (action === "stable" && stage === "rc") {
      config.stage = "stable";
    } else if (action === "dev" && stage === "rc") {
      config.stage = "dev";
    } else if (action === "patch" && stage === "stable") {
      config.version = version.replace(/\d+$/, (n: string) => String(Number(n) + 1));
      config.stage = "dev";
      config.revision = 0;
    } else throw Error("Invalid version transition: " + stage + " → " + action);
    writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
    console.log(config);
  }
}
