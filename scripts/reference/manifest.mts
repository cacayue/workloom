import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { check as checkIndex } from '../../Reference/check-index.mts';
import { writeFileAtomic } from '../lib/inputs.mts';
import { normalizeGitHubRepo } from './git.mts';
import { encodeMarkdownPath, getCatalogFolder, getProjectRelativePath } from './paths.mts';
import type { ReferenceManifest } from './types.mts';

const DEFAULT_FOOTER = `## 研究资料

\`SourceDOC/\` 保存研究笔记、工程架构说明和来源包，不计入源码项目总数。

## 阅读与恢复

项目说明与上游 README 快照保存在 \`catalog/\`，随主仓库交付。
项目目录和规则列指向本地源码，未恢复时可以不存在。
恢复命令、参考提交、许可和限制见各项目说明。
外部源码保持原路径，不修改、不删除。

## 维护方式

Agent 先读 [Reference 维护规则](AGENTS.md)。

- 归属：一个项目只属于一个领域目录；新增项目先决定领域，再放入对应目录。
- 描述：按项目 README 提炼一句话、≤50 字，说明「它是什么 / 解决什么问题」，不写安装步骤与营销语。
- 同步：新增、移动、删除或重命名项目后，更新分组表、明细表与项目总数。
- 校验：运行 \`node Reference/check-index.mts\`。默认严格检查本地源码。无源码时运行 \`node Reference/check-index.mts --catalog\`。两种模式均校验索引与 catalog；退出码 0 表示所选检查通过。
- GitHub 列取自各仓库 \`remote.origin.url\`；目录名与上游仓库名不一定一致，以该列为准。
- 索引仅反映本地目录，不代表上游版本、安装状态或可运行性。
`;

export function loadManifest(refRoot: string): ReferenceManifest {
  const manifestPath = resolve(refRoot, 'projects.json');
  const raw = readFileSync(manifestPath, 'utf8');
  return JSON.parse(raw) as ReferenceManifest;
}

