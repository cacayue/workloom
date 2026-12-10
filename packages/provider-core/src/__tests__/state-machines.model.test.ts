import { describe, expect, it } from "vitest";

interface ExploreResult<S> {
  readonly states: readonly S[];
  readonly transitions: number;
  readonly adj: readonly (readonly number[])[];
}

function bfsExplore<S>(
  init: S,
  encode: (s: S) => string,
  step: (s: S) => readonly S[],
  checkState: (s: S, violations: string[]) => void,
  checkTransition?: (from: S, to: S, violations: string[]) => void,
): ExploreResult<S> & { readonly violations: readonly string[] } {
  const indexByKey = new Map<string, number>();
  const states: S[] = [];
  const adj: number[][] = [];
  const queue: number[] = [];
  const violations: string[] = [];

  const pushState = (s: S): number => {
    const key = encode(s);
    const existing = indexByKey.get(key);
    if (existing !== undefined) return existing;
    checkState(s, violations);
    const idx = states.length;
    indexByKey.set(key, idx);
    states.push(s);
    adj.push([]);
    queue.push(idx);
    return idx;
  };

  pushState(init);
  let transitions = 0;
  let head = 0;

  while (head < queue.length) {
    const u = queue[head++]!;
    const from = states[u]!;
    for (const next of step(from)) {
      checkTransition?.(from, next, violations);
      const v = pushState(next);
      adj[u]!.push(v);
      transitions++;
    }
  }

  return { states, transitions, adj, violations };
}

/**
 * Verifies CTL/TLA+ liveness `AG(P -> AF Q)` on a finite transition graph:
 * Every reachable state satisfying `P` has a fair finite path to `Q`.
 */
function findLivenessCounterexamples<S>(
  result: ExploreResult<S>,
  predicateP: (s: S) => boolean,
  predicateQ: (s: S) => boolean,
): readonly number[] {
  const n = result.states.length;
  const canReachQ = new Uint8Array(n);
  const rev: number[][] = Array.from({ length: n }, () => []);
  for (let u = 0; u < n; u++) {
    for (const v of result.adj[u]!) {
      rev[v]!.push(u);
    }
  }
  const q: number[] = [];
  for (let i = 0; i < n; i++) {
    if (predicateQ(result.states[i]!)) {
      canReachQ[i] = 1;
      q.push(i);
    }
  }
  let head = 0;
  while (head < q.length) {
    const v = q[head++]!;
    for (const u of rev[v]!) {
      if (!canReachQ[u]) {
        canReachQ[u] = 1;
        q.push(u);
      }
    }
  }
  const failed: number[] = [];
  for (let i = 0; i < n; i++) {
    if (predicateP(result.states[i]!) && canReachQ[i] !== 1) {
      failed.push(i);
    }
  }
  return failed;
}

