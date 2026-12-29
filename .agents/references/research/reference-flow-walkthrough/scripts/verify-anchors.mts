#!/usr/bin/env node
import { readFileSync, statSync, realpathSync, readdirSync } from "node:fs";
import { basename, relative, resolve } from "node:path";

const help = "usage: verify-anchors.mts [-h] --root ROOT [--base BASE] [--window WINDOW] doc\n\n校验导读文档里的 `文件:行号（符号名）` 锚点。 解析顺序（逐级回退，绝不静默选错）： 1. 相对 --root； 2. 相对任一 --base； 3.\n按文件名回退，但只在行号有效的候选唯一时采用。 检查项： - 文件能否解析到；解析不到算硬错误。 - 行号是否超出文件行数；超出算硬错误。 -\n带符号名的锚点，符号偏移算提示，全文找不到则报错。 用法： node verify-anchors.mts <doc.md> --root <源码根>\n[--base apps/server/src] 退出码：0 无硬错误，1 输入无效、路径无法解析、行号越界或符号缺失。\n\npositional arguments:\n  doc\n\noptions:\n  -h, --help       show this help message and exit\n  --root ROOT      参考项目源码根\n  --base BASE      额外的路径基准，可重复；相对 --root\n  --window WINDOW  符号允许的偏移行数，默认 2\n";
const usage = help.split("\n")[0];
function invalid(message: string): never {
  console.error(usage + "\nverify-anchors.mts: error: " + message);
  process.exit(2);
}

function argumentsOf(args: string[]) {
  let root: string | undefined;
  const bases: string[] = [], docs: string[] = [];
  const options = ["--root", "--base", "--window", "--help"];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--") { docs.push(...args.slice(i + 1)); break; }
    if (!arg.startsWith("-") || arg === "-") { docs.push(arg); continue; }
    const split = arg.indexOf("=");
    const key = split < 0 ? arg : arg.slice(0, split);
    const option = options.find(o => key.startsWith("--") && o.startsWith(key));
    if (arg === "-h" || option === "--help") { process.stdout.write(help); process.exit(0); }
    if (!option) invalid("unrecognized arguments: " + arg);
    const value = split < 0 ? args[++i] : arg.slice(split + 1);
    if (value === undefined || (split < 0 && /^-(?!\d+$).+/.test(value))) invalid("argument " + option + ": expected one argument");
    if (option === "--root") root = value;
    else if (option === "--base") bases.push(value);
    else if (!/^[+-]?\d(?:_?\d)*$/.test(value.trim())) invalid("argument --window: invalid int value: '" + value + "'");
  }
  if (!docs.length || root === undefined) invalid("the following arguments are required: " + [!docs.length && "doc", root === undefined && "--root"].filter(Boolean).join(", "));
  if (docs.length > 1) invalid("unrecognized arguments: " + docs.slice(1).join(" "));
  return { doc: docs[0]!, root, bases };
}

