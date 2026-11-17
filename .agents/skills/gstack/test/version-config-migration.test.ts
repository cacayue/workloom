import { afterEach, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { resolveVersionRel, resolveVersionSource } from '../lib/version-source';
import { versionAtRef, versionFiles } from '../lib/restamp';
import { cleanup, makeFixtureRepo, runBin, type FixtureRepo } from './helpers/restamp-fixture';

const repos: FixtureRepo[] = [];
afterEach(() => { while (repos.length) cleanup(repos.pop()!); });
const fixture = () => { const repo = makeFixtureRepo(); repos.push(repo); return repo; };

test('legacy version pin refuses default resolution and mutation; explicit override remains usable', () => {
  const repo = fixture();
  fs.writeFileSync(path.join(repo.work, '.gstack/version-path'), 'VERSION\n');
  const before = fs.readFileSync(path.join(repo.work, 'VERSION'), 'utf8');
  expect(() => resolveVersionRel(repo.work)).toThrow('migrate .gstack/version-path');
  expect(resolveVersionSource(repo.work)).toMatchObject({ outcome: 'broken', reason: expect.stringContaining('migrate .gstack/version-path') });
  expect(resolveVersionRel(repo.work, 'VERSION').rel).toBe('VERSION');
  const r = runBin(repo, 'gstack-version-bump', ['write', '--version', '2.0.0']);
  expect(r.status).toBe(2);
  expect(r.err).toContain('migrate .gstack/version-path');
  expect(fs.readFileSync(path.join(repo.work, 'VERSION'), 'utf8')).toBe(before);
});

test('legacy manifest pin refuses writer and restamp file selection without writing', () => {
  const repo = fixture();
  fs.writeFileSync(path.join(repo.work, '.gstack/package-json-path'), 'package.json\n');
  const before = fs.readFileSync(path.join(repo.work, 'VERSION'), 'utf8');
  expect(() => versionFiles(repo.work, 'VERSION')).toThrow('migrate .gstack/package-json-path');
  const r = runBin(repo, 'gstack-version-bump', ['write', '--version', '2.0.0']);
  expect(r.status).toBe(2);
  expect(r.err).toContain('migrate .gstack/package-json-path');
  expect(fs.readFileSync(path.join(repo.work, 'VERSION'), 'utf8')).toBe(before);
});

test('committed legacy version pin refuses; migrated pin reads the same version', () => {
  const repo = fixture();
  const old = path.join(repo.work, '.gstack/version-path');
  fs.writeFileSync(old, 'VERSION\n');
  repo.git('add', '-A'); repo.git('commit', '-qm', 'legacy pin');
  expect(versionAtRef(repo.work, 'HEAD')).toMatchObject({ error: expect.stringContaining('migrate .gstack/version-path') });
  fs.mkdirSync(path.join(repo.work, '.gos/config/gstack'), { recursive: true });
  fs.renameSync(old, path.join(repo.work, '.gos/config/gstack/version-path'));
  repo.git('add', '-A'); repo.git('commit', '-qm', 'migrate pin');
  expect(versionAtRef(repo.work, 'HEAD')).toEqual({ rel: 'VERSION', version: fs.readFileSync(path.join(repo.work, 'VERSION'), 'utf8').trim() });
  expect(resolveVersionRel(repo.work).pinnedBy).toBe('.gos/config/gstack/version-path');
});
