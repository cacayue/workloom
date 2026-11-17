import json
import unittest
from pathlib import Path


ADAPTER_ROOT = Path(__file__).resolve().parents[1]
AIDLC_ROOT = ADAPTER_ROOT.parent
CORE_ROOT = AIDLC_ROOT / "core"


class AidlcPackageContractTests(unittest.TestCase):
    def test_core_is_vendored_as_non_callable_reference(self) -> None:
        source = (CORE_ROOT / "SOURCE.md").read_text(encoding="utf-8")
        workflow = (CORE_ROOT / "WORKFLOW.md").read_text(encoding="utf-8")

        self.assertFalse((CORE_ROOT / "SKILL.md").exists())
        self.assertIn("b975d22ded51f1aecd645779c613bf6e61f61c36", source)
        self.assertIn("e49341dbeb8af82758dd85e96ed7fe9bcf38a447", source)
        self.assertIn("# AI-DLC Adaptive Software Development Workflow", workflow)
        self.assertTrue((CORE_ROOT / "references/common/question-format-guide.md").is_file())
        self.assertTrue((CORE_ROOT / "references/inception/workflow-planning.md").is_file())

    def test_adapter_frontmatter_and_openai_metadata_are_scoped(self) -> None:
        skill = (ADAPTER_ROOT / "SKILL.md").read_text(encoding="utf-8")
        metadata = (ADAPTER_ROOT / "agents/openai.yaml").read_text(encoding="utf-8")

        self.assertTrue(skill.startswith("---\nname: aidlc-codex-host-adapter\n"))
        self.assertIn("allow_implicit_invocation: false", metadata)
        self.assertIn("$aidlc-codex-host-adapter", metadata)
        self.assertIn(".gos/rd/aidlc-docs/initiatives/<initiative-id>/", skill)

    def test_golden_evals_cover_all_host_routes_and_sensitive_output(self) -> None:
        payload = json.loads(
            (ADAPTER_ROOT / "evals/evals.json").read_text(encoding="utf-8")
        )
        names = {entry["name"] for entry in payload["evals"]}

        self.assertEqual(payload["skill_name"], "aidlc-codex-host-adapter")
        self.assertEqual(
            names,
            {
                "plan-native-question",
                "default-question-pause",
                "headless-fail-closed",
                "sensitive-approved-answer",
            },
        )


if __name__ == "__main__":
    unittest.main()
