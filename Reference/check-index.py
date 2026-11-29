#!/usr/bin/env python3
"""校验 Reference/README.md 索引与磁盘目录一致。

检查项：
1. 顶层分组目录与「分组一览」表一一对应。
2. 每个分组明细表的项目行与组内实际子目录一一对应（不多不少）。
3. 标题声明的项目总数等于明细行总数。
4. 每个项目行有 GitHub 地址（不允许空或 `—`）。
5. 描述不超过 50 字。
6. 所有本地链接可解析（含 %20 等 URL 编码）。

用法：python3 Reference/check-index.py [--catalog]
默认严格核对本地源码。--catalog 仅核对随仓库交付的阅读资料。
退出码：0 通过，1 存在不一致。
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
INDEX = ROOT / "README.md"

LINK = re.compile(r"\]\(([^)#]+)\)")
ROW = re.compile(r"^\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|(.*)$")
TOTAL = re.compile(r"共\s*(\d+)\s*个")
GROUP_DIR = re.compile(r"^\|\s*(.+?)\s*\|\s*\[`([^`]+)/`\]")


def split_sections(text: str) -> list[tuple[str, str]]:
    chunks = re.split(r"^##\s+(.+)$", text, flags=re.M)
    return [(chunks[i].strip(), chunks[i + 1]) for i in range(1, len(chunks) - 1, 2)]


def main(catalog: bool = False) -> int:
    if not INDEX.is_file():
        print(f"FAIL: 缺少 {INDEX}")
        return 1
    text = INDEX.read_text()
    sections = split_sections(text)
    overview = dict(sections).get("分组一览", "")

    label_to_dir: dict[str, str] = {}
    for line in overview.splitlines():
        m = GROUP_DIR.match(line)
        if m:
            label_to_dir[m.group(1).strip()] = m.group(2).strip("/")

    errors: list[str] = []
    standalone = set()
    for title, body in sections:
        label = re.sub(r"（\d+）$", "", title)
        if label_to_dir.get(label) == ".":
            standalone.update(m.group(1) for line in body.splitlines() if (m := ROW.match(line)))
    group_dirs = set(label_to_dir.values()) - {"."}
    disk_groups = {p.name for p in ROOT.iterdir() if p.is_dir() and not p.name.startswith(".")}
    maintenance_dirs = {"catalog", "__pycache__", "SourceDOC"}
    disk_groups -= maintenance_dirs | standalone
    for missing in sorted(disk_groups - group_dirs) if not catalog else []:
        errors.append(f"分组未在「分组一览」登记: {missing}")
    for ghost in sorted(group_dirs - disk_groups) if not catalog else []:
        errors.append(f"「分组一览」指向不存在的目录: {ghost}")

    total = 0
    for title, body in sections:
        m = re.match(r"^(.+?)（(\d+)）$", title)
        if not m:
            continue
        label, declared = m.group(1).strip(), int(m.group(2))
        group_dir = label_to_dir.get(label)
        if not group_dir:
            errors.append(f"分组标题无法对应目录: {title}")
            continue
        base = ROOT / group_dir
        rows: dict[str, list[str]] = {}
        for line in body.splitlines():
            rm = ROW.match(line)
            if not rm:
                continue
            name = rm.group(1).strip()
            cells = [c.strip() for c in rm.group(3).split("|")]
            if name in rows:
                errors.append(f"{label}: 重复登记 {name}")
            rows[name] = cells
            total += 1
            if len(cells) < 4:
                errors.append(f"{name}: 列数不足")
                continue
            desc, github = cells[0], cells[1]
            if len(desc) > 50:
                errors.append(f"{name}: 描述 {len(desc)} 字，超过 50 字上限")
            if not github.startswith("["):
                errors.append(f"{name}: 缺少 GitHub 地址")
            folder = "standalone" if group_dir == "." else group_dir
            entry = ROOT / "catalog" / folder / name
            for required in ("README.md", "upstream-README.md"):
                if not (entry / required).is_file():
                    errors.append(f"{name}: 缺少 catalog/{folder}/{name}/{required}")
            if (entry / "README.md").is_file():
                info = (entry / "README.md").read_text()
                if not re.search(r"参考提交：`[0-9a-f]{40}`", info):
                    errors.append(f"{name}: 缺少明确参考提交")

        actual = {p.name for p in base.iterdir() if p.is_dir()} if base.is_dir() else set()
        if group_dir == ".":
            actual -= group_dirs | maintenance_dirs
            actual = {name for name in actual if not name.startswith(".")}
        for d in sorted(actual - set(rows)) if not catalog else []:
            errors.append(f"{label}: 目录未登记 {d}")
        for d in sorted(set(rows) - actual) if not catalog else []:
            errors.append(f"{label}: 行指向不存在的目录 {d}")
        if declared != len(rows):
            errors.append(f"{label}: 标注 {declared} 个，明细 {len(rows)} 行")
        elif not catalog and declared != len(actual):
            errors.append(f"{label}: 标注 {declared} 个，磁盘 {len(actual)} 个")

    tm = TOTAL.search(text)
    if not tm:
        errors.append("标题缺少项目总数")
    elif int(tm.group(1)) != total:
        errors.append(f"标题总数 {tm.group(1)}，明细共 {total} 行")

    for href in LINK.findall(text):
        if href.startswith(("http://", "https://", "#", "mailto:")):
            continue
        if catalog and (href == "./" or any(href.startswith(d + "/") for d in group_dirs | standalone)):
            continue
        if not (ROOT / unquote(href)).exists():
            errors.append(f"链接失效: {href}")

    for doc in (ROOT / "catalog").rglob("README.md"):
        for href in LINK.findall(doc.read_text()):
            if href.startswith(("https://", "http://", "#", "mailto:")):
                continue
            if not (doc.parent / unquote(href)).exists():
                errors.append(f"catalog 链接失效: {doc.relative_to(ROOT)} -> {href}")

    if errors:
        print(f"FAIL ({len(errors)} 处)")
        for e in errors:
            print("  -", e)
        return 1
    scope = "catalog（未检查本地源码完整性）" if catalog else "本地源码与 catalog"
    print(f"OK: {len(label_to_dir)} 个分组, {total} 个项目；{scope}、总数、描述、链接一致")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", action="store_true", help="仅检查索引与随仓库交付的说明，不要求本地源码")
    sys.exit(main(parser.parse_args().catalog))
