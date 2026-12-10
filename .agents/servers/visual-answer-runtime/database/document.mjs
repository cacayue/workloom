import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extractSchema } from './schema.mjs';
import { buildDictionary, buildMermaid, buildOverview, tableDictionary } from './outputs.mjs';
import { render } from '../diagrams/render.mjs';

const run = promisify(execFile);
const htmlCli = path.resolve(import.meta.dirname, '../html/scripts/am.mjs');
async function html(input, output, out) {
  const result = await run(process.execPath, [htmlCli, 'render', input, '--no-open', '-o', output], {
    cwd: out,
    env: { ...process.env, AM_NO_UPDATE_CHECK: '1', AM_HOME: path.join(out, '.am-state') },
    maxBuffer: 1024 * 1024,
  });
  return result.stdout.trim();
}
export async function documentDatabase({ input, out, revision, defaultSchema = 'public', browser }) {
  const ddl = await readFile(input, 'utf8');
  const model = extractSchema(ddl, { source: path.basename(input), revision, defaultSchema });
  out = path.resolve(out);
  await mkdir(path.dirname(out), { recursive: true });
  await mkdir(out);
  const report = {
    status: 'incomplete',
    source: model.source,
    tables: model.tables.length,
    columns: model.tables.reduce((n, t) => n + t.columns.length, 0),
    relationships: model.relationships.length,
    structuralValidation: 'passed',
    deployment: 'unverified',
    visualInspection: 'REQUIRED',
    html: [],
  };
  try {
    await writeFile(path.join(out, 'source.sql'), ddl, { flag: 'wx' });
    await writeFile(path.join(out, 'schema.json'), JSON.stringify(model, null, 2), { flag: 'wx' });
    await writeFile(path.join(out, 'dictionary.md'), buildDictionary(model), { flag: 'wx' });
    await writeFile(path.join(out, 'er.mmd'), buildMermaid(model), { flag: 'wx' });
    await mkdir(path.join(out, 'tables'));
    for (let i = 0; i < model.tables.length; i++) {
      const file = path.join(out, 'tables', `table-${i + 1}`);
      await writeFile(
        file + '.md',
        '---\ntemplate: doc\ntheme: paper\ntitle: 表结构与字段\n---\n\n' +
          tableDictionary(model.tables[i]) +
          '\n[返回数据库总览](../index.html) · [输入声明](../source.sql)\n'
      );
      report.html.push(await html(file + '.md', file + '.html', out));
    }
    const diagram = await render({ mode: 'mermaid', input: path.join(out, 'er.mmd'), out: path.join(out, 'er'), browser });
    report.externalRequests = diagram.externalRequests;
    await writeFile(path.join(out, 'answer.md'), buildOverview(model), { flag: 'wx' });
    report.html.push(await html(path.join(out, 'answer.md'), path.join(out, 'index.html'), out));
    report.status = 'generated';
  } catch (error) {
    report.error = error.message;
    throw error;
  } finally {
    await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  }
  return { out, page: path.join(out, 'index.html'), report: path.join(out, 'report.json') };
}
function requireArguments(values) {
  if (![values.input, values.out, values.revision].every(Boolean))
    throw new Error('Usage: node document.mjs --input DDL.sql --out NEW_DIRECTORY --revision LABEL [--schema public] [--browser PATH]');
}
async function main() {
  const { values } = parseArgs({
    options: {
      input: { type: 'string' },
      out: { type: 'string' },
      revision: { type: 'string' },
      schema: { type: 'string', default: 'public' },
      browser: { type: 'string' },
    },
  });
  requireArguments(values);
  console.log(
    JSON.stringify(
      await documentDatabase({
        input: values.input,
        out: values.out,
        revision: values.revision,
        defaultSchema: values.schema,
        browser: values.browser,
      }),
      null,
      2
    )
  );
}
if (process.argv[1] === import.meta.filename)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
