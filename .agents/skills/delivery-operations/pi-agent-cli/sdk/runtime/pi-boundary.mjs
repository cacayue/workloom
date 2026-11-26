/**
 * Pi runtime write-boundary enforcement.
 *
 * The SDK exposes pluggable operations for write/edit tools and a spawnHook
 * for the bash tool; this module builds boundary-enforced overrides so file
 * mutations and shell file targets are rejected at execution time, before any
 * side effect lands. Git Evidence stays as the second fail-closed layer.
 */
import { isAbsolute, join, resolve, sep } from "node:path";
import { access as fsAccess, mkdir as fsMkdir, readFile as fsReadFile, writeFile as fsWriteFile } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";

import {
  createBashToolDefinition,
  createEditToolDefinition,
  createReadToolDefinition,
  createWriteToolDefinition,
} from "@earendil-works/pi-coding-agent";

const BOUNDARY_ERROR_PREFIX = "SCOPE_VIOLATION:";

/** Platform-safe containment check on already-resolved absolute paths. */
export function isInsideRoot(absolutePath, root) {
  const resolvedPath = resolve(absolutePath);
  const resolvedRoot = resolve(root);
  if (process.platform === "win32") {
    // Windows: case-insensitive, both separators normalized by resolve().
    const pathLower = resolvedPath.toLowerCase();
    const rootLower = resolvedRoot.toLowerCase();
    return pathLower === rootLower || pathLower.startsWith(rootLower.endsWith(sep) ? rootLower : rootLower + sep);
  }
  return resolvedPath === resolvedRoot || resolvedPath.startsWith(resolvedRoot + sep);
}

/** Resolve a model-supplied path against the session cwd. */
function resolveToolPath(rawPath, cwd) {
  if (!isAbsolute(rawPath)) {
    return resolve(cwd, rawPath);
  }
  return resolve(rawPath);
}

/** Guard: path must stay inside the worktree and one of the allowed roots. */
function checkBoundary(rawPath, cwd, allowedRoots, toolName) {
  const absolutePath = resolveToolPath(rawPath, cwd);
  if (!isInsideRoot(absolutePath, cwd)) {
    throw new Error(`${BOUNDARY_ERROR_PREFIX} ${toolName} path escapes the worktree: ${rawPath}`);
  }
  const inside = allowedRoots.some((root) => isInsideRoot(absolutePath, root));
  if (!inside) {
    throw new Error(
      `${BOUNDARY_ERROR_PREFIX} ${toolName} path is outside the allowed paths: ${rawPath}. Allowed roots: ${allowedRoots.join(", ")}`,
    );
  }
  return absolutePath;
}

/** Artifact paths (.local/runs/pi-agent/<runId>/...) stay writable regardless of allowed roots. */
function isArtifactPath(absolutePath, cwd, runId) {
  if (!runId) return false;
  const artifactRoot = resolve(cwd, ".local", "runs", "pi-agent", runId);
  return isInsideRoot(absolutePath, artifactRoot);
}

function boundaryCheck(rawPath, cwd, allowedRoots, runId, toolName) {
  if (isArtifactPath(resolveToolPath(rawPath, cwd), cwd, runId)) {
    return resolveToolPath(rawPath, cwd);
  }
  return checkBoundary(rawPath, cwd, allowedRoots, toolName);
}

/**
 * Shell commands may only touch files inside allowed roots. We scan for
 * path-like tokens after common file-operation commands; anything resolving
 * outside the boundary is rejected before spawn. Read-only/globally safe
 * commands pass through.
 */
const SHELL_FILE_TARGET_PATTERN =
  /(?:^|[;&|]\s*|\|\s*|&&\s*|;\s*)(sudo\s+|env\s+\S+=\S+\s+)?(cat|tee|cp|mv|rm|touch|mkdir|rmdir|ln|chmod|chown|dd|truncate|head|tail|less|more|nano|vim|vi|sed -i|awk -i inplace)\b([^;&|]*)/g;
