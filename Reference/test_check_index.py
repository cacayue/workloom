"""Run with python3 -m unittest discover -s Reference -p 'test_*.py' -v."""
import contextlib
import importlib.util
import io
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('check_index', Path(__file__).with_name('check-index.py'))
CHECK = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CHECK)
PROJECT = Path(__file__).resolve().parents[1]


class IndexTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.old_root, self.old_index = CHECK.ROOT, CHECK.INDEX
        CHECK.ROOT, CHECK.INDEX = self.root, self.root / 'README.md'
        self.addCleanup(self.restore)
        self.row = '| [demo](agents/demo/) | 示例 | [a/b](https://github.com/a/b) | [说明](catalog/agents/demo/README.md) | — |'
        self.text = '# 索引\n共 1 个\n## 分组一览\n| 运行时 | [`agents/`](agents/) | 1 | 示例 |\n## 运行时（1）\n' + self.row + '\n'
        CHECK.INDEX.write_text(self.text)
        entry = self.root / 'catalog/agents/demo'
        entry.mkdir(parents=True)
        (entry / 'README.md').write_text('参考提交：`' + 'a' * 40 + '`\n[快照](upstream-README.md)\n')
        (entry / 'upstream-README.md').write_text('# Demo\n')

    def restore(self):
        CHECK.ROOT, CHECK.INDEX = self.old_root, self.old_index

    def run_check(self, catalog=False):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            status = CHECK.main(catalog)
        return status, output.getvalue()

    def test_catalog_without_sources(self):
        self.assertEqual(self.run_check(True)[0], 0)

    def test_strict_requires_sources(self):
        self.assertEqual(self.run_check()[0], 1)

    def test_strict_with_sources_and_catalog(self):
        (self.root / 'agents/demo').mkdir(parents=True)
        self.assertEqual(self.run_check()[0], 0)

    def test_python_cache_is_not_a_source_group(self):
        (self.root / 'agents/demo').mkdir(parents=True)
        (self.root / '__pycache__').mkdir()
        self.assertEqual(self.run_check()[0], 0)

    def test_unregistered_source_fails_strict(self):
        (self.root / 'agents/demo').mkdir(parents=True)
        (self.root / 'agents/extra').mkdir()
        self.assertIn('目录未登记', self.run_check()[1])

    def test_missing_description_fails_catalog(self):
        (self.root / 'catalog/agents/demo/README.md').unlink()
        self.assertEqual(self.run_check(True)[0], 1)

    def test_missing_snapshot_fails_catalog(self):
        (self.root / 'catalog/agents/demo/upstream-README.md').unlink()
        self.assertEqual(self.run_check(True)[0], 1)

    def test_missing_revision_fails_catalog(self):
        (self.root / 'catalog/agents/demo/README.md').write_text('# Demo')
        self.assertEqual(self.run_check(True)[0], 1)

    def test_duplicate_registration(self):
        CHECK.INDEX.write_text(self.text + self.row + '\n')
        self.assertIn('重复登记', self.run_check(True)[1])

    def test_wrong_total(self):
        CHECK.INDEX.write_text(self.text.replace('共 1 个', '共 2 个'))
        self.assertEqual(self.run_check(True)[0], 1)

    def test_broken_catalog_link(self):
        p = self.root / 'catalog/agents/demo/README.md'
        p.write_text(p.read_text() + '[坏链接](missing.md)')
        self.assertIn('catalog 链接失效', self.run_check(True)[1])

    def test_missing_index_is_clean_failure(self):
        CHECK.INDEX.unlink()
        self.assertEqual(self.run_check(True)[0], 1)

    def test_standalone_project_keeps_original_path(self):
        text = '# 索引\n共 1 个\n## 分组一览\n| 独立 | [`./`](./) | 1 | 保留原路径 |\n## 独立（1）\n'
        text += self.row.replace('agents/demo/', 'demo/').replace('catalog/demo/', 'catalog/standalone/demo/')
        CHECK.INDEX.write_text(text)
        shutil.move(str(self.root / 'catalog/agents'), str(self.root / 'catalog/standalone'))
        (self.root / 'demo').mkdir()
        self.assertEqual(self.run_check()[0], 0)


class IgnoreTests(unittest.TestCase):
    def test_selected_sources_and_private_artifacts(self):
        visible = ['artifacts/README.md', 'artifacts/AGENTS.md', 'AGENTS.md', '.gitignore', 'Reference/README.md', 'Reference/check-index.py',
                   'Reference/test_check_index.py', 'Reference/catalog/agents/demo/README.md',
                   'Reference/catalog/agents/demo/upstream-LICENSE', 'SourceProject/README.md',
                   'SourceProject/AGENTS.md', 'SourceProject/SOURCES.md', 'SourceProject/MIGRATION.md',
                   'SourceProject/handbook/original/AGENTS.source.md', 'SourceProject/workflows/templates/decision.md',
                   'SourceProject/skills/example.source.md', 'SourceProject/tooling/repo/scripts/skills/validate-skills.test.cjs',
                   'SourceProject/examples/README.md', '.agents/skills/rd-harness-auto/SKILL.md',
                   '.agents/skills/gstack/test/fixture.ts', '.env.example']
        ignored = ['artifacts/issue-1/run/log.json', 'Reference/agent-runtimes/demo/README.md', 'Reference/openpencil/README.md',
                   'Reference/new-large-clone/README.md', 'SourceProject/.config/testing.json',
                   'SourceProject/.gos/run.json', 'SourceProject/docs2/README.md',
                   'SourceProject/.agents/skills/SKILL.md', '.local/report.json', '.aws/credentials',
                   '.agents/skills/gstack/node_modules/pkg/index.js', '.agents/skills/ub-mode/.venv/bin/python',
                   '.agents/skills/rd-harness-auto/page-ui-workspace/result.json',
                   '.agents/skills/rd-harness-workspace/result.json',
                   '.agents/skills/github-issue-first-delivery-workspace/result.json', '.env', '.env.local']
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            subprocess.run(['git', 'init', '-q', str(root)], check=True)
            shutil.copyfile(PROJECT / '.gitignore', root / '.gitignore')
            for rel in visible + ignored:
                p = root / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                p.touch(exist_ok=True)
            for rel in visible + ignored:
                with self.subTest(path=rel):
                    p = subprocess.run(['git', '-C', str(root), 'check-ignore', '--no-index', '-q', '--', rel])
                    self.assertEqual(p.returncode, 0 if rel in ignored else 1)

    def test_real_catalog_without_local_sources(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'Reference'
            root.mkdir()
            for name in ['README.md', 'check-index.py']:
                shutil.copyfile(PROJECT / 'Reference' / name, root / name)
            shutil.copytree(PROJECT / 'Reference/catalog', root / 'catalog')
            result = subprocess.run(['python3', str(root / 'check-index.py'), '--catalog'], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            strict = subprocess.run(['python3', str(root / 'check-index.py')], capture_output=True, text=True)
            self.assertEqual(strict.returncode, 1)


if __name__ == '__main__':
    unittest.main()
