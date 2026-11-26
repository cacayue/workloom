import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extractSchema } from '../runtime/database/schema.mjs';
import { buildMermaid, buildDictionary } from '../runtime/database/outputs.mjs';

const ddl = await readFile(new URL('./fixtures/database.sql', import.meta.url), 'utf8');
const metadata = { source: 'database.sql', revision: 'example-v1' };
const parse = (sql) => extractSchema(sql, metadata);

test('DDL snapshot retains fields, grouped keys, defaults, checks, indexes and source', () => {
  const schema = parse(ddl);
  assert.equal(schema.tables.length, 2);
  const orders = schema.tables[1];
  assert.equal(orders.columns.length, 4);
  assert.equal(orders.columns[0].nullable, false);
  assert.match(orders.columns[3].default, /^\(?0\)?$/);
  assert.match(orders.columns[3].type, /numeric.*12.*2/);
  assert.equal(orders.columns[3].comment, '订单金额（币种未提供）');
  assert.deepEqual(orders.constraints.find((c) => c.kind === 'foreign key').columns, ['tenant_id', 'customer_id']);
  assert.equal(orders.indexes[1].unique, true);
  assert.match(orders.indexes[1].predicate, /total/);
  assert.equal(schema.source.revision, 'example-v1');
  assert.ok(orders.evidence.startLine > 1);
  assert.equal(schema.relationships[0].parentOptional, true);
  assert.equal(schema.relationships[0].childMax, 'many');
});

test('PK implies NOT NULL; nullable unique FK is optional and at-most-one', () => {
  const s = parse('CREATE TABLE p(id int PRIMARY KEY); CREATE TABLE c(id int PRIMARY KEY, pid int UNIQUE REFERENCES p(id));');
  assert.equal(s.tables[0].columns[0].nullable, false);
  assert.equal(s.relationships[0].parentOptional, true);
  assert.equal(s.relationships[0].childMax, 'one');
});

test('MATCH FULL requires all columns nullable to permit an absent parent', () => {
  const s = parse(
    'CREATE TABLE p(a int,b int,PRIMARY KEY(a,b)); CREATE TABLE c(a int NOT NULL,b int,FOREIGN KEY(a,b) REFERENCES p(a,b) MATCH FULL);'
  );
  assert.equal(s.relationships[0].parentOptional, false);
});

test('unconditional unique indexes affect cardinality; partial indexes do not', () => {
  const base = 'CREATE TABLE p(id int PRIMARY KEY); CREATE TABLE c(pid int REFERENCES p(id));';
  assert.equal(parse(base + 'CREATE UNIQUE INDEX u ON c(pid);').relationships[0].childMax, 'one');
  assert.equal(parse(base + 'CREATE UNIQUE INDEX u ON c(pid) WHERE pid>0;').relationships[0].childMax, 'many');
});

test('quoted qualified names remain distinct and are never used as output paths', () => {
  const s = parse('CREATE TABLE "a.b"."c"("<tag>" text); CREATE TABLE "a"."b.c"(x int);');
  assert.notEqual(s.tables[0].id, s.tables[1].id);
  const dictionary = buildDictionary(s);
  assert.ok(!dictionary.includes('<tag>'));
  assert.match(dictionary, /&lt;tag&gt;/);
  assert.ok(!buildMermaid(s).includes('<tag>'));
});

