const subset = (a, b) => a.every((name) => b.includes(name));
const sameColumns = (a, b) => a.length === b.length && subset(a, b);
function requireColumns(table, names) {
  if (!names.length || new Set(names).size !== names.length || names.some((name) => !table.columns.some((c) => c.name === name)))
    throw new Error('Invalid column group in ' + table.id + ': ' + names.join(', '));
}
export function candidateKeys(table) {
  return [
    ...table.constraints.filter((c) => ['primary key', 'unique'].includes(c.kind)).map((c) => c.columns),
    ...table.indexes.filter((i) => i.unique && !i.predicate && i.columns).map((i) => i.columns),
  ];
}
function validateTable(table, indexNames) {
  if (new Set(table.columns.map((c) => c.name)).size !== table.columns.length) throw new Error('Duplicate column in ' + table.id);
  const named = table.constraints.map((c) => c.name).filter(Boolean);
  if (new Set(named).size !== named.length) throw new Error('Duplicate constraint name in ' + table.id);
  const primary = table.constraints.filter((c) => c.kind === 'primary key');
  if (primary.length > 1) throw new Error('Multiple primary keys in ' + table.id);
  for (const key of table.constraints) {
    if (key.kind !== 'check') requireColumns(table, key.columns);
    if (key.kind === 'primary key') for (const name of key.columns) table.columns.find((c) => c.name === name).nullable = false;
  }
  validateIndexes(table, indexNames);
}
function validateIndexes(table, indexNames) {
  for (const index of table.indexes) {
    if (index.columns) requireColumns(table, index.columns);
    if (index.name) {
      const id = JSON.stringify([table.schema, index.name]);
      if (indexNames.has(id)) throw new Error('Duplicate index name: ' + id);
      indexNames.add(id);
    }
  }
}
export function validateSchema(model) {
  const indexNames = new Set();
  for (const table of model.tables) validateTable(table, indexNames);
  model.relationships = [];
  for (const child of model.tables)
    for (const fk of child.constraints.filter((c) => c.kind === 'foreign key')) {
      model.relationships.push(relationship(model, child, fk));
    }
  return model;
}

function relationship(model, child, fk) {
  const parent = model.tables.find((t) => t.id === fk.target);
  if (!parent) throw new Error('Foreign key target not declared: ' + fk.target);
  requireColumns(parent, fk.targetColumns);
  if (fk.columns.length !== fk.targetColumns.length || !candidateKeys(parent).some((key) => sameColumns(key, fk.targetColumns)))
    throw new Error('Foreign key target is not a matching candidate key: ' + fk.target);
  if (!['simple', 'full'].includes(fk.match)) throw new Error('Unsupported FK match: ' + fk.match);
  const nullable = fk.columns.map((name) => child.columns.find((c) => c.name === name).nullable);
  const primary = child.constraints.find((c) => c.kind === 'primary key');
  return {
    parent: parent.id,
    child: child.id,
    columns: fk.columns,
    targetColumns: fk.targetColumns,
    constraint: fk.name,
    parentOptional: fk.match === 'full' ? nullable.every(Boolean) : nullable.some(Boolean),
    childMin: 0,
    childMax: candidateKeys(child).some((key) => subset(key, fk.columns)) ? 'one' : 'many',
    identifying: !!primary && subset(fk.columns, primary.columns),
    evidence: fk.evidence,
  };
}
