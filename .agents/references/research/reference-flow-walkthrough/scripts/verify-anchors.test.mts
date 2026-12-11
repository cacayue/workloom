import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "verify-anchors-"));
after(() => rmSync(root, {recursive:true,force:true}));
mkdirSync(join(root,"src/deep"),{recursive:true});
writeFileSync(join(root,"src/deep/alpha.ts"),"// alpha\nexport const createThing = () => {\n  return 1;\n};\nexport const commitCommand = Effect.fn(\n  () => 1,\n);");
writeFileSync(join(root,"src/alpha.ts"),"x\ny\n");
writeFileSync(join(root,"beta.ts"),"one\ntwo\nthree\nfour\nfive\nsix");
const script = fileURLToPath(new URL("./verify-anchors.mts",import.meta.url));

for (const [name,body,status,pattern] of [
  ["表格裸行号不跨行继承","| a | `src/deep/alpha.ts:5`（`commitCommand`） |\n| b | 见 `:999` 处 |",0,/1 个锚点/],
  ["同名文件按行号范围消歧","`alpha.ts:5`（`commitCommand`）",0,/按文件名回退到 src\/deep\/alpha.ts/],
  ["跨行符号可匹配","`src/deep/alpha.ts:5-6`（`Effect.fn( () => 1`）",0,/0 条提示/],
  ["越界行号失败","`beta.ts:99`（`one`）",1,/超出文件行数 6/],
  ["符号缺失失败","`beta.ts:1`（`NoSuchSymbol`）",1,/全文未见符号 NoSuchSymbol/],
  ["邻近偏移不失败","`src/deep/alpha.ts:2`（`commitCommand`）",0,/实际在 5 行/],
] as const) {
  test(name, () => {
    const doc = join(root,name+".md");
    writeFileSync(doc,body);
    const result = spawnSync(process.execPath,[script,doc,"--root",root],{encoding:"utf8"});
    assert.equal(result.status,status,result.stderr + result.stdout);
    assert.match(result.stdout,pattern);
  });
}
