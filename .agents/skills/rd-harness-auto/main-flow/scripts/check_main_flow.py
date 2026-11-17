#!/usr/bin/env python3
"""Check a derived main flow and optional Unit companion map (no writes)."""
import argparse
import importlib.util
import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from source_reference import (  # noqa: E402
    ResolvedReference,
    SourceReferenceError,
    is_path_reference,
    resolve_reference,
    resolve_source_ref,
    sha256,
)

UNIT_SCHEMA = Path(__file__).resolve().parents[5] / "scripts/delivery-gates/shared/schemas/aidlc-execution-unit.schema.json"
DOMAIN_CHECKER_PATH = Path(__file__).with_name("check_domain_map.py")


def load_domain_checker():
    spec = importlib.util.spec_from_file_location("rd_domain_map_checker", DOMAIN_CHECKER_PATH)
    require(spec is not None and spec.loader is not None, "domain checker unavailable")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    if isinstance(path, ResolvedReference):
        return json.loads(path.content.decode("utf-8"))
    return json.loads(path.read_text(encoding="utf-8"))


def digest(path):
    if isinstance(path, ResolvedReference):
        return sha256(path.content)
    return sha256(path.read_bytes())


def strings(value):
    return isinstance(value, list) and all(isinstance(x, str) and x.strip() for x in value)


def reachable(starts, edges):
    seen, pending = set(), list(starts)
    while pending:
        node = pending.pop()
        if node not in seen:
            seen.add(node)
            pending.extend(edges[node])
    return seen


def check(
    flow_path,
    plan_path=None,
    domains_path=None,
    require_domains=False,
    product_root=None,
    management_root=None,
):
    flow = read(flow_path)
    require(type(flow.get("schemaVersion")) is int and flow["schemaVersion"] == 1, "schemaVersion must be 1")
    require(type(flow.get("revision")) is int and flow["revision"] > 0, "invalid revision")
    for field in ("initiativeId", "goal"):
        require(isinstance(flow.get(field), str) and flow[field].strip(), "missing " + field)
    sources = flow.get("sourceRefs", [])
    require({s["kind"] for s in sources} == {"pm", "ui", "contract"}, "pm/ui/contract sources required")
    require(len(sources) == 3, "exactly one source per kind required")
    for source in sources:
        try:
            path = resolve_source_ref(
                source,
                flow_path.parent,
                product_root=product_root,
                management_root=management_root,
                label=f"sourceRefs[{source['kind']}]",
            )
        except SourceReferenceError as error:
            raise ValueError(str(error)) from error
        require(digest(path) == source["sha256"], "source hash mismatch: " + source["kind"])
        if source["kind"] == "pm":
            pm = read(path)
            require(pm["initiativeId"] == flow["initiativeId"], "PM Initiative mismatch")
            acceptance = {item["id"] for item in pm["acceptanceCriteria"]}
    steps = flow.get("steps", [])
    ids = [step["id"] for step in steps]
    require(strings(ids) and ids and len(ids) == len(set(ids)), "step IDs must be nonempty and unique")
    edges = {node: [] for node in ids}
    covered = set()
    for step in steps:
        for field in ("role", "entry", "action", "result", "readback"):
            require(isinstance(step.get(field), str) and step[field].strip(), "missing step " + field)
        for field in ("acRefs", "uiRefs", "contractRefs", "testIntentRefs", "identityRefs"):
            require(strings(step.get(field)), "invalid step " + field)
        for field in ("uiRefs", "contractRefs"):
            for reference in step[field]:
                if is_path_reference(reference):
                    try:
                        resolve_reference(
                            reference,
                            flow_path.parent,
                            product_root=product_root,
                            management_root=management_root,
                            label=f"step.{field}",
                        )
                    except SourceReferenceError as error:
                        raise ValueError(str(error)) from error
        require(step["acRefs"] and step["contractRefs"] and step["testIntentRefs"], "step trace must be nonempty")
        reason = step.get("uiNotApplicableReason")
        require(step["uiRefs"] or isinstance(reason, str) and reason.strip(), "missing UI trace or reason")
        reason = step.get("identityNotApplicableReason")
        require(step["identityRefs"] or isinstance(reason, str) and reason.strip(), "missing identity trace or reason")
        covered.update(step["acRefs"])
        require(isinstance(step.get("next"), list), "next must be an array")
        for edge in step["next"]:
            require(edge["to"] in edges and isinstance(edge.get("condition"), str) and edge["condition"].strip(), "invalid edge")
            edges[step["id"]].append(edge["to"])
    for field in ("startIds", "terminalIds"):
        require(strings(flow.get(field)) and flow[field] and set(flow[field]) <= set(ids), "invalid " + field)
    require(all(not edges[node] for node in flow["terminalIds"]), "terminal has outgoing edges")
    require(reachable(flow["startIds"], edges) == set(ids), "unreachable steps")
    reverse = {node: [] for node in ids}
    for source, targets in edges.items():
        for target in targets:
            reverse[target].append(source)
    require(reachable(flow["terminalIds"], reverse) == set(ids), "steps cannot reach a terminal")
    require(isinstance(flow.get("nonVisualCoverage"), list), "nonVisualCoverage must be an array")
    for item in flow["nonVisualCoverage"]:
        require(all(isinstance(item.get(k), str) and item[k].strip() for k in ("acRef", "reason", "contractRef", "testIntentRef")), "invalid non-visual coverage")
        covered.add(item["acRef"])
    require(covered == acceptance, "AC coverage mismatch: " + str(sorted(covered ^ acceptance)))
    if require_domains and domains_path is None:
        raise ValueError("domains are required")
    if plan_path and "domainMapSha256" in read(plan_path) and domains_path is None:
        raise ValueError("plan domainMapSha256 requires --domains")
    if domains_path:
        load_domain_checker().check(
            domains_path,
            flow_path,
            plan_path,
            product_root=product_root,
            management_root=management_root,
        )
    if plan_path:
        check_plan(read(plan_path), plan_path.parent, flow_path, set(ids))
    return {"steps": len(ids), "acceptanceCriteria": len(acceptance), "planChecked": bool(plan_path), "domainsChecked": bool(domains_path)}


