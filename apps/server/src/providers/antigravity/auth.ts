import { Deferred, Effect, Stream } from "effect";
import * as ChildProcess from "effect/process/ChildProcess";
import type {
  ProviderLogin,
  ProviderLoginState,
  ServerProvider,
} from "@workloom/contracts";
import { prepare, type Launch } from "./profile.ts";
import type { Spawn } from "../acp/session.ts";

function authorization(raw: string) {
  const url = URL.parse(raw);
  if (
    !url ||
    raw.length > 16384 ||
    /\s/.test(raw) ||
    url.origin !== "https://accounts.google.com" ||
    url.pathname !== "/o/oauth2/auth" ||
    url.hash ||
    url.username ||
    url.password
  )
    return;
  const q = url.searchParams,
    state = q.get("state"),
    redirect = q.get("redirect_uri");
  if (
    !state ||
    state.length > 512 ||
    /\s/.test(state) ||
    !redirect ||
    q.get("response_type") !== "code" ||
    ["state", "redirect_uri", "response_type"].some(
      (k) => q.getAll(k).length !== 1,
    )
  )
    return;
  if (redirect !== "https://antigravity.google/oauth-callback") return;
  return { state, redirect };
}
function callback(raw: string, pending: { state: string; redirect: string }) {
  if (raw.length > 16384 || /\s/.test(raw)) return;
  const url = URL.parse(raw);
  if (
    !url ||
    url.username ||
    url.password ||
    url.hash ||
    url.origin + url.pathname !== pending.redirect
  )
    return;
  const q = url.searchParams;
  if (
    q.getAll("state").length !== 1 ||
    q.get("state") !== pending.state ||
    q.getAll("code").length !== 1 ||
    !q.get("code") ||
    q.has("error") ||
    q.getAll("iss").length > 1 ||
    (q.has("iss") && q.get("iss") !== "https://accounts.google.com")
  )
    return;
  return url;
}
function cliLogin(
  input: Spawn,
  show: (url: string) => void,
  answer: Deferred.Deferred<string>,
) {
  return Effect.gen(function* () {
    const env = { ...input.env };
    delete env.DISPLAY;
    delete env.WAYLAND_DISPLAY;
    const child = yield* input.spawner.spawn(
      ChildProcess.make(input.binary, [...input.args, "--login"], {
        cwd: input.cwd,
        env,
        extendEnv: false,
        forceKillAfter: "2 seconds",
      }),
    );
    yield* Stream.fromEffect(Deferred.await(answer)).pipe(
      Stream.map((value) => value + "\n"),
      Stream.encodeText,
      Stream.run(child.stdin),
      Effect.forkScoped,
    );
    yield* Stream.runDrain(child.stderr).pipe(Effect.forkScoped);
    yield* child.stdout.pipe(
      Stream.decodeText(),
      Stream.splitLines,
      Stream.runForEach((line) => Effect.sync(() => show(line.trim()))),
    );
    if ((yield* child.exitCode) !== 0) return yield* Effect.fail("login");
  });
}
export function makeLogin(
  config: Launch,
  refresh: Effect.Effect<ServerProvider>,
) {
  return Effect.gen(function* () {
    let current: ReturnType<typeof start> | undefined;
    yield* Effect.addFinalizer(() =>
      Effect.promise(async () => {
        current?.abort.abort();
        await current?.finished;
      }),
    );
    function start(input: ProviderLogin) {
      const abort = new AbortController();
      const answer = Effect.runSync(Deferred.make<string>());
      const flow = {
        owner: input.owner,
        id: input.flow,
        abort,
        answer,
        state: { status: "starting" } as ProviderLoginState,
        finished: Promise.resolve(),
      };
      function show(url: string) {
        if (flow.state.status === "starting" && authorization(url))
          flow.state = { status: "waiting", url };
      }
      const work = Effect.scoped(
        Effect.gen(function* () {
          const launch = yield* prepare(config);
          // agy 1.5 ignores BROWSER during ACP authenticate. Both actions need the native --login link.
          yield* cliLogin(launch, show, answer);
        }),
      ).pipe(
        Effect.andThen(() => {
          flow.state = { status: "checking" };
          return refresh;
        }),
        Effect.timeout("5 minutes"),
      );
      flow.finished = Effect.runPromise(work, { signal: abort.signal }).then(
        (snapshot) => {
          flow.state = {
            status: snapshot.status === "ready" ? "authenticated" : "failed",
          };
        },
        () => {
          flow.state = {
            status: abort.signal.aborted ? "cancelled" : "failed",
          };
        },
      );
      return flow;
    }
    return async (input: ProviderLogin): Promise<ProviderLoginState> => {
      if (input.action === "url" || input.action === "code") {
        if (
          current &&
          !["authenticated", "failed", "cancelled"].includes(
            current.state.status,
          )
        )
          return { status: "failed" };
        current = start(input);
        return current.state;
      }
      const flow = current;
      if (!flow || flow.owner !== input.owner || flow.id !== input.flow)
        return { status: "failed" };
      if (input.action === "cancel") {
        flow.abort.abort();
        await flow.finished;
      }
      if (
        input.action === "submit" &&
        flow.state.status === "waiting" &&
        flow.state.url
      ) {
        const pending = authorization(flow.state.url),
          value = input.response?.trim() ?? "";
        const url = pending && callback(value, pending);
        if (!url && !/^[\w./~-]{1,2048}$/.test(value))
          return flow.state;
        flow.state = { status: "checking" };
        Effect.runSync(Deferred.succeed(flow.answer, value));
      }
      return flow.state;
    };
  });
}
