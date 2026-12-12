import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { ConflictReason, LocalRepoInspection } from './types.mts';

function runGit(args: string[], cwd: string): { ok: boolean; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    }).trim();
    return { ok: true, stdout, stderr: '' };
  } catch (error) {
    const err = error as { stdout?: string | Buffer; stderr?: string | Buffer; message?: string };
    const stdout = typeof err.stdout === 'string' ? err.stdout.trim() : (err.stdout?.toString('utf8').trim() ?? '');
    const stderr = typeof err.stderr === 'string' ? err.stderr.trim() : (err.stderr?.toString('utf8').trim() ?? err.message ?? '');
    return { ok: false, stdout, stderr };
  }
}

export function normalizeGitHubRepo(url: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  const httpsMatch = /^https?:\/\/github\.com\/([a-z\d-]+\/[a-z\d_.-]+)$/i.exec(trimmed);
  if (httpsMatch) return httpsMatch[1]!;
  const sshMatch = /^git@github\.com:([a-z\d-]+\/[a-z\d_.-]+)$/i.exec(trimmed);
  if (sshMatch) return sshMatch[1]!;
  const sshUrlMatch = /^ssh:\/\/git@github\.com\/([a-z\d-]+\/[a-z\d_.-]+)$/i.exec(trimmed);
  if (sshUrlMatch) return sshUrlMatch[1]!;
  return null;
}

export function toCloneUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!/\.git$/i.test(trimmed) && /^https?:\/\/github\.com\/[^/]+\/[^/]+$/i.test(trimmed)) {
    return `${trimmed}.git`;
  }
  return trimmed;
}

export function inspectLocalRepo(repoDir: string, expectedRepo?: string): LocalRepoInspection {
  const st = statSync(repoDir, { throwIfNoEntry: false });
  if (!st?.isDirectory()) {
    return {
      exists: false,
      isGitRepo: false,
      remoteUrl: null,
      normalizedRepo: null,
      headSha: null,
      branch: null,
      dirty: false,
      hasAgentsMd: false,
      conflict: null,
      conflictDetail: null,
    };
  }

  const hasAgentsMd = statSync(resolve(repoDir, 'AGENTS.md'), { throwIfNoEntry: false })?.isFile() ?? false;
  const gitMarker = existsSync(resolve(repoDir, '.git'));
  if (!gitMarker) {
    return {
      exists: true,
      isGitRepo: false,
      remoteUrl: null,
      normalizedRepo: null,
      headSha: null,
      branch: null,
      dirty: false,
      hasAgentsMd,
      conflict: 'not-a-git-repo',
      conflictDetail: '目录存在但不是 Git 仓库',
    };
  }

  const remoteRes = runGit(['remote', 'get-url', 'origin'], repoDir);
  const remoteUrl = remoteRes.ok ? remoteRes.stdout : null;
  const normalizedRepo = normalizeGitHubRepo(remoteUrl);

  const headRes = runGit(['rev-parse', 'HEAD'], repoDir);
  const headSha = headRes.ok && /^[0-9a-f]{40}$/.test(headRes.stdout) ? headRes.stdout : null;

  const branchRes = runGit(['symbolic-ref', '--quiet', '--short', 'HEAD'], repoDir);
  const branch = branchRes.ok && branchRes.stdout ? branchRes.stdout : null;

  const statusRes = runGit(['status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none'], repoDir);
  const dirty = statusRes.ok ? statusRes.stdout.length > 0 : null;

  let conflict: ConflictReason | null = null;
  let conflictDetail: string | null = null;

  if (expectedRepo && normalizedRepo?.toLowerCase() !== expectedRepo.toLowerCase()) {
    conflict = 'remote-mismatch';
    conflictDetail = normalizedRepo
      ? `origin 指向 ${normalizedRepo}，与清单 ${expectedRepo} 不一致`
      : `无法确认 origin 是清单登记的 GitHub 仓库 ${expectedRepo}`;
  } else if (dirty === null) {
    conflict = 'status-unavailable';
    conflictDetail = `无法读取工作区状态，已跳过更新: ${statusRes.stderr}`;
  } else if (dirty) {
    conflict = 'dirty-worktree';
    conflictDetail = '本地仓库存在未提交改动，已跳过更新';
  } else if (!branch) {
    conflict = 'detached-head';
    conflictDetail = '当前处于 detached HEAD，已跳过快进';
  }

  return {
    exists: true,
    isGitRepo: true,
    remoteUrl,
    normalizedRepo,
    headSha,
    branch,
    dirty,
    hasAgentsMd,
    conflict,
    conflictDetail,
  };
}

