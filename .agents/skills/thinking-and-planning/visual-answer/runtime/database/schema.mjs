import { parse, toSql } from 'pgsql-ast-parser';
import { validateSchema } from './validate.mjs';

export const tableId = (schema, name) => JSON.stringify([schema, name]);
function fields(node, allowed) {
  const unknown = Object.keys(node).filter((key) => key !== '_location' && !allowed.includes(key));
  if (unknown.length) throw new Error(`Unsupported ${node.type || node.kind}: ${unknown.join(', ')}`);
}
function decimal(value) {
  const [coefficient, exponent = '0'] = value.toLowerCase().split('e');
  const [whole, fraction = ''] = coefficient.split('.');
  const sign = whole.startsWith('-') ? '-' : '';
  let digits = (whole + fraction).replace(/^[+-]/, '').replace(/^0+/, '') || '0';
  let scale = BigInt(exponent) - BigInt(fraction.length);
  while (digits.length > 1 && digits.endsWith('0')) {
    digits = digits.slice(0, -1);
    scale++;
  }
  return digits === '0' ? '0' : `${sign}${digits}e${scale}`;
}
function requireExactNumbers(node, sql) {
  if (!node || typeof node !== 'object') return;
  if (['integer', 'numeric'].includes(node.type)) {
    const raw = sql.slice(node._location.start, node._location.end);
    if (!Number.isFinite(node.value) || decimal(raw) !== decimal(String(node.value)))
      throw new Error(
        'Numeric literal cannot be represented losslessly by the DDL parser; use a quoted numeric cast or provide source-only documentation'
      );
  }
  for (const value of Object.values(node)) if (value && typeof value === 'object') requireExactNumbers(value, sql);
}
function foreignKey(node, qualified) {
  return {
    target: qualified(node.foreignTable).id,
    targetColumns: node.foreignColumns.map((c) => c.name),
    onDelete: node.onDelete ?? 'no action',
    onUpdate: node.onUpdate ?? 'no action',
    match: node.match ?? 'simple',
  };
}
function constraintColumns(node, column) {
  return column ? [column] : (node.localColumns || node.columns || []).map((c) => c.name);
}
function constraint(target, node, column, { qualified, evidence }) {
  const kind = node.type === 'reference' ? 'foreign key' : node.type;
  if (!['primary key', 'unique', 'foreign key', 'check'].includes(kind)) throw new Error(`Unsupported constraint: ${kind}`);
  fields(node, [
    'type',
    'constraintName',
    'columns',
    'localColumns',
    'foreignTable',
    'foreignColumns',
    'onDelete',
    'onUpdate',
    'match',
    'expr',
  ]);
  const item = { kind, name: node.constraintName?.name ?? null, columns: constraintColumns(node, column), evidence: evidence(node) };
  if (kind === 'check') item.expression = toSql.expr(node.expr);
  if (kind === 'foreign key') Object.assign(item, foreignKey(node, qualified));
  target.constraints.push(item);
}

function columnConstraint(target, value, c, { qualified, evidence }) {
  if (['not null', 'null', 'default'].includes(c.type)) {
    fields(c, ['type', 'default', 'constraintName']);
    if (c.type === 'default') value.default = toSql.expr(c.default);
    else value.nullable = c.type === 'null';
  } else constraint(target, c, value.name, { qualified, evidence });
}
function column(target, col, { qualified, evidence }) {
  fields(col, ['kind', 'name', 'dataType', 'constraints']);
  if (col.kind !== 'column') throw new Error('Unsupported column definition: ' + col.kind);
  const isSerial =
    !col.dataType.schema &&
    !col.dataType.doubleQuoted &&
    /^(smallserial|serial|bigserial|serial2|serial4|serial8)$/.test(col.dataType.name);
  const value = {
    name: col.name.name,
    type: toSql.dataType(col.dataType),
    nullable: !isSerial,
    default: null,
    generation: isSerial ? 'serial (implicit sequence, unresolved name)' : null,
    comment: null,
    evidence: evidence(col),
  };
  for (const c of col.constraints || []) {
    columnConstraint(target, value, c, { qualified, evidence });
  }
  if (isSerial) value.nullable = false;
  return value;
}