function linesOf(path: string) {
  const lines = readFileSync(path, "utf8").split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

type Range = [number, number];
function ranges(spec: string): Range[] {
  const result: Range[] = [];
  for (const chunk of spec.split(/[,/]/)) {
    const m = /^(\d+)(?:\s*[-–]\s*(-?\d+))?$/.exec(chunk.trim());
    if (!m) continue;
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    result.push([Math.min(a,b), Math.max(a,b)]);
  }
  return result;
}

function* anchorsOf(lines: string[]) {
  const full = /([A-Za-z0-9_.\-/@{}\[\]$]+?\.(?:ts|tsx|js|jsx|mjs|cjs|py|rs|go|md|json|jsonc|toml|yml|yaml|sql|cs|java|kt|swift|c|cc|cpp|h|hpp|rb|php|ex|exs|vue|svelte|sh)):([0-9][0-9,\-/ –]*)/g;
  const bare = /(?<![\p{L}\p{N}_.:/]):([0-9][0-9,\-/ –]*)/gu;
  for (const [index, line] of lines.entries()) {
    let path = "";
    const matches = [...line.matchAll(full), ...line.matchAll(bare)].sort((a,b) => a.index - b.index);
    for (const m of matches) {
      if (m[2] !== undefined) path = m[1]!;
      if (!path) continue;
      const tail = [...line.slice(m.index + 1)].slice(0,159).join("");
      const symbol = /[（(]\s*`([^`]{1,120})`\s*[）)]/u.exec(tail)?.[1];
      yield { path, line: index + 1, ranges: ranges(m[2] ?? m[1]!), symbol: symbol?.trim() && !/^:\s*\p{Nd}/u.test(symbol) ? symbol : undefined };
    }
  }
}

const normalize = (s: string) => s.trim().replace(/\s+/g, " ");
function findSymbol(lines: string[], target: string, near: number) {
  let closest: number | undefined;
  for (const [i, line] of lines.entries()) {
    if (normalize(line).includes(target) && (closest === undefined || Math.abs(i+1-near) < Math.abs(closest-near))) closest = i+1;
  }
  if (closest !== undefined) return closest;
  const joined = normalize(lines.join("\n"));
  const index = joined.indexOf(target);
  if (index < 0) return;
  const offset = [...joined.slice(0,index)].length;
  let consumed = 0;
  for (const [i,line] of lines.entries()) {
    consumed += [...normalize(line)].length + 1;
    if (consumed > offset) return i+1;
  }
}

function main() {
  const args = argumentsOf(process.argv.slice(2));
  if (!statSync(args.doc,{throwIfNoEntry:false})?.isFile()) { console.log("FAIL: 找不到文档 " + args.doc); return 1; }
  if (!statSync(args.root,{throwIfNoEntry:false})?.isDirectory()) { console.log("FAIL: 找不到源码根 " + args.root); return 1; }
  const root = realpathSync(args.root);
  const anchors = [...anchorsOf(linesOf(args.doc))];
  if (!anchors.length) { console.log("未发现锚点。检查文档是否使用 `文件:行号（符号）` 格式。"); return 0; }
  const bases = [root,...args.bases.map(b => resolve(root,b))];
  const cache = new Map<string,string[]>();
  function source(path:string) {
    let lines = cache.get(path);
    if (!lines) {
      try { lines = linesOf(path); } catch { lines = []; }
      cache.set(path,lines);
    }
    return lines;
  }
  const names = new Set(anchors.map(a => basename(a.path)));
  const files = new Map<string,string[]>();
  let indexed = false;
  const errors:string[] = [], notes:string[] = [];
  const fallbacks = new Map<string,number>(), resolved = new Set<string>();
  for (const anchor of anchors) {
    let target: string | undefined, hint = "";
    const prefix = `第 ${anchor.line} 行: `;
    for (const base of bases) {
      const path = resolve(base,anchor.path);
      if (!statSync(path,{throwIfNoEntry:false})?.isFile()) continue;
      const actual = realpathSync(path), rel = relative(root,actual);
      if (/^\.\.(?:[/\\]|$)/.test(rel)) continue;
      target = actual;
      if (base !== root) hint = `按 ${basename(base)} 基准解析`;
      break;
    }
    if (!target) {
      if (!indexed) {
        const skip = new Set([".git",".repos","node_modules","vendor","target","dist","build","out",".venv","__pycache__"]);
        function scan(dir:string) {
          const entries = readdirSync(dir,{withFileTypes:true});
          for (const entry of entries) {
            if (skip.has(entry.name)) continue;
            const path = resolve(dir,entry.name);
            if (entry.isDirectory()) { scan(path); continue; }
            if (!names.has(entry.name) || !statSync(path,{throwIfNoEntry:false})?.isFile()) continue;
            const paths = files.get(entry.name) ?? [];
            paths.push(path); files.set(entry.name,paths);
          }
        }
        scan(root);
        indexed = true;
      }
      const name = basename(anchor.path);
      const candidates = (files.get(name) ?? []).filter(p => anchor.ranges.every(([a,b]) => a >= 1 && b <= source(p).length));
      if (candidates.length !== 1) {
        const detail = candidates.length ? `（${name} 有 ${candidates.length} 个同名候选（${candidates.slice(0,3).map(p => relative(root,p)).join(", ")}…），请写全相对路径）` : "";
        errors.push(prefix + "无法解析 " + anchor.path + detail); continue;
      }
      target = candidates[0]!;
      hint = "按文件名回退到 " + relative(root,target);
    }
    resolved.add(target);
    if (hint) fallbacks.set(hint,(fallbacks.get(hint) ?? 0)+1);
    const lines = source(target);
    for (const [a,b] of anchor.ranges) {
      if (a < 1 || b > lines.length) {
        errors.push(prefix + `${anchor.path} 行号 ${a}-${b} 超出文件行数 ${lines.length}`); continue;
      }
      const symbol = anchor.symbol;
      if (!symbol || normalize(lines.slice(a-1,b).join("\n")).includes(normalize(symbol))) continue;
      const hit = findSymbol(lines,normalize(symbol),a);
      if (hit === undefined) errors.push(prefix + `${anchor.path} 全文未见符号 ${symbol}`);
      else notes.push(prefix + `${anchor.path}:${a} 未含 ${symbol}，实际在 ${hit} 行`);
    }
  }
  if (fallbacks.size) {
    console.log("路径回退（文档用了短路径，按文件名或基准找到；不影响结论）：");
    for (const [hint,count] of [...fallbacks].sort((a,b)=>b[1]-a[1]).slice(0,10)) console.log(`  ${String(count).padStart(3)}x ${hint}`);
  }
  for (const n of notes) console.log("NOTE: " + n);
  if (errors.length) {
    console.log(`FAIL (${errors.length} 处)`);
    for (const e of errors) console.log("  -",e);
    return 1;
  }
  console.log(`OK: ${anchors.length} 个锚点，${resolved.size} 个文件；行号均在有效范围（${notes.length} 条提示）`);
  return 0;
}
process.exitCode = main();
