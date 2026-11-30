import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as ChildProcess from "effect/process/ChildProcess";

export function createAgentScope(stateDir: string) {
  const slice = "workloom" + createHash("sha256").update(stateDir).digest("hex").slice(0, 20) + ".slice";
  const run = (cmd: string, args: string[]) => spawnSync(cmd, args, { timeout: 3000, stdio: "ignore" }).status === 0;
  const enabled = process.platform === "linux" && run("systemctl", ["--user", "show-environment"]) && run("systemd-run", ["--user", "--scope", "--quiet", "--", "true"]);
  return {
    stop() {
      if (enabled && !run("systemctl", ["--user", "stop", slice])) console.warn("无法停止 Provider slice:", slice);
    },
    wrap(command: ChildProcess.Command) {
      return enabled && command._tag === "StandardCommand"
        ? ChildProcess.make("systemd-run", ["--user", "--scope", "--quiet", "--slice=" + slice, "--", command.command, ...command.args], command.options)
        : command;
    },
  };
}
