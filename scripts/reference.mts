import {
  buildProjectFromLocalDir,
  findUnregisteredDirs,
  getCatalogRecordedSha,
  isCatalogComplete,
  syncProjectCatalog,
} from './reference/catalog.mts';
import { cloneRepo, fetchAndFastForward, inspectLocalRepo } from './reference/git.mts';
import {
  isReadmeInSync,
  loadManifest,
  runOfflineIndexCheck,
  saveManifestAndReadme,
  validateManifest,
} from './reference/manifest.mts';
import { getProjectSourceDir, resolveReferenceRoots } from './reference/paths.mts';
import type { ProjectActionResult, ReferenceManifest, ReferenceProject } from './reference/types.mts';
import { createSignalAbortController } from './lib/process.mts';

interface CliOptions {
  command: 'check' | 'update';
  dryRun: boolean;
  offline: boolean;
  noRegister: boolean;
  strict: boolean;
  json: boolean;
  projects: Set<string>;
  groups: Set<string>;
  refRoot?: string;
  sourceRoot?: string;
}

function printHelp(): void {
  console.log(`usage: pnpm reference <check|update> [options]

以 Reference/projects.json 管理 Reference 项目的校验、克隆、快进更新与补登记。
第三方源码固定读写主工作区 Reference/（共享 worktree 源码边界），绝不推送第三方仓库。

commands:
  check                 只读预览：校验清单、索引与 catalog，检查本地缺失/冲突/未登记项
  update                执行更新：补登记未入册目录、克隆缺失项、快进干净仓库、同步 README 与 catalog

options:
  --dry-run             仅预览 update 将执行的动作，不修改任何文件或仓库
  --offline             跳过网络 clone/fetch，仅基于本地已有源码同步清单与 catalog
  --no-register         跳过扫描并补登记主工作区未入册目录
  --project <name>      仅处理指定项目（可重复或逗号分隔）
  --group <dir>         仅处理指定分组目录（可重复或逗号分隔）
  --strict              check 模式下存在缺失、冲突、未登记或 catalog 过期时返回非零退出码
  --json                以 JSON 格式输出结果
  --ref-root <path>     覆盖清单与 catalog 根目录（默认当前工作区 Reference/）
  --source-root <path>  覆盖第三方源码根目录（默认主工作区 Reference/）
  -h, --help            显示帮助信息`);
}

function parseListValue(value: string, target: Set<string>): void {
  for (const item of value.split(',')) {
    const trimmed = item.trim();
    if (trimmed) target.add(trimmed);
  }
}

function parseArgs(argv: string[]): CliOptions | 'help' | { error: string } {
  if (argv.length === 0 || argv.includes('-h') || argv.includes('--help')) {
    return 'help';
  }
  const cmd = argv[0];
  if (cmd !== 'check' && cmd !== 'update') {
    return { error: `未知子命令: ${cmd}（支持 check 或 update）` };
  }

  const options: CliOptions = {
    command: cmd,
    dryRun: cmd === 'check',
    offline: false,
    noRegister: false,
    strict: false,
    json: false,
    projects: new Set(),
    groups: new Set(),
  };

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--offline') options.offline = true;
    else if (arg === '--no-register') options.noRegister = true;
    else if (arg === '--strict') options.strict = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--project' && argv[i + 1]) parseListValue(argv[++i]!, options.projects);
    else if (arg === '--group' && argv[i + 1]) parseListValue(argv[++i]!, options.groups);
    else if (arg === '--ref-root' && argv[i + 1]) options.refRoot = argv[++i]!;
    else if (arg === '--source-root' && argv[i + 1]) options.sourceRoot = argv[++i]!;
    else return { error: `无法识别的参数: ${arg}` };
  }

  return options;
}

