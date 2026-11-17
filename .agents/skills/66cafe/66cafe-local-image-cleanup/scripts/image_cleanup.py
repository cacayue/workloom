#!/usr/bin/env python3
"""Fail-closed cleanup for the 66Cafe local Docker Registry and image tags."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable


ROOT = Path(__file__).resolve().parents[5]
CATALOG_PATH = ROOT / "deploy" / "swarm2" / "assets" / "config" / "release-target-catalog.json"
EVIDENCE_ROOT = ROOT / "test-reports" / "image-cleanup" / "runs"
REGISTRY_CONTAINER = os.environ.get("CAFE_REGISTRY_CONTAINER", "66cafe-local-registry")
REGISTRY_HOST = os.environ.get("CAFE_REGISTRY_HOST", "localhost:5000")
REGISTRY_PREFIX = os.environ.get("CAFE_REGISTRY_PREFIX", "66cafe/local")
PACKAGE_RE = re.compile(r"^package-[A-Za-z0-9._-]+$")
RELEASE_RE = re.compile(r"^local-local-[A-Za-z0-9._-]+$")
MANIFEST_ACCEPT = ", ".join(
    [
        "application/vnd.oci.image.index.v1+json",
        "application/vnd.docker.distribution.manifest.list.v2+json",
        "application/vnd.oci.image.manifest.v1+json",
        "application/vnd.docker.distribution.manifest.v2+json",
    ]
)


class CleanupBlocked(RuntimeError):
    """A safety gate prevented a state-changing operation."""


class CleanupFailed(RuntimeError):
    """An external command or Registry operation failed."""


def now() -> datetime:
    return datetime.now(timezone.utc)


def run_command(args: list[str], timeout: int = 30, check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
    if check and result.returncode:
        raise CleanupFailed(f"command failed ({result.returncode}): {' '.join(args)}\n{result.stderr[-500:]}")
    return result


def docker(args: list[str], timeout: int = 30, check: bool = True) -> subprocess.CompletedProcess[str]:
    return run_command(["docker", *args], timeout=timeout, check=check)


def load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise CleanupFailed(f"cannot read JSON: {path}: {exc}") from exc


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def make_evidence(route: str) -> Path:
    run_dir = EVIDENCE_ROOT / f"{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:8]}"
    run_dir.mkdir(parents=True, exist_ok=True)
    write_json(run_dir / "run.json", {"route": route, "startedAt": now().isoformat(), "root": str(ROOT)})
    return run_dir


def targets() -> list[str]:
    payload = load_json(CATALOG_PATH)
    result = list((payload.get("targets") or {}).keys())
    if not result:
        raise CleanupFailed(f"catalog has no targets: {CATALOG_PATH}")
    return result


def repo_for(target: str) -> str:
    return f"{REGISTRY_PREFIX}-{target}"


def image_ref(target: str, tag: str) -> str:
    return f"{REGISTRY_HOST}/{repo_for(target)}:{tag}"


def lines(output: str) -> list[str]:
    return [line.strip() for line in output.splitlines() if line.strip()]


def container_rows() -> list[dict[str, str]]:
    result = docker(["ps", "-a", "--format", "{{.ID}}\t{{.Image}}\t{{.Names}}"])
    rows = []
    for line in lines(result.stdout):
        parts = line.split("\t", 2)
        if len(parts) == 3:
            rows.append({"id": parts[0], "image": parts[1], "name": parts[2]})
    return rows


def service_rows() -> list[dict[str, str]]:
    result = docker(["service", "ls", "--format", "{{.Name}}\t{{.Image}}"], check=False)
    if result.returncode:
        return []
    rows = []
    for line in lines(result.stdout):
        parts = line.split("\t", 1)
        if len(parts) == 2:
            rows.append({"name": parts[0], "image": parts[1]})
    return rows


def local_images() -> list[dict[str, str]]:
    result = docker(["image", "ls", "--format", "{{.Repository}}\t{{.Tag}}\t{{.ID}}\t{{.CreatedAt}}\t{{.Size}}"])
    rows = []
    for line in lines(result.stdout):
        parts = line.split("\t", 4)
        if len(parts) == 5 and parts[0].startswith(f"{REGISTRY_HOST}/{REGISTRY_PREFIX}-"):
            rows.append({"repository": parts[0], "tag": parts[1], "id": parts[2], "createdAt": parts[3], "size": parts[4]})
    return rows


def registry_url(path: str) -> str:
    scheme = "https" if REGISTRY_HOST.startswith(("https://", "registry.")) else "http"
    host = REGISTRY_HOST.removeprefix("http://").removeprefix("https://")
    if host.startswith("localhost:"):
        host = "127.0.0.1:" + host.split(":", 1)[1]
    return f"{scheme}://{host}/v2/{path.lstrip('/')}"


def registry_request(path: str, method: str = "GET", accept: str | None = None) -> tuple[int, dict[str, str], bytes]:
    request = urllib.request.Request(registry_url(path), method=method)
    if accept:
        request.add_header("Accept", accept)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return response.status, dict(response.headers.items()), response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers.items()), exc.read()
    except urllib.error.URLError as exc:
        raise CleanupFailed(f"Registry request failed: {registry_url(path)}: {exc}") from exc


def manifest_digest(repo: str, tag: str) -> str:
    status, headers, _ = registry_request(f"{repo}/manifests/{tag}", method="HEAD", accept=MANIFEST_ACCEPT)
    digest = headers.get("Docker-Content-Digest", "")
    if status != 200 or not digest.startswith("sha256:"):
        raise CleanupFailed(f"Registry manifest digest unavailable for {repo}:{tag} (HTTP {status})")
    return digest


def registry_repositories() -> list[str]:
    status, _, body = registry_request("_catalog?n=1000")
    if status != 200:
        raise CleanupFailed(f"Registry catalog failed (HTTP {status})")
    payload = json.loads(body.decode("utf-8"))
    return sorted(repo for repo in payload.get("repositories", []) if repo.startswith(f"{REGISTRY_PREFIX}-"))


def registry_tags(repo: str) -> list[str]:
    status, _, body = registry_request(f"{repo}/tags/list")
    if status == 404:
        return []
    if status != 200:
        raise CleanupFailed(f"Registry tag listing failed for {repo} (HTTP {status})")
    return sorted(json.loads(body.decode("utf-8")).get("tags") or [])


def registry_inventory() -> list[dict[str, Any]]:
    rows = []
    for repo in registry_repositories():
        for tag in registry_tags(repo):
            try:
                digest = manifest_digest(repo, tag)
            except CleanupFailed as exc:
                rows.append({"repository": repo, "tag": tag, "status": "unresolved", "error": str(exc)})
            else:
                rows.append({"repository": repo, "tag": tag, "digest": digest, "status": "resolved"})
    return rows


def package_datetime(tag: str) -> datetime | None:
    match = re.fullmatch(r"package-(\d{8})-(\d{6})", tag)
    if not match:
        return None
    try:
        return datetime.strptime("".join(match.groups()), "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def check_docker() -> dict[str, Any]:
    result = docker(["info", "--format", "{{.ServerVersion}}"], check=False)
    if result.returncode:
        raise CleanupFailed(f"Docker unavailable: {result.stderr[-300:]}")
    return {"serverVersion": result.stdout.strip()}


def matching_service_references(digests: set[str]) -> list[dict[str, str]]:
    return [row for row in service_rows() if any(digest in row["image"] for digest in digests)]


def validate_tags(args: argparse.Namespace) -> tuple[list[str], list[str], list[str]]:
    keep = list(dict.fromkeys(args.keep_tag or []))
    release = list(dict.fromkeys(args.keep_release_tag or []))
    delete = list(dict.fromkeys(args.delete_tag or []))
    invalid = {
        "keep": [tag for tag in keep if not PACKAGE_RE.fullmatch(tag)],
        "release": [tag for tag in release if not RELEASE_RE.fullmatch(tag)],
        "delete": [tag for tag in delete if not PACKAGE_RE.fullmatch(tag)],
    }
    if any(invalid.values()):
        raise CleanupBlocked(f"invalid tag class: {invalid}")
    if set(keep) & set(delete):
        raise CleanupBlocked("a protected package tag is also selected for deletion")
    return keep, release, delete


def verify_local_protection(keep: Iterable[str], release: Iterable[str], target_list: list[str]) -> dict[str, Any]:
    protected = list(dict.fromkeys([*keep, *release]))
    available = {(row["repository"], row["tag"]): row["id"] for row in local_images()}
    missing_packages = []
    missing_releases = []
    refs = []
    for target in target_list:
        for tag in protected:
            ref = image_ref(target, tag)
            repository = ref.rsplit(":", 1)[0]
            image_id = available.get((repository, tag))
            if not image_id:
                (missing_packages if tag in keep else missing_releases).append(ref)
            else:
                refs.append({"reference": ref, "id": image_id})
    if missing_packages:
        raise CleanupBlocked(f"protected local package tag is missing: {missing_packages}")
    if release and not any(item["reference"].rsplit(":", 1)[-1] in release for item in refs):
        raise CleanupBlocked(f"none of the protected local release tags exists: {release}")
    return {"protected": protected, "resolved": refs, "missingReleaseReferences": missing_releases}


def verify_registry_protection(keep: Iterable[str], release: Iterable[str], target_list: list[str]) -> dict[str, Any]:
    protected = list(dict.fromkeys([*keep, *release]))
    missing_packages = []
    missing_releases = []
    refs = []
    for target in target_list:
        repo = repo_for(target)
        for tag in protected:
            try:
                digest = manifest_digest(repo, tag)
            except CleanupFailed:
                (missing_packages if tag in keep else missing_releases).append(f"{repo}:{tag}")
            else:
                refs.append({"repository": repo, "tag": tag, "digest": digest})
    if missing_packages:
        raise CleanupBlocked(f"protected Registry package tag is missing: {missing_packages}")
    if release and not any(item["tag"] in release for item in refs):
        raise CleanupBlocked(f"none of the protected Registry release tags exists: {release}")
    return {"protected": protected, "resolved": refs, "missingReleaseReferences": missing_releases}


def referenced_image_ids() -> set[str]:
    ids = set()
    for row in container_rows():
        result = docker(["inspect", "--format", "{{.Image}}", row["id"]], check=False)
        if result.returncode:
            continue
        if result.stdout.strip():
            ids.add(result.stdout.strip())
    return ids


def inspect_route(args: argparse.Namespace, evidence: Path) -> dict[str, Any]:
    docker_info = check_docker()
    target_list = targets()
    registry = registry_inventory()
    package_rows = [row for row in registry if row.get("tag", "").startswith("package-")]
    parsed = [(row, package_datetime(row["tag"])) for row in package_rows]
    parsed = [(row, created) for row, created in parsed if created is not None]
    cutoff = now() - timedelta(days=args.retention_days)
    recent = sorted((row["tag"] for row, created in parsed if created >= cutoff), reverse=True)
    retained = sorted(set(recent[: args.keep_count]))
    candidates = sorted({row["tag"] for row, _ in parsed} - set(retained))
    result = {
        "route": "inspect",
        "docker": docker_info,
        "targets": target_list,
        "localImages": local_images(),
        "containers": container_rows(),
        "swarmServices": service_rows(),
        "registry": registry,
        "retention": {"days": args.retention_days, "keepCount": args.keep_count, "cutoff": cutoff.isoformat(), "retainedPackageTags": retained, "candidatePackageTags": candidates},
    }
    write_json(evidence / "inventory-before.json", result)
    return result


def local_images_route(args: argparse.Namespace, evidence: Path) -> dict[str, Any]:
    keep, release, delete = validate_tags(args)
    target_list = targets()
    protection = verify_local_protection(keep, release, target_list)
    before = local_images()
    protected_ids = {item["id"] for item in protection["resolved"]}
    container_ids = referenced_image_ids()
    plan = []
    for target in target_list:
        for tag in delete:
            ref = image_ref(target, tag)
            row = next((item for item in before if f"{item['repository']}:{item['tag']}" == ref), None)
            if not row:
                plan.append({"reference": ref, "action": "skip-missing"})
            elif row["id"] in protected_ids or row["id"] in container_ids:
                plan.append({"reference": ref, "id": row["id"], "action": "skip-referenced"})
            else:
                plan.append({"reference": ref, "id": row["id"], "action": "remove"})
    write_json(evidence / "inventory-before.json", {"localImages": before, "protection": protection, "containers": container_rows()})
    write_json(evidence / "deletion-plan.json", {"route": "local-images", "keep": [*keep, *release], "delete": delete, "plan": plan})
    removed = []
    if args.confirm and not args.dry_run:
        for item in plan:
            if item["action"] == "remove":
                docker(["image", "rm", item["reference"]], timeout=60)
                removed.append(item["reference"])
    after = local_images()
    write_json(evidence / "deletion-result.json", {"removed": removed, "after": after})
    return {"route": "local-images", "keep": [*keep, *release], "removedLocalTags": len(removed), "planned": len([x for x in plan if x["action"] == "remove"]), "dryRun": not (args.confirm and not args.dry_run)}


def registry_tags_route(args: argparse.Namespace, evidence: Path) -> dict[str, Any]:
    keep, release, delete = validate_tags(args)
    target_list = targets()
    protection = verify_registry_protection(keep, release, target_list)
    before = registry_inventory()
    plan = []
    digests = set()
    for target in target_list:
        repo = repo_for(target)
        for tag in delete:
            digest = manifest_digest(repo, tag)
            digests.add(digest)
            plan.append({"repository": repo, "tag": tag, "digest": digest, "action": "delete"})
    matches = matching_service_references(digests)
    if matches:
        raise CleanupBlocked(f"active Swarm services reference selected manifests: {matches}")
    write_json(evidence / "inventory-before.json", {"registry": before, "protection": protection, "swarmServices": service_rows()})
    write_json(evidence / "deletion-plan.json", {"route": "registry-tags", "keep": [*keep, *release], "delete": delete, "plan": plan})
    removed = []
    if args.confirm and not args.dry_run:
        def delete_manifests() -> None:
            for item in plan:
                status, _, _ = registry_request(f"{item['repository']}/manifests/{item['digest']}", method="DELETE")
                if status not in (202, 200):
                    raise CleanupFailed(f"Registry manifest delete failed for {item['repository']}:{item['tag']} (HTTP {status})")
                removed.append(item)

        with_registry_delete_enabled(delete_manifests)
    after = registry_inventory()
    write_json(evidence / "deletion-result.json", {"removed": removed, "after": after})
    return {"route": "registry-tags", "keep": [*keep, *release], "removedRegistryManifests": len(removed), "planned": len(plan), "dryRun": not (args.confirm and not args.dry_run)}


def registry_container_config() -> tuple[str, str]:
    payload = json.loads(docker(["inspect", REGISTRY_CONTAINER]).stdout)[0]
    mounts = payload.get("Mounts") or []
    if not any(m.get("Destination") == "/var/lib/registry" for m in mounts):
        raise CleanupBlocked("Registry data volume /var/lib/registry is not mounted")
    status = payload.get("State", {}).get("Status")
    if status != "running":
        raise CleanupBlocked(f"owned Registry container is not running: {status}")
    return "/etc/docker/registry/config.yml", payload.get("Config", {}).get("Image", "registry:2")


def enable_registry_delete_config(text: str) -> str:
    if re.search(r"(?m)^\s+delete:\s*$", text):
        if re.search(r"(?m)^\s{4}enabled:\s*true\s*$", text):
            return text
        if re.search(r"(?m)^\s{4}enabled:\s*(?:false|true)\s*$", text):
            return re.sub(r"(?m)^(\s{4}enabled:\s*)(?:false|true)\s*$", r"\1true", text, count=1)
        return re.sub(r"(?m)^(\s+delete:\s*)$", r"\1\n    enabled: true", text, count=1)
    if not re.search(r"(?m)^storage:\s*$", text):
        raise CleanupBlocked("Registry config has no storage section")
    return re.sub(r"(?m)^storage:\s*$", "storage:\n  delete:\n    enabled: true", text, count=1)


def with_registry_delete_enabled(callback: Any) -> Any:
    """Run a callback while the owned Registry accepts manifest DELETE."""
    config_path, _ = registry_container_config()
    temp_dir = Path(tempfile.mkdtemp(prefix="66cafe-registry-delete-"))
    original = temp_dir / "config.yml"
    enabled = temp_dir / "config-delete-enabled.yml"
    modified = False
    try:
        docker(["cp", f"{REGISTRY_CONTAINER}:{config_path}", str(original)], timeout=30)
        enabled.write_text(enable_registry_delete_config(original.read_text(encoding="utf-8")), encoding="utf-8")
        docker(["cp", str(enabled), f"{REGISTRY_CONTAINER}:{config_path}"], timeout=30)
        modified = True
        docker(["restart", REGISTRY_CONTAINER], timeout=60)
        wait_registry()
        return callback()
    finally:
        if modified:
            docker(["cp", str(original), f"{REGISTRY_CONTAINER}:{config_path}"], timeout=30, check=False)
            docker(["restart", REGISTRY_CONTAINER], timeout=60, check=False)
            try:
                wait_registry()
            except CleanupFailed:
                pass
        shutil.rmtree(temp_dir, ignore_errors=True)


def wait_registry() -> None:
    deadline = time.time() + 30
    while time.time() < deadline:
        status, _, _ = registry_request("", method="GET")
        if status == 200:
            return
        time.sleep(1)
    raise CleanupFailed("Registry did not recover /v2/ within 30 seconds")


def registry_gc_route(args: argparse.Namespace, evidence: Path) -> dict[str, Any]:
    if not args.confirm:
        raise CleanupBlocked("registry-gc requires --confirm")
    if args.quiet_seconds < 0:
        raise CleanupBlocked("quiet window must be non-negative")
    check_docker()
    services = service_rows()
    registry_services = [row for row in services if REGISTRY_PREFIX in row["image"]]
    if registry_services:
        raise CleanupBlocked(f"active Swarm services use local Registry images: {registry_services}")
    config_path, registry_image = registry_container_config()
    temp_dir = Path(tempfile.mkdtemp(prefix="66cafe-registry-gc-"))
    original = temp_dir / "config.yml"
    enabled = temp_dir / "config-delete-enabled.yml"
    modified = False
    stopped = False
    try:
        docker(["cp", f"{REGISTRY_CONTAINER}:{config_path}", str(original)], timeout=30)
        enabled.write_text(enable_registry_delete_config(original.read_text(encoding="utf-8")), encoding="utf-8")
        if args.quiet_seconds:
            time.sleep(args.quiet_seconds)
        docker(["cp", str(enabled), f"{REGISTRY_CONTAINER}:{config_path}"], timeout=30)
        modified = True
        docker(["restart", REGISTRY_CONTAINER], timeout=60)
        wait_registry()
        before = registry_inventory()
        write_json(evidence / "inventory-before.json", {"registry": before, "quietSeconds": args.quiet_seconds})
        docker(["stop", REGISTRY_CONTAINER], timeout=60)
        stopped = True
        gc = docker(["run", "--rm", "--volumes-from", REGISTRY_CONTAINER, "-v", f"{enabled}:/etc/docker/registry/config.yml:ro", registry_image, "garbage-collect", "/etc/docker/registry/config.yml"], timeout=600)
        write_json(evidence / "registry-gc.json", {"status": "passed", "stdout": gc.stdout[-2000:], "stderr": gc.stderr[-2000:]})
        docker(["start", REGISTRY_CONTAINER], timeout=60)
        stopped = False
        wait_registry()
        docker(["cp", str(original), f"{REGISTRY_CONTAINER}:{config_path}"], timeout=30)
        modified = False
        docker(["restart", REGISTRY_CONTAINER], timeout=60)
        wait_registry()
        after = registry_inventory()
        write_json(evidence / "inventory-after.json", {"registry": after})
        return {"route": "registry-gc", "garbageCollection": "PASSED"}
    finally:
        if stopped:
            docker(["start", REGISTRY_CONTAINER], timeout=60, check=False)
        if modified:
            docker(["cp", str(original), f"{REGISTRY_CONTAINER}:{config_path}"], timeout=30, check=False)
            docker(["restart", REGISTRY_CONTAINER], timeout=60, check=False)
            try:
                wait_registry()
            except CleanupFailed:
                pass
        shutil.rmtree(temp_dir, ignore_errors=True)


def summary(status: str, route: str, evidence: Path, payload: dict[str, Any], next_action: str) -> None:
    kept = payload.get("keep", [])
    print(f"66Cafe image cleanup: {status}")
    print(f"Route: {route}")
    print(f"Kept tags: {', '.join(kept) if kept else '(inspect only)'}")
    print(f"Removed local tags: {payload.get('removedLocalTags', 0)}")
    print(f"Removed Registry manifests: {payload.get('removedRegistryManifests', 0)}")
    print(f"Garbage collection: {payload.get('garbageCollection', 'NOT_REQUESTED')}")
    print(f"Evidence: {evidence.resolve()}")
    print(f"Next action: {next_action}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="route", required=True)
    inspect_parser = sub.add_parser("inspect", help="Read-only inventory and retention report")
    inspect_parser.add_argument("--retention-days", type=int, default=1)
    inspect_parser.add_argument("--keep-count", type=int, default=1)
    local_parser = sub.add_parser("local-images", help="Remove explicitly selected local tags")
    add_tag_args(local_parser)
    registry_parser = sub.add_parser("registry-tags", help="Delete explicitly selected Registry manifests")
    add_tag_args(registry_parser)
    gc_parser = sub.add_parser("registry-gc", help="Run offline Registry garbage collection")
    gc_parser.add_argument("--confirm", action="store_true")
    gc_parser.add_argument("--quiet-seconds", type=int, default=120)
    return parser


def add_tag_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--keep-tag", action="append", required=True, help="Protected immutable package-* tag")
    parser.add_argument("--keep-release-tag", action="append", default=[], help="Protected local-local-* release tag")
    parser.add_argument("--delete-tag", action="append", required=True, help="Explicit historical package-* tag")
    parser.add_argument("--confirm", action="store_true", help="Authorize the state-changing operation")
    parser.add_argument("--dry-run", action="store_true", help="Write the plan without changing state")


def main() -> int:
    args = build_parser().parse_args()
    evidence = make_evidence(args.route)
    try:
        if args.route == "inspect":
            if args.retention_days < 0 or args.keep_count < 1:
                raise CleanupBlocked("retention-days must be >= 0 and keep-count must be >= 1")
            payload = inspect_route(args, evidence)
            write_json(evidence / "result.json", {"status": "PASSED", "route": args.route, "retention": payload["retention"]})
            summary("PASSED", args.route, evidence, payload, "review inventory-before.json and select explicit --delete-tag values")
            return 0
        if args.route == "local-images":
            payload = local_images_route(args, evidence)
            status = "PASSED" if args.confirm and not args.dry_run else "DRY_RUN"
            write_json(evidence / "result.json", {"status": status, "route": args.route, **payload})
            summary(status, args.route, evidence, payload, "review deletion-plan.json before the confirmed run")
            return 0
        if args.route == "registry-tags":
            payload = registry_tags_route(args, evidence)
            status = "PASSED" if args.confirm and not args.dry_run else "DRY_RUN"
            write_json(evidence / "result.json", {"status": status, "route": args.route, **payload})
            summary(status, args.route, evidence, payload, "run registry-gc --confirm after the Registry write window is quiet")
            return 0
        payload = registry_gc_route(args, evidence)
        write_json(evidence / "result.json", {"status": "PASSED", "route": args.route, **payload})
        summary("PASSED", args.route, evidence, payload, "verify protected manifests in inventory-after.json")
        return 0
    except CleanupBlocked as exc:
        write_json(evidence / "result.json", {"status": "BLOCKED", "route": args.route, "error": str(exc)})
        summary("BLOCKED", args.route, evidence, {}, str(exc))
        return 2
    except (CleanupFailed, OSError, subprocess.SubprocessError) as exc:
        write_json(evidence / "result.json", {"status": "FAILED", "route": args.route, "error": str(exc)})
        summary("FAILED", args.route, evidence, {}, "inspect the evidence and repair the reported prerequisite")
        return 1


if __name__ == "__main__":
    sys.exit(main())
