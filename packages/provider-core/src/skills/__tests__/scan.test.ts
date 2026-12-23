import { expect, it } from "vitest";
import { scanSkills, type SkillSource } from "../scan.ts";

const header = (name: string) => "---\nname: " + name + "\ndescription: 文档\n---\n";
function source(files: Record<string, string[]>, listed: string[] = [], reads: string[] = []): SkillSource {
  return {
    async *children(dir) {
      listed.push(dir);
      const prefix = dir ? dir + "/" : "";
      const seen = new Set<string>();
      for (const file of Object.keys(files)) {
        if (!file.startsWith(prefix)) continue;
        const [name, rest] = file.slice(prefix.length).split("/");
        if (name && !seen.has(name)) {
          seen.add(name);
          yield { name, directory: !!rest };
        }
      }
    },
    async *chunks(file) {
      reads.push(file);
      for (const text of files[file] ?? []) {
        if (text === "body") throw new Error("Read beyond frontmatter");
        yield new TextEncoder().encode(text);
      }
    },
  };
}

it("stops at a split delimiter without requesting body chunks", async () => {
  const text = header("demo");
  const result = await scanSkills(source({ "a/b/SKILL.md": [text.slice(0, -2), "-\n", "body"] }), "recursive");
  expect(result.skills).toEqual([{ name: "demo", description: "文档", path: "a/b/SKILL.md" }]);
  expect(result.truncated).toEqual([]);
});

it.each(["entries", "fileBytes", "totalBytes"] as const)("bounds %s and never exposes partial metadata", async key => {
  const result = await scanSkills(source({ "a/SKILL.md": [header("test")] }), "recursive",
    { entries: 20, fileBytes: 128, totalBytes: 512, [key]: 1 });
  expect(result.skills).toEqual([]);
  expect(result.truncated).toContain(key);
  expect(result.bytes).toBeLessThanOrEqual(1);
});

it("projects inherited allowlists once without descending into undeclared or escaping paths", async () => {
  const listed: string[] = [], reads: string[] = [];
  const result = await scanSkills(source({
    "direct/SKILL.md": [header("direct")], "hidden/deep/SKILL.md": [header("ghost")],
    "team/x/SKILL.md": [header("x")], "team/y/SKILL.md": [header("y")], "team/z/SKILL.md": [header("z")],
    "skills.json": [JSON.stringify({ inherits: ["base.json"], entries: ["../hidden"] })],
    "base.json": [JSON.stringify({ inherits: ["skills.json"], entries: [{ path: "team", include_only: ["x", "y"], exclude: ["y"] }] })],
  }, listed, reads), "single-layer");
  for (const path of [...listed, ...reads]) {
    expect(path.split("/")).not.toContain("..");
    expect(path).not.toMatch(/^hidden\//);
  }
  expect(reads.filter(path => path === "team/x/SKILL.md")).toHaveLength(1);
  expect(result.skills.map(skill => skill.name)).toEqual(["direct", "x"]);
});
