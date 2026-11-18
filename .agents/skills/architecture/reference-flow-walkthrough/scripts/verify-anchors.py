#!/usr/bin/env python3
"""校验导读文档里的 `文件:行号（符号名）` 锚点。

解析顺序（逐级回退，绝不静默选错）：
1. 相对 --root；
2. 相对任一 --base；
3. 按文件名回退，但只在行号有效的候选唯一时采用。

检查项：
- 文件能否解析到；解析不到算硬错误。
- 行号是否超出文件行数；超出算硬错误。
- 带符号名的锚点，符号偏移算提示，全文找不到则报错。

用法：
  python3 verify-anchors.py <doc.md> --root <源码根> [--base apps/server/src]

退出码：0 无硬错误，1 输入无效、路径无法解析、行号越界或符号缺失。
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

# 限定扩展名，避免把 12:30 之类的文本当锚点。
EXTENSIONS = (
    "ts|tsx|js|jsx|mjs|cjs|py|rs|go|md|json|jsonc|toml|yml|yaml|sql|cs|java|kt|"
    "swift|c|cc|cpp|h|hpp|rb|php|ex|exs|vue|svelte|sh"
)

# 形如 `a/b/file.ts:763`、`file.ts:1017-1020`、`file.ts:4833/5351/7288`
FULL = re.compile(
    r"([A-Za-z0-9_.\-/@{}\[\]$]+?\.(?:" + EXTENSIONS + r"))(?::([0-9][0-9,\-/ \u2013]*))"
)
# 形如 `:1096` 的续写，沿用上文最近出现的完整路径
BARE = re.compile(r"(?<![\w.:/]):([0-9][0-9,\-/ \u2013]*)")
SYMBOL = re.compile(r"[（(]\s*`([^`]{1,120})`\s*[）)]")

# 第三方副本与构建产物：按文件名回退时不应参与，否则极易撞名。
SKIP_DIRS = {
    ".git",
    ".repos",
    "node_modules",
    "vendor",
    "target",
    "dist",
    "build",
    "out",
    ".venv",
    "__pycache__",
}

LINES: dict[Path, list[str]] = {}
BASENAMES: dict[str, list[Path]] = {}
# 形如 `:6744` 的内容是行号续写，不是符号名。
BARE_REFERENCE = re.compile(r"^:\s*\d")


def normalize(text: str) -> str:
    """折叠空白，使跨行的符号写法也能匹配。"""
    return re.sub(r"\s+", " ", text).strip()


def symbol_present(lines: list[str], start: int, end: int, symbol: str, window: int = 0) -> bool:
    """符号是否出现在区间内；window>0 时允许前后若干行。"""
    from_line = max(1, start - window)
    to_line = min(len(lines), end + window)
    return normalize(symbol) in normalize("\n".join(lines[from_line - 1 : to_line]))


def find_symbol_line(lines: list[str], symbol: str, near: int) -> int | None:
    """在全文中定位符号，优先返回离 near 最近的一处。

    同一符号常出现多次；报第一处会误导读者，所以按距离排序。
    """
    target = normalize(symbol)
    hits = [index for index, body in enumerate(lines, start=1) if target in normalize(body)]
    if hits:
        return min(hits, key=lambda index: abs(index - near))
    joined = normalize("\n".join(lines))
    if target not in joined:
        return None
    # 落在折叠后的文本里，回溯到原行号。
    offset = joined.index(target)
    consumed = 0
    for index, body in enumerate(lines, start=1):
        consumed += len(normalize(body)) + 1
        if consumed > offset:
            return index
    return None


def parse_ranges(spec: str) -> list[tuple[int, int]]:
    """把 `763`、`1017-1020`、`4833/5351` 解析成区间列表。"""
    ranges: list[tuple[int, int]] = []
    for chunk in re.split(r"[/,]", spec):
        chunk = chunk.strip().replace("\u2013", "-")
        if not chunk:
            continue
        if "-" in chunk:
            left, _, right = chunk.partition("-")
            try:
                start, end = int(left.strip()), int(right.strip())
            except ValueError:
                continue
            ranges.append((min(start, end), max(start, end)))
        else:
            try:
                value = int(chunk)
            except ValueError:
                continue
            ranges.append((value, value))
    return ranges


def lines_of(path: Path) -> list[str]:
    if path not in LINES:
        try:
            LINES[path] = path.read_text(errors="replace").splitlines()
        except OSError:
            LINES[path] = []
    return LINES[path]


def basename_index(root: Path, names: set[str]) -> dict[str, list[Path]]:
    """只为文档提到的文件名建索引，避免全盘遍历。"""
    missing = names - set(BASENAMES)
    if missing:
        for path in root.rglob("*"):
            if path.name in missing and path.is_file():
                if SKIP_DIRS & set(path.relative_to(root).parts):
                    continue
                BASENAMES.setdefault(path.name, []).append(path)
    return BASENAMES


def collect(text: str) -> list[dict]:
    """按出现顺序收集锚点；续写行沿用同一行内最近出现的完整路径。

    `:1096` 只在同一行已有路径时才继承，跨行继承会让表格里的行号引用
    错挂到上一行提到的文件。
    """
    found: list[dict] = []
    for doc_line, line in enumerate(text.splitlines(), start=1):
        events: list[tuple[int, str, str, bool]] = []
        for match in FULL.finditer(line):
            events.append((match.start(), match.group(1), match.group(2), False))
        for match in BARE.finditer(line):
            events.append((match.start(), "", match.group(1), True))
        events.sort(key=lambda item: item[0])
        line_path: str | None = None
        for offset, path, spec, bare in events:
            if bare:
                if line_path is None:
                    continue
                path = line_path
            else:
                line_path = path
            tail = line[offset + 1 : offset + 160]
            symbol = SYMBOL.search(tail)
            name = symbol.group(1) if symbol else None
            # `（:6744）` 之类是行号引用，不当作符号名。
            if name is not None and (BARE_REFERENCE.match(name) or not name.strip()):
                name = None
            found.append(
                {
                    "docLine": doc_line,
                    "path": path,
                    "ranges": parse_ranges(spec.rstrip(" /,")),
                    "symbol": name,
                }
            )
    return found


def fits(path: Path, anchor: dict, window: int = 2) -> tuple[bool, bool]:
    """返回 (行号是否都在范围内, 符号是否吻合)。

    符号允许 window 行的偏移：多行表达式的符号常落在锚点邻行，
    这属于可接受误差，真正的漂移会超出窗口。
    """
    lines = lines_of(path)
    in_range = True
    symbol_ok = True
    symbol = anchor["symbol"]
    for start, end in anchor["ranges"]:
        if start < 1 or end > len(lines):
            in_range = False
            continue
        if symbol and not symbol_present(lines, start, end, symbol, window):
            symbol_ok = False
    return in_range, symbol_ok


def resolve(
    root: Path, bases: list[Path], anchor: dict, names: set[str]
) -> tuple[Path | None, str]:
    """逐级回退解析，返回 (路径, 说明)。

    显式路径只要文件存在就采用，行号越界留给调用方报告；
    按文件名回退时用行号范围过滤候选；符号由调用方核对。
    """
    for base in [root] + bases:
        candidate = (base / anchor["path"]).resolve()
        try:
            candidate.relative_to(root.resolve())
        except ValueError:
            continue
        if candidate.is_file():
            return candidate, "" if base == root else f"按 {base.name} 基准解析"

    name = Path(anchor["path"]).name
    candidates = [
        p for p in basename_index(root, names).get(name, []) if fits(p, anchor)[0]
    ]
    if len(candidates) == 1:
        return candidates[0], f"按文件名回退到 {candidates[0].relative_to(root)}"
    if len(candidates) > 1:
        shown = ", ".join(str(p.relative_to(root)) for p in candidates[:3])
        return None, f"{name} 有 {len(candidates)} 个同名候选（{shown}…），请写全相对路径"
    return None, ""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("doc", type=Path)
    parser.add_argument("--root", type=Path, required=True, help="参考项目源码根")
    parser.add_argument(
        "--base",
        type=Path,
        action="append",
        default=[],
        help="额外的路径基准，可重复；相对 --root",
    )
    parser.add_argument(
        "--window", type=int, default=2, help="符号允许的偏移行数，默认 2"
    )
    args = parser.parse_args()

    if not args.doc.is_file():
        print(f"FAIL: 找不到文档 {args.doc}")
        return 1
    if not args.root.is_dir():
        print(f"FAIL: 找不到源码根 {args.root}")
        return 1

    bases = [(args.root / b).resolve() for b in args.base]
    anchors = collect(args.doc.read_text(errors="replace"))
    if not anchors:
        print("未发现锚点。检查文档是否使用 `文件:行号（符号）` 格式。")
        return 0
    names = {Path(a["path"]).name for a in anchors}

    errors: list[str] = []
    notes: list[str] = []
    fallbacks: dict[str, int] = {}
    resolved_files: set[str] = set()
    for anchor in anchors:
        target, hint = resolve(args.root, bases, anchor, names)
        if target is None:
            detail = f"（{hint}）" if hint else ""
            errors.append(f"第 {anchor['docLine']} 行: 无法解析 {anchor['path']}{detail}")
            continue
        resolved_files.add(str(target))
        if hint:
            # 短路径回退是常态，按目标文件汇总，避免百条同类提示淹没真正的问题。
            fallbacks[hint] = fallbacks.get(hint, 0) + 1
        lines = lines_of(target)
        for start, end in anchor["ranges"]:
            if start < 1 or end > len(lines):
                errors.append(
                    f"第 {anchor['docLine']} 行: {anchor['path']} 行号 "
                    f"{start}-{end} 超出文件行数 {len(lines)}"
                )
                continue
            symbol = anchor["symbol"]
            if not symbol or symbol_present(lines, start, end, symbol):
                continue
            hit = find_symbol_line(lines, symbol, start)
            if hit is None:
                # 符号全文都找不到，说明锚点已经失去身份，不能只当提示。
                errors.append(
                    f"第 {anchor['docLine']} 行: {anchor['path']} 全文未见符号 {symbol}"
                )
            else:
                notes.append(
                    f"第 {anchor['docLine']} 行: {anchor['path']}:{start} 未含 "
                    f"{symbol}，实际在 {hit} 行"
                )

    if fallbacks:
        print("路径回退（文档用了短路径，按文件名或基准找到；不影响结论）：")
        for hint, count in sorted(fallbacks.items(), key=lambda item: -item[1])[:10]:
            print(f"  {count:>3}x {hint}")
    for note in notes:
        print(f"NOTE: {note}")
    if errors:
        print(f"FAIL ({len(errors)} 处)")
        for error in errors:
            print("  -", error)
        return 1
    print(
        f"OK: {len(anchors)} 个锚点，{len(resolved_files)} 个文件；"
        f"行号均在有效范围（{len(notes)} 条提示）"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
