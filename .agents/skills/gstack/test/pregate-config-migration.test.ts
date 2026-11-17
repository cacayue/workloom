import { afterEach, expect, test } from 'bun:test';
import { loadConfigFromBase, loadConfigFromHead, isConfigUnavailable } from '../lib/pregate/config';
import { sealedPolicyAt } from '../lib/sealed-guard';
import { cleanup, commit, makeFixtureRepo, runBin, write, type FixtureRepo } from './helpers/pregate-fixture';

const repos: FixtureRepo[] = [];
afterEach(() => { while (repos.length) cleanup(repos.pop()!); });

test('legacy pregate config refuses local commands, reviewed-base loading and sealed checks', () => {
  const repo = makeFixtureRepo(); repos.push(repo);
  write(repo.work, '.gstack/pregate.json', '{}\n');
  expect(isConfigUnavailable(loadConfigFromHead(repo.work))).toBe(true);
  for (const args of [['init', '--force'], ['validate']]) {
    const r = runBin(repo, 'gstack-pregate', args);
    expect(r.status).toBe(3);
    expect(r.err).toContain('migrate .gstack/pregate.json');
  }
  commit(repo, { '.gstack/pregate.json': '{}\n' });
  repo.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  expect(isConfigUnavailable(loadConfigFromBase(repo.work, 'main'))).toBe(true);
  const run = runBin(repo, 'gstack-pregate', ['--base', 'main', '--only', 'lanes', '--allow-repo-commands']);
  expect(run.status).toBe(3);
  expect(run.err + run.out).toContain('migrate .gstack/pregate.json');
  expect(sealedPolicyAt(repo.work, 'HEAD', 'pushed')).toMatchObject({ error: expect.stringContaining('migrate .gstack/pregate.json') });
});
