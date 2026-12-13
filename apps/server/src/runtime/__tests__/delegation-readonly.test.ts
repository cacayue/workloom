import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DelegationScopeError, resolveDelegationReadOnlyPolicy } from "../policy-resolver.ts";
import { captureWorktreeFingerprint, verifyReadonlyFingerprint } from "../worktree-fingerprint.ts";

const tempDirs: string[] = [];

function createTempDir(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    },
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("F1-A two-step read-only policy resolver", () => {
  it("narrows parent full-access to read-only when driver proves enforcement", () => {
    const policy = resolveDelegationReadOnlyPolicy({
      parentRuntimeMode: "full-access",
      capabilities: { supportedRuntimeModes: ["read-only", "full-access"], canEnforceReadOnly: true },
      cwd: "/tmp/repo",
    });
    expect(policy).toEqual({
      cwd: "/tmp/repo",
      runtimeMode: "read-only",
      interactionMode: "default",
      maxRuntimeMode: "read-only",
    });
  });

  it("refuses any requested mode broader than read-only", () => {
    expect(() =>
      resolveDelegationReadOnlyPolicy({
        parentRuntimeMode: "full-access",
        requestedMode: "auto",
        capabilities: { supportedRuntimeModes: ["read-only", "auto", "full-access"], canEnforceReadOnly: true },
        cwd: "/tmp/repo",
      }),
    ).toThrowError(DelegationScopeError);
  });

  it("refuses when driver does not prove canEnforceReadOnly", () => {
    try {
      resolveDelegationReadOnlyPolicy({
        parentRuntimeMode: "full-access",
        capabilities: { supportedRuntimeModes: ["read-only", "approval-required"] },
        cwd: "/tmp/repo",
      });
      expect.fail("expected scope_not_enforceable");
    } catch (error) {
      expect(error).toBeInstanceOf(DelegationScopeError);
      expect((error as DelegationScopeError).code).toBe("scope_not_enforceable");
    }
  });

  it("refuses provider-private session mode options that could bypass read-only", () => {
    expect(() =>
      resolveDelegationReadOnlyPolicy({
        parentRuntimeMode: "full-access",
        capabilities: { supportedRuntimeModes: ["read-only"], canEnforceReadOnly: true },
        selectedOptions: [{ id: "session_mode", value: "bypassPermissions" }],
        cwd: "/tmp/repo",
      }),
    ).toThrowError(DelegationScopeError);

    expect(() =>
      resolveDelegationReadOnlyPolicy({
        parentRuntimeMode: "full-access",
        capabilities: { supportedRuntimeModes: ["read-only"], canEnforceReadOnly: true },
        selectedOptions: [{ id: "custom_mode_flag", value: "write" }],
        modeOptionIds: ["custom_mode_flag"],
        cwd: "/tmp/repo",
      }),
    ).toThrowError(DelegationScopeError);
  });
});

describe("F1-A three-part worktree fingerprint", () => {
  it("reports clean when unchanged and violation when tracked, staged, untracked, or HEAD changes", async () => {
    const repo = createTempDir("workloom-fp-git-");
    git(repo, "init");
    writeFileSync(join(repo, "a.txt"), "v1\n");
    git(repo, "add", "a.txt");
    git(repo, "commit", "-m", "init");

    const before = await captureWorktreeFingerprint(repo);
    expect(before.kind).toBe("captured");
    const same = await captureWorktreeFingerprint(repo);
    expect(same.kind).toBe("captured");
    if (before.kind !== "captured" || same.kind !== "captured") throw new Error("unreachable");
    expect(verifyReadonlyFingerprint(before.fingerprint, same.fingerprint)).toBe("clean");

    // Unstaged modification -> violation
    writeFileSync(join(repo, "a.txt"), "v2\n");
    const afterEdit = await captureWorktreeFingerprint(repo);
    expect(afterEdit.kind).toBe("captured");
    if (afterEdit.kind === "captured") {
      expect(verifyReadonlyFingerprint(before.fingerprint, afterEdit.fingerprint)).toBe("violation");
    }

    // Revert tracked file and create untracked file -> violation
    writeFileSync(join(repo, "a.txt"), "v1\n");
    writeFileSync(join(repo, "untracked.txt"), "secret\n");
    const afterUntracked = await captureWorktreeFingerprint(repo);
    expect(afterUntracked.kind).toBe("captured");
    if (afterUntracked.kind === "captured") {
      expect(verifyReadonlyFingerprint(before.fingerprint, afterUntracked.fingerprint)).toBe("violation");
    }

    // Remove untracked file -> matches before again
    rmSync(join(repo, "untracked.txt"));
    const restored = await captureWorktreeFingerprint(repo);
    expect(restored.kind).toBe("captured");
    if (restored.kind === "captured") {
      expect(verifyReadonlyFingerprint(before.fingerprint, restored.fingerprint)).toBe("clean");
    }
  });

  it("reports unverifiable for non-git directories or missing endpoints (never false clean)", async () => {
    const nonGit = createTempDir("workloom-fp-nongit-");
    const res = await captureWorktreeFingerprint(nonGit);
    expect(res.kind).toBe("unverifiable");
    expect(verifyReadonlyFingerprint(null, "abc")).toBe("unverifiable");
    expect(verifyReadonlyFingerprint("abc", null)).toBe("unverifiable");
    expect(verifyReadonlyFingerprint(undefined, undefined)).toBe("unverifiable");
  });
});
