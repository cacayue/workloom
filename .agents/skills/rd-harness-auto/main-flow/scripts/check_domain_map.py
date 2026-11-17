#!/usr/bin/env python3
"""Validate the machine-readable RD domain delivery map without writing files."""

import argparse
import json
import re
import sys
from pathlib import Path

from jsonschema import Draft202012Validator

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from source_reference import (  # noqa: E402
    ResolvedReference,
    SourceReferenceError,
    resolve_reference,
    resolve_source_ref,
    sha256,
)


UNIT_SCHEMA = Path(__file__).resolve().parents[5] / "scripts/delivery-gates/shared/schemas/aidlc-execution-unit.schema.json"
STATUSES = {"CURRENT", "PROPOSED", "ACCEPTED"}
KINDS = {"query", "command", "event"}
PHASES = {"scaffold", "backend", "frontend", "integration"}
PHASE_ORDER = {"scaffold": 0, "backend": 1, "frontend": 2, "integration": 3}
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def digest(path):
    if isinstance(path, ResolvedReference):
        return sha256(path.content)
    return sha256(path.read_bytes())


def strings(value, *, allow_empty=False):
    return isinstance(value, list) and all(
        isinstance(item, str) and (allow_empty or item.strip()) for item in value
    )


def identifier(value, label):
    require(isinstance(value, str) and ID_RE.fullmatch(value), f"invalid {label}")


def resolve_ref(root, value, label, *, product_root=None, management_root=None):
    try:
        return resolve_reference(
            value,
            root,
            product_root=product_root,
            management_root=management_root,
            label=label,
        )
    except SourceReferenceError as error:
        raise ValueError(str(error)) from error


def ref_path(value):
    return value.split("#", 1)[0] if isinstance(value, str) else value


def normalize_pattern(value, label):
    require(isinstance(value, str) and value.strip(), f"missing {label}")
    require("\\" not in value and not value.startswith("/"), f"invalid {label}: {value}")
    parts = value.split("/")
    require(all(part not in ("", ".", "..") for part in parts if part != "**"), f"path escape in {label}: {value}")
    require(value != "**", f"invalid {label}: {value}")
    return "/".join(parts)


def pattern_subset(task_pattern, allowed_pattern):
    """Conservative subset relation for exact paths and a terminal /** prefix."""
    task_parts = task_pattern.split("/")
    allowed_parts = allowed_pattern.split("/")
    task_wild = task_parts[-1] == "**"
    allowed_wild = allowed_parts[-1] == "**"
    if allowed_wild:
        prefix = allowed_parts[:-1]
        return task_parts[: len(prefix)] == prefix
    return not task_wild and task_parts == allowed_parts


def validate_source_refs(path, source_refs, *, product_root=None, management_root=None):
    require(isinstance(source_refs, list) and source_refs, "sourceRefs must be a nonempty array")
    result = {}
    for index, source in enumerate(source_refs):
        require(isinstance(source, dict), f"invalid sourceRefs[{index}]")
        try:
            source_path = resolve_source_ref(
                source,
                path.parent,
                product_root=product_root,
                management_root=management_root,
                label=f"sourceRefs[{index}]",
            )
        except SourceReferenceError as error:
            raise ValueError(str(error)) from error
        sha = source.get("sha256")
        require(isinstance(sha, str) and re.fullmatch(r"[0-9a-fA-F]{64}", sha), f"invalid sourceRefs[{index}].sha256")
        if source.get("repository") is not None:
            require(digest(source_path).lower() == sha.lower(), f"source hash mismatch: {source.get("path")}")
        require(source_path.key not in result, f"duplicate sourceRef: {source.get("path")}")
        result[source_path.key] = sha.lower()
        result[str(source_path.path)] = sha.lower()
    return result