describe("Tier 2: Bounded BFS exhaustive model checking (mirrors packages/provider-core/specs/*.tla)", () => {
  it("ClientTermination x PendingRequests: verifies safety & liveness across all reachable states", () => {
    type Cause = "none" | "eof" | "epipe" | "scope_close";
    type Settled = "none" | "ok" | "timeout" | "err_eof" | "err_epipe" | "err_scope_close";

    const MAX_REQS = 3;
    const CAUSES = ["eof", "epipe", "scope_close"] as const;

    interface State {
      readonly terminatedCause: Cause;
      readonly pendingMask: number;
      readonly settled: readonly [Settled, Settled, Settled];
      readonly nextId: number;
      readonly queuesEnded: boolean;
    }

    const errFor = (c: Exclude<Cause, "none">): Settled =>
      c === "eof" ? "err_eof" : c === "epipe" ? "err_epipe" : "err_scope_close";

    const init: State = {
      terminatedCause: "none",
      pendingMask: 0,
      settled: ["none", "none", "none"],
      nextId: 0,
      queuesEnded: false,
    };

    const result = bfsExplore(
      init,
      (s) => `${s.terminatedCause}|${s.pendingMask}|${s.settled.join(",")}|${s.nextId}|${s.queuesEnded}`,
      (s) => {
        const next: State[] = [];
        if (s.terminatedCause === "none" && s.nextId < MAX_REQS) {
          next.push({
            ...s,
            pendingMask: s.pendingMask | (1 << s.nextId),
            nextId: s.nextId + 1,
          });
        }
        if (s.terminatedCause === "none") {
          for (let r = 0; r < MAX_REQS; r++) {
            if ((s.pendingMask & (1 << r)) !== 0) {
              const okSettled = [...s.settled] as [Settled, Settled, Settled];
              okSettled[r] = "ok";
              next.push({ ...s, pendingMask: s.pendingMask & ~(1 << r), settled: okSettled });

              const toSettled = [...s.settled] as [Settled, Settled, Settled];
              toSettled[r] = "timeout";
              next.push({ ...s, pendingMask: s.pendingMask & ~(1 << r), settled: toSettled });
            }
          }
        }
        for (const cause of CAUSES) {
          if (s.terminatedCause === "none") {
            const err = errFor(cause);
            const drained: [Settled, Settled, Settled] = [
              (s.pendingMask & 1) !== 0 ? err : s.settled[0],
              (s.pendingMask & 2) !== 0 ? err : s.settled[1],
              (s.pendingMask & 4) !== 0 ? err : s.settled[2],
            ];
            next.push({
              terminatedCause: cause,
              pendingMask: 0,
              settled: drained,
              nextId: s.nextId,
              queuesEnded: true,
            });
          } else {
            next.push(s);
          }
        }
        return next;
      },
      (s, violations) => {
        if (s.terminatedCause !== "none" && (s.pendingMask !== 0 || !s.queuesEnded)) {
          violations.push(`Terminated state not drained: ${JSON.stringify(s)}`);
        }
        for (let r = 0; r < MAX_REQS; r++) {
          if (s.settled[r] !== "none" && (s.pendingMask & (1 << r)) !== 0) {
            violations.push(`Request ${r} both settled and pending`);
          }
        }
      },
      (from, to, violations) => {
        if (from.terminatedCause !== "none" && to.terminatedCause !== from.terminatedCause) {
          violations.push(`First cause mutated: ${from.terminatedCause} -> ${to.terminatedCause}`);
        }
        for (let r = 0; r < MAX_REQS; r++) {
          if (from.settled[r] !== "none" && to.settled[r] !== from.settled[r]) {
            violations.push(`Settlement ${r} mutated: ${from.settled[r]} -> ${to.settled[r]}`);
          }
        }
      },
    );

    const livenessFailures = findLivenessCounterexamples(
      result,
      () => true,
      (s) => s.pendingMask === 0,
    );

    expect(result.violations).toStrictEqual([]);
    expect(livenessFailures).toStrictEqual([]);
    console.info(
      `[BFS ModelCheck] ClientTermination: ${result.states.length} reachable states, ${result.transitions} transitions, 0 counterexamples`,
    );
    expect(result.states.length).toBeGreaterThan(50);
  });

  it("ManagedSnapshot: verifies refresh linearizability, auth label safety & stream termination across all reachable states", () => {
    type CallerState = "idle" | "waiting" | "running" | "done";
    type AuthStatus = "unknown" | "unauthenticated" | "authenticated";
    type AuthLabel = "none" | "Pro";
    const MAX_GEN = 3;

    interface State {
      readonly generation: number;
      readonly lockHeld: boolean;
      readonly inFlightGen: number;
      readonly activeCaller: -1 | 0 | 1;
      readonly snapshotVersion: number;
      readonly callerState: readonly [CallerState, CallerState];
      readonly callerTarget: readonly [number, number];
      readonly callerSeenVer: readonly [number, number];
      readonly authStatus: AuthStatus;
      readonly authLabel: AuthLabel;
      readonly closed: boolean;
      readonly streamEnded: boolean;
    }

    const init: State = {
      generation: 0,
      lockHeld: false,
      inFlightGen: 0,
      activeCaller: -1,
      snapshotVersion: 0,
      callerState: ["idle", "idle"],
      callerTarget: [0, 0],
      callerSeenVer: [0, 0],
      authStatus: "unknown",
      authLabel: "none",
      closed: false,
      streamEnded: false,
    };

    const result = bfsExplore(
      init,
      (s) =>
        `${s.generation}|${s.lockHeld}|${s.inFlightGen}|${s.activeCaller}|${s.snapshotVersion}|${s.callerState.join(",")}|${s.callerTarget.join(",")}|${s.callerSeenVer.join(",")}|${s.authStatus}|${s.authLabel}|${s.closed}|${s.streamEnded}`,
      (s) => {
        const next: State[] = [];
        for (const c of [0, 1] as const) {
          if (!s.closed && (s.callerState[c] === "idle" || s.callerState[c] === "done") && s.generation < MAX_GEN) {
            const callerState = [...s.callerState] as [CallerState, CallerState];
            const callerTarget = [...s.callerTarget] as [number, number];
            callerState[c] = "waiting";
            callerTarget[c] = s.generation + 1;
            next.push({ ...s, callerState, callerTarget });
          }
          if (!s.lockHeld && s.callerState[c] === "waiting") {
            if (s.generation >= s.callerTarget[c]) {
              const callerState = [...s.callerState] as [CallerState, CallerState];
              const callerSeenVer = [...s.callerSeenVer] as [number, number];
              callerState[c] = "done";
              callerSeenVer[c] = s.snapshotVersion;
              next.push({ ...s, callerState, callerSeenVer });
            } else if (s.generation < MAX_GEN) {
              const callerState = [...s.callerState] as [CallerState, CallerState];
              callerState[c] = "running";
              next.push({
                ...s,
                lockHeld: true,
                generation: s.generation + 1,
                inFlightGen: s.generation + 1,
                activeCaller: c,
                callerState,
              });
            }
          }
        }
        if (s.lockHeld && s.activeCaller !== -1) {
          const callerState = [...s.callerState] as [CallerState, CallerState];
          const callerSeenVer = [...s.callerSeenVer] as [number, number];
          callerState[s.activeCaller] = "done";
          callerSeenVer[s.activeCaller] = s.inFlightGen;
          next.push({
            ...s,
            lockHeld: false,
            snapshotVersion: s.inFlightGen,
            activeCaller: -1,
            callerState,
            callerSeenVer,
          });
        }
        if (!s.closed) {
          for (const authStatus of ["unknown", "unauthenticated", "authenticated"] as const) {
            for (const label of ["none", "Pro"] as const) {
              next.push({
                ...s,
                authStatus,
                authLabel: authStatus === "authenticated" ? label : "none",
              });
            }
          }
          next.push({ ...s, closed: true, streamEnded: true });
        }
        return next;
      },
      (s, violations) => {
        if (s.authStatus !== "authenticated" && s.authLabel !== "none") {
          violations.push(`Illegal auth label '${s.authLabel}' under '${s.authStatus}'`);
        }
        if (!s.lockHeld && s.snapshotVersion !== s.generation) {
          violations.push(`Unlocked snapshotVersion ${s.snapshotVersion} !== generation ${s.generation}`);
        }
        for (const c of [0, 1] as const) {
          if (s.callerState[c] === "done" && s.callerSeenVer[c] < s.callerTarget[c]) {
            violations.push(`Linearizability violated for caller ${c}: ${s.callerSeenVer[c]} < ${s.callerTarget[c]}`);
          }
        }
        if (s.closed && !s.streamEnded) {
          violations.push("Closed scope did not terminate stream");
        }
      },
    );

    const liveness0 = findLivenessCounterexamples(
      result,
      (s) => s.callerState[0] === "waiting" || s.callerState[0] === "running",
      (s) => s.callerState[0] === "done",
    );
    const liveness1 = findLivenessCounterexamples(
      result,
      (s) => s.callerState[1] === "waiting" || s.callerState[1] === "running",
      (s) => s.callerState[1] === "done",
    );

    expect(result.violations).toStrictEqual([]);
    expect(liveness0).toStrictEqual([]);
    expect(liveness1).toStrictEqual([]);
    console.info(
      `[BFS ModelCheck] ManagedSnapshot: ${result.states.length} reachable states, ${result.transitions} transitions, 0 counterexamples`,
    );
    expect(result.states.length).toBeGreaterThan(200);
  });

  it("SettingsPersistence: verifies atomic rename, crash recovery & unknown/secret conservation across all reachable states", () => {
    type Phase = "idle" | "writing_temp" | "renaming" | "crashed";
    const MAX_VER = 4;

    interface State {
      readonly diskVer: number;
      readonly diskUnknownOK: boolean;
      readonly diskSecretsOK: boolean;
      readonly tempVer: number;
      readonly tempUnknownOK: boolean;
      readonly tempSecretsOK: boolean;
      readonly memVer: number;
      readonly phase: Phase;
    }

    const init: State = {
      diskVer: 0,
      diskUnknownOK: true,
      diskSecretsOK: true,
      tempVer: 0,
      tempUnknownOK: true,
      tempSecretsOK: true,
      memVer: 0,
      phase: "idle",
    };

    const result = bfsExplore(
      init,
      (s) =>
        `${s.diskVer}|${s.diskUnknownOK}|${s.diskSecretsOK}|${s.tempVer}|${s.tempUnknownOK}|${s.tempSecretsOK}|${s.memVer}|${s.phase}`,
      (s) => {
        const next: State[] = [];
        if (s.phase === "idle" && s.diskVer < MAX_VER) {
          next.push({
            ...s,
            tempVer: s.diskVer + 1,
            tempUnknownOK: s.diskUnknownOK,
            tempSecretsOK: s.diskSecretsOK,
            phase: "writing_temp",
          });
        }
        if (s.phase === "writing_temp") {
          next.push({ ...s, phase: "renaming" });
          next.push({ ...s, phase: "crashed" });
        }
        if (s.phase === "renaming") {
          next.push({
            ...s,
            diskVer: s.tempVer,
            diskUnknownOK: s.tempUnknownOK,
            diskSecretsOK: s.tempSecretsOK,
            memVer: s.tempVer,
            phase: "idle",
          });
          next.push({ ...s, phase: "crashed" });
        }
        if (s.phase === "crashed") {
          next.push({
            ...s,
            tempVer: s.diskVer,
            tempUnknownOK: s.diskUnknownOK,
            tempSecretsOK: s.diskSecretsOK,
            memVer: s.diskVer,
            phase: "idle",
          });
        }
        return next;
      },
      (s, violations) => {
        if (!s.diskUnknownOK || !s.diskSecretsOK) {
          violations.push(`Lost unknown/secrets on disk: ${JSON.stringify(s)}`);
        }
        if (s.phase === "idle" && s.memVer !== s.diskVer) {
          violations.push(`Idle memory ${s.memVer} diverged from disk ${s.diskVer}`);
        }
      },
      (from, to, violations) => {
        if (to.diskVer < from.diskVer) {
          violations.push(`Disk version regressed: ${from.diskVer} -> ${to.diskVer}`);
        }
      },
    );

    const livenessFailures = findLivenessCounterexamples(
      result,
      (s) => s.phase === "crashed",
      (s) => s.phase === "idle" && s.memVer === s.diskVer,
    );

    expect(result.violations).toStrictEqual([]);
    expect(livenessFailures).toStrictEqual([]);
    console.info(
      `[BFS ModelCheck] SettingsPersistence: ${result.states.length} reachable states, ${result.transitions} transitions, 0 counterexamples`,
    );
    expect(result.states.length).toBeGreaterThan(10);
  });
});
