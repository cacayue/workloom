import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { runProcess } from '../lib/process.mts';
import type { ConflictReason, LocalRepoInspection } from './types.mts';

export interface ReferenceGitTimeouts {
  readonly localMs: number;
  readonly fetchMs: number;
  readonly cloneMs: number;
}

const REFERENCE_GIT_TIMEOUTS: ReferenceGitTimeouts = {
  localMs: 15_000,
  fetchMs: 60_000,
  cloneMs: 180_000,
};

const nonInteractiveGitEnv = () => ({
  ...process.env,
  GIT_OPTIONAL_LOCKS: '0',
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
});

async function runGit(
  args: string[],
  cwd: string,
  options: { readonly timeoutMs: number; readonly signal?: AbortSignal | undefined },
): Promise<{ ok: boolean; cancelled: boolean; timedOut: boolean; stdout: string; stderr: string; exitCode: number }> {
  const res = await runProcess('git', args, {
    cwd,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
    env: nonInteractiveGitEnv(),
    timeoutMs: options.timeoutMs,
    ...(options.signal ? { signal: options.signal } : {}),
  });
  return {
    ok: res.outcome === 'succeeded',
    cancelled: res.outcome === 'cancelled',
    timedOut: res.outcome === 'timed_out',
    stdout: res.stdout.trim(),
    stderr: res.stderr.trim() || res.error?.message || '',
    exitCode: res.exitCode,
  };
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

function throwIfCancelled(res: { cancelled: boolean; stderr: string; exitCode: number }) {
  if (res.cancelled) {
    throw Object.assign(new Error(res.stderr || '操作已取消'), { exitCode: res.exitCode });
  }
}

export async function inspectLocalRepo(
  repoDir: string,
  expectedRepo?: string,
  options: { readonly signal?: AbortSignal | undefined; readonly timeouts?: ReferenceGitTimeouts } = {},
): Promise<LocalRepoInspection> {
  const timeouts = options.timeouts ?? REFERENCE_GIT_TIMEOUTS;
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

  const gitOpts = { timeoutMs: timeouts.localMs, signal: options.signal };
  const remoteRes = await runGit(['remote', 'get-url', 'origin'], repoDir, gitOpts);
  throwIfCancelled(remoteRes);
  const remoteUrl = remoteRes.ok ? remoteRes.stdout : null;
  const normalizedRepo = normalizeGitHubRepo(remoteUrl);

  const headRes = await runGit(['rev-parse', 'HEAD'], repoDir, gitOpts);
  throwIfCancelled(headRes);
  const headSha = headRes.ok && /^[0-9a-f]{40}$/.test(headRes.stdout) ? headRes.stdout : null;

  const branchRes = await runGit(['symbolic-ref', '--quiet', '--short', 'HEAD'], repoDir, gitOpts);
  throwIfCancelled(branchRes);
  const branch = branchRes.ok && branchRes.stdout ? branchRes.stdout : null;

  const statusRes = await runGit(['status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none'], repoDir, gitOpts);
  throwIfCancelled(statusRes);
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

export async function cloneRepo(
  url: string,
  destDir: string,
  options: { readonly signal?: AbortSignal | undefined; readonly timeouts?: ReferenceGitTimeouts } = {},
): Promise<{ ok: boolean; headSha: string | null; error?: string }> {
  const timeouts = options.timeouts ?? REFERENCE_GIT_TIMEOUTS;
  const parent = dirname(destDir);
  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(resolve(parent, '.clone-'));
  try {
    const res = await runGit(['clone', '--', toCloneUrl(url), staging], parent, {
      timeoutMs: timeouts.cloneMs,
      signal: options.signal,
    });
    throwIfCancelled(res);
    if (!res.ok) return { ok: false, headSha: null, error: res.stderr || 'git clone 失败' };
    try {
      renameSync(staging, destDir);
    } catch (error) {
      return { ok: false, headSha: null, error: String(error) };
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  const headRes = await runGit(['rev-parse', 'HEAD'], destDir, {
    timeoutMs: timeouts.localMs,
    signal: options.signal,
  });
  throwIfCancelled(headRes);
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

export async function fetchAndFastForward(
  repoDir: string,
  branch: string,
  options: { readonly signal?: AbortSignal | undefined; readonly timeouts?: ReferenceGitTimeouts } = {},
): Promise<FastForwardResult> {
  const timeouts = options.timeouts ?? REFERENCE_GIT_TIMEOUTS;
  const localOpts = { timeoutMs: timeouts.localMs, signal: options.signal };

  const beforeRes = await runGit(['rev-parse', 'HEAD'], repoDir, localOpts);
  throwIfCancelled(beforeRes);
  const previousSha = beforeRes.ok ? beforeRes.stdout : null;

  const upstreamCheck = await runGit(['rev-parse', '--symbolic-full-name', '@{u}'], repoDir, localOpts);
  throwIfCancelled(upstreamCheck);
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

  const fetchRes = await runGit(['fetch', '--prune', 'origin'], repoDir, {
    timeoutMs: timeouts.fetchMs,
    signal: options.signal,
  });
  throwIfCancelled(fetchRes);
  if (!fetchRes.ok) {
    return {
      outcome: 'error',
      previousSha,
      currentSha: previousSha,
      detail: `git fetch 失败: ${fetchRes.stderr}`,
    };
  }

  const verifyRes = await runGit(['rev-parse', '--verify', upstream], repoDir, localOpts);
  throwIfCancelled(verifyRes);
  if (!verifyRes.ok) {
    return {
      outcome: 'conflict',
      conflictReason: 'no-upstream',
      previousSha,
      currentSha: previousSha,
      detail: `分支 ${branch} 在 origin 上没有对应分支，已跳过`,
    };
  }

  const countRes = await runGit(['rev-list', '--left-right', '--count', `HEAD...${upstream}`], repoDir, localOpts);
  throwIfCancelled(countRes);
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

  const mergeRes = await runGit(['merge', '--ff-only', upstream], repoDir, localOpts);
  throwIfCancelled(mergeRes);
  if (!mergeRes.ok) {
    return {
      outcome: 'conflict',
      conflictReason: 'non-fast-forward',
      previousSha,
      currentSha: previousSha,
      detail: `无法快进合并: ${mergeRes.stderr}`,
    };
  }

  const afterRes = await runGit(['rev-parse', 'HEAD'], repoDir, localOpts);
  throwIfCancelled(afterRes);
  const currentSha = afterRes.ok ? afterRes.stdout : previousSha;
  return {
    outcome: 'updated',
    previousSha,
    currentSha,
    detail: `快进 ${behind} 个提交 (${previousSha?.slice(0, 8) ?? '?'} -> ${currentSha?.slice(0, 8) ?? '?'})`,
  };
}