const SHELL_REDIRECT_PATTERN = /(?:>>?|<<?)\s*([^\s;&|<>`]+)/g;
const ABSOLUTE_PATH_TOKEN = /(?:\/[A-Za-z0-9._~-]+)+|(?:[A-Za-z]:\\[^\s;&|<>`]+)/g;

function extractCommandFilePaths(command) {
  const paths = [];
  for (const match of command.matchAll(SHELL_FILE_TARGET_PATTERN)) {
    const segment = match[3] ?? "";
    for (const pathMatch of segment.matchAll(ABSOLUTE_PATH_TOKEN)) {
      paths.push(pathMatch[0]);
    }
  }
  // Redirect targets are implicit file writes/truncations; check them
  // wherever they appear in the command line.
  for (const match of command.matchAll(SHELL_REDIRECT_PATTERN)) {
    paths.push(match[1]);
  }
  return paths;
}

export function checkShellCommandBoundary(command, cwd, allowedRoots, runId) {
  const targets = extractCommandFilePaths(command);
  for (const rawPath of targets) {
    try {
      boundaryCheck(rawPath, cwd, allowedRoots, runId, "bash");
    } catch (error) {
      throw error;
    }
  }
}

/**
 * Build the boundary-enforced base tools. write/edit/read get operations
 * guards; bash gets a spawnHook that inspects the command for file targets.
 */
export function createBoundaryEnforcedBaseTools(config) {
  const { cwd, allowedPaths, runId } = config;
  const allowedRoots = allowedPaths.map((path) => resolve(path));

  const writeTool = createWriteToolDefinition(cwd, {
    operations: {
      async writeFile(absolutePath, content) {
        boundaryCheck(absolutePath, cwd, allowedRoots, runId, "write");
        await fsWriteFile(absolutePath, content, "utf8");
      },
      async mkdir(dir) {
        if (!isArtifactPath(dir, cwd, runId)) {
          boundaryCheck(dir, cwd, allowedRoots, runId, "write");
        }
        await fsMkdir(dir, { recursive: true });
      },
    },
  });

  const editTool = createEditToolDefinition(cwd, {
    operations: {
      async readFile(absolutePath) {
        boundaryCheck(absolutePath, cwd, allowedRoots, runId, "edit");
        return fsReadFile(absolutePath);
      },
      async writeFile(absolutePath, content) {
        boundaryCheck(absolutePath, cwd, allowedRoots, runId, "edit");
        await fsWriteFile(absolutePath, content);
      },
      async access(absolutePath) {
        boundaryCheck(absolutePath, cwd, allowedRoots, runId, "edit");
        await fsAccess(absolutePath, fsConstants.W_OK);
      },
    },
  });

  const readTool = createReadToolDefinition(cwd, {
    operations: {
      async readFile(absolutePath) {
        boundaryCheck(absolutePath, cwd, allowedRoots, runId, "read");
        return fsReadFile(absolutePath);
      },
      async readRange(absolutePath, offset, limit) {
        boundaryCheck(absolutePath, cwd, allowedRoots, runId, "read");
        const content = await fsReadFile(absolutePath, "utf8");
        const lines = content.split("\n");
        const slice = lines.slice(offset - 1, offset - 1 + (limit ?? lines.length));
        return { content: slice.join("\n"), truncated: false };
      },
      async access(absolutePath) {
        boundaryCheck(absolutePath, cwd, allowedRoots, runId, "read");
        await fsAccess(absolutePath, fsConstants.R_OK);
      },
    },
  });

  const bashTool = createBashToolDefinition(cwd, {
    spawnHook: (context) => {
      checkShellCommandBoundary(context.command, cwd, allowedRoots, runId);
      return context;
    },
  });

  return {
    read: readTool,
    bash: bashTool,
    edit: editTool,
    write: writeTool,
  };
}
