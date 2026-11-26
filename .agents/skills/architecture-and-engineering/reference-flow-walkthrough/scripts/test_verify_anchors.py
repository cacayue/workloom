#!/usr/bin/env python3
"""verify-anchors.py 的回归测试。

覆盖三类曾经出错的场景：
1. 表格里的裸行号不得跨行继承上一行的路径。
2. 短文件名回退只能在行号有效的候选唯一时生效。
3. 符号跨行书写时仍应判为吻合。

用法：python3 test_verify_anchors.py
"""
from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

SCRIPT = Path(__file__).with_name("verify-anchors.py")
FAILURES: list[str] = []


def run(doc: Path, root: Path, *bases: str) -> tuple[int, str]:
    command = [sys.executable, str(SCRIPT), str(doc), "--root", str(root)]
    for base in bases:
        command += ["--base", base]
    result = subprocess.run(command, capture_output=True, text=True)
    return result.returncode, result.stdout + result.stderr


def expect(name: str, condition: bool, detail: str) -> None:
    if condition:
        print(f"ok   {name}")
    else:
        print(f"FAIL {name}: {detail}")
        FAILURES.append(name)


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "src" / "deep").mkdir(parents=True)
        (root / "src" / "deep" / "alpha.ts").write_text(
            "\n".join(
                [
                    "// alpha",
                    "export const createThing = () => {",  # 2
                    "  return 1;",
                    "};",
                    "export const commitCommand = Effect.fn(",  # 5
                    "  () => 1,",
                    ");",
                ]
            )
        )
        # 同名文件，行少，用来验证按文件名回退时的消歧。
        (root / "src" / "alpha.ts").write_text("x\ny\n")
        (root / "beta.ts").write_text(
            "\n".join(["one", "two", "three", "four", "five", "six"])
        )

        # 1. 表格里的裸行号不得跨行继承上一行的路径。
        #    先有一行带路径的锚点，下一行只写 `:999`；
        #    若错误继承，就会解析到 alpha.ts 并因 999 越界而失败。
        doc = root / "table.md"
        doc.write_text(
            "| 环节 | 位置 |\n"
            "| --- | --- |\n"
            "| a | `src/deep/alpha.ts:5`（`commitCommand`） |\n"
            "| b | 见 `:999` 处 |\n"
        )
        code, out = run(doc, root)
        expect(
            "表格裸行号不跨行继承",
            code == 0 and "1 个锚点" in out,
            f"期望只统计 1 个锚点且不越界，实际 exit={code} out={out!r}",
        )

        # 2. 同名文件回退用行号范围缩小候选。
        doc2 = root / "ambiguous.md"
        doc2.write_text("`alpha.ts:5`（`commitCommand`）\n")
        code, out = run(doc2, root)
        expect(
            "同名文件按行号范围消歧",
            code == 0 and "src/deep/alpha.ts" in out,
            f"exit={code} out={out!r}",
        )

        # 3. 符号跨行折叠后仍算吻合。
        doc3 = root / "multiline.md"
        doc3.write_text("`src/deep/alpha.ts:5`（`commitCommand = Effect.fn`）\n")
        code, out = run(doc3, root)
        expect("跨行符号可匹配", code == 0, f"exit={code} out={out!r}")

        # 4. 越界行号必须失败。
        doc4 = root / "range.md"
        doc4.write_text("`beta.ts:99`（`one`）\n")
        code, _ = run(doc4, root)
        expect("越界行号失败", code == 1, "期望 exit=1")

        # 5. 符号全文不存在必须失败。
        doc5 = root / "missing.md"
        doc5.write_text("`beta.ts:1`（`NoSuchSymbol`）\n")
        code, _ = run(doc5, root)
        expect("符号缺失失败", code == 1, "期望 exit=1")

        # 6. 邻近偏移只提示，不失败。
        doc6 = root / "drift.md"
        doc6.write_text("`src/deep/alpha.ts:2`（`commitCommand`）\n")
        code, out = run(doc6, root)
        expect(
            "邻近偏移不失败",
            code == 0 and "实际在 5 行" in out,
            f"exit={code} out={out!r}",
        )

    if FAILURES:
        print(f"\n{len(FAILURES)} 项失败")
        return 1
    print("\n全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