test('Mermaid keys and endpoints correspond to the snapshot', () => {
  const s = parse(ddl);
  const text = buildMermaid(s);
  assert.match(text, /erDiagram/);
  assert.match(text, /T1 \|o\.\.o\{ T2/);
  assert.match(text, /tenant_id PK/);
  assert.match(text, /customer_id FK/);
  assert.ok(buildDictionary(s).includes('order\\_customer\\_lookup'));
});

for (const sql of [
  '',
  'SELECT * FROM t;',
  'DROP TABLE t;',
  'CREATE TABLE t(id int); CREATE TABLE t(id int);',
  'CREATE TABLE t(id int,id text);',
  'CREATE TABLE t(id int); ALTER TABLE t DROP COLUMN id;',
  'CREATE TABLE t(id int); CREATE VIEW v AS SELECT * FROM t;',
  'CREATE TABLE t(id int REFERENCES absent(id));',
  'CREATE TABLE p(id int); CREATE TABLE c(pid int REFERENCES p(id));',
  'CREATE TABLE p(id int PRIMARY KEY); CREATE TABLE c(pid int,FOREIGN KEY(absent) REFERENCES p(id));',
  'CREATE TABLE t(LIKE absent);',
])
  test('unsupported or inconsistent input rejects: ' + sql.slice(0, 55), () => assert.throws(() => parse(sql)));

test('source identity is required', () => assert.throws(() => extractSchema(ddl, {}), /source|revision/i));

test('numeric expressions reject precision loss instead of publishing rounded facts', () => {
  for (const sql of [
    'CREATE TABLE t(n bigint DEFAULT 9007199254740993);',
    'CREATE TABLE t(n numeric DEFAULT 12345678901234567890.123456789);',
    'CREATE TABLE t(n bigint CHECK(n<9007199254740993));',
    'CREATE TABLE t(n numeric); CREATE INDEX i ON t ((n+9007199254740993));',
    'CREATE TABLE t(n numeric); CREATE INDEX i ON t(n) WHERE n<9007199254740993;',
  ])
    assert.throws(() => parse(sql), /losslessly/);
  for (const value of [
    '-0',
    '-0.0',
    '-00.1',
    '-01',
    '-1.000',
    '0.1',
    '1.00',
    '0.000',
    '9007199254740992',
    "'12345678901234567890.123456789'::numeric",
  ]) {
    assert.ok(parse(`CREATE TABLE t(n numeric DEFAULT ${value});`).tables[0].columns[0].default);
  }
});

test('evidence uses original file and line, never parser-truncated SQL snippets', () => {
  const s = parse('CREATE TABLE p(id int PRIMARY KEY);\nCREATE TABLE c(pid int REFERENCES p(id) ON DELETE SET NULL, CHECK(pid>0));');
  const fk = s.tables[1].constraints[0];
  assert.equal(fk.onDelete, 'set null');
  assert.deepEqual(fk.evidence, { ...metadata, startLine: 2 });
});

test('serial, explicit schemas, indexes and Mermaid relation variants preserve semantics', () => {
  const s = parse(
    'CREATE SCHEMA app; CREATE TABLE app.p(id serial PRIMARY KEY); CREATE TABLE app.c(pid int PRIMARY KEY REFERENCES app.p(id)); CREATE INDEX i ON app.c USING hash(pid DESC NULLS FIRST);'
  );
  assert.equal(s.tables[0].columns[0].nullable, false);
  assert.match(s.tables[0].columns[0].generation, /implicit sequence/);
  assert.equal(s.tables[1].indexes[0].method, 'hash');
  assert.equal(s.tables[1].indexes[0].expressions[0].order, 'desc');
  assert.equal(s.tables[1].indexes[0].expressions[0].nulls, 'first');
  assert.match(buildMermaid(s), /T1 \|\|--o\| T2/);
  assert.ok(buildDictionary(s).includes('NULLS first'));
  const standalone = parse('CREATE TABLE t("PK" text, __va_column_1 int, n int NULL); CREATE INDEX i ON t ((n+1));');
  assert.equal(standalone.tables[0].indexes[0].columns, null);
  assert.match(buildMermaid(standalone), /___va_column_1/);
  const custom = extractSchema('CREATE TABLE t(id int);', { ...metadata, defaultSchema: 'app' });
  assert.equal(custom.tables[0].schema, 'app');
});

test('declared collisions and invalid comment or index references reject', () => {
  for (const sql of [
    'CREATE TABLE t(a int PRIMARY KEY,b int PRIMARY KEY);',
    'CREATE TABLE t(a int,CONSTRAINT x UNIQUE(a),CONSTRAINT x CHECK(a>0));',
    'CREATE TABLE t(a int); CREATE INDEX x ON t(a); CREATE INDEX x ON t(a);',
    'CREATE TABLE t(a int); CREATE INDEX x ON t(absent);',
    "CREATE TABLE t(a int); COMMENT ON COLUMN t.absent IS 'missing';",
    "CREATE TABLE t(a int); COMMENT ON TABLE absent IS 'missing';",
    'CREATE TABLE t(a int); ALTER TABLE t ADD COLUMN b int;',
  ])
    assert.throws(() => parse(sql));
});
