#!/usr/bin/env python3
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ARTIFACT_ROOT = Path(".gos/rd/aidlc-docs")
INITIATIVE_ID = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
QUESTION_ID = re.compile(r"^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$")
HOST_MODES = {"plan", "default", "headless"}


class AdapterError(ValueError):
    pass


def _repository_source_root() -> Path:
    return Path(__file__).resolve().parents[5]


def _load_audit_contract() -> Any:
    contract_path = (
        _repository_source_root()
        / "scripts"
        / "delivery-gates"
        / "shared"
        / "scripts"
        / "validate_aidlc_artifact_contract.py"
    )
    spec = importlib.util.spec_from_file_location(
        "aidlc_artifact_contract_for_host_adapter", contract_path
    )
    if spec is None or spec.loader is None:
        raise AdapterError(f"unable to load audit safety contract: {contract_path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _require_text(value: object, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise AdapterError(f"{field} must be a non-empty string")
    return value.strip()


def validate_question(question: dict[str, Any]) -> dict[str, Any]:
    question_id = _require_text(question.get("id"), "question ID")
    if not QUESTION_ID.fullmatch(question_id):
        raise AdapterError("question ID must use stable uppercase dash-separated tokens")

    header = _require_text(question.get("header"), "question header")
    if len(header) > 12:
        raise AdapterError("question header must be 12 characters or fewer")
    prompt = _require_text(question.get("prompt"), "question prompt")

    options = question.get("options")
    if not isinstance(options, list) or not 2 <= len(options) <= 3:
        raise AdapterError("questions require two or three mutually exclusive options")

    normalized_options: list[dict[str, Any]] = []
    option_ids: list[str] = []
    recommended_count = 0
    for option in options:
        if not isinstance(option, dict):
            raise AdapterError("question options must be objects")
        option_id = _require_text(option.get("id"), "option ID")
        label = _require_text(option.get("label"), "option label")
        if len(label.split()) > 4:
            raise AdapterError("option labels must use four words or fewer")
        impact = _require_text(option.get("impact"), "option impact")
        recommended = option.get("recommended") is True
        recommended_count += int(recommended)
        option_ids.append(option_id)
        normalized_options.append(
            {
                "id": option_id,
                "label": label,
                "impact": impact,
                "recommended": recommended,
            }
        )

    if len(option_ids) != len(set(option_ids)):
        raise AdapterError("option IDs must be unique")
    if recommended_count != 1:
        raise AdapterError("questions require exactly one recommended option")

    return {
        "id": question_id,
        "header": header,
        "prompt": prompt,
        "options": normalized_options,
    }


def build_question_route(
    host_mode: str,
    question: dict[str, Any],
) -> dict[str, Any]:
    if host_mode not in HOST_MODES:
        raise AdapterError(f"unsupported host mode: {host_mode}")
    normalized = validate_question(question)
    recommended = next(
        option for option in normalized["options"] if option["recommended"]
    )

    if host_mode == "plan":
        return {
            "status": "INPUT_REQUIRED",
            "route": "PLAN_NATIVE_INPUT",
            "tool": "request_user_input",
            "questionId": normalized["id"],
            "request": {
                "questions": [
                    {
                        "header": normalized["header"],
                        "id": normalized["id"].lower().replace("-", "_"),
                        "question": normalized["prompt"],
                        "options": [
                            {
                                "label": (
                                    f"{option['label']} (Recommended)"
                                    if option["recommended"]
                                    else option["label"]
                                ),
                                "description": option["impact"],
                            }
                            for option in normalized["options"]
                        ],
                    }
                ]
            },
        }

    if host_mode == "default":
        return {
            "status": "AWAITING_HUMAN",
            "route": "DEFAULT_QUESTION_PAUSE",
            "action": "PAUSE",
            "question": {
                **normalized,
                "recommendedOptionId": recommended["id"],
            },
        }

    return {
        "status": "BLOCKED",
        "route": "HEADLESS_BLOCKED",
        "blocker": "AIDLC_APPROVED_ANSWER_REQUIRED",
        "questionId": normalized["id"],
        "recovery": {
            "action": "SUPPLY_APPROVED_ANSWER",
            "requiredFields": ["questionId", "optionId", "approvedBy"],
        },
    }


def resolve_initiative_root(repo_root: Path, initiative_id: str) -> Path:
    if not INITIATIVE_ID.fullmatch(initiative_id):
        raise AdapterError(
            "initiative-id must use lowercase letters, digits and single dashes"
        )
    repository = repo_root.resolve()
    artifact_root = (repository / ARTIFACT_ROOT).resolve()
    try:
        artifact_root.relative_to(repository)
    except ValueError as exc:
        raise AdapterError("AIDLC artifact root escapes the repository") from exc
    initiative_root = (artifact_root / "initiatives" / initiative_id).resolve()
    try:
        initiative_root.relative_to(artifact_root / "initiatives")
    except ValueError as exc:
        raise AdapterError("Initiative root escapes the AIDLC artifact root") from exc
    return initiative_root


def _atomic_write_json(path: Path, payload: dict[str, Any]) -> None:
    content = (
        json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    ).encode("utf-8")
    _atomic_write_bytes(path, content)


def _atomic_write_bytes(path: Path, content: bytes) -> None:
    handle, temporary_name = tempfile.mkstemp(
        prefix=f".{path.name}.", suffix=".tmp", dir=path.parent
    )
    temporary_path = Path(temporary_name)
    try:
        with os.fdopen(handle, "wb") as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        temporary_path.replace(path)
    finally:
        temporary_path.unlink(missing_ok=True)


def _append_audit_event(audit_path: Path, event: dict[str, Any]) -> None:
    original_size = audit_path.stat().st_size
    content = (
        "\n## AIDLC Question Approved\n\n```json\n"
        + json.dumps(event, ensure_ascii=False, sort_keys=True)
        + "\n```\n"
    ).encode("utf-8")
    try:
        with audit_path.open("ab") as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
    except Exception:
        with audit_path.open("r+b") as stream:
            stream.truncate(original_size)
            stream.flush()
            os.fsync(stream.fileno())
        raise


def _restore_question(path: Path, previous: bytes | None) -> None:
    if previous is None:
        path.unlink(missing_ok=True)
    else:
        _atomic_write_bytes(path, previous)


def persist_approved_answer(
    repo_root: Path,
    initiative_id: str,
    question: dict[str, Any],
    approved_answer: dict[str, Any],
) -> dict[str, str]:
    normalized = validate_question(question)
    if not QUESTION_ID.fullmatch(normalized["id"]):
        raise AdapterError("invalid question ID")
    if not isinstance(approved_answer, dict):
        raise AdapterError("approved answer must be an object")
    option_id = _require_text(approved_answer.get("optionId"), "approved optionId")
    _require_text(approved_answer.get("approvedBy"), "approvedBy")
    valid_option_ids = {option["id"] for option in normalized["options"]}
    if option_id not in valid_option_ids:
        raise AdapterError("approved optionId is not present in the question")

    initiative_root = resolve_initiative_root(repo_root, initiative_id)
    questions_root = initiative_root / "questions"
    audit_path = initiative_root / "audit.md"
    if not (
        initiative_root.is_dir()
        and (initiative_root / "initiative.json").is_file()
        and questions_root.is_dir()
        and audit_path.is_file()
    ):
        raise AdapterError("authorized Initiative contract is missing or incomplete")
    try:
        questions_root.resolve().relative_to(initiative_root)
        audit_path.resolve().relative_to(initiative_root)
    except ValueError as exc:
        raise AdapterError("Initiative question or audit path escapes its root") from exc

    audit_contract = _load_audit_contract()
    try:
        audit_contract.validate_repository_contract(repo_root.resolve())
    except audit_contract.ContractError as exc:
        raise AdapterError(
            f"authorized Initiative contract validation failed: {exc}"
        ) from exc
    manifest = json.loads(
        (repo_root.resolve() / ARTIFACT_ROOT / "manifest.json").read_text(
            encoding="utf-8"
        )
    )
    if initiative_id not in {
        entry.get("initiativeId") for entry in manifest.get("initiatives", [])
    }:
        raise AdapterError("authorized Initiative is absent from the AIDLC manifest")

    safe_question = audit_contract.redact_audit_payload(normalized)
    safe_answer = audit_contract.redact_audit_payload(approved_answer)
    audit_contract.assert_audit_payload_safe(safe_question)
    audit_contract.assert_audit_payload_safe(safe_answer)
    approved_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    record = {
        "schemaVersion": "1.0",
        "initiativeId": initiative_id,
        "question": safe_question,
        "approvedAnswer": safe_answer,
        "approvedAt": approved_at,
    }
    audit_contract.assert_audit_payload_safe(record)

    question_path = questions_root / f"{normalized['id']}.json"
    audit_event = {
        "event": "aidlc-question-approved",
        "initiativeId": initiative_id,
        "questionId": normalized["id"],
        "approvedAnswer": safe_answer,
        "approvedAt": approved_at,
    }
    audit_contract.assert_audit_payload_safe(audit_event)
    previous_question = question_path.read_bytes() if question_path.is_file() else None
    _atomic_write_json(question_path, record)
    try:
        _append_audit_event(audit_path, audit_event)
    except Exception as exc:
        try:
            _restore_question(question_path, previous_question)
        except Exception as rollback_exc:
            raise AdapterError(
                "audit append failed and question rollback failed"
            ) from rollback_exc
        raise AdapterError("audit append failed; question write was rolled back") from exc

    repository = repo_root.resolve()
    return {
        "questionRef": question_path.relative_to(repository).as_posix(),
        "auditRef": audit_path.relative_to(repository).as_posix(),
    }


def _load_object(path: Path) -> dict[str, Any]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise AdapterError(f"expected JSON object: {path}")
    return payload


def main() -> int:
    parser = argparse.ArgumentParser(description="Codex Host Adapter for AIDLC")
    subparsers = parser.add_subparsers(dest="command", required=True)

    route_parser = subparsers.add_parser("route")
    route_parser.add_argument("--host-mode", choices=sorted(HOST_MODES), required=True)
    route_parser.add_argument("--question-file", type=Path, required=True)

    persist_parser = subparsers.add_parser("persist")
    persist_parser.add_argument("--repo-root", type=Path, required=True)
    persist_parser.add_argument("--initiative-id", required=True)
    persist_parser.add_argument("--question-file", type=Path, required=True)
    persist_parser.add_argument("--answer-file", type=Path, required=True)

    args = parser.parse_args()
    if args.command == "route":
        result = build_question_route(
            args.host_mode,
            _load_object(args.question_file),
        )
    else:
        result = persist_approved_answer(
            args.repo_root,
            args.initiative_id,
            _load_object(args.question_file),
            _load_object(args.answer_file),
        )
    print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
