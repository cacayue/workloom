import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inspectLocalRepo, toCloneUrl } from './git.mts';
import { getCatalogDir, getProjectRelativePath, getProjectSourceDir, MAINTENANCE_DIRS } from './paths.mts';
import type { ReferenceManifest, ReferenceProject } from './types.mts';

const README_CANDIDATES = ['README.md', 'README.zh.md', 'readme.md', 'Readme.md', 'README.MD', 'README.rst', 'README.txt'];
const LICENSE_CANDIDATES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE-MIT', 'LICENSE-APACHE', 'COPYING'];

export interface UnregisteredEntry {
  group: string;
  name: string;
  sourceDir: string;
}

export function findUnregisteredDirs(manifest: ReferenceManifest, sourceRoot: string): UnregisteredEntry[] {
  const registered = new Set(manifest.projects.map(p => `${p.group}/${p.name}`));
  const groupDirs = new Set(manifest.groups.map(g => g.dir));
  const results: UnregisteredEntry[] = [];

  for (const group of manifest.groups) {
    const dirPath = group.dir === '.' ? sourceRoot : resolve(sourceRoot, group.dir);
    if (!statSync(dirPath, { throwIfNoEntry: false })?.isDirectory()) continue;

    const entries = readdirSync(dirPath).sort();
    for (const name of entries) {
      if (name.startsWith('.')) continue;
      if (group.dir === '.' && (groupDirs.has(name) || MAINTENANCE_DIRS.has(name))) continue;
      const fullPath = resolve(dirPath, name);
      if (!statSync(fullPath, { throwIfNoEntry: false })?.isDirectory()) continue;
      if (!registered.has(`${group.dir}/${name}`)) {
        results.push({ group: group.dir, name, sourceDir: fullPath });
      }
    }
  }

  return results;
}

function findFirstFile(dir: string, candidates: string[]): string | null {
  for (const candidate of candidates) {
    if (statSync(resolve(dir, candidate), { throwIfNoEntry: false })?.isFile()) {
      return candidate;
    }
  }
  return null;
}

