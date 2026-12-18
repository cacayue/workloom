import { spawn } from "node:child_process";
import { createHash, type Hash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readlink, realpath } from "node:fs/promises";
import { join } from "node:path";
import type { DeliverableCandidateBaseline, ResponsibilityTransferAction } from "@workloom/contracts";
import type { ResponsibilityTransferPreflight } from "../shared/ports/responsibility.ts";
import { baseGitEnv } from "./git-env.ts";
import { git } from "./workspace-git.ts";

const gitEnv = baseGitEnv(process.env);

const DEFAULT_GIT_CANDIDATE_LIMITS = {
  maxUntrackedFiles: 2_000,
  maxSingleFileBytes: 16 * 1024 * 1024,
  maxTotalUntrackedBytes: 64 * 1024 * 1024,
  maxDiffBytes: 32 * 1024 * 1024,
  maxStatusBytes: 4 * 1024 * 1024,
  commandTimeoutMs: 15_000,
} as const;

export interface GitCandidateInspectLimits {
  readonly maxUntrackedFiles?: number;
  readonly maxSingleFileBytes?: number;
  readonly maxTotalUntrackedBytes?: number;
  readonly maxDiffBytes?: number;
  readonly maxStatusBytes?: number;
  readonly commandTimeoutMs?: number;
}

export type GitCandidateInspectResult =
  | { readonly ok: true; readonly candidate: DeliverableCandidateBaseline }
  | {
    readonly ok: false;
    readonly reasonCode: "not_git_repo" | "path_unreadable" | "limit_exceeded" | "git_failed";
    readonly message: string;
  };

class CandidateInspectError extends Error {
  readonly reasonCode: "path_unreadable" | "limit_exceeded" | "git_failed";

  constructor(reasonCode: "path_unreadable" | "limit_exceeded" | "git_failed", message: string) {
    super(message);
    this.reasonCode = reasonCode;
  }
}