def validate_domain(domain, index):
    require(isinstance(domain, dict), f"invalid domains[{index}]")
    identifier(domain.get("id"), f"domains[{index}].id")
    require(domain.get("status") in STATUSES, f"invalid domain status: {domain.get('id')}")
    require(isinstance(domain.get("responsibility"), str) and domain["responsibility"].strip(), f"missing responsibility: {domain.get('id')}")
    for field in ("facts", "invariants", "decisionRefs", "backendPaths", "frontendPaths", "hostRefs"):
        require(strings(domain.get(field)), f"invalid {field}: {domain.get('id')}")
        for value in domain[field]:
            if field.endswith("Paths"):
                normalize_pattern(value, f"{domain['id']}.{field}")
    if domain["status"] == "ACCEPTED":
        require(domain["decisionRefs"], f"ACCEPTED domain needs decisionRefs: {domain['id']}")
    if not domain["frontendPaths"]:
        reason = domain.get("frontendNotApplicableReason")
        require(isinstance(reason, str) and reason.strip(), f"missing frontendNotApplicableReason: {domain['id']}")


def validate_decision_refs(domains, source_paths, map_root, *, product_root=None, management_root=None):
    for domain in domains:
        for ref in domain["decisionRefs"]:
            decision_path = resolve_ref(
                map_root,
                ref,
                f"decisionRef: {ref}",
                product_root=product_root,
                management_root=management_root,
            )
            require(
                decision_path.key in source_paths or str(decision_path.path) in source_paths,
                f"decisionRef is not hash-bound in sourceRefs: {ref_path(ref)}",
            )


def validate_interactions(interactions, domain_ids):
    require(isinstance(interactions, list), "interactions must be an array")
    for index, interaction in enumerate(interactions):
        require(isinstance(interaction, dict), f"invalid interactions[{index}]")
        for field in ("from", "to", "failureOwner"):
            require(interaction.get(field) in domain_ids, f"unknown interaction {field}: {interaction.get(field)}")
        require(interaction.get("kind") in KINDS, f"invalid interaction kind: {interaction.get('kind')}")
        for field in ("contractRef", "recovery"):
            require(isinstance(interaction.get(field), str) and interaction[field].strip(), f"missing interaction {field}")


def validate_unit(path, initiative_id, validator):
    require(path.is_file(), f"missing Unit file: {path}")
    document = read(path)
    error = next(validator.iter_errors(document), None)
    require(error is None, "invalid execution Unit schema: " + str(error))
    require(document["initiativeId"] == initiative_id, "Unit Initiative mismatch")
    return document


def validate_task(
    task,
    index,
    domain_by_id,
    initiative_id,
    flow_steps,
    source_paths,
    map_root,
    validator,
    *,
    product_root=None,
    management_root=None,
):
    require(isinstance(task, dict), f"invalid tasks[{index}]")
    for field in ("id", "domainId", "unitRef", "phase"):
        require(isinstance(task.get(field), str) and task[field].strip(), f"missing task {field}")
    identifier(task["id"], f"tasks[{index}].id")
    require(task["domainId"] in domain_by_id, f"unknown task domain: {task['domainId']}")
    require(task["phase"] in PHASES, f"invalid task phase: {task['phase']}")
    require(strings(task.get("stepIds")) and task["stepIds"], f"invalid task stepIds: {task['id']}")
    require(set(task["stepIds"]) <= flow_steps, f"unknown task step: {task['id']}")
    require(strings(task.get("dependsOn")), f"invalid task dependsOn: {task['id']}")
    for field in ("paths", "skillRefs", "doneCriteria", "testIntentRefs", "evidenceRequired"):
        require(strings(task.get(field)) and task[field], f"invalid task {field}: {task['id']}")
    task_paths = [normalize_pattern(value, f"task {task['id']}.paths") for value in task["paths"]]
    unit_reference = resolve_ref(
        map_root,
        task["unitRef"],
        f"task {task['id']}.unitRef",
        product_root=product_root,
        management_root=management_root,
    )
    unit_path = unit_reference.path
    require(
        unit_reference.key in source_paths or str(unit_path) in source_paths,
        f"Task Unit file is not hash-bound in sourceRefs: {task['unitRef']}",
    )
    unit = validate_unit(unit_path, initiative_id, validator)
    allowed = [normalize_pattern(value, f"Unit {unit['unitId']}.allowedPaths") for value in unit["allowedPaths"]]
    for task_path in task_paths:
        require(any(pattern_subset(task_path, allowed_path) for allowed_path in allowed), f"task path outside Unit allowedPaths: {task['id']} -> {task_path}")
        domain = domain_by_id[task["domainId"]]
        if task["phase"] == "backend":
            domain_paths = domain["backendPaths"]
        elif task["phase"] == "frontend":
            domain_paths = domain["frontendPaths"]
        else:
            domain_paths = domain["backendPaths"] + domain["frontendPaths"]
        require(any(pattern_subset(task_path, domain_path) for domain_path in domain_paths), f"task path outside domain paths: {task['id']} -> {task_path}")
    return unit_path


