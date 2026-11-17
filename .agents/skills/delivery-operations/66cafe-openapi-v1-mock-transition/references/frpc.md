# Optional Docker FRPC Gateway tunnel

Use this workflow for an explicit FRPC status/start/stop or public-ingress
preparation request. Keep order transitions in their selected workflow.
FRPC-only preparation needs the current runtime and Gateway; business account
preflight, partner credentials and order IDs belong to the subsequent business
scenario. No order or Mock callback configuration is changed by these commands.

## 1. Discover and inspect

Run from the repository root:

```bash
python3 tools/dev-cli/dev.py runtime status --json
python3 tools/dev-cli/dev.py service health --service gateway --json
python3 tools/dev-cli/dev.py runtime frpc status --json
```

Use the repository interpreter selected by `dev.py`. The FRPC configuration is
`.config/files/frpc.toml`, Git-ignored and caller-owned with mode `600`.
Copy the user's approved configuration securely, without overwriting an existing
file or printing its contents. `deploy/frp/frpc.toml.example` is a sanitized
template, not a usable credential set. Keep the original configuration intact.

Require `configReady=true`. The controller supports one TCP proxy with a
loopback target matching the current runtime Gateway host port. It rejects
extra proxies, includes, visitors and proxy plugins. A changed port band needs
an explicitly reviewed config target update; do not guess another port.

The tracked `deploy/frp/compose.yml` pins the official FRPC `v0.70.1` image,
mounts only that config read-only, and uses Linux Docker Engine host networking.
Here `127.0.0.1` reaches the host's published Gateway port. Docker bridge mode
has different loopback semantics. No default `stack up` or `runtime ensure`
starts FRPC. Each worktree has `66cafe-frpc-wt<WT_ID>` / `frpc-wt<WT_ID>` ownership.

## 2. Start only within explicit public-exposure authorization

Explain the actual safe status fields (`serverAddr`, proxy name/type, local
host/port, remote port) before startup. This TCP tunnel exposes the **entire
Gateway port**, including routes beyond Webhooks. Require approval for that
scope and retain existing authentication and network restrictions. A request
to copy config, add Docker support, or start local services grants no public
exposure authorization.

After that approval:

```bash
python3 tools/dev-cli/dev.py runtime frpc start --confirm-public-exposure --json
python3 tools/dev-cli/dev.py runtime frpc status --json
```

The controller checks Gateway health, configuration permissions/target, current
runtime and container ownership before Compose startup. Record its sanitized
JSON under the current run's `test-reports/runtime/` evidence directory.
Never print raw TOML, tokens, Compose environment or unredacted FRPC logs.

Require `status=running` and `proxyRegistration=observed-in-startup-log` for
startup registration evidence. The controller inspects this container's startup
window with at most 2,001 lines and a 30-second read timeout; truncated or
unavailable evidence cannot prove registration. That observation is historical;
`publicReachability=not-verified` remains until an actual public probe succeeds.
Failed registration or missing evidence is BLOCKED. Report the container and
safe evidence; do not replace an order, change ports, or bypass authentication.

For public Webhook testing, return to scenario sections 4 and 6: verify HTTPS
termination and the exact profile path, then the authorized signed callback.
FRPC TCP forwarding supplies no TLS. An explicitly approved local HTTP deviation
remains `transportDeviation=HTTP` and cannot pass protocol compatibility.

## 3. Stop and preserve recovery

```bash
python3 tools/dev-cli/dev.py runtime frpc stop --json
```

This stops only the current worktree's owned container and preserves its config.
Wrong/missing ownership labels block mutation. Keep runtime, database, volumes,
other worktrees, and shared Infra unchanged. Never run global Compose down.

## Existing external FRPC deployments

An explicitly selected external deployment keeps its own lifecycle and owner.
Resolve its real config/Compose paths from that deployment's records; previous
`/opt/docker/middleware` paths are not universal defaults. Parse TOML and show
only the safe fields above. Verify either host networking with the published
Gateway port, or a shared Docker network with the Gateway alias/container port.
Before an authorized external config edit, retain a mode-600 backup in secure
storage. Validate Compose quietly (`config --quiet`), use that owner's bounded
restart path, and collect redacted container/registration evidence. Repository
`runtime frpc` commands do not adopt or stop that external container.

Implementation references: [official FRPC image](https://github.com/fatedier/frp/pkgs/container/frpc),
[v0.70.1 entrypoint](https://github.com/fatedier/frp/blob/v0.70.1/dockerfiles/Dockerfile-for-frpc),
[Docker host networking](https://docs.docker.com/engine/network/drivers/host/).
