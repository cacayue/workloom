"""Portable repository-qualified source reference resolution."""
from __future__ import annotations

import hashlib
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

REPOSITORIES = {"product", "management"}
URI_PREFIX = "repo://"
COMMIT_PATTERN = re.compile(r"^[0-9a-fA-F]{40}$")


class SourceReferenceError(ValueError):
    """Raised when a persisted reference cannot be resolved safely."""


@dataclass(frozen=True)
class ResolvedReference:
    path: Path
    content: bytes
    repository: str | None = None
    relative_path: str | None = None

    @property
    def key(self) -> str:
        if self.repository and self.relative_path:
            return f"{URI_PREFIX}{self.repository}/{self.relative_path}"
        return str(self.path)


def sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _canonical_relative(value: object, label: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise SourceReferenceError(f"missing {label}")
    if value.startswith("/") or "\\" in value:
        raise SourceReferenceError(f"{label} must be repository-relative")
    parts = value.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise SourceReferenceError(f"{label} must be canonical repository-relative")
    return value


def _repository_root(repository: str, product_root: Path | None, management_root: Path | None) -> Path:
    if repository not in REPOSITORIES:
        raise SourceReferenceError(f"unsupported repository: {repository}")
    root = product_root if repository == "product" else management_root
    if root is None:
        raise SourceReferenceError(f"{repository} root is required for repository-qualified refs")
    root = root.expanduser().resolve()
    if not root.is_dir():
        raise SourceReferenceError(f"{repository} root is not a directory: {root}")
    return root


def _working_tree_reference(root: Path, relative_path: str, label: str) -> ResolvedReference:
    path = (root / relative_path).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise SourceReferenceError(f"missing {label}: {relative_path}")
    return ResolvedReference(path=path, content=path.read_bytes(), relative_path=relative_path)


def _git_pinned_reference(
    root: Path, repository: str, relative_path: str, commit: object, label: str,
) -> ResolvedReference:
    if not isinstance(commit, str) or not COMMIT_PATTERN.fullmatch(commit):
        raise SourceReferenceError(f"{label}.commit must be a full commit SHA-256 hex string")
    check = subprocess.run(
        ["git", "-C", str(root), "cat-file", "-e", f"{commit}^{{commit}}"],
        check=False, capture_output=True, text=True,
    )
    if check.returncode != 0:
        raise SourceReferenceError(f"{label}.commit is unavailable in {repository}")
    result = subprocess.run(
        ["git", "-C", str(root), "show", f"{commit}:{relative_path}"],
        check=False, capture_output=True,
    )
    if result.returncode != 0:
        raise SourceReferenceError(f"missing {label} at pinned commit: {relative_path}")
    path = (root / relative_path).resolve()
    return ResolvedReference(
        path=path, content=result.stdout, repository=repository, relative_path=relative_path,
    )


def _parse_uri(value: str, label: str) -> tuple[str, str] | None:
    if not value.startswith(URI_PREFIX):
        return None
    target = value[len(URI_PREFIX):]
    repository, separator, relative_path = target.partition("/")
    if not separator:
        raise SourceReferenceError(f"invalid {label} repository URI")
    return repository, _canonical_relative(relative_path, f"{label}.path")


def resolve_reference(
    value: object,
    base_dir: Path,
    *,
    product_root: Path | None = None,
    management_root: Path | None = None,
    label: str = "reference",
) -> ResolvedReference:
    """Resolve a path or repo:// URI; absolute persisted paths are rejected."""
    if not isinstance(value, str) or not value.strip():
        raise SourceReferenceError(f"missing {label}")
    path_value = value.split("#", 1)[0]
    parsed = _parse_uri(path_value, label)
    if parsed:
        repository, relative_path = parsed
        root = _repository_root(repository, product_root, management_root)
        reference = _working_tree_reference(root, relative_path, label)
        return ResolvedReference(
            path=reference.path,
            content=reference.content,
            repository=repository,
            relative_path=relative_path,
        )
    if path_value.startswith("/"):
        raise SourceReferenceError(
            f"{label} uses an absolute path; migrate it to repository/path coordinates"
        )
    path = (base_dir / path_value).resolve()
    if not path.is_file():
        raise SourceReferenceError(f"missing {label}: {value}")
    return ResolvedReference(path=path, content=path.read_bytes())


def resolve_source_ref(
    source: dict[str, object],
    base_dir: Path,
    *,
    product_root: Path | None = None,
    management_root: Path | None = None,
    label: str = "sourceRef",
) -> ResolvedReference:
    repository = source.get("repository")
    if repository is None:
        return resolve_reference(
            source.get("path"), base_dir, product_root=product_root,
            management_root=management_root, label=f"{label}.path",
        )
    relative_path = _canonical_relative(source.get("path"), f"{label}.path")
    root = _repository_root(str(repository), product_root, management_root)
    return _git_pinned_reference(
        root, str(repository), relative_path, source.get("commit"), label,
    )


def is_path_reference(value: object) -> bool:
    return isinstance(value, str) and (
        value.startswith("/") or value.startswith(URI_PREFIX) or "/" in value or "\\" in value
    )