def validate_dag(tasks, task_ids):
    edges = {task_id: [] for task_id in task_ids}
    for task in tasks:
        for dependency in task["dependsOn"]:
            require(dependency in task_ids, f"unknown task dependency: {dependency}")
            edges[dependency].append(task["id"])
    indegree = {task_id: 0 for task_id in task_ids}
    for targets in edges.values():
        for target in targets:
            indegree[target] += 1
    queue = [task_id for task_id, degree in indegree.items() if degree == 0]
    visited = 0
    while queue:
        current = queue.pop()
        visited += 1
        for target in edges[current]:
            indegree[target] -= 1
            if indegree[target] == 0:
                queue.append(target)
    require(visited == len(task_ids), "task dependency cycle")


def dependency_reaches(task_id, targets, task_by_id):
    seen = set()
    pending = list(task_by_id[task_id]["dependsOn"])
    while pending:
        current = pending.pop()
        if current in seen:
            continue
        seen.add(current)
        if current in targets:
            return True
        pending.extend(task_by_id[current]["dependsOn"])
    return False


def validate_phase_dependencies(tasks, task_ids):
    task_by_id = {task["id"]: task for task in tasks}
    by_domain = {}
    for task in tasks:
        by_domain.setdefault(task["domainId"], {}).setdefault(task["phase"], set()).add(task["id"])
        exception = task.get("dependencyExceptionReason")
        require(exception is None or isinstance(exception, str) and exception.strip(), f"invalid dependencyExceptionReason: {task['id']}")

    for task in tasks:
        same_domain = by_domain[task["domainId"]]
        exception = bool(task.get("dependencyExceptionReason"))
        for dependency in task["dependsOn"]:
            if task_by_id[dependency]["domainId"] == task["domainId"]:
                require(
                    PHASE_ORDER[task_by_id[dependency]["phase"]] <= PHASE_ORDER[task["phase"]] or exception,
                    f"task phase dependency moves backward: {task['id']} -> {dependency}",
                )

        required_phases = []
        if task["phase"] == "backend" and same_domain.get("scaffold"):
            required_phases = ["scaffold"]
        elif task["phase"] == "frontend" and same_domain.get("backend"):
            required_phases = ["backend"]
        elif task["phase"] == "integration":
            required_phases = [phase for phase in ("backend", "frontend") if same_domain.get(phase)]
        for phase in required_phases:
            require(
                exception or dependency_reaches(task["id"], same_domain[phase], task_by_id),
                f"task phase dependency missing: {task['id']} requires {phase}",
            )