def check_plan(plan, root, flow_path, ids):
    require(plan.get("mainFlowSha256") == digest(flow_path), "stale mainFlowSha256")
    units, covered, paths = plan.get("units", []), set(), set()
    require(units, "missing units")
    validator = Draft202012Validator(read(UNIT_SCHEMA))
    initiative_id, unit_ids = read(flow_path)["initiativeId"], set()
    for unit in units:
        path = (root / unit["unitRef"]).resolve()
        require(path.is_file() and path not in paths, "missing or duplicate Unit file")
        document = read(path)
        error = next(validator.iter_errors(document), None)
        require(error is None, "invalid execution Unit schema: " + str(error))
        require(document["initiativeId"] == initiative_id, "Unit Initiative mismatch")
        require(document["unitId"] not in unit_ids, "duplicate unitId")
        unit_ids.add(document["unitId"])
        paths.add(path)
        require(strings(unit.get("stepIds")) and unit["stepIds"] and set(unit["stepIds"]) <= ids, "invalid Unit stepIds")
        require(unit.get("kind") in ("business", "support"), "invalid Unit kind")
        require(unit["kind"] != "support" or isinstance(unit.get("reason"), str) and unit["reason"].strip(), "support Unit needs reason")
        covered.update(unit["stepIds"])
    require(covered == ids, "unmapped steps: " + str(sorted(ids - covered)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("flow", type=Path)
    parser.add_argument("--plan", type=Path)
    parser.add_argument("--domains", type=Path)
    parser.add_argument("--require-domains", action="store_true")
    parser.add_argument("--product-root", type=Path)
    parser.add_argument("--management-root", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(check(
            args.flow,
            args.plan,
            args.domains,
            args.require_domains,
            args.product_root,
            args.management_root,
        ), ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError) as exc:
        parser.exit(1, f"MAIN_FLOW_INVALID: {exc}\n")
