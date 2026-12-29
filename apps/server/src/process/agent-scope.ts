import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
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
      if (!enabled || command._tag !== "StandardCommand") return { command };
      const unit = "workloom-" + randomUUID() + ".scope";
      return {
        command: ChildProcess.make("systemd-run", ["--user", "--scope", "--quiet", "--slice=" + slice,
          "--unit=" + unit, "--property=TimeoutStopSec=2s", "--", command.command, ...command.args], command.options),
        stopUnit() {
          // A sandbox may create a new session outside the launcher's process group.
          if (run("systemctl", ["--user", "stop", unit])) return;
          const status = spawnSync("systemctl", ["--user", "show", "--property=ActiveState", "--value", unit],
            { timeout: 3000, encoding: "utf8" });
          if (status.stdout?.trim() !== "inactive") throw new Error("Provider scope cleanup unconfirmed: " + unit);
        },
      };
    },
  };
}
