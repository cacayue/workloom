import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock


ADAPTER_PATH = Path(__file__).resolve().parents[1] / "scripts" / "aidlc_codex_adapter.py"
SPEC = importlib.util.spec_from_file_location("aidlc_codex_adapter", ADAPTER_PATH)
assert SPEC and SPEC.loader
ADAPTER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ADAPTER)


class AidlcCodexAdapterTests(unittest.TestCase):
    def setUp(self) -> None:
        self.question = {
            "id": "Q-ARCH-001",
            "header": "Architecture",
            "prompt": "Which Module boundary should own the Adapter?",
            "options": [
                {
                    "id": "A",
                    "label": "Initiative scoped",
                    "impact": "Writes stay within one authorized Initiative.",
                    "recommended": True,
                },
                {
                    "id": "B",
                    "label": "Repository scoped",
                    "impact": "Writes may span multiple Initiatives.",
                    "recommended": False,
                },
            ],
        }

    @staticmethod
    def _write_json(path: Path, payload: object) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    def create_authorized_initiative(
        self, repo_root: Path, initiative_id: str = "demo"
    ) -> Path:
        artifact_base = f".gos/rd/aidlc-docs/initiatives/{initiative_id}"
        governance_base = f".gos/rd/initiatives/{initiative_id}"
        initiative_root = repo_root / artifact_base
        (initiative_root / "questions").mkdir(parents=True)
        refs = {
            "requirementsRef": f"{artifact_base}/inception/requirements.md",
            "workflowPlanRef": f"{artifact_base}/construction/workflow-plan.md",
            "unitRef": f"{artifact_base}/construction/units/unit-01.md",
            "auditRef": f"{artifact_base}/audit.md",
            "stateRef": f"{artifact_base}/aidlc-state.md",
        }
        for name, relative_path in refs.items():
            path = repo_root / relative_path
            path.parent.mkdir(parents=True, exist_ok=True)
            content = "# Audit\n" if name == "auditRef" else "fixture\n"
            path.write_text(content, encoding="utf-8")

        def artifact_ref(path: str) -> dict[str, str]:
            return {
                "path": path,
                "ownerModule": "AIDLC_ARTIFACT_MODULE",
                "revision": "rev-1",
                "validity": "ACTIVE",
            }

        initiative = {
            "initiativeId": initiative_id,
            "ownerModule": "AIDLC_ARTIFACT_MODULE",
            "revision": "rev-1",
            "requirementsRef": artifact_ref(refs["requirementsRef"]),
            "workflowPlanRef": artifact_ref(refs["workflowPlanRef"]),
            "unitRefs": [artifact_ref(refs["unitRef"])],
            "auditRef": artifact_ref(refs["auditRef"]),
            "stateRef": artifact_ref(refs["stateRef"]),
        }
        self._write_json(initiative_root / "initiative.json", initiative)

        governance_root = repo_root / governance_base
        self._write_json(
            governance_root / "governance.json",
            {
                "schemaVersion": "1.0",
                "initiativeId": initiative_id,
                "ownerModule": "RD_GOVERNANCE_MODULE",
                "revision": "rev-1",
            },
        )
        (governance_root / "timeline.jsonl").write_text("", encoding="utf-8")
        (governance_root / "decisions.jsonl").write_text("", encoding="utf-8")
        self._write_json(governance_root / "decisions.active.json", {})
        (governance_root / "checkpoints").mkdir()
        (governance_root / "reviews").mkdir()

        contract = ADAPTER._load_audit_contract()
        self._write_json(
            repo_root / ".gos/rd/aidlc-docs/manifest.json",
            contract.rebuild_manifest(repo_root),
        )
        return initiative_root

    def test_plan_route_uses_native_request_user_input_contract(self) -> None:
        result = ADAPTER.build_question_route("plan", self.question)

        self.assertEqual(result["status"], "INPUT_REQUIRED")
        self.assertEqual(result["route"], "PLAN_NATIVE_INPUT")
        self.assertEqual(result["tool"], "request_user_input")
        self.assertEqual(result["questionId"], "Q-ARCH-001")
        self.assertEqual(result["request"]["questions"][0]["id"], "q_arch_001")
        self.assertEqual(len(result["request"]["questions"][0]["options"]), 2)

    def test_default_route_exposes_stable_id_recommendation_and_pauses(self) -> None:
        result = ADAPTER.build_question_route("default", self.question)

        self.assertEqual(result["status"], "AWAITING_HUMAN")
        self.assertEqual(result["route"], "DEFAULT_QUESTION_PAUSE")
        self.assertEqual(result["action"], "PAUSE")
        self.assertEqual(result["question"]["id"], "Q-ARCH-001")
        self.assertEqual(result["question"]["recommendedOptionId"], "A")
        self.assertIn("impact", result["question"]["options"][0])

    def test_headless_route_fails_closed_without_an_approved_answer(self) -> None:
        result = ADAPTER.build_question_route("headless", self.question)

        self.assertEqual(result["status"], "BLOCKED")
        self.assertEqual(result["route"], "HEADLESS_BLOCKED")
        self.assertEqual(result["blocker"], "AIDLC_APPROVED_ANSWER_REQUIRED")
        self.assertEqual(result["questionId"], "Q-ARCH-001")
        self.assertIn("recovery", result)

    def test_rejects_ambiguous_or_invalid_question_contracts(self) -> None:
        ambiguous = json.loads(json.dumps(self.question))
        ambiguous["options"][1]["recommended"] = True
        with self.assertRaisesRegex(ADAPTER.AdapterError, "exactly one recommended"):
            ADAPTER.build_question_route("default", ambiguous)

        duplicate = json.loads(json.dumps(self.question))
        duplicate["options"][1]["id"] = "A"
        with self.assertRaisesRegex(ADAPTER.AdapterError, "option IDs"):
            ADAPTER.build_question_route("plan", duplicate)

    def test_rejects_invalid_initiative_and_question_ids(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo_root = Path(directory)
            with self.assertRaisesRegex(ADAPTER.AdapterError, "initiative-id"):
                ADAPTER.resolve_initiative_root(repo_root, "../escape")
            with self.assertRaisesRegex(ADAPTER.AdapterError, "question ID"):
                ADAPTER.persist_approved_answer(
                    repo_root,
                    "demo",
                    {**self.question, "id": "../escape"},
                    {"optionId": "A", "approvedBy": "human"},
                )

    def test_persists_only_inside_existing_authorized_initiative(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo_root = Path(directory)
            initiative_root = self.create_authorized_initiative(repo_root)

            result = ADAPTER.persist_approved_answer(
                repo_root,
                "demo",
                self.question,
                {"optionId": "A", "approvedBy": "human"},
            )

            question_path = repo_root / result["questionRef"]
            audit_path = repo_root / result["auditRef"]
            self.assertTrue(question_path.is_relative_to(initiative_root))
            self.assertEqual(audit_path, initiative_root / "audit.md")
            payload = json.loads(question_path.read_text(encoding="utf-8"))
            self.assertEqual(payload["approvedAnswer"]["optionId"], "A")
            self.assertIn("Q-ARCH-001", audit_path.read_text(encoding="utf-8"))

    def test_redacts_sensitive_answer_content_before_question_and_audit_write(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo_root = Path(directory)
            initiative_root = self.create_authorized_initiative(repo_root)

            result = ADAPTER.persist_approved_answer(
                repo_root,
                "demo",
                self.question,
                {
                    "optionId": "A",
                    "approvedBy": "human",
                    "secret": "fixture-sensitive-value",
                    "notes": "Authorization: Bearer fixture-sensitive-token",
                },
            )

            question_text = (repo_root / result["questionRef"]).read_text(
                encoding="utf-8"
            )
            audit_text = (repo_root / result["auditRef"]).read_text(encoding="utf-8")
            self.assertNotIn("fixture-sensitive", question_text)
            self.assertNotIn("fixture-sensitive", audit_text)
            self.assertIn("[REDACTED]", question_text)
            self.assertIn("[REDACTED]", audit_text)

    def test_missing_initiative_contract_fails_closed_without_writes(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo_root = Path(directory)
            with self.assertRaisesRegex(ADAPTER.AdapterError, "authorized Initiative"):
                ADAPTER.persist_approved_answer(
                    repo_root,
                    "demo",
                    self.question,
                    {"optionId": "A", "approvedBy": "human"},
                )
            self.assertFalse((repo_root / ".gos").exists())

    def test_requires_a_named_human_approver(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo_root = Path(directory)
            self.create_authorized_initiative(repo_root)

            with self.assertRaisesRegex(ADAPTER.AdapterError, "approvedBy"):
                ADAPTER.persist_approved_answer(
                    repo_root,
                    "demo",
                    self.question,
                    {"optionId": "A"},
                )

    def test_rejects_an_initiative_that_fails_the_artifact_contract(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo_root = Path(directory)
            initiative_root = self.create_authorized_initiative(repo_root)
            payload = json.loads(
                (initiative_root / "initiative.json").read_text(encoding="utf-8")
            )
            payload["ownerModule"] = "UNAUTHORIZED"
            self._write_json(initiative_root / "initiative.json", payload)

            with self.assertRaisesRegex(ADAPTER.AdapterError, "contract validation"):
                ADAPTER.persist_approved_answer(
                    repo_root,
                    "demo",
                    self.question,
                    {"optionId": "A", "approvedBy": "human"},
                )

    def test_audit_failure_rolls_back_the_question_write(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo_root = Path(directory)
            initiative_root = self.create_authorized_initiative(repo_root)
            audit_path = initiative_root / "audit.md"
            original_audit = audit_path.read_bytes()

            with mock.patch.object(
                ADAPTER, "_append_audit_event", side_effect=OSError("fixture failure")
            ):
                with self.assertRaisesRegex(ADAPTER.AdapterError, "rolled back"):
                    ADAPTER.persist_approved_answer(
                        repo_root,
                        "demo",
                        self.question,
                        {"optionId": "A", "approvedBy": "human"},
                    )

            self.assertFalse((initiative_root / "questions/Q-ARCH-001.json").exists())
            self.assertEqual(audit_path.read_bytes(), original_audit)

    def test_partial_audit_append_is_truncated_to_its_original_bytes(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            audit_path = Path(directory) / "audit.md"
            audit_path.write_bytes(b"# Audit\n")
            original_open = Path.open

            class FailingAppend:
                def __enter__(self):
                    self.stream = original_open(audit_path, "ab")
                    return self

                def write(self, content: bytes) -> int:
                    self.stream.write(content[:8])
                    self.stream.flush()
                    raise OSError("fixture partial append")

                def __exit__(self, *_args: object) -> None:
                    self.stream.close()

            def controlled_open(
                path: Path,
                mode: str = "r",
                *args: object,
                **kwargs: object,
            ):
                if path == audit_path and mode == "ab":
                    return FailingAppend()
                return original_open(path, mode, *args, **kwargs)

            with mock.patch.object(Path, "open", new=controlled_open):
                with self.assertRaisesRegex(OSError, "partial append"):
                    ADAPTER._append_audit_event(audit_path, {"event": "fixture"})

            self.assertEqual(audit_path.read_bytes(), b"# Audit\n")

    def test_audit_failure_restores_an_existing_question_record(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo_root = Path(directory)
            initiative_root = self.create_authorized_initiative(repo_root)
            question_path = initiative_root / "questions/Q-ARCH-001.json"
            question_path.write_bytes(b'{"previous":true}\n')

            with mock.patch.object(
                ADAPTER, "_append_audit_event", side_effect=OSError("fixture failure")
            ):
                with self.assertRaisesRegex(ADAPTER.AdapterError, "rolled back"):
                    ADAPTER.persist_approved_answer(
                        repo_root,
                        "demo",
                        self.question,
                        {"optionId": "A", "approvedBy": "human"},
                    )

            self.assertEqual(question_path.read_bytes(), b'{"previous":true}\n')


if __name__ == "__main__":
    unittest.main()