function filterProjects(manifest: ReferenceManifest, options: CliOptions): ReferenceProject[] {
  return manifest.projects.filter(project => {
    if (options.groups.size > 0 && !options.groups.has(project.group)) return false;
    if (options.projects.size > 0 && !options.projects.has(project.name)) return false;
    return true;
  });
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function matchesFilter(entry: { group: string; name: string }, options: CliOptions): boolean {
  return (options.groups.size === 0 || options.groups.has(entry.group)) &&
    (options.projects.size === 0 || options.projects.has(entry.name));
}

function setAgentsMd(project: ReferenceProject, hasAgentsMd: boolean): boolean {
  if (Boolean(project.agentsMd) === hasAgentsMd) return false;
  if (hasAgentsMd) project.agentsMd = true;
  else delete project.agentsMd;
  return true;
}

async function runCheck(options: CliOptions, signal: AbortSignal): Promise<number> {
  const roots = resolveReferenceRoots(process.cwd(), {
    refRoot: options.refRoot,
    sourceRoot: options.sourceRoot,
  });
  const manifest = loadManifest(roots.refRoot);
  const manifestErrors = validateManifest(manifest);
  const readmeSynced = isReadmeInSync(roots.refRoot, manifest);
  const indexCheck = runOfflineIndexCheck(roots.refRoot, true);
  const targets = manifestErrors.length === 0 ? filterProjects(manifest, options) : [];
  const unregistered = options.noRegister || manifestErrors.length > 0
    ? []
    : findUnregisteredDirs(manifest, roots.sourceRoot).filter(entry => matchesFilter(entry, options));

  const results: ProjectActionResult[] = [];
  for (const project of targets) {
    const sourceDir = getProjectSourceDir(roots.sourceRoot, project.group, project.name);
    const info = await inspectLocalRepo(sourceDir, project.repo, { signal });
    if (!info.exists) {
      results.push({ group: project.group, name: project.name, status: 'missing', detail: '本地未克隆（update 将克隆）' });
      continue;
    }
    if (info.conflict) {
      results.push({
        group: project.group,
        name: project.name,
        status: info.conflict === 'status-unavailable' ? 'error' : 'conflict',
        detail: `${info.conflict}: ${info.conflictDetail}`,
        currentSha: info.headSha,
      });
      continue;
    }
    const recordedSha = getCatalogRecordedSha(roots.refRoot, project.group, project.name);
    const catalogStale = !isCatalogComplete(roots.refRoot, project.group, project.name) ||
      (info.headSha !== null && recordedSha !== info.headSha);
    results.push({
      group: project.group,
      name: project.name,
      status: 'ok',
      detail: catalogStale ? '干净（catalog 需同步）' : '干净且与 catalog 一致',
      previousSha: recordedSha,
      currentSha: info.headSha,
      catalogUpdated: catalogStale,
    });
  }

  for (const entry of unregistered) {
    results.push({
      group: entry.group,
      name: entry.name,
      status: 'would-register',
      detail: '本地目录未在 projects.json 登记（update 将补登记）',
    });
  }

  const missingCount = results.filter(r => r.status === 'missing').length;
  const conflictCount = results.filter(r => r.status === 'conflict' || r.status === 'error').length;
  const staleCatalogCount = results.filter(r => r.status === 'ok' && r.catalogUpdated).length;

  const summary = {
    mode: 'check',
    roots,
    manifestValid: manifestErrors.length === 0,
    manifestErrors,
    readmeInSync: readmeSynced,
    indexCheck,
    totals: {
      checked: targets.length,
      ok: results.filter(r => r.status === 'ok').length,
      missing: missingCount,
      conflicts: conflictCount,
      unregistered: unregistered.length,
      staleCatalog: staleCatalogCount,
    },
    results,
  };

  if (options.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`[reference check] refRoot=${roots.refRoot}`);
    console.log(`[reference check] sourceRoot=${roots.sourceRoot}${roots.isWorktree ? ' (共享主工作区)' : ''}`);
    console.log(`[reference check] projects.json: ${manifestErrors.length === 0 ? `OK (${manifest.groups.length} 分组, ${manifest.projects.length} 项目)` : `FAIL (${manifestErrors.length} 处)`}`);
    for (const err of manifestErrors) console.log(`  - ${err}`);
    console.log(`[reference check] README.md 同步: ${readmeSynced ? 'OK' : 'OUT_OF_SYNC（运行 update 同步）'}`);
    console.log(`[reference check] 离线索引校验: ${indexCheck.output}`);
    console.log(
      `[reference check] 本地扫描: 共 ${targets.length} 项 | 正常 ${summary.totals.ok} | 缺失 ${missingCount} | 冲突 ${conflictCount} | 未登记 ${unregistered.length} | catalog 待同步 ${staleCatalogCount}`,
    );
    for (const item of results) {
      if (item.status === 'ok' && !item.catalogUpdated) continue;
      console.log(`  [${item.status}] ${item.group === '.' ? item.name : `${item.group}/${item.name}`}: ${item.detail}`);
    }
  }

  const hasHardError = manifestErrors.length > 0 || !indexCheck.ok || !readmeSynced;
  const hasStrictIssue = missingCount > 0 || conflictCount > 0 || unregistered.length > 0 || staleCatalogCount > 0;
  return hasHardError || (options.strict && hasStrictIssue) ? 1 : 0;
}

