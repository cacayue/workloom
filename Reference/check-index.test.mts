import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { check } from './check-index.mts';

function temp(t: TestContext) {
  const root = mkdtempSync(resolve(tmpdir(), 'reference-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
const row = '| [demo](agents/demo/) | 示例 | [a/b](https://github.com/a/b) | [说明](catalog/agents/demo/README.md) | — |';
const index = '# 索引\n共 1 个\n## 分组一览\n| 运行时 | [`agents/`](agents/) | 1 | 示例 |\n## 运行时（1）\n' + row + '\n';
const entry = 'catalog/agents/demo/';
const info = '参考提交：`' + 'a'.repeat(40) + '`\n[快照](upstream-README.md)\n';
function fixture(t: TestContext) {
  const root = temp(t);
  const path = (rel: string) => resolve(root, rel);
  const dir = (rel: string) => mkdirSync(path(rel), { recursive: true });
  const write = (rel: string, text: string) => writeFileSync(path(rel), text);
  dir(entry);
  write('README.md', index);
  write(entry + 'README.md', info);
  write(entry + 'upstream-README.md', '# Demo\n');
  return { root, path, dir, write };
}

test('catalog 可缺源码；严格模式核对源码并忽略 Python 缓存', t => {
  const { root, dir } = fixture(t);
  assert.match(check(root, true), /^OK:/);
  assert.match(check(root, false), /^FAIL/);
  dir('agents/demo');
  assert.match(check(root, false), /^OK:/);
  dir('__pycache__');
  assert.match(check(root, false), /^OK:/);
  dir('agents/extra');
  assert.match(check(root, false), /目录未登记/);
});

for (const file of ['README.md', entry + 'README.md', entry + 'upstream-README.md']) {
  test('缺少 ' + file, t => {
    const { root, path } = fixture(t);
    rmSync(path(file));
    assert.match(check(root, true), /^FAIL/);
  });
}
test('参考提交与 catalog 链接', t => {
  const { root, write } = fixture(t);
  write(entry + 'README.md', '# Demo');
  assert.match(check(root, true), /缺少明确参考提交/);
  write(entry + 'README.md', info + '[坏链接](missing.md)');
  assert.match(check(root, true), /catalog 链接失效/);
});
test('重复登记与标题总数', t => {
  const { root, write } = fixture(t);
  write('README.md', index + row + '\n');
  assert.match(check(root, true), /重复登记/);
  write('README.md', index.replace('共 1 个', '共 2 个'));
  assert.match(check(root, true), /标题总数/);
});
test('独立项目保留原路径', t => {
  const { root, path, write, dir } = fixture(t);
  write('README.md', index.replaceAll('运行时', '独立').replaceAll('agents/', './').replace('catalog/./', 'catalog/standalone/'));
  renameSync(path('catalog/agents'), path('catalog/standalone'));
  dir('demo');
  assert.match(check(root, false), /^OK:/);
});

test('可跟踪源码与私有资料的 Git 忽略规则', t => {
  const visible = ['artifacts/README.md', 'artifacts/AGENTS.md', 'AGENTS.md', '.gitignore', 'Reference/README.md', 'Reference/check-index.mts',
                   'Reference/check-index.test.mts', 'Reference/catalog/agents/demo/README.md',
                   'Reference/catalog/agents/demo/upstream-LICENSE', 'SourceProject/README.md',
                   'SourceProject/AGENTS.md', 'SourceProject/SOURCES.md', 'SourceProject/MIGRATION.md',
                   'SourceProject/handbook/original/AGENTS.source.md', 'SourceProject/workflows/templates/decision.md',
                   'SourceProject/skills/example.source.md', 'SourceProject/tooling/repo/scripts/skills/validate-skills.test.cjs',
                   'SourceProject/examples/README.md', '.agents/skills/workloom-guide/SKILL.md',
                   '.agents/skills/gstack/test/fixture.ts', '.env.example']
  const ignored = ['artifacts/issue-1/run/log.json', 'Reference/agent-runtimes/demo/README.md', 'Reference/openpencil/README.md',
                   'Reference/new-large-clone/README.md', 'SourceProject/.config/testing.json',
                   'SourceProject/.gos/run.json', 'SourceProject/docs2/README.md',
                   'SourceProject/.agents/skills/SKILL.md', '.local/report.json', '.aws/credentials',
                   '.agents/skills/gstack/node_modules/pkg/index.js', '.agents/skills/ub-mode/.venv/bin/python',
                   '.agents/skills/github-issue-first-delivery-workspace/result.json', '.env', '.env.local']
  const root = temp(t);
  assert.equal(spawnSync('git', ['init', '-q', root]).status, 0);
  cpSync(resolve(import.meta.dirname, '../.gitignore'), resolve(root, '.gitignore'));
  for (const rel of [...visible, ...ignored]) {
    mkdirSync(resolve(root, rel, '..'), { recursive: true });
    writeFileSync(resolve(root, rel), '', { flag: 'a' });
  }
  for (const rel of [...visible, ...ignored]) {
    assert.equal(spawnSync('git', ['-C', root, 'check-ignore', '--no-index', '-q', '--', rel]).status,
      ignored.includes(rel) ? 0 : 1, rel);
  }
});
test('真实 catalog 单独交付时 CLI 的两种退出码', t => {
  const root = temp(t);
  for (const name of ['README.md', 'AGENTS.md', 'check-index.mts', 'catalog']) {
    cpSync(resolve(import.meta.dirname, name), resolve(root, name), { recursive: true });
  }
  for (const [args, expected] of [[['--catalog'], 0], [[], 1]] as const) {
    const result = spawnSync(process.execPath, [resolve(root, 'check-index.mts'), ...args], { encoding: 'utf8' });
    assert.equal(result.status, expected, result.stdout + result.stderr);
  }
});