function cleanMarkdownLine(line: string): string {
  return line
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateChars(text: string, maxChars: number): string {
  const chars = [...text];
  if (chars.length <= maxChars) return text;
  return chars.slice(0, maxChars - 1).join('').trimEnd() + '…';
}

function extractDescriptionFromReadme(repoDir: string, fallbackName: string): string {
  const readmeName = findFirstFile(repoDir, README_CANDIDATES);
  if (readmeName) {
    const content = readFileSync(resolve(repoDir, readmeName), 'utf8').replace(/\r\n?/g, '\n');
    let inFence = false;
    let inHtmlTag = false;
    for (const rawLine of content.split('\n')) {
      const trimmed = rawLine.trim();
      if (trimmed.startsWith('```')) {
        inFence = !inFence;
        continue;
      }
      if (inHtmlTag) {
        if (trimmed.includes('>')) inHtmlTag = false;
        continue;
      }
      if (trimmed.startsWith('<') && !trimmed.includes('>')) {
        inHtmlTag = true;
        continue;
      }
      if (
        inFence ||
        !trimmed ||
        trimmed.startsWith('#') ||
        trimmed.startsWith('|') ||
        trimmed.startsWith('>') ||
        trimmed.startsWith('---') ||
        /^(src|href|alt|width|height|align)=/i.test(trimmed)
      ) {
        continue;
      }
      const cleaned = cleanMarkdownLine(trimmed);
      if (cleaned.length >= 6 && !/^https?:\/\//.test(cleaned) && !/^\[.*\]\(.*\)$/.test(cleaned)) {
        return truncateChars(cleaned, 50);
      }
    }
  }
  return truncateChars(`${fallbackName} 参考项目`, 50);
}

export function buildProjectFromLocalDir(
  sourceRoot: string,
  groupDir: string,
  name: string,
): { project: ReferenceProject; headSha: string | null } | { error: string } {
  const sourceDir = getProjectSourceDir(sourceRoot, groupDir, name);
  const info = inspectLocalRepo(sourceDir);
  if (!info.isGitRepo) {
    return { error: '不是 Git 仓库，无法补登记' };
  }
  if (!info.remoteUrl || !info.normalizedRepo) {
    return { error: `无法从 origin 提取 GitHub 仓库地址 (${info.remoteUrl ?? '无 origin'})` };
  }
  if (!info.headSha) {
    return { error: '无法读取 HEAD 提交号' };
  }

  const url = `https://github.com/${info.normalizedRepo}`;
  const description = extractDescriptionFromReadme(sourceDir, name);
  const project: ReferenceProject = {
    group: groupDir,
    name,
    description,
    repo: info.normalizedRepo,
    url,
    ...(info.hasAgentsMd ? { agentsMd: true } : {}),
  };
  return { project, headSha: info.headSha };
}

export function getCatalogRecordedSha(refRoot: string, groupDir: string, name: string): string | null {
  const readmePath = resolve(getCatalogDir(refRoot, groupDir, name), 'README.md');
  if (!statSync(readmePath, { throwIfNoEntry: false })?.isFile()) return null;
  const text = readFileSync(readmePath, 'utf8');
  const m = /参考提交：`([0-9a-f]{40})`/.exec(text);
  return m ? m[1]! : null;
}

export function isCatalogComplete(refRoot: string, groupDir: string, name: string): boolean {
  const dir = getCatalogDir(refRoot, groupDir, name);
  const readmeOk = statSync(resolve(dir, 'README.md'), { throwIfNoEntry: false })?.isFile() ?? false;
  const upstreamOk = statSync(resolve(dir, 'upstream-README.md'), { throwIfNoEntry: false })?.isFile() ?? false;
  return readmeOk && upstreamOk && getCatalogRecordedSha(refRoot, groupDir, name) !== null;
}

function rewriteRelativeLinks(markdown: string, repo: string, sha: string): string {
  const blobBase = `https://github.com/${repo}/blob/${sha}/`;
  const rawBase = `https://raw.githubusercontent.com/${repo}/${sha}/`;
  return markdown.replace(/(!?\[[^\]]*\]\()([^)\s]+)([^)]*\))/g, (full, prefix: string, href: string, suffix: string) => {
    if (/^(https?:\/\/|#|mailto:|data:)/i.test(href)) return full;
    const cleaned = href.replace(/^\.\//, '').replace(/^\/+/, '');
    const base = prefix.startsWith('!') ? rawBase : blobBase;
    return `${prefix}${base}${cleaned}${suffix}`;
  });
}

function updateExistingCatalogReadme(
  existingText: string,
  project: ReferenceProject,
  headSha: string,
  today: string,
  readmeSourceName: string | null,
): string {
  let updated = existingText.replace(/\r\n?/g, '\n');
  updated = updated.replace(/参考提交：`[0-9a-f]{40}`/, `参考提交：\`${headSha}\``);
  updated = updated.replace(/采集日期：\d{4}-\d{2}-\d{2}/, `采集日期：${today}`);
  if (readmeSourceName) {
    updated = updated.replace(
      /(-\s*原文：\[[^\]]+\]\(https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/)[0-9a-f]{40}(\/[^)]+\))/,
      `$1${headSha}$2`,
    );
  }
  updated = updated.replace(/(checkout\s+--detach\s+)[0-9a-f]{40}/, `$1${headSha}`);
  return updated;
}

