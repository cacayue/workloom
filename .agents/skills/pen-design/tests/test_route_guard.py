import importlib.util
import io
import unittest
from pathlib import Path
from unittest.mock import Mock, patch


MODULE_PATH = Path(__file__).parents[1] / "scripts" / "route_guard.py"
SPEC = importlib.util.spec_from_file_location("pen_route_guard", MODULE_PATH)
assert SPEC and SPEC.loader
ROUTE_GUARD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ROUTE_GUARD)


class RouteGuardTests(unittest.TestCase):
    def test_allows_structured_headless_route(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "interactive", "--out", "candidate.pen"]
            ),
            (True, "structured", None),
        )

    def test_rejects_structured_headless_route_equals_form(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "interactive", "--out=candidate.pen"]
            ),
            (False, "structured", "HEADLESS_OUTPUT_REQUIRED"),
        )

    def test_allows_export_only_route(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "--in", "candidate.pen", "--export", "candidate.png"]
            ),
            (True, "export-only", None),
        )

    def test_rejects_export_only_route_equals_form(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                [
                    "pen",
                    "--in=candidate.pen",
                    "--export=candidate.png",
                ]
            ),
            (False, "unknown", "UNSUPPORTED_PEN_ROUTE"),
        )

    def test_rejects_prompt_agent_route(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "--out", "candidate.pen", "--prompt", "create a page"]
            ),
            (False, "agent", "WRONG_AGENT_ROUTE"),
        )

    def test_rejects_explicit_agent_route(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "--out", "candidate.pen", "--agent", "claude"]
            ),
            (False, "agent", "WRONG_AGENT_ROUTE"),
        )

    def test_rejects_equals_form_agent_route(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "--out", "candidate.pen", "--agent=claude"]
            ),
            (False, "agent", "WRONG_AGENT_ROUTE"),
        )

    def test_rejects_agent_flag_after_interactive_subcommand(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                [
                    "pen",
                    "interactive",
                    "--out",
                    "candidate.pen",
                    "--model=claude-opus-4-6",
                ]
            ),
            (False, "agent", "WRONG_AGENT_ROUTE"),
        )

    def test_rejects_agent_only_operational_flag(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                [
                    "pen",
                    "interactive",
                    "--out",
                    "candidate.pen",
                    "--verbose-mcp",
                ]
            ),
            (False, "agent", "WRONG_AGENT_ROUTE"),
        )

    def test_requires_headless_output(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(["pen", "interactive"]),
            (False, "structured", "HEADLESS_OUTPUT_REQUIRED"),
        )

    def test_rejects_headless_output_without_value(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(["pen", "interactive", "--out"]),
            (False, "structured", "INVALID_ROUTE_ARGUMENTS"),
        )

    def test_rejects_headless_output_followed_by_an_option(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "interactive", "--out", "--in", "source.pen"]
            ),
            (False, "structured", "INVALID_ROUTE_ARGUMENTS"),
        )

    def test_rejects_export_without_value(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "--in", "candidate.pen", "--export"]
            ),
            (False, "export-only", "INVALID_ROUTE_ARGUMENTS"),
        )

    def test_rejects_interactive_app_route(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                [
                    "pen",
                    "interactive",
                    "--out",
                    "candidate.pen",
                    "--app",
                    "desktop",
                ]
            ),
            (False, "app", "UNSUPPORTED_PEN_ROUTE"),
        )

    def test_rejects_interactive_app_route_equals_form(self) -> None:
        self.assertEqual(
            ROUTE_GUARD.classify_route(
                ["pen", "interactive", "--out", "candidate.pen", "--app=desktop"]
            ),
            (False, "app", "UNSUPPORTED_PEN_ROUTE"),
        )

    def test_execute_runs_only_an_allowed_command(self) -> None:
        executor = Mock()
        with patch("sys.stdout", new_callable=io.StringIO):
            result = ROUTE_GUARD.main(
                [
                    "route_guard.py",
                    "--execute",
                    "--",
                    "pen",
                    "interactive",
                    "--out",
                    "candidate.pen",
                ],
                exec_command=executor,
            )

        self.assertEqual(result, 0)
        executor.assert_called_once_with(
            "pen", ["pen", "interactive", "--out", "candidate.pen"]
        )

    def test_execute_never_runs_a_rejected_command(self) -> None:
        executor = Mock()
        with patch("sys.stdout", new_callable=io.StringIO):
            result = ROUTE_GUARD.main(
                [
                    "route_guard.py",
                    "--execute",
                    "--",
                    "pen",
                    "--out",
                    "candidate.pen",
                    "--prompt",
                    "create a page",
                ],
                exec_command=executor,
            )

        self.assertEqual(result, 2)
        executor.assert_not_called()

    def test_execute_never_runs_a_command_with_a_missing_path(self) -> None:
        executor = Mock()
        with patch("sys.stdout", new_callable=io.StringIO):
            result = ROUTE_GUARD.main(
                [
                    "route_guard.py",
                    "--execute",
                    "--",
                    "pen",
                    "interactive",
                    "--out",
                ],
                exec_command=executor,
            )

        self.assertEqual(result, 2)
        executor.assert_not_called()


if __name__ == "__main__":
    unittest.main()