function formatMiB(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${bytes} B`;
}

function runBoundedGitStream(
  args: readonly string[],
  options: {
    readonly maxBytes: number;
    readonly timeoutMs: number;
    readonly limitLabel: string;
    readonly onChunk: (chunk: Buffer) => void;
  },
): Promise<{ readonly totalBytes: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      env: gitEnv,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let totalBytes = 0;
    let settled = false;
    const stderrChunks: Buffer[] = [];
    let stderrBytes = 0;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!child.killed) child.kill("SIGKILL");
      reject(err);
    };

    const timer = setTimeout(() => {
      fail(new CandidateInspectError("git_failed", `核验候选工作副本超时（${options.limitLabel}）。`));
    }, options.timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > options.maxBytes) {
        fail(
          new CandidateInspectError(
            "limit_exceeded",
            `候选工作副本${options.limitLabel}体积超过核验上限（${formatMiB(options.maxBytes)}），无法可靠生成候选指纹；请清理大文件、加入 .gitignore 或提交后再操作。`,
          ),
        );
        return;
      }
      options.onChunk(chunk);
    });

    child.stderr.on("data", (chunk: Buffer) => {
      if (stderrBytes >= 2048) return;
      const slice = chunk.subarray(0, 2048 - stderrBytes);
      stderrChunks.push(slice);
      stderrBytes += slice.length;
    });

    child.on("error", err => {
      fail(new CandidateInspectError("git_failed", `执行 Git 候选核验失败（${options.limitLabel}）：${err.message}`));
    });

    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve({ totalBytes });
        return;
      }
      const stderrText = Buffer.concat(stderrChunks).toString("utf8").trim();
      const detail = stderrText || (signal ? `signal ${signal}` : `exit ${code ?? "unknown"}`);
      reject(new CandidateInspectError("git_failed", `读取候选工作副本 Git 状态失败（${options.limitLabel}）：${detail}`));
    });
  });
}

async function runBoundedGitBuffer(
  args: readonly string[],
  maxBytes: number,
  timeoutMs: number,
  limitLabel: string,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  await runBoundedGitStream(args, {
    maxBytes,
    timeoutMs,
    limitLabel,
    onChunk: chunk => chunks.push(chunk),
  });
  return Buffer.concat(chunks);
}

function hashFileStreamBounded(
  absPath: string,
  relPath: string,
  hash: Hash,
  options: {
    readonly maxSingleFileBytes: number;
    readonly remainingTotalBytes: number;
  },
): Promise<number> {
  return new Promise((resolve, reject) => {
    const stream = createReadStream(absPath, { highWaterMark: 64 * 1024 });
    let fileBytes = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      stream.destroy();
      reject(err);
    };

    stream.on("data", (chunk: string | Buffer) => {
      if (settled) return;
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      fileBytes += buf.length;
      if (fileBytes > options.maxSingleFileBytes) {
        fail(
          new CandidateInspectError(
            "limit_exceeded",
            `未跟踪文件 ${relPath} 体积超过单文件核验上限（${formatMiB(options.maxSingleFileBytes)}），无法可靠生成候选指纹；请清理、加入 .gitignore 或提交后再操作。`,
          ),
        );
        return;
      }
      if (fileBytes > options.remainingTotalBytes) {
        fail(
          new CandidateInspectError(
            "limit_exceeded",
            `候选工作副本未跟踪文件总体积超过核验上限（触发于 ${relPath}），无法可靠生成候选指纹；请清理、加入 .gitignore 或提交后再操作。`,
          ),
        );
        return;
      }
      hash.update(buf);
    });

    stream.on("error", err => {
      fail(
        new CandidateInspectError(
          "path_unreadable",
          `无法读取未跟踪文件 ${relPath}（${err.message}），候选现场可能仍在变动，请重新核对后再操作。`,
        ),
      );
    });

    stream.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(fileBytes);
    });
  });
}

export async function canonicalizeCheckoutPath(checkoutPath: string): Promise<string | null> {
  try {
    return await realpath(checkoutPath);
  } catch {
    return null;
  }
}

export async function inspectGitCandidateDetailed(
  checkoutPath: string,
  limits: GitCandidateInspectLimits = {},
): Promise<GitCandidateInspectResult> {
  const canonical = await canonicalizeCheckoutPath(checkoutPath);
  if (!canonical) {
    return {
      ok: false,
      reasonCode: "path_unreadable",
      message: `候选工作目录不可访问：${checkoutPath}`,
    };
  }

  const maxUntrackedFiles = limits.maxUntrackedFiles ?? DEFAULT_GIT_CANDIDATE_LIMITS.maxUntrackedFiles;
  const maxSingleFileBytes = limits.maxSingleFileBytes ?? DEFAULT_GIT_CANDIDATE_LIMITS.maxSingleFileBytes;
  const maxTotalUntrackedBytes = limits.maxTotalUntrackedBytes ?? DEFAULT_GIT_CANDIDATE_LIMITS.maxTotalUntrackedBytes;
  const maxDiffBytes = limits.maxDiffBytes ?? DEFAULT_GIT_CANDIDATE_LIMITS.maxDiffBytes;
  const maxStatusBytes = limits.maxStatusBytes ?? DEFAULT_GIT_CANDIDATE_LIMITS.maxStatusBytes;
  const commandTimeoutMs = limits.commandTimeoutMs ?? DEFAULT_GIT_CANDIDATE_LIMITS.commandTimeoutMs;

  try {
    const inside = (await git(["-C", canonical, "rev-parse", "--is-inside-work-tree"])).trim();
    if (inside !== "true") {
      return {
        ok: false,
        reasonCode: "not_git_repo",
        message: "目标工作区不是可读的 Git 工作副本。",
      };
    }
    const headCommit = (await git(["-C", canonical, "rev-parse", "HEAD"])).trim();
    if (!headCommit) {
      return {
        ok: false,
        reasonCode: "git_failed",
        message: "无法读取候选工作副本的 HEAD 提交（仓库可能尚无初始提交）。",
      };
    }
    const branch = await git(["-C", canonical, "symbolic-ref", "--short", "HEAD"])
      .then(out => out.trim() || undefined)
      .catch(() => undefined);

    const statusBuf = await runBoundedGitBuffer(
      ["-C", canonical, "status", "--porcelain=v1", "-z", "--untracked-files=all"],
      maxStatusBytes,
      commandTimeoutMs,
      "变更清单",
    );

    let dirtyFingerprint = "clean";
    if (statusBuf.length > 0) {
      const hash = createHash("sha256");
      hash.update("status\0");
      hash.update(statusBuf);

      hash.update("\0staged\0");
      await runBoundedGitStream(["-C", canonical, "diff", "--cached", "--no-ext-diff", "--binary"], {
        maxBytes: maxDiffBytes,
        timeoutMs: commandTimeoutMs,
        limitLabel: "暂存区差异",
        onChunk: chunk => hash.update(chunk),
      });

      hash.update("\0unstaged\0");
      await runBoundedGitStream(["-C", canonical, "diff", "--no-ext-diff", "--binary"], {
        maxBytes: maxDiffBytes,
        timeoutMs: commandTimeoutMs,
        limitLabel: "工作区差异",
        onChunk: chunk => hash.update(chunk),
      });

      const untrackedBuf = await runBoundedGitBuffer(
        ["-C", canonical, "ls-files", "--others", "--exclude-standard", "-z"],
        maxStatusBytes,
        commandTimeoutMs,
        "未跟踪文件清单",
      );
      const untrackedFiles = untrackedBuf.toString("utf8").split("\0").filter(Boolean).sort();
      if (untrackedFiles.length > maxUntrackedFiles) {
        return {
          ok: false,
          reasonCode: "limit_exceeded",
          message: `候选工作副本包含 ${untrackedFiles.length} 个未跟踪文件，超过单次核验上限（${maxUntrackedFiles}）；请清理构建产物/临时目录或加入 .gitignore 后再操作。`,
        };
      }

      let totalUntrackedBytes = 0;
      for (const rel of untrackedFiles) {
        const abs = join(canonical, rel);
        hash.update("\0untracked\0");
        hash.update(rel);
        hash.update("\0");
        let info;
        try {
          info = await lstat(abs);
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          return {
            ok: false,
            reasonCode: "path_unreadable",
            message: `无法读取未跟踪文件 ${rel}（${msg}），候选现场可能仍在变动，请重新核对后再操作。`,
          };
        }
        if (info.isSymbolicLink()) {
          hash.update("symlink:");
          hash.update(await readlink(abs));
        } else if (info.isFile()) {
          if (info.size > maxSingleFileBytes) {
            return {
              ok: false,
              reasonCode: "limit_exceeded",
              message: `未跟踪文件 ${rel} 体积（${formatMiB(info.size)}）超过单文件核验上限（${formatMiB(maxSingleFileBytes)}），无法可靠生成候选指纹；请清理、加入 .gitignore 或提交后再操作。`,
            };
          }
          if (totalUntrackedBytes + info.size > maxTotalUntrackedBytes) {
            return {
              ok: false,
              reasonCode: "limit_exceeded",
              message: `候选工作副本未跟踪文件总体积超过核验上限（${formatMiB(maxTotalUntrackedBytes)}，触发于 ${rel}），无法可靠生成候选指纹；请清理、加入 .gitignore 或提交后再操作。`,
            };
          }
          hash.update("file:");
          // Always stream full file contents into SHA-256 (never trust mtime/size alone)
          // so same-length edits with identical mtime are still detected by E13.
          const streamedBytes = await hashFileStreamBounded(abs, rel, hash, {
            maxSingleFileBytes,
            remainingTotalBytes: maxTotalUntrackedBytes - totalUntrackedBytes,
          });
          totalUntrackedBytes += streamedBytes;
        } else {
          hash.update(`mode:${info.mode}`);
        }
      }
      dirtyFingerprint = hash.digest("hex");
    }

    return {
      ok: true,
      candidate: {
        checkoutPath: canonical,
        ...(branch && { branch }),
        headCommit,
        dirtyFingerprint,
      },
    };
  } catch (error) {
    if (error instanceof CandidateInspectError) {
      return {
        ok: false,
        reasonCode: error.reasonCode,
        message: error.message,
      };
    }
    const msg = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reasonCode: "git_failed",
      message: `无法读取实际工作副本的 Git 候选现场：${msg}`,
    };
  }
}

export async function verifyHandoffCandidate(input: {
  readonly action: ResponsibilityTransferAction;
  readonly expectedCheckoutPath: string | null;
  readonly isGitProject: boolean;
  readonly requested?: DeliverableCandidateBaseline;
  readonly limits?: GitCandidateInspectLimits;
}): Promise<Pick<
  ResponsibilityTransferPreflight,
  "candidateMissing" | "candidateMissingReason" | "candidateChanged" | "candidateChangedReason" | "verifiedCandidate"
>> {
  const { action, expectedCheckoutPath, isGitProject, requested, limits } = input;
  const withSummary = (base: DeliverableCandidateBaseline): DeliverableCandidateBaseline => ({
    ...base,
    ...(requested?.summary !== undefined && { summary: requested.summary }),
  });

  if (expectedCheckoutPath !== null && isGitProject) {
    const inspected = await inspectGitCandidateDetailed(expectedCheckoutPath, limits);
    const verified = inspected.ok ? inspected.candidate : null;
    if (action === "transfer") {
      if (!inspected.ok) {
        return {
          candidateMissing: true,
          candidateMissingReason: inspected.message,
        };
      }
      if (!requested || !requested.headCommit || requested.dirtyFingerprint === undefined) {
        return {
          candidateMissing: true,
          candidateMissingReason: "正式移交必须提交已核验的候选基线（含 headCommit 与 dirtyFingerprint）。",
        };
      }
    }
    if (requested) {
      if (!inspected.ok || !verified) {
        return {
          candidateMissing: true,
          candidateMissingReason: inspected.ok ? "无法读取实际工作副本的 Git 候选现场，无法核验候选基线。" : inspected.message,
        };
      }
      if (requested.checkoutPath) {
        const reqCanonical = await canonicalizeCheckoutPath(requested.checkoutPath);
        if (!reqCanonical || reqCanonical !== verified.checkoutPath) {
          return {
            candidateChanged: true,
            candidateChangedReason: `候选工作副本路径与已确认原责任工作区不一致（提交 ${requested.checkoutPath}，实际 ${verified.checkoutPath}），请重新核对现场后再操作。`,
          };
        }
      }
      if (requested.branch && verified.branch && requested.branch !== verified.branch) {
        return {
          candidateChanged: true,
          candidateChangedReason: `候选分支已漂移（期望 ${requested.branch}，实际 ${verified.branch}），请重新核对现场后再操作。`,
        };
      }
      if (requested.headCommit && requested.headCommit !== verified.headCommit) {
        return {
          candidateChanged: true,
          candidateChangedReason: `候选 HEAD 已漂移（期望 ${requested.headCommit}，实际 ${verified.headCommit}），请重新核对最新候选后再操作。`,
        };
      }
      if (requested.dirtyFingerprint !== undefined && requested.dirtyFingerprint !== verified.dirtyFingerprint) {
        return {
          candidateChanged: true,
          candidateChangedReason: "候选工作副本未提交变更已变化，请重新核对最新现场后再操作。",
        };
      }
      return { verifiedCandidate: withSummary(verified) };
    }
    return verified ? { verifiedCandidate: verified } : {};
  }

  if (expectedCheckoutPath !== null) {
    const canonical = await canonicalizeCheckoutPath(expectedCheckoutPath);
    if (action === "transfer" && !canonical) {
      return {
        candidateMissing: true,
        candidateMissingReason: "无法访问项目工作目录，已阻止正式移交。",
      };
    }
    if (requested?.checkoutPath) {
      const reqCanonical = await canonicalizeCheckoutPath(requested.checkoutPath);
      if (!reqCanonical || (canonical && reqCanonical !== canonical)) {
        return {
          candidateChanged: true,
          candidateChangedReason: "候选目录路径与已确认项目工作区不一致。",
        };
      }
    }
    if (requested?.headCommit || requested?.dirtyFingerprint !== undefined) {
      const inspected = canonical ? await inspectGitCandidateDetailed(canonical, limits) : null;
      if (!inspected?.ok) {
        return {
          candidateChanged: true,
          candidateChangedReason: inspected?.message ?? "实际项目工作区并非可读 Git 仓库，无法匹配提交的 Git 候选基线。",
        };
      }
      const verified = inspected.candidate;
      if (requested.headCommit && requested.headCommit !== verified.headCommit) {
        return {
          candidateChanged: true,
          candidateChangedReason: `候选 HEAD 已漂移（期望 ${requested.headCommit}，实际 ${verified.headCommit}）。`,
        };
      }
      if (requested.dirtyFingerprint !== undefined && requested.dirtyFingerprint !== verified.dirtyFingerprint) {
        return {
          candidateChanged: true,
          candidateChangedReason: "候选工作副本未提交变更已变化，请重新核对最新现场后再操作。",
        };
      }
      return { verifiedCandidate: withSummary(verified) };
    }
    return canonical ? { verifiedCandidate: withSummary({ checkoutPath: canonical }) } : {};
  }

  if (requested?.checkoutPath && (requested.headCommit || requested.dirtyFingerprint !== undefined)) {
    const inspected = await inspectGitCandidateDetailed(requested.checkoutPath, limits);
    if (!inspected.ok) {
      return {
        candidateChanged: true,
        candidateChangedReason: inspected.message,
      };
    }
    const verified = inspected.candidate;
    if (requested.headCommit && requested.headCommit !== verified.headCommit) {
      return {
        candidateChanged: true,
        candidateChangedReason: `候选 HEAD 已漂移（期望 ${requested.headCommit}，实际 ${verified.headCommit}）。`,
      };
    }
    if (requested.dirtyFingerprint !== undefined && requested.dirtyFingerprint !== verified.dirtyFingerprint) {
      return {
        candidateChanged: true,
        candidateChangedReason: "候选工作副本未提交变更已变化，请重新核对最新现场后再操作。",
      };
    }
    return { verifiedCandidate: withSummary(verified) };
  }

  return {};
}