function createCatalogReadme(
  project: ReferenceProject,
  headSha: string,
  today: string,
  readmeSourceName: string | null,
  licenseSourceName: string | null,
): string {
  const relSource = getProjectRelativePath(project.group, project.name);
  const lines: string[] = [
    `# ${project.name}`,
    '',
    `${project.description.replace(/[。.]$/, '')}。`,
    '',
    `- 上游：${project.url}`,
    `- 参考提交：\`${headSha}\``,
    `- 采集日期：${today}`,
    `- 本地源码：\`Reference/${relSource}/\``,
  ];
  if (readmeSourceName) {
    lines.push(`- README 来源：\`${readmeSourceName}\`；本地修改：无。`);
    lines.push('- 快照：[上游 README](upstream-README.md)。相对链接已转为来源版本链接。');
    lines.push(`- 原文：[${readmeSourceName}](${project.url}/blob/${headSha}/${readmeSourceName})。`);
  } else {
    lines.push('- 快照：[上游 README](upstream-README.md)。');
  }
  if (licenseSourceName) {
    lines.push(`- 许可：[${licenseSourceName}](upstream-LICENSE)`);
  }
  lines.push(
    '',
    '## 使用方式',
    '',
    '1. 阅读快照，确认能力与限制。',
    '2. 按研究目标阅读本地源码，不自动执行其脚本。',
    '3. 进入源码前读取项目自身规则。',
    '',
    '## 恢复本地源码',
    '',
    '```bash',
    `git clone -- ${toCloneUrl(project.url)} "Reference/${relSource}"`,
    `git -C "Reference/${relSource}" checkout --detach ${headSha}`,
    '```',
    '',
    '恢复命令需要网络和目录不存在。本文未执行恢复，也未验证远端可达。',
    '本地修改不由提交号恢复；如需复现改动，另行保全原工作区。',
    '阅读入口不证明项目已安装、可运行或已被本项目采用。',
    '',
  );
  return lines.join('\n');
}

export function syncProjectCatalog(
  refRoot: string,
  sourceRoot: string,
  project: ReferenceProject,
  headSha: string,
  today: string,
): { changed: boolean } {
  const catalogDir = getCatalogDir(refRoot, project.group, project.name);
  const readmePath = resolve(catalogDir, 'README.md');
  const upstreamReadmePath = resolve(catalogDir, 'upstream-README.md');
  const recordedSha = getCatalogRecordedSha(refRoot, project.group, project.name);
  const complete = isCatalogComplete(refRoot, project.group, project.name);

  if (complete && recordedSha === headSha) {
    return { changed: false };
  }

  mkdirSync(catalogDir, { recursive: true });
  const sourceDir = getProjectSourceDir(sourceRoot, project.group, project.name);
  const readmeSourceName = findFirstFile(sourceDir, README_CANDIDATES);
  const licenseSourceName = findFirstFile(sourceDir, LICENSE_CANDIDATES);

  let changed = false;

  const nextUpstreamText = readmeSourceName
    ? rewriteRelativeLinks(readFileSync(resolve(sourceDir, readmeSourceName), 'utf8').replace(/\r\n?/g, '\n'), project.repo, headSha)
    : `# ${project.name}\n\n上游仓库未提供 README 文件。\n`;
  const prevUpstreamText = statSync(upstreamReadmePath, { throwIfNoEntry: false })?.isFile()
    ? readFileSync(upstreamReadmePath, 'utf8').replace(/\r\n?/g, '\n')
    : null;
  if (prevUpstreamText !== nextUpstreamText) {
    writeFileSync(upstreamReadmePath, nextUpstreamText, 'utf8');
    changed = true;
  }

  if (licenseSourceName) {
    const destLicense = resolve(catalogDir, 'upstream-LICENSE');
    const srcLicense = resolve(sourceDir, licenseSourceName);
    const srcContent = readFileSync(srcLicense);
    const prevLicense = statSync(destLicense, { throwIfNoEntry: false })?.isFile()
      ? readFileSync(destLicense)
      : null;
    if (!prevLicense || !prevLicense.equals(srcContent)) {
      copyFileSync(srcLicense, destLicense);
      changed = true;
    }
  }

  const existingReadme = statSync(readmePath, { throwIfNoEntry: false })?.isFile()
    ? readFileSync(readmePath, 'utf8').replace(/\r\n?/g, '\n')
    : null;
  const nextReadme = existingReadme
    ? updateExistingCatalogReadme(existingReadme, project, headSha, today, readmeSourceName)
    : createCatalogReadme(project, headSha, today, readmeSourceName, licenseSourceName);

  if (existingReadme !== nextReadme) {
    writeFileSync(readmePath, nextReadme, 'utf8');
    changed = true;
  }

  return { changed };
}
