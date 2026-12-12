import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

const root = mkdtempSync(join(tmpdir(), "workloom-vitest-"));
for (const key of Object.keys(process.env)) {
  if (/^(ANTHROPIC_|CLAUDE_|CODEX_|OPENAI_)/.test(key) ||
      ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"].includes(key)) delete process.env[key];
}
Object.assign(process.env, {
  HOME: root, USERPROFILE: root,
  WORKLOOM_HOME: root, WORKLOOM_STATE_DIR: join(root, "state"), WORKLOOM_SETTINGS_PATH: join(root, "settings.json"),
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0",
});
afterAll(() => rmSync(root, { recursive: true, force: true }));
