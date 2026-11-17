"""Convert legacy Main Flow paths into portable repository-qualified refs."""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from source_reference import URI_PREFIX, is_path_reference, sha256  # noqa: E402


def _root(repository: str, product_root: Path, management_root: Path) -> Path:
    return product_root if repository == "product" else management_root


def _repository_path(
    value: str,
    flow_root: Path,
    product_root: Path,
    management_root: Path,
    legacy_product_prefix: Path | None = None,
    legacy_management_prefix: Path | None = None,
) -> tuple[str, str, str]:
    fragment = ""
    path_value = value
    if "#" in value:
        path_value, fragment_value = value.split("#", 1)
        fragment = "#" + fragment_value
    if path_value.startswith(URI_PREFIX):
        repository, separator, relative = path_value[len(URI_PREFIX):].partition("/")
        if not separator or repository not in {"product", "management"}:
            raise ValueError(f"invalid repository URI: {value}")
        candidate = (_root(repository, product_root, management_root) / relative).resolve()
    else:
        candidate = (Path(path_value) if path_value.startswith("/") else flow_root / path_value).resolve()
        repository = ""
        legacy_roots = (
            ("product", product_root, legacy_product_prefix),
            ("management", management_root, legacy_management_prefix),
        )
        for name, root, legacy_root in (("product", product_root, None), ("management", management_root, None), *legacy_roots):
            if root is not None and candidate.is_relative_to(root.resolve()):
                repository = name
                break
            if path_value.startswith("/") and legacy_root is not None:
                try:
                    relative = Path(path_value).relative_to(legacy_root)
                except ValueError:
                    continue
                candidate = (_root(name, product_root, management_root) / relative).resolve()
                repository = name
                break
        if not repository:
            raise ValueError(f"reference is outside configured repositories: {value}")
        relative = candidate.relative_to(_root(repository, product_root, management_root)).as_posix()
    if not candidate.is_file():
        raise ValueError(f"missing reference: {value}")
    return repository, relative, fragment


def _assert_commit(root: Path, commit: str, repository: str) -> None:
    if subprocess.run(
        ["git", "-C", str(root), "cat-file", "-e", f"{commit}^{{commit}}"],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    ).returncode:
        raise ValueError(f"{repository} commit is unavailable: {commit}")


def _git_bytes(root: Path, commit: str, relative: str, repository: str) -> bytes:
    result = subprocess.run(
        ["git", "-C", str(root), "show", f"{commit}:{relative}"],
        check=False,
        capture_output=True,
    )
    if result.returncode:
        raise ValueError(f"{repository} source is missing at pinned commit: {relative}")
    return result.stdout


def migrate(
    payload: dict,
    flow_path: Path,
    product_root: Path,
    management_root: Path,
    product_commit: str,
    management_commit: str,
    legacy_product_prefix: Path | None = None,
    legacy_management_prefix: Path | None = None,
) -> dict:
    result = json.loads(json.dumps(payload))
    commits = {"product": product_commit, "management": management_commit}
    for source in result.get("sourceRefs", []):
        source_value = source["path"]
        if source.get("repository"):
            source_value = f"{URI_PREFIX}{source['repository']}/{source_value}"
        repository, relative, _ = _repository_path(
            source_value,
            flow_path.parent,
            product_root,
            management_root,
            legacy_product_prefix,
            legacy_management_prefix,
        )
        root = _root(repository, product_root, management_root)
        source["repository"] = repository
        source["path"] = relative
        source["commit"] = commits[repository]
        source["sha256"] = sha256(
            _git_bytes(root, commits[repository], relative, repository)
        )

    for step in result.get("steps", []):
        for field in ("uiRefs", "contractRefs"):
            refs = step.get(field, [])
            for index, value in enumerate(refs):
                if not is_path_reference(value):
                    continue
                repository, relative, fragment = _repository_path(
                    value,
                    flow_path.parent,
                    product_root,
                    management_root,
                    legacy_product_prefix,
                    legacy_management_prefix,
                )
                refs[index] = f"{URI_PREFIX}{repository}/{relative}{fragment}"
    return result


