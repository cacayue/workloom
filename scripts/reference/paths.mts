import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import type { ReferenceRoots } from './types.mts';

export const MAINTENANCE_DIRS = new Set(['catalog', '__pycache__', 'SourceDOC']);

export function resolveReferenceRoots(
  cwd: string,
  overrides?: { refRoot?: string | undefined; sourceRoot?: string | undefined },
): ReferenceRoots {
  const refRoot = overrides?.refRoot ? resolve(cwd, overrides.refRoot) : resolve(cwd, 'Reference');
  if (overrides?.sourceRoot) {
    const sourceRoot = resolve(cwd, overrides.sourceRoot);
    return { refRoot, sourceRoot, isWorktree: sourceRoot !== refRoot };
  }

  try {
    const commonDirRaw = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' },
    }).trim();
    const commonDir = resolve(cwd, commonDirRaw);
    const mainWorkspaceRoot = dirname(commonDir);
    const sourceRoot = resolve(mainWorkspaceRoot, 'Reference');
    return {
      refRoot,
      sourceRoot,
      isWorktree: sourceRoot !== refRoot,
    };
  } catch {
    return { refRoot, sourceRoot: refRoot, isWorktree: false };
  }
}

export function getProjectSourceDir(sourceRoot: string, groupDir: string, name: string): string {
  return groupDir === '.' ? resolve(sourceRoot, name) : resolve(sourceRoot, groupDir, name);
}

export function getCatalogFolder(groupDir: string): string {
  return groupDir === '.' ? 'standalone' : groupDir;
}

export function getCatalogDir(refRoot: string, groupDir: string, name: string): string {
  return resolve(refRoot, 'catalog', getCatalogFolder(groupDir), name);
}

export function getProjectRelativePath(groupDir: string, name: string): string {
  return groupDir === '.' ? name : `${groupDir}/${name}`;
}

export function encodeMarkdownPath(relPath: string): string {
  return relPath
    .split('/')
    .map(segment => encodeURIComponent(segment))
    .join('/');
}
