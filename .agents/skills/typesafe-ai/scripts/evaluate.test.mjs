import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, copyFile, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseConfig, parseInput, validateResponse, evaluate, errorResult } from './evaluate.mjs';

const env = 'TYPESAFE_BASE_URL=https://gateway.example/prefix\nTYPESAFE_DEFAULT_MODEL=NeoHorse-Jev-4B\nTYPESAFE_API_KEY=test-private-key';
const config = parseConfig(env);
const input = { state: '红灯', questions: {
  stop: { type: 'noul', instructions: '停车？' },
  color: { type: 'choice', instructions: '颜色？', criteria: { red: null, green: null } },
  risk: { type: 'score', instructions: '风险？', criteria: ['低', '高'] },
} };
const response = { model: 'NeoHorse-Jev-4B', answers: {
  stop: { type: 'noul', noul: 0.9 },
  color: { type: 'choice', choice: 'red', probabilities: { red: 0.9, green: 0.1 }, confidence: 0.8 },
  risk: { type: 'score', score: 0.8, probabilities: { 0: 0.2, 1: 0.8 }, confidence: 0.7, legend: { 0: '低', 1: '高' } },
} };

test('file configuration is complete and does not fall back to environment', () => {
  const previous = process.env.TYPESAFE_API_KEY;
  process.env.TYPESAFE_API_KEY = 'ambient-secret';
  try {
    assert.equal(parseConfig(env).apiKey, 'test-private-key');
    assert.throws(() => parseConfig(env.replace('test-private-key', '   ')), { code: 2 });
    assert.throws(() => parseConfig(''), { code: 2 });
  } finally {
    if (previous === undefined) delete process.env.TYPESAFE_API_KEY;
    else process.env.TYPESAFE_API_KEY = previous;
  }
  for (const url of ['http://gateway.example', 'https://u:p@gateway.example',
    'https://gateway.example/v1', 'https://gateway.example/?key=secret', 'https://gateway.example/#x']) {
    assert.throws(() => parseConfig(env.replace('https://gateway.example/prefix', JSON.stringify(url))), { code: 2 });
  }
});

test('input rejects overrides and unsupported or malformed questions', () => {
  assert.deepEqual(parseInput(JSON.stringify(input)), input);
  for (const value of [{ ...input, model: 'override' }, { ...input, state: null },
    { state: '', questions: {} }, { state: '', questions: { q: { type: 'box', instructions: 'x' } } },
    { state: '', questions: { q: { type: 'score', instructions: 'x', criteria: ['one'] } } }]) {
    assert.throws(() => parseInput(JSON.stringify(value)), { code: 2 });
  }
  assert.throws(() => parseInput('{'), { code: 2 });
});

test('real SDK sends the configured endpoint, auth and model with compression disabled', async () => {
  let calls = 0;
  const result = await evaluate({ ...input, state: 'x'.repeat(2000) }, config, async (url, init) => {
    calls++;
    assert.equal(url, 'https://gateway.example/prefix/v1/systemone');
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer test-private-key');
    assert.equal(new Headers(init.headers).get('content-encoding'), null);
    assert.equal(init.redirect, 'error');
    assert.equal(JSON.parse(init.body).model, 'NeoHorse-Jev-4B');
    return Response.json(response);
  });
  assert.equal(calls, 1);
  assert.deepEqual(result.answers, response.answers);
  assert.equal(result.usage, null);
});

test('malformed answers fail closed', () => {
  for (const change of [
    (r) => delete r.answers.stop,
    (r) => { r.answers.stop.noul = 1.1; },
    (r) => { r.answers.color.choice = 'blue'; },
    (r) => { r.answers.color.probabilities.red = 0.3; },
    (r) => { r.answers.risk.score = 2; },
    (r) => { r.answers.risk.confidence = null; },
    (r) => { r.answers.risk.legend = {}; },
  ]) {
    const broken = structuredClone(response);
    change(broken);
    assert.throws(() => validateResponse(broken, input.questions), { code: 4 });
  }
});

