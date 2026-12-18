import { createHash } from "node:crypto";
import { lstat, readFile, readlink, realpath } from "node:fs/promises";
import { join } from "node:path";
import type { DeliverableCandidateBaseline, ResponsibilityTransferAction } from "@workloom/contracts";
import type { ResponsibilityTransferPreflight } from "../shared/ports/responsibility.ts";
import { git } from "./workspace-git.ts";

export async function canonicalizeCheckoutPath(checkoutPath: string): Promise<string | null> {
  try {
    return await realpath(checkoutPath);
  } catch {
    return null;
  }
}

export async function inspectGitCandidate(checkoutPath: string): Promise<DeliverableCandidateBaseline | null> {
  const canonical = await canonicalizeCheckoutPath(checkoutPath);
  if (!canonical) return null;
  try {
    const inside = (await git(["-C", canonical, "rev-parse", "--is-inside-work-tree"])).trim();
    if (inside !== "true") return null;
    const headCommit = (await git(["-C", canonical, "rev-parse", "HEAD"])).trim();
    if (!headCommit) return null;
    const branch = await git(["-C", canonical, "symbolic-ref", "--short", "HEAD"])
      .then(out => out.trim() || undefined)
      .catch(() => undefined);
    const status = await git(["-C", canonical, "status", "--porcelain=v1", "-z", "--untracked-files=all"]);
    let dirtyFingerprint = "clean";
    if (status.length > 0) {
      const hash = createHash("sha256");
      hash.update("status\0");
      hash.update(status);
      const staged = await git(["-C", canonical, "diff", "--cached", "--no-ext-diff", "--binary"]);
      hash.update("\0staged\0");
      hash.update(staged);
      const unstaged = await git(["-C", canonical, "diff", "--no-ext-diff", "--binary"]);
      hash.update("\0unstaged\0");
      hash.update(unstaged);
      const untrackedRaw = await git(["-C", canonical, "ls-files", "--others", "--exclude-standard", "-z"]);
      const untrackedFiles = untrackedRaw.split("\0").filter(Boolean).sort();
      for (const rel of untrackedFiles) {
        const abs = join(canonical, rel);
        hash.update("\0untracked\0");
        hash.update(rel);
        hash.update("\0");
        const info = await lstat(abs);
        if (info.isSymbolicLink()) {
          hash.update("symlink:");
          hash.update(await readlink(abs));
        } else if (info.isFile()) {
          hash.update("file:");
          hash.update(await readFile(abs));
        } else {
          hash.update(`mode:${info.mode}`);
        }
      }
      dirtyFingerprint = hash.digest("hex");
    }
    return {
      checkoutPath: canonical,
      ...(branch && { branch }),
      headCommit,
      dirtyFingerprint,
    };
  } catch {
    return null;
  }
}

export async function verifyHandoffCandidate(input: {
  readonly action: ResponsibilityTransferAction;
  readonly expectedCheckoutPath: string | null;
  readonly isGitProject: boolean;
  readonly requested?: DeliverableCandidateBaseline;
}): Promise<Pick<
  ResponsibilityTransferPreflight,
  "candidateMissing" | "candidateMissingReason" | "candidateChanged" | "candidateChangedReason" | "verifiedCandidate"
>> {
  const { action, expectedCheckoutPath, isGitProject, requested } = input;
  const withSummary = (base: DeliverableCandidateBaseline): DeliverableCandidateBaseline => ({
    ...base,
    ...(requested?.summary !== undefined && { summary: requested.summary }),
  });

  if (expectedCheckoutPath !== null && isGitProject) {
    const verified = await inspectGitCandidate(expectedCheckoutPath);
    if (action === "transfer") {
      if (!verified) {
        return {
          candidateMissing: true,
          candidateMissingReason: "无法读取实际工作副本的 Git 候选现场，已阻止正式移交。",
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
      if (!verified) {
        return {
          candidateMissing: true,
          candidateMissingReason: "无法读取实际工作副本的 Git 候选现场，无法核验候选基线。",
        };
      }
      if (requested.checkoutPath) {
        const reqCanonical = await canonicalizeCheckoutPath(requested.checkoutPath);
        if (!reqCanonical || reqCanonical !== verified.checkoutPath) {
          return {
            candidateChanged: true,
            candidateChangedReason: "候选工作副本路径与已确认工作区不一致，请重新核对现场后再操作。",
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
      const verified = canonical ? await inspectGitCandidate(canonical) : null;
      if (!verified) {
        return {
          candidateChanged: true,
          candidateChangedReason: "实际项目工作区并非可读 Git 仓库，无法匹配提交的 Git 候选基线。",
        };
      }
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
    const verified = await inspectGitCandidate(requested.checkoutPath);
    if (!verified) {
      return {
        candidateChanged: true,
        candidateChangedReason: "指定的候选工作副本不可读，请核对后再操作。",
      };
    }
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
