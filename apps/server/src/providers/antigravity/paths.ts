// @effect-diagnostics nodeBuiltinImport:off -- lstat proves no managed component is a link.
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

/**
 * Proves a native runtime entry is at its literal path below the canonical profile: every
 * component exists with the expected type and none is a link. A link could point at another
 * child's transcript or another session's database under the same profile.
 */
export async function antigravityManagedPath(
  profileRoot: string,
  segments: ReadonlyArray<string>,
  kind: "file" | "directory",
): Promise<{ readonly path: string; readonly info: NodeFS.Stats } | undefined> {
  let current = profileRoot;
  let info: NodeFS.Stats | undefined;
  for (const [index, segment] of segments.entries()) {
    current = NodePath.join(current, segment);
    info = await NodeFSP.lstat(current).catch(() => undefined);
    const expectFile = kind === "file" && index === segments.length - 1;
    if (
      info === undefined ||
      info.isSymbolicLink() ||
      (expectFile ? !info.isFile() : !info.isDirectory())
    ) {
      return undefined;
    }
  }
  if (info === undefined) return undefined;
  return (await NodeFSP.realpath(current).catch(() => undefined)) === current
    ? { path: current, info }
    : undefined;
}

// A native ID alone is not authority to open a conversation in the shared CLI.
export async function checkBinding(
  root: string,
  id: string,
  threadId: string,
  cwd: string,
  create = false,
) {
  if (!/^[\w-]+$/.test(id)) throw Error("Invalid native ID");
  if (await NodeFSP.realpath(root) !== root) throw Error("Foreign profile");
  const file = NodePath.join(root, id + ".binding");
  const expected = JSON.stringify([threadId, await NodeFSP.realpath(cwd)]);
  if (create) {
    await NodeFSP.writeFile(file, expected, { flag: "wx", mode: 0o600 });
    return;
  }
  const entry = await antigravityManagedPath(root, [id + ".binding"], "file");
  if (!entry || entry.info.nlink !== 1 || entry.info.size !== Buffer.byteLength(expected))
    throw Error("Foreign session");
  const handle = await NodeFSP.open(file, NodeFS.constants.O_RDONLY | NodeFS.constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (stat.dev !== entry.info.dev || stat.ino !== entry.info.ino || await handle.readFile("utf8") !== expected)
      throw Error("Foreign session");
  } finally {
    await handle.close();
  }
}