test('structured and null Score rubrics are supported; invalid descriptions fail before sending', () => {
  const structured = structuredClone(input);
  structured.questions.risk.criteria = [null, { label: 'high' }];
  const reply = structuredClone(response);
  reply.answers.risk.legend = { 0: null, 1: { label: 'high' } };
  const parsed = parseInput(JSON.stringify(structured));
  assert.deepEqual(validateResponse(reply, parsed.questions).answers.risk.legend, reply.answers.risk.legend);
  structured.questions.risk.criteria = [false, 3];
  assert.throws(() => parseInput(JSON.stringify(structured)), { code: 2 });
  assert.throws(() => parseInput('{"state":{"number":1e999},"questions":{}}'), { code: 2 });
});

test('HTTP and connection failures are attempted once and diagnostics redact bodies', async () => {
  for (const status of [401, 429, 500, null]) {
    let calls = 0;
    try {
      await evaluate(input, config, async () => {
        calls++;
        if (status === null) throw new Error('test-private-key');
        return new Response('test-private-key', { status });
      });
      assert.fail('must reject');
    } catch (error) {
      const result = errorResult(error, 'test-request');
      assert.equal(result.code, 3);
      assert.ok(!JSON.stringify(result).includes('test-private-key'));
    }
    assert.equal(calls, 1);
  }
});

test('30-second SDK deadline aborts one attempt', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let calls = 0;
  const pending = evaluate(input, config, async (_url, init) => {
    calls++;
    return new Promise((_resolve, reject) => init.signal.addEventListener('abort',
      () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
  });
  const rejected = assert.rejects(pending, (error) => errorResult(error, 'timeout').code === 3);
  await Promise.resolve();
  t.mock.timers.tick(30_000);
  await rejected;
  assert.equal(calls, 1);
});

test('CLI resolves project integrations from unrelated cwd and reloads it each run', async () => {
  const root = await mkdtemp(join(tmpdir(), 'typesafe-test-'));
  try {
    const skill = join(root, '.agents/skills/typesafe-ai');
    await mkdir(join(skill, 'scripts'), { recursive: true });
    await mkdir(join(root, 'scripts'));
    await mkdir(join(root, '.config'), { mode: 0o700 });
    await copyFile(new URL('../../../../scripts/managed-config.mjs', import.meta.url), join(root, 'scripts/managed-config.mjs'));
    await copyFile(new URL('./evaluate.mjs', import.meta.url), join(skill, 'scripts/evaluate.mjs'));
    await symlink(fileURLToPath(new URL('../node_modules', import.meta.url)), join(skill, 'node_modules'));
    const run = () => spawnSync(process.execPath, [join(skill, 'scripts/evaluate.mjs')], {
      cwd: tmpdir(), input: '{}', encoding: 'utf8', timeout: 5000,
      env: { ...process.env, TYPESAFE_API_KEY: 'ambient-secret' },
    });
    assert.equal(run().status, 2);
    const writeConfig = key => writeFile(join(root, '.config/integrations.json'), JSON.stringify({
      schemaVersion: 1, environments: { local: { variables: {
        TYPESAFE_BASE_URL: 'https://gateway.example/prefix', TYPESAFE_DEFAULT_MODEL: 'NeoHorse-Jev-4B',
        TYPESAFE_API_KEY: key, UNRELATED: 'must-not-load',
      } } },
    }), { mode: 0o600 });
    await writeConfig('');
    const missingKey = run();
    assert.equal(missingKey.status, 2);
    assert.match(missingKey.stderr, /TYPESAFE_API_KEY/);
    await writeConfig('test-private-key');
    const invalidInput = run();
    assert.equal(invalidInput.status, 2);
    assert.match(invalidInput.stderr, /State must/);
    assert.equal(invalidInput.stdout, '');
    assert.ok(!invalidInput.stderr.includes('test-private-key'));
  } finally { await rm(root, { recursive: true, force: true }); }
});