export function validateManifest(manifest: ReferenceManifest): string[] {
  const errors: string[] = [];
  if (manifest.version !== 1) {
    errors.push(`projects.json: 不支持的版本 ${String(manifest.version)}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(manifest.updatedAt)) {
    errors.push(`projects.json: updatedAt 格式无效 (${manifest.updatedAt})`);
  }

  const validSegment = (value: string) => Boolean(value) && !value.startsWith('.') && !/[/\\\r\n]/.test(value);
  const groupDirs = new Set<string>();
  const groupLabels = new Set<string>();
  for (const group of manifest.groups) {
    if (!group.dir || !group.label) {
      errors.push(`projects.json: 分组缺少 dir 或 label`);
      continue;
    }
    if (group.dir !== '.' && !validSegment(group.dir)) errors.push(`projects.json: 无效分组目录 ${group.dir}`);
    if (groupDirs.has(group.dir)) errors.push(`projects.json: 重复分组目录 ${group.dir}`);
    if (groupLabels.has(group.label)) errors.push(`projects.json: 重复分组名 ${group.label}`);
    groupDirs.add(group.dir);
    groupLabels.add(group.label);
  }

  const seenProjects = new Set<string>();
  for (const project of manifest.projects) {
    if (!groupDirs.has(project.group)) {
      errors.push(`projects.json: ${project.name} 引用了未定义分组 ${project.group}`);
    }
    if (!validSegment(project.name)) errors.push(`projects.json: 无效项目目录 ${project.name}`);
    const key = `${project.group}/${project.name}`;
    if (seenProjects.has(key)) {
      errors.push(`projects.json: 重复项目 ${key}`);
    }
    seenProjects.add(key);

    const descLen = [...project.description].length;
    if (descLen === 0) {
      errors.push(`projects.json: ${project.name} 缺少描述`);
    } else if (descLen > 50) {
      errors.push(`projects.json: ${project.name} 描述 ${descLen} 字，超过 50 字上限`);
    }
    if (!project.repo || normalizeGitHubRepo(project.url)?.toLowerCase() !== project.repo.toLowerCase()) {
      errors.push(`projects.json: ${project.name} 的 url 与 GitHub repo 不一致`);
    }
  }

  return errors;
}

function extractFooter(existingReadme: string | null): string {
  if (!existingReadme) return DEFAULT_FOOTER;
  const normalized = existingReadme.replace(/\r\n?/g, '\n');
  const idx = normalized.indexOf('## 研究资料');
  if (idx === -1) return DEFAULT_FOOTER;
  return normalized.slice(idx).trimEnd() + '\n';
}

function renderReadme(manifest: ReferenceManifest, existingReadme: string | null): string {
  const counts = new Map<string, number>();
  for (const project of manifest.projects) {
    counts.set(project.group, (counts.get(project.group) ?? 0) + 1);
  }

  const lines: string[] = [
    '# Reference 索引',
    '',
    `本地参考项目按领域分组收录，共 ${manifest.projects.length} 个。描述为按各项目 README 提炼的一句话摘要（≤50 字）；说明入口可离线阅读；本地源码按需恢复。`,
    '',
    `更新日期：${manifest.updatedAt}。`,
    '',
    '## 分组一览',
    '',
    '| 分组 | 目录 | 项目数 | 范围 |',
    '| --- | --- | --- | --- |',
  ];

  for (const group of manifest.groups) {
    const dirLink = group.dir === '.' ? './' : `${group.dir}/`;
    const count = counts.get(group.dir) ?? 0;
    lines.push(`| ${group.label} | [\`${dirLink}\`](${dirLink}) | ${count} | ${group.scope} |`);
  }

  const orderedGroups = [...manifest.groups].sort((a, b) => a.sectionOrder - b.sectionOrder);
  for (const group of orderedGroups) {
    const groupProjects = manifest.projects.filter(p => p.group === group.dir);
    lines.push('');
    lines.push(`## ${group.label}（${groupProjects.length}）`);
    if (group.intro) {
      lines.push('');
      lines.push(group.intro);
    }
    lines.push('');
    lines.push('| 项目目录 | 描述 | GitHub | 说明 | 规则 |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const project of groupProjects) {
      const relPath = getProjectRelativePath(project.group, project.name);
      const encodedRel = encodeMarkdownPath(relPath);
      const catalogFolder = getCatalogFolder(project.group);
      const catalogLink = encodeMarkdownPath(`catalog/${catalogFolder}/${project.name}/README.md`);
      const rulesCell = project.agentsMd ? `[AGENTS.md](${encodedRel}/AGENTS.md)` : '—';
      lines.push(
        `| [${project.name}](${encodedRel}/) | ${project.description} | [${project.repo}](${project.url}) | [参考说明](${catalogLink}) | ${rulesCell} |`,
      );
    }
  }

  lines.push('');
  return lines.join('\n') + '\n' + extractFooter(existingReadme);
}

export function saveManifestAndReadme(
  refRoot: string,
  manifest: ReferenceManifest,
): { manifestChanged: boolean; readmeChanged: boolean } {
  const manifestPath = resolve(refRoot, 'projects.json');
  const readmePath = resolve(refRoot, 'README.md');

  const nextManifestText = JSON.stringify(manifest, null, 2) + '\n';
  const prevManifestText = statSync(manifestPath, { throwIfNoEntry: false })?.isFile()
    ? readFileSync(manifestPath, 'utf8')
    : null;
  const manifestChanged = prevManifestText !== nextManifestText;
  if (manifestChanged) {
    writeFileAtomic(manifestPath, nextManifestText);
  }

  const prevReadmeText = statSync(readmePath, { throwIfNoEntry: false })?.isFile()
    ? readFileSync(readmePath, 'utf8').replace(/\r\n?/g, '\n')
    : null;
  const nextReadmeText = renderReadme(manifest, prevReadmeText);
  const readmeChanged = prevReadmeText !== nextReadmeText;
  if (readmeChanged) {
    writeFileAtomic(readmePath, nextReadmeText);
  }

  return { manifestChanged, readmeChanged };
}

export function isReadmeInSync(refRoot: string, manifest: ReferenceManifest): boolean {
  const readmePath = resolve(refRoot, 'README.md');
  if (!statSync(readmePath, { throwIfNoEntry: false })?.isFile()) return false;
  const current = readFileSync(readmePath, 'utf8').replace(/\r\n?/g, '\n');
  const rendered = renderReadme(manifest, current);
  return current === rendered;
}

export function runOfflineIndexCheck(refRoot: string, catalogOnly: boolean): { ok: boolean; output: string } {
  const output = checkIndex(refRoot, catalogOnly);
  return { ok: output.startsWith('OK:'), output };
}
