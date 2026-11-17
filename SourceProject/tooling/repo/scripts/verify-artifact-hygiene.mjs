#!/usr/bin/env node
// Requires Node.js 20+ and Git; read-only checks, with no output-directory creation.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, parse, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

function ignored(root, path) {
  if (!path) return false;
  const result = spawnSync('git', ['check-ignore', '-q', '--', path], { cwd: root, encoding: 'utf8' });
  if (result.status === 0 || result.status === 1) return result.status === 0;
  throw new Error(result.stderr || 'git check-ignore could not run');
}

function canonical(value, root) {
  const absolute = isAbsolute(value) ? value : `${root}${sep}${value}`;
  let path = parse(absolute).root;
  const segments = absolute.slice(path.length).split(sep);
  for (const segment of segments) {
    path = resolve(path, segment);
    if (lstatSync(path, { throwIfNoEntry: false })) path = realpathSync(path);
  }
  return path;
}

function owningRepository(path) {
  while (!existsSync(path)) path = dirname(path);
  const directory = statSync(path).isDirectory() ? path : dirname(path);
  const result = spawnSync('git', ['-C', directory, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (result.status === 0) return realpathSync(result.stdout.trim());
  if (result.status === 128 && /not a git repository/i.test(result.stderr)) return null;
  throw new Error(result.stderr || 'git repository discovery could not run');
}

function checkDestination(root, kind, value) {
  const destination = canonical(value, root);
  if (kind === 'raw' && existsSync(destination) && !statSync(destination).isDirectory()) {
    throw new Error('raw output must be a directory');
  }
  const owner = owningRepository(destination);
  if (!owner) {
    if (kind === 'formal') throw new Error('formal output must belong to a Git repository');
    return; // Existing isolated temporary workspaces outside Git remain supported.
  }
  const hidden = ignored(owner, relative(owner, destination));
  if (hidden !== (kind === 'raw')) {
    throw new Error(`${kind} output must be ${kind === 'raw' ? 'ignored' : 'Git-visible'}: ${destination}`);
  }
}

function rawArtifact(path) {
  if (path.startsWith('.gos/runs/rd/') || path.startsWith('.gos/archive/rd/')) return true;
  if (!path.startsWith('.gos/rd/')) return false;
  const parts = path.split('/');
  if (!parts.some(part => ['reviews', 'evidence', 'execution'].includes(part))) return false;
  if (/\.(trx|log)$|(?:^|\/)\S*coverage\.info$/.test(path)) return true;
  const caches = ['bin', 'obj', 'dist', 'node_modules', '.store', '.vite-cache', '.metrics', 'mutation-workers', 'session', 'sessions', 'bifrost-session'];
  if (parts.some(part => caches.includes(part.toLowerCase()))) return true;
  return rawWorkspace(parts);
}

function rawWorkspace(parts) {
  const versionedCandidate = parts.some(part => /^(?:review-)?candidate-v\d+$/.test(part));
  return !versionedCandidate && parts.some(part => ['source', 'workspace', 'source-copy', 'mutation-source', 'scoped-source', 'repair-source'].includes(part));
}

function changedPaths(root, options) {
  const paths = new Set(git(root, ['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRT']).split('\0').filter(Boolean));
  if (options['base-ref']) {
    const base = git(root, ['rev-parse', '--verify', '--end-of-options', `${options['base-ref']}^{commit}`]).trim();
    git(root, ['diff', '--name-only', '-z', '--diff-filter=ACMRT', base, 'HEAD', '--']).split('\0').filter(Boolean).forEach(path => paths.add(path));
  }
  if (options.scope) {
    const scope = relative(root, canonical(options.scope, root));
    if (scope === '..' || scope.startsWith('../')) throw new Error('handoff scope must stay inside the repository');
    const specs = ['--', `:(literal)${scope}`];
    for (const args of [['diff', '--name-only', '-z', '--diff-filter=ACMRT'], ['ls-files', '--others', '--exclude-standard', '-z']]) {
      git(root, [...args, ...specs]).split('\0').filter(Boolean).forEach(path => paths.add(path));
    }
    return [...paths].filter(path => !scope || path === scope || path.startsWith(`${scope}/`));
  }
  return [...paths];
}

function options() {
  const { values } = parseArgs({ options: {
    'repo-root': { type: 'string' }, 'raw-dir': { type: 'string' },
    'formal-dir': { type: 'string' }, scope: { type: 'string' },
    'base-ref': { type: 'string' }, help: { type: 'boolean' },
  } });
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === 'string' && !value.trim()) throw new Error(`--${name} must not be empty`);
  }
  if (values.scope && values['base-ref']) throw new Error('choose a handoff scope or a CI base, not both');
  return values;
}

function main() {
  const values = options();
  if (values.help) {
    console.log('verify-artifact-hygiene.mjs [--repo-root ROOT] [--raw-dir RAW] [--formal-dir FORMAL] [--scope TASK | --base-ref REF]\nWithout a scope or base, checks staged paths only. Generation checks never create directories.');
    return;
  }
  const root = realpathSync(git(values['repo-root'] || process.cwd(), ['rev-parse', '--show-toplevel']).trim());
  const destinations = [['raw', values['raw-dir']], ['formal', values['formal-dir']]].filter(([, value]) => value !== undefined);
  if (destinations.length) {
    if (values.scope || values['base-ref']) throw new Error('generation and handoff checks must be invoked separately');
    for (const [kind, value] of destinations) checkDestination(root, kind, value);
    console.log('ARTIFACT_HYGIENE_PASS destinations');
    return;
  }
  const paths = changedPaths(root, values);
  const invalid = paths.filter(rawArtifact);
  if (invalid.length) {
    console.error(`ARTIFACT_HYGIENE_FAIL raw execution files in governance paths: ${invalid.length}`);
    for (const path of invalid) console.error(`- ${JSON.stringify(path)}`);
    process.exitCode = 1;
    return;
  }
  console.log(`ARTIFACT_HYGIENE_PASS checked=${paths.length}`);
}

try {
  main();
} catch (error) {
  console.error(`ARTIFACT_HYGIENE_ERROR ${error.message}`);
  process.exitCode = 2;
}
