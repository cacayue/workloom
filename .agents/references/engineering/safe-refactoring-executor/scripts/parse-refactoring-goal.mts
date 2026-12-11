import { cli, json } from "./common.mts";
const a = cli(["goal", "output"]);
const goal = a.goal.trim();
function split_steps(source: string, target: string) {
  return [
    [
      `Introduce ${target}`,
      `Create the new type or module \`${target}\` next to \`${source}\`.`,
    ],
    [
      `Move responsibilities from ${source} to ${target}`,
      `Move fields, methods, or collaborators from \`${source}\` to \`${target}\` in the smallest possible slice.`,
    ],
    [
      `Update callers to use ${target}`,
      `Change call sites so external code depends on \`${target}\` through explicit seams.`,
    ],
    [
      `Remove obsolete logic from ${source}`,
      `Delete or simplify now-redundant logic left in \`${source}\` after all callers are green.`,
    ],
  ];
}
function move_method_steps(method: string, source: string, target: string) {
  return [
    [
      `Copy ${method} to ${target}`,
      `Introduce \`${method}\` in \`${target}\` without changing callers yet.`,
    ],
    [
      `Redirect callers to ${target}.${method}`,
      `Move one caller slice at a time from \`${source}\` to \`${target}\`.`,
    ],
    [
      `Remove legacy ${method} from ${source}`,
      `Delete the old implementation from \`${source}\` once all callers are green.`,
    ],
  ];
}
function generic_steps(goal: string) {
  return [
    [
      `Capture current behavior`,
      `Identify or add characterization coverage for: ${goal}`,
    ],
    [
      `Perform the smallest structural move`,
      `Apply one mechanical change that reduces coupling without changing runtime behavior.`,
    ],
    [
      `Move the next slice`,
      `Repeat with the next behavior-preserving slice only if the previous step is green.`,
    ],
    [
      `Clean up obsolete paths`,
      `Remove dead code or redundant adapters after all callers have been migrated.`,
    ],
  ];
}
function conditional() {
  return [
    [
      `Add characterization coverage`,
      `Capture each branch as a characterization test before changing structure.`,
    ],
    [
      `Introduce abstraction`,
      `Create an interface or base type for the branch behavior.`,
    ],
    [
      `Move one branch at a time`,
      `Extract branch logic into concrete implementations incrementally.`,
    ],
    [
      `Replace the conditional`,
      `Swap the remaining switch/if-else call site for polymorphic dispatch once all branches are green.`,
    ],
  ];
}
const split =
  /split\s+([A-Za-z_]\w*)\s+(?:aggregate|class|module)?\s*(?:into|to)\s+([A-Za-z_]\w*)/i.exec(
    goal,
  );
const extract =
  /extract\s+([A-Za-z_]\w*)\s+(?:from|out of)\s+([A-Za-z_]\w*)/i.exec(goal);
const move =
  /move\s+([A-Za-z_]\w*)\s+method\s+from\s+([A-Za-z_]\w*)\s+to\s+([A-Za-z_]\w*)/i.exec(
    goal,
  );
const pattern = split
  ? "split_type"
  : extract
    ? "extract_type"
    : move
      ? "move_method"
      : /polymorphism|strategy|switch/i.test(goal)
        ? "replace_conditional"
        : "generic_refactor";
const rows = split
  ? split_steps(split[1], split[2])
  : extract
    ? split_steps(extract[2], extract[1])
    : move
      ? move_method_steps(move[1], move[2], move[3])
      : pattern === "replace_conditional"
        ? conditional()
        : generic_steps(goal);
json(a.output, {
  goal,
  pattern,
  confidence:
    pattern === "move_method"
      ? "high"
      : pattern === "generic_refactor"
        ? "low"
        : "medium",
  notes: [
    "Populate each step's `commands` array before running execute-step.mts or safe-refactor.mts in execute mode.",
    "Keep one behavior-preserving move per step.",
  ],
  steps: rows.map(([title, description], i) => ({
    id: i + 1,
    title,
    description,
    verification: "Run the existing test command.",
    commands: [],
    touched_files: [],
  })),
});