def migrate_domain_map(
    payload: dict,
    map_path: Path,
    product_root: Path,
    management_root: Path,
    product_commit: str,
    management_commit: str,
    legacy_product_prefix: Path | None = None,
    legacy_management_prefix: Path | None = None,
) -> dict:
    result = json.loads(json.dumps(payload))
    commits = {"product": product_commit, "management": management_commit}
    for source in result.get("sourceRefs", []):
        source_value = source["path"]
        if source.get("repository"):
            source_value = f"{URI_PREFIX}{source['repository']}/{source_value}"
        repository, relative, _ = _repository_path(
            source_value,
            map_path.parent,
            product_root,
            management_root,
            legacy_product_prefix,
            legacy_management_prefix,
        )
        root = _root(repository, product_root, management_root)
        source["repository"] = repository
        source["path"] = relative
        source["commit"] = commits[repository]
        source["sha256"] = sha256(
            _git_bytes(root, commits[repository], relative, repository)
        )
    for domain in result.get("domains", []):
        domain["decisionRefs"] = [
            _migrate_path_value(
                value,
                map_path.parent,
                product_root,
                management_root,
                legacy_product_prefix,
                legacy_management_prefix,
            )
            if is_path_reference(value) else value
            for value in domain.get("decisionRefs", [])
        ]
    for task in result.get("tasks", []):
        if is_path_reference(task.get("unitRef")):
            task["unitRef"] = _migrate_path_value(
                task["unitRef"],
                map_path.parent,
                product_root,
                management_root,
                legacy_product_prefix,
                legacy_management_prefix,
            )
    return result


def _migrate_path_value(
    value: str,
    flow_root: Path,
    product_root: Path,
    management_root: Path,
    legacy_product_prefix: Path | None,
    legacy_management_prefix: Path | None,
) -> str:
    repository, relative, fragment = _repository_path(
        value,
        flow_root,
        product_root,
        management_root,
        legacy_product_prefix,
        legacy_management_prefix,
    )
    return f"{URI_PREFIX}{repository}/{relative}{fragment}"


def _write_payload(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--domain-input", type=Path)
    parser.add_argument("--domain-output", type=Path)
    parser.add_argument("--product-root", required=True, type=Path)
    parser.add_argument("--management-root", required=True, type=Path)
    parser.add_argument("--product-commit", required=True)
    parser.add_argument("--management-commit", required=True)
    parser.add_argument("--legacy-product-prefix", type=Path)
    parser.add_argument("--legacy-management-prefix", type=Path)
    args = parser.parse_args()
    product_root = args.product_root.resolve()
    management_root = args.management_root.resolve()
    _assert_commit(product_root, args.product_commit, "product")
    _assert_commit(management_root, args.management_commit, "management")
    if bool(args.domain_input) != bool(args.domain_output):
        parser.error("--domain-input and --domain-output must be supplied together")
    payload = json.loads(args.input.read_text(encoding="utf-8"))
    migrated = migrate(
        payload,
        args.input.resolve(),
        product_root,
        management_root,
        args.product_commit,
        args.management_commit,
        args.legacy_product_prefix,
        args.legacy_management_prefix,
    )
    _write_payload(args.output, migrated)
    print(f"WROTE {args.output}")
    if args.domain_input and args.domain_output:
        domain_payload = json.loads(args.domain_input.read_text(encoding="utf-8"))
        migrated_domain = migrate_domain_map(
            domain_payload,
            args.domain_input.resolve(),
            product_root,
            management_root,
            args.product_commit,
            args.management_commit,
            args.legacy_product_prefix,
            args.legacy_management_prefix,
        )
        _write_payload(args.domain_output, migrated_domain)
        print(f"WROTE {args.domain_output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