function create(node, { qualified, evidence, model }) {
  fields(node, ['type', 'name', 'columns', 'constraints']);
  const target = { ...qualified(node.name), columns: [], constraints: [], indexes: [], comment: null, evidence: evidence(node) };
  if (model.tables.some((t) => t.id === target.id)) throw new Error('Duplicate table: ' + target.id);
  for (const col of node.columns) target.columns.push(column(target, col, { qualified, evidence }));
  for (const c of node.constraints || []) constraint(target, c, undefined, { qualified, evidence });
  model.tables.push(target);
}

function indexExpression(e) {
  return { sql: toSql.expr(e.expression), order: e.order ?? null, nulls: e.nulls ?? null };
}
function index(node, { table, evidence }) {
  fields(node, ['type', 'table', 'indexName', 'expressions', 'where', 'unique', 'using']);
  for (const expression of node.expressions) fields(expression, ['expression', 'order', 'nulls']);
  const columns = node.expressions.every((e) => e.expression.type === 'ref' && !e.expression.table)
    ? node.expressions.map((e) => e.expression.name)
    : null;
  table(node.table).indexes.push({
    name: node.indexName?.name ?? null,
    unique: !!node.unique,
    method: node.using?.name ?? 'btree',
    columns,
    expressions: node.expressions.map(indexExpression),
    predicate: node.where ? toSql.expr(node.where) : null,
    evidence: evidence(node),
  });
}

function comment(node, { table }) {
  fields(node, ['type', 'on', 'comment']);
  if (node.on.type === 'table') table(node.on.name).comment = node.comment;
  else if (node.on.type === 'column') {
    const q = node.on.column;
    const col = table({ schema: q.schema, name: q.table }).columns.find((c) => c.name === q.column);
    if (!col) throw new Error('Comment targets unknown column: ' + q.column);
    col.comment = node.comment;
  } else throw new Error('Unsupported COMMENT target: ' + node.on.type);
}

function context(sql, source, revision, defaultSchema, model) {
  const qualified = (name) => ({
    schema: name.schema ?? defaultSchema,
    name: name.name,
    id: tableId(name.schema ?? defaultSchema, name.name),
  });
  const evidence = (node) => ({ source, revision, startLine: sql.slice(0, node._location?.start ?? 0).split('\n').length });
  const table = (name) => {
    const found = model.tables.find((item) => item.id === qualified(name).id);
    if (!found) throw new Error(`Table not declared in input: ${JSON.stringify(name)}`);
    return found;
  };
  return { qualified, evidence, table, model };
}

function alter(node, { qualified, evidence, table }) {
  fields(node, ['type', 'table', 'changes', 'only']);
  for (const change of node.changes) {
    fields(change, ['type', 'constraint']);
    if (change.type !== 'add constraint') throw new Error('Unsupported ALTER TABLE: ' + change.type);
    constraint(table(node.table), change.constraint, undefined, { qualified, evidence });
  }
}

function statement(node, { qualified, evidence, table }) {
  switch (node.type) {
    case 'create table':
      break;
    case 'create schema':
      fields(node, ['type', 'name']);
      break;
    case 'alter table':
      alter(node, { qualified, evidence, table });
      break;
    case 'create index':
      index(node, { table, evidence });
      break;
    case 'comment':
      comment(node, { table });
      break;
    default:
      throw new Error('Unsupported statement: ' + node.type);
  }
}

function requireSource(source, revision, defaultSchema) {
  if (![source, revision, defaultSchema].every((value) => typeof value === 'string' && value.trim()))
    throw new Error('source, revision and defaultSchema are required');
}
export function extractSchema(sql, { source, revision, defaultSchema = 'public' } = {}) {
  requireSource(source, revision, defaultSchema);
  let statements;
  try {
    statements = parse(sql, { locationTracking: true });
  } catch (error) {
    throw new Error('Invalid or unsupported PostgreSQL DDL: ' + error.message.split('\n')[0]);
  }
  requireExactNumbers(statements, sql);
  const model = {
    formatVersion: 1,
    dialect: 'postgresql',
    source: { file: source, revision, defaultSchema, kind: 'declared-ddl', deployment: 'unverified' },
    tables: [],
    relationships: [],
  };
  const ctx = context(sql, source, revision, defaultSchema, model);
  for (const statement of statements) if (statement.type === 'create table') create(statement, ctx);
  for (const node of statements) statement(node, ctx);
  if (!model.tables.length) throw new Error('No CREATE TABLE declarations');
  validateSchema(model);
  return model;
}