async function runUpdate(options: CliOptions, signal: AbortSignal): Promise<number> {
  const roots = resolveReferenceRoots(process.cwd(), {
    refRoot: options.refRoot,
    sourceRoot: options.sourceRoot,
  });
  const manifest = loadManifest(roots.refRoot);
  const manifestErrors = validateManifest(manifest);
  if (manifestErrors.length > 0) {
    console.error('[reference update] projects.json 校验失败，已中止：');
    for (const err of manifestErrors) console.error(`  - ${err}`);
    return 1;
  }

  const today = todayIso();
  const results: ProjectActionResult[] = [];
  let dataMutated = false;

  if (!options.noRegister) {
    const unregistered = findUnregisteredDirs(manifest, roots.sourceRoot).filter(entry => matchesFilter(entry, options));
    for (const entry of unregistered) {
      const built = await buildProjectFromLocalDir(roots.sourceRoot, entry.group, entry.name, { signal });
      if ('error' in built) {
        results.push({ group: entry.group, name: entry.name, status: 'conflict', detail: `补登记跳过: ${built.error}` });
        continue;
      }
      if (options.dryRun) {
        results.push({
          group: entry.group,
          name: entry.name,
          status: 'would-register',
          detail: `将补登记 ${built.project.repo} (${built.headSha?.slice(0, 8) ?? '?'})`,
          currentSha: built.headSha,
        });
        continue;
      }
      manifest.projects.push(built.project);
      dataMutated = true;
      if (built.headSha) syncProjectCatalog(roots.refRoot, roots.sourceRoot, built.project, built.headSha, today);
      results.push({
        group: entry.group,
        name: entry.name,
        status: 'registered',
        detail: `已补登记 ${built.project.repo}`,
        currentSha: built.headSha,
        catalogUpdated: true,
      });
    }
  }

  const alreadyRegisteredKeys = new Set(results.filter(r => r.status === 'registered').map(r => `${r.group}/${r.name}`));
  for (const project of filterProjects(manifest, options)) {
    if (alreadyRegisteredKeys.has(`${project.group}/${project.name}`)) continue;
    const sourceDir = getProjectSourceDir(roots.sourceRoot, project.group, project.name);
    const info = await inspectLocalRepo(sourceDir, project.repo, { signal });

    if (!info.exists) {
      if (options.offline) {
        results.push({ group: project.group, name: project.name, status: 'skipped', detail: '离线模式，跳过克隆' });
      } else if (options.dryRun) {
        results.push({ group: project.group, name: project.name, status: 'would-clone', detail: `将克隆 ${project.url}` });
      } else {
        const cloned = await cloneRepo(project.url, sourceDir, { signal });
        if (!cloned.ok) {
          results.push({ group: project.group, name: project.name, status: 'error', detail: cloned.error ?? '克隆失败' });
          continue;
        }
        const postInfo = await inspectLocalRepo(sourceDir, project.repo, { signal });
        if (setAgentsMd(project, postInfo.hasAgentsMd)) dataMutated = true;
        const cat = cloned.headSha
          ? syncProjectCatalog(roots.refRoot, roots.sourceRoot, project, cloned.headSha, today)
          : { changed: false };
        if (cat.changed) dataMutated = true;
        results.push({
          group: project.group,
          name: project.name,
          status: 'cloned',
          detail: `已克隆 (${cloned.headSha?.slice(0, 8) ?? '?'})`,
          currentSha: cloned.headSha,
          catalogUpdated: cat.changed,
        });
      }
      continue;
    }

    if (info.conflict) {
      results.push({
        group: project.group,
        name: project.name,
        status: info.conflict === 'status-unavailable' ? 'error' : 'conflict',
        detail: `${info.conflict}: ${info.conflictDetail}`,
        currentSha: info.headSha,
      });
      continue;
    }

    if (!options.dryRun && setAgentsMd(project, info.hasAgentsMd)) dataMutated = true;

    if (options.offline) {
      const cat = !options.dryRun && info.headSha
        ? syncProjectCatalog(roots.refRoot, roots.sourceRoot, project, info.headSha, today)
        : { changed: false };
      if (cat.changed) dataMutated = true;
      results.push({
        group: project.group,
        name: project.name,
        status: 'up-to-date',
        detail: cat.changed ? '离线模式：已同步 catalog' : '离线模式：无变化',
        currentSha: info.headSha,
        catalogUpdated: cat.changed,
      });
      continue;
    }

    if (options.dryRun) {
      results.push({
        group: project.group,
        name: project.name,
        status: 'would-update',
        detail: `将对分支 ${info.branch} 执行 fetch + ff-only`,
        currentSha: info.headSha,
      });
      continue;
    }

    const ff = await fetchAndFastForward(sourceDir, info.branch!, { signal });
    if (ff.outcome === 'updated') {
      const { hasAgentsMd } = await inspectLocalRepo(sourceDir, project.repo, { signal });
      if (setAgentsMd(project, hasAgentsMd)) dataMutated = true;
    }
    const cat = ff.currentSha && (ff.outcome === 'updated' || ff.outcome === 'up-to-date')
      ? syncProjectCatalog(roots.refRoot, roots.sourceRoot, project, ff.currentSha, today)
      : { changed: false };
    if (cat.changed) dataMutated = true;

    results.push({
      group: project.group,
      name: project.name,
      status: ff.outcome,
      detail: ff.detail,
      previousSha: ff.previousSha,
      currentSha: ff.currentSha,
      catalogUpdated: cat.changed,
    });
  }

  let saved = { manifestChanged: false, readmeChanged: false };
  if (!options.dryRun) {
    if (dataMutated) manifest.updatedAt = today;
    saved = saveManifestAndReadme(roots.refRoot, manifest);
  }

  const indexCheck = runOfflineIndexCheck(roots.refRoot, true);
  const errorCount = results.filter(r => r.status === 'error').length;
  const conflictCount = results.filter(r => r.status === 'conflict').length;
  const summary = {
    mode: options.dryRun ? 'update:dry-run' : 'update',
    roots,
    saved,
    indexCheck,
    totals: {
      processed: results.length,
      cloned: results.filter(r => r.status === 'cloned').length,
      updated: results.filter(r => r.status === 'updated').length,
      registered: results.filter(r => r.status === 'registered').length,
      upToDate: results.filter(r => r.status === 'up-to-date').length,
      conflicts: conflictCount,
      errors: errorCount,
    },
    results,
  };

  if (options.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`[reference ${summary.mode}] refRoot=${roots.refRoot}`);
    console.log(`[reference ${summary.mode}] sourceRoot=${roots.sourceRoot}${roots.isWorktree ? ' (共享主工作区)' : ''}`);
    console.log(
      `[reference ${summary.mode}] 处理 ${results.length} 项 | 克隆 ${summary.totals.cloned} | 快进 ${summary.totals.updated} | 补登记 ${summary.totals.registered} | 无变化 ${summary.totals.upToDate} | 冲突跳过 ${conflictCount} | 失败 ${errorCount}`,
    );
    for (const item of results) {
      if (item.status === 'up-to-date' && !item.catalogUpdated) continue;
      console.log(`  [${item.status}] ${item.group === '.' ? item.name : `${item.group}/${item.name}`}: ${item.detail}`);
    }
    if (!options.dryRun) {
      console.log(`[reference update] 写回文件: projects.json=${saved.manifestChanged ? 'changed' : 'unchanged'}, README.md=${saved.readmeChanged ? 'changed' : 'unchanged'}`);
    }
    console.log(`[reference ${summary.mode}] 离线索引校验: ${indexCheck.output}`);
  }

  return errorCount > 0 || !indexCheck.ok ? 1 : 0;
}

if (import.meta.main) {
  const controller = createSignalAbortController();
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed === 'help') {
      printHelp();
    } else if ('error' in parsed) {
      console.error(`reference: error: ${parsed.error}`);
      process.exitCode = 2;
    } else {
      process.exitCode = parsed.command === 'check'
        ? await runCheck(parsed, controller.signal)
        : await runUpdate(parsed, controller.signal);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    const code = (error as { exitCode?: number } | undefined)?.exitCode;
    process.exitCode = controller.receivedSignal()
      ? controller.exitCode(1)
      : typeof code === 'number' && code !== 0
        ? code
        : 1;
  } finally {
    if (controller.receivedSignal() && (!process.exitCode || process.exitCode === 0)) {
      process.exitCode = controller.exitCode(1);
    }
    controller.dispose();
  }
}