export function cloneRepo(url: string, destDir: string): { ok: boolean; headSha: string | null; error?: string } {
  mkdirSync(dirname(destDir), { recursive: true });
  const res = runGit(['clone', '--', toCloneUrl(url), destDir], dirname(destDir));
  if (!res.ok) {
    return { ok: false, headSha: null, error: res.stderr || 'git clone 失败' };
  }
  const headRes = runGit(['rev-parse', 'HEAD'], destDir);
  return {
    ok: true,
    headSha: headRes.ok && /^[0-9a-f]{40}$/.test(headRes.stdout) ? headRes.stdout : null,
  };
}

export interface FastForwardResult {
  outcome: 'up-to-date' | 'updated' | 'conflict' | 'error';
  conflictReason?: ConflictReason;
  previousSha: string | null;
  currentSha: string | null;
  detail: string;
}

export function fetchAndFastForward(repoDir: string, branch: string): FastForwardResult {
  const beforeRes = runGit(['rev-parse', 'HEAD'], repoDir);
  const previousSha = beforeRes.ok ? beforeRes.stdout : null;

  const upstreamCheck = runGit(['rev-parse', '--symbolic-full-name', '@{u}'], repoDir);
  const upstream = upstreamCheck.ok ? upstreamCheck.stdout : `refs/remotes/origin/${branch}`;
  if (!upstream.startsWith('refs/remotes/origin/')) {
    return {
      outcome: 'conflict',
      conflictReason: 'no-upstream',
      previousSha,
      currentSha: previousSha,
      detail: `分支 ${branch} 未跟踪已校验的 origin，已跳过`,
    };
  }

  const fetchRes = runGit(['fetch', '--prune', 'origin'], repoDir);
  if (!fetchRes.ok) {
    return {
      outcome: 'error',
      previousSha,
      currentSha: previousSha,
      detail: `git fetch 失败: ${fetchRes.stderr}`,
    };
  }

  if (!runGit(['rev-parse', '--verify', upstream], repoDir).ok) {
    return {
      outcome: 'conflict',
      conflictReason: 'no-upstream',
      previousSha,
      currentSha: previousSha,
      detail: `分支 ${branch} 在 origin 上没有对应分支，已跳过`,
    };
  }

  const countRes = runGit(['rev-list', '--left-right', '--count', `HEAD...${upstream}`], repoDir);
  if (!countRes.ok) {
    return {
      outcome: 'error',
      previousSha,
      currentSha: previousSha,
      detail: `无法比较上游提交: ${countRes.stderr}`,
    };
  }

  const parts = countRes.stdout.split(/\s+/);
  const ahead = Number(parts[0] ?? 0);
  const behind = Number(parts[1] ?? 0);

  if (ahead > 0) {
    return {
      outcome: 'conflict',
      conflictReason: 'non-fast-forward',
      previousSha,
      currentSha: previousSha,
      detail: `本地分支领先上游 ${ahead} 个提交（落后 ${behind}），拒绝非快进合并`,
    };
  }

  if (behind === 0) {
    return {
      outcome: 'up-to-date',
      previousSha,
      currentSha: previousSha,
      detail: '已是最新提交',
    };
  }

  const mergeRes = runGit(['merge', '--ff-only', upstream], repoDir);
  if (!mergeRes.ok) {
    return {
      outcome: 'conflict',
      conflictReason: 'non-fast-forward',
      previousSha,
      currentSha: previousSha,
      detail: `无法快进合并: ${mergeRes.stderr}`,
    };
  }

  const afterRes = runGit(['rev-parse', 'HEAD'], repoDir);
  const currentSha = afterRes.ok ? afterRes.stdout : previousSha;
  return {
    outcome: 'updated',
    previousSha,
    currentSha,
    detail: `快进 ${behind} 个提交 (${previousSha?.slice(0, 8) ?? '?'} -> ${currentSha?.slice(0, 8) ?? '?'})`,
  };
}
