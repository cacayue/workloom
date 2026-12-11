const FORBIDDEN_SHELL_SYNTAX: string[] = [
  "&&",
  "||",
  "|",
  ";",
  "`",
  "$(",
  "\n",
  "\r",
];
const FORBIDDEN_SNIPPETS: string[] = [
  "git reset --hard",
  "git clean -fd",
  "git clean -fdx",
  "checkout -- .",
  "rm -rf",
  "del /f /s /q",
  "shutdown ",
];
const ALLOWED_EXECUTABLES: string[] = [
  "dotnet",
  "git",
  "npm",
  "npx",
  "pnpm",
  "py",
  "python",
  "python3",
];
const ALLOWED_GIT_SUBCOMMANDS: string[] = ["diff", "rev-parse", "status"];
const ALLOWED_DOTNET_VERBS: string[] = ["build", "format", "test"];
const ALLOWED_PACKAGE_MANAGER_SCRIPTS: string[] = [
  "build",
  "check",
  "format",
  "lint",
  "test",
  "test:gate",
  "test:unit",
  "typecheck",
  "vitest",
];
const ALLOWED_PACKAGE_MANAGER_BINARIES: string[] = [
  "eslint",
  "playwright",
  "prettier",
  "tsc",
  "vitest",
];
const ALLOWED_PYTHON_MODULES: string[] = ["compileall", "pytest", "unittest"];
const ALLOWED_PYTHON_SCRIPT_PATHS: string[] = [
  ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/execute-step.py",
  ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/parse-refactoring-goal.py",
  ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/run-tests.py",
  ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/safe-refactor.py",
  ".claude/skills/safe-refactoring-executor/scripts/execute-step.py",
  ".claude/skills/safe-refactoring-executor/scripts/parse-refactoring-goal.py",
  ".claude/skills/safe-refactoring-executor/scripts/run-tests.py",
  ".claude/skills/safe-refactoring-executor/scripts/safe-refactor.py",
];
const PYTHON_PATH_FLAGS_BY_SCRIPT: Record<string, string[]> = {
  ".claude/skills/safe-refactoring-executor/scripts/parse-refactoring-goal.py":
    ["--output"],
  ".claude/skills/safe-refactoring-executor/scripts/execute-step.py": [
    "--output",
    "--repo",
    "--step-file",
  ],
  ".claude/skills/safe-refactoring-executor/scripts/run-tests.py": [
    "--output-json",
    "--output-log",
    "--repo",
  ],
  ".claude/skills/safe-refactoring-executor/scripts/safe-refactor.py": [
    "--output-report",
    "--plan",
    "--repo",
    "--state-dir",
  ],
  ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/parse-refactoring-goal.py":
    ["--output"],
  ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/execute-step.py":
    ["--output", "--repo", "--step-file"],
  ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/run-tests.py":
    ["--output-json", "--output-log", "--repo"],
  ".agents/skills/architecture-and-engineering/safe-refactoring-executor/scripts/safe-refactor.py":
    ["--output-report", "--plan", "--repo", "--state-dir"],
};
const PYTHON_MODULE_PATH_FLAGS: Record<string, string[]> = {
  compileall: [],
  pytest: ["--basetemp", "--confcutdir", "--rootdir"],
  unittest: [],
};
const DOTNET_FLAGS_WITH_VALUES: string[] = [
  "--artifacts-path",
  "--configuration",
  "--filter",
  "--framework",
  "--logger",
  "--output",
  "--results-directory",
  "--runtime",
  "--test-adapter-path",
  "--verbosity",
  "-c",
  "-f",
  "-o",
  "-v",
];
import { relative, sep } from "node:path";
import { local } from "./common.mts";
export function approved(raw: unknown, repo: string) {
  if (
    typeof raw !== "string" &&
    !(Array.isArray(raw) && raw.every((x) => typeof x === "string"))
  )
    throw Error("Expected command string or argv");
  const text = typeof raw === "string" ? raw : raw.join(" ");
  if (
    FORBIDDEN_SHELL_SYNTAX.some((s) => text.includes(s)) ||
    FORBIDDEN_SNIPPETS.some((s) => text.toLowerCase().includes(s))
  )
    throw Error("Forbidden command syntax");
  const argv: string[] =
    typeof raw === "string" ? [] : raw.filter((x) => x.trim());
  if (typeof raw === "string") {
    const token = /[ \t]*(?:"[^"]*"|'[^']*'|[^ \t'"][^ \t]*)/y;
    let i = 0;
    while (i < raw.trimEnd().length) {
      token.lastIndex = i;
      const m = token.exec(raw);
      if (!m) throw Error("Invalid command quoting");
      argv.push(m[0].trimStart());
      i = token.lastIndex;
    }
  }
  const [exe, ...args] = argv;
  if (!ALLOWED_EXECUTABLES.includes(exe))
    throw Error("Executable is not in the allowed list: " + exe);
  function flags(items: string[], names: string[], paths: boolean) {
    const tokens: string[] = [];
    for (let i = 0; i < items.length; i++) {
      const t = items[i];
      if (names.includes(t)) {
        const value = items[++i];
        if (paths) {
          if (value === undefined) throw Error("Missing flag value: " + t);
          local(repo, value);
        }
        continue;
      }
      const eq = names.find((n) => n.startsWith("--") && t.startsWith(n + "="));
      if (eq) {
        if (paths) local(repo, t.slice(eq.length + 1));
        continue;
      }
      if (!t.startsWith("-")) tokens.push(t);
    }
    return tokens;
  }
  function allow(list: string[], target: string | undefined) {
    if (!target || !list.includes(target.toLowerCase()))
      throw Error("Target is not allowed: " + target);
  }
  if (exe === "git") {
    flags(args, ["-C", "--git-dir", "--work-tree"], true);
    allow(
      ALLOWED_GIT_SUBCOMMANDS,
      flags(args, ["-C", "-c", "--git-dir", "--work-tree"], false)[0],
    );
  } else if (exe === "dotnet") {
    allow(ALLOWED_DOTNET_VERBS, flags(args, [], false)[0]);
    for (const t of flags(args, DOTNET_FLAGS_WITH_VALUES, false).slice(1))
      local(repo, t);
  } else if (exe === "npx") {
    allow(
      ALLOWED_PACKAGE_MANAGER_BINARIES,
      flags(args, ["-C", "--prefix"], true)[0],
    );
  } else if (exe === "pnpm" || exe === "npm") {
    const dirs = ["-C", "--dir", "--prefix"];
    flags(args, dirs, true);
    const ts = flags(args, [...dirs, "--filter", "-F"], false);
    allow(
      ALLOWED_PACKAGE_MANAGER_SCRIPTS,
      ts[0]?.toLowerCase() === "run" ? ts[1] : ts[0],
    );
  } else if (args.length && !["--version", "-V"].includes(args[0])) {
    if (args[0] === "-m") {
      allow(ALLOWED_PYTHON_MODULES, args[1]);
      flags(
        args.slice(2),
        PYTHON_MODULE_PATH_FLAGS[args[1].toLowerCase()],
        true,
      );
      for (const t of args.slice(2))
        if (!t.startsWith("-") && (/[\\/]/.test(t) || t === "." || t === ".."))
          local(repo, t);
    } else {
      const p = relative(repo, local(repo, args[0])).split(sep).join("/");
      if (!ALLOWED_PYTHON_SCRIPT_PATHS.includes(p))
        throw Error("Python script is not in the approved list: " + p);
      flags(args.slice(1), PYTHON_PATH_FLAGS_BY_SCRIPT[p], true);
    }
  }
  return argv;
}
