import { existsSync, globSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');
const stat = (path: string) => statSync(path, { throwIfNoEntry: false });
const dirs = (path: string) => stat(path)?.isDirectory()
  ? readdirSync(path).filter(name => stat(resolve(path, name))?.isDirectory()) : [];
const row = /^\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|(.*)$/;
const maintenance = new Set(['catalog', '__pycache__', 'SourceDOC']);
const links = (body: string) => Array.from(body.matchAll(/\]\(([^)#]+)\)/g), m => m[1]!)
  .filter(href => !/^(https?:\/\/|#|mailto:)/.test(href));
// Like urllib.parse.unquote, preserve malformed escapes and replace invalid UTF-8.
const decode = (href: string) => href.replace(/(?:%[\da-f]{2})+/gi, run => Buffer.from(run.replaceAll('%', ''), 'hex').toString());

export function check(root: string, catalog: boolean): string {
  const index = resolve(root, 'README.md');
  if (!stat(index)?.isFile()) return `FAIL: 缺少 ${index}`;
  const text = read(index);
  const chunks = text.split(/^##\s+(.+)$/gm);
  const sections: [string, string][] = [];
  for (let i = 1; i < chunks.length; i += 2) sections.push([chunks[i]!.trim(), chunks[i + 1]!]);
  const labels = new Map<string, string>();
  for (const line of (new Map(sections).get('分组一览') ?? '').split('\n')) {
    const m = /^\|\s*(.+?)\s*\|\s*\[`([^`]+)\/`\]/.exec(line);
    if (m) labels.set(m[1]!.trim(), m[2]!.replace(/^\/+|\/+$/g, ''));
  }
  const groups = new Set(labels.values());
  groups.delete('.');
  const standalone = new Set<string>();
  for (const [title, body] of sections) {
    if (labels.get(title.replace(/（\d+）$/, '')) !== '.') continue;
    for (const line of body.split('\n')) {
      const m = row.exec(line);
      if (m) standalone.add(m[1]!);
    }
  }
  const errors: string[] = [];
  function compare(actual: Set<string>, expected: Set<string>, prefix: string) {
    for (const name of [...actual].sort()) if (!expected.has(name)) errors.push(prefix + name);
  }
  if (!catalog) {
    const disk = new Set(dirs(root).filter(d => !d.startsWith('.') && !maintenance.has(d) && !standalone.has(d)));
    compare(disk, groups, '分组未在「分组一览」登记: ');
    compare(groups, disk, '「分组一览」指向不存在的目录: ');
  }
  let total = 0;
  for (const [title, body] of sections) {
    const heading = /^(.+?)（(\d+)）$/.exec(title);
    if (!heading) continue;
    const label = heading[1]!.trim(), declared = Number(heading[2]);
    const group = labels.get(label);
    if (!group) {
      errors.push(`分组标题无法对应目录: ${title}`);
      continue;
    }
    const rows = new Set<string>();
    for (const line of body.split('\n')) {
      const m = row.exec(line);
      if (!m) continue;
      const name = m[1]!.trim(), cells = m[3]!.split('|').map(c => c.trim());
      if (rows.has(name)) errors.push(`${label}: 重复登记 ${name}`);
      rows.add(name);
      total++;
      if (cells.length < 4) {
        errors.push(`${name}: 列数不足`);
        continue;
      }
      const length = [...cells[0]!].length;
      if (length > 50) errors.push(`${name}: 描述 ${length} 字，超过 50 字上限`);
      if (!cells[1]!.startsWith('[')) errors.push(`${name}: 缺少 GitHub 地址`);
      const folder = group === '.' ? 'standalone' : group;
      const entry = resolve(root, 'catalog', folder, name);
      for (const file of ['README.md', 'upstream-README.md']) {
        if (!stat(resolve(entry, file))?.isFile()) errors.push(`${name}: 缺少 catalog/${folder}/${name}/${file}`);
      }
      const doc = resolve(entry, 'README.md');
      if (stat(doc)?.isFile() && !/参考提交：`[0-9a-f]{40}`/.test(read(doc))) errors.push(`${name}: 缺少明确参考提交`);
    }
    const actual = new Set(catalog ? [] : dirs(resolve(root, group)).filter(d =>
      group !== '.' || (!groups.has(d) && !maintenance.has(d) && !d.startsWith('.'))));
    if (!catalog) {
      compare(actual, rows, `${label}: 目录未登记 `);
      compare(rows, actual, `${label}: 行指向不存在的目录 `);
    }
    if (declared !== rows.size) errors.push(`${label}: 标注 ${declared} 个，明细 ${rows.size} 行`);
    else if (!catalog && declared !== actual.size) errors.push(`${label}: 标注 ${declared} 个，磁盘 ${actual.size} 个`);
  }
  const count = /共\s*(\d+)\s*个/.exec(text);
  if (!count) errors.push('标题缺少项目总数');
  else if (Number(count[1]) !== total) errors.push(`标题总数 ${count[1]}，明细共 ${total} 行`);
  for (const href of links(text)) {
    if (catalog && (href === './' || [...groups, ...standalone].some(d => href.startsWith(d + '/')))) continue;
    if (!existsSync(resolve(root, decode(href)))) errors.push(`链接失效: ${href}`);
  }
  for (const rel of globSync('catalog/**/README.md', { cwd: root })) {
    const doc = resolve(root, rel);
    for (const href of links(read(doc))) {
      if (!existsSync(resolve(dirname(doc), decode(href)))) errors.push(`catalog 链接失效: ${relative(root, doc)} -> ${href}`);
    }
  }
  return errors.length ? [`FAIL (${errors.length} 处)`, ...errors.map(e => '  - ' + e)].join('\n')
    : `OK: ${labels.size} 个分组, ${total} 个项目；${catalog ? 'catalog（未检查本地源码完整性）' : '本地源码与 catalog'}、总数、描述、链接一致`;
}

if (import.meta.main) {
  const usage = 'usage: check-index.mts [-h] [--catalog]';
  const args = process.argv.slice(2);
  const option = (arg: string, name: string) => arg.length > 2 && name.startsWith(arg);
  const unknown = args.filter(arg => !option(arg, '--catalog'));
  if (args.some(arg => arg === '-h' || option(arg, '--help'))) {
    console.log(`usage: check-index.mts [-h] [--catalog]

校验 Reference/README.md 索引与磁盘目录一致。 检查项： 1. 顶层分组目录与「分组一览」表一一对应。 2.
每个分组明细表的项目行与组内实际子目录一一对应（不多不少）。 3. 标题声明的项目总数等于明细行总数。 4. 每个项目行有 GitHub 地址（不允许空或
\`—\`）。 5. 描述不超过 50 字。 6. 所有本地链接可解析（含 %20 等 URL 编码）。 用法：node Reference/check-index.mts [--catalog] 默认严格核对本地源码。--catalog 仅核对随仓库交付的阅读资料。 退出码：0 通过，1 存在不一致。

options:
  -h, --help  show this help message and exit
  --catalog   仅检查索引与随仓库交付的说明，不要求本地源码`);
  } else if (unknown.length) {
    console.error(usage + '\ncheck-index.mts: error: unrecognized arguments: ' + unknown.join(' '));
    process.exitCode = 2;
  } else {
    const output = check(import.meta.dirname, args.length > 0);
    console.log(output);
    process.exitCode = output.startsWith('OK:') ? 0 : 1;
  }
}