def check(domains_path, flow_path, plan_path=None, *, product_root=None, management_root=None):
    """Validate a domain map against its Main Flow and optional Workflow Plan."""
    domain_map = read(domains_path)
    flow = read(flow_path)
    require(type(domain_map.get("schemaVersion")) is int and domain_map["schemaVersion"] == 1, "schemaVersion must be 1")
    initiative_id = domain_map.get("initiativeId")
    require(isinstance(initiative_id, str) and initiative_id.strip(), "missing initiativeId")
    require(flow.get("initiativeId") == initiative_id, "domain map Initiative mismatch")
    require(domain_map.get("mainFlowSha256") == digest(flow_path), "stale mainFlowSha256")

    source_paths = validate_source_refs(
        domains_path,
        domain_map.get("sourceRefs"),
        product_root=product_root,
        management_root=management_root,
    )
    flow_steps = {step["id"] for step in flow.get("steps", [])}
    plan = read(plan_path) if plan_path else None
    if plan is not None:
        require(plan.get("mainFlowSha256") == digest(flow_path), "stale mainFlowSha256")
        require(plan.get("domainMapSha256") == digest(domains_path), "stale domainMapSha256")
    domains = domain_map.get("domains")
    require(isinstance(domains, list) and domains, "domains must be a nonempty array")
    domain_by_id = {}
    for index, domain in enumerate(domains):
        validate_domain(domain, index)
        require(domain["id"] not in domain_by_id, f"duplicate domain id: {domain['id']}")
        domain_by_id[domain["id"]] = domain
    validate_decision_refs(
        domains,
        source_paths,
        domains_path.parent,
        product_root=product_root,
        management_root=management_root,
    )
    validate_interactions(domain_map.get("interactions"), set(domain_by_id))

    tasks = domain_map.get("tasks")
    require(isinstance(tasks, list), "tasks must be an array")
    task_ids = set()
    validator = Draft202012Validator(read(UNIT_SCHEMA))
    task_units = {}
    for index, task in enumerate(tasks):
        task_units[task.get("id")] = validate_task(
            task,
            index,
            domain_by_id,
            initiative_id,
            flow_steps,
            source_paths,
            domains_path.parent,
            validator,
            product_root=product_root,
            management_root=management_root,
        )
        require(task["id"] not in task_ids, f"duplicate task id: {task['id']}")
        task_ids.add(task["id"])
    validate_dag(tasks, task_ids)
    validate_phase_dependencies(tasks, task_ids)

    if plan is not None:
        plan_units = plan.get("units")
        require(isinstance(plan_units, list) and plan_units, "missing plan units")
        plan_unit_paths = set()
        plan_unit_steps = {}
        plan_step_ids = set()
        for index, item in enumerate(plan_units):
            require(isinstance(item, dict), f"invalid plan units[{index}]")
            unit_path = resolve_ref(
                plan_path.parent,
                item.get("unitRef"),
                f"plan units[{index}].unitRef",
                product_root=product_root,
                management_root=management_root,
            ).path
            require(strings(item.get("stepIds")) and item["stepIds"], f"invalid plan units[{index}].stepIds")
            require(set(item["stepIds"]) <= flow_steps, f"unknown plan step: {item['stepIds']}")
            require(unit_path not in plan_unit_steps, f"duplicate plan Unit file: {item['unitRef']}")
            plan_unit_paths.add(unit_path)
            plan_unit_steps[unit_path] = set(item["stepIds"])
            plan_step_ids.update(item.get("stepIds", []))
        task_unit_paths = set(task_units.values())
        require(plan_unit_paths == task_unit_paths, "plan Unit and domain task coverage mismatch")
        task_steps = {step_id for task in tasks for step_id in task["stepIds"]}
        require(plan_step_ids <= task_steps, "plan step not covered by domain task")
        for task in tasks:
            require(set(task["stepIds"]) <= plan_unit_steps[task_units[task["id"]]], f"task step outside its plan Unit: {task['id']}")
            status = domain_by_id[task["domainId"]]["status"]
            require(status == "ACCEPTED", f"{status} domain task owner: {task['domainId']}")

    return {
        "domains": len(domains),
        "interactions": len(domain_map["interactions"]),
        "tasks": len(tasks),
        "planChecked": bool(plan_path),
    }


def check_domain_map(domains_path, flow_path, plan_path=None, *, product_root=None, management_root=None):
    """Named alias for callers that prefer an explicit checker name."""
    return check(
        domains_path,
        flow_path,
        plan_path,
        product_root=product_root,
        management_root=management_root,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("domains", type=Path)
    parser.add_argument("--main-flow", required=True, type=Path)
    parser.add_argument("--plan", type=Path)
    parser.add_argument("--product-root", type=Path)
    parser.add_argument("--management-root", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(check(
            args.domains,
            args.main_flow,
            args.plan,
            product_root=args.product_root,
            management_root=args.management_root,
        ), ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError, json.JSONDecodeError) as exc:
        parser.exit(1, f"DOMAIN_MAP_INVALID: {exc}\n")
