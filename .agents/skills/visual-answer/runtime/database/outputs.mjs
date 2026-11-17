const quoteName = (name) => '"' + name.replaceAll('"', '""') + '"';
export const tableName = (table) => `${quoteName(table.schema)}.${quoteName(table.name)}`;
export const markdown = (value) =>
  String(value ?? '未提供')
    .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    .replace(/[\\`*_[\]{}|#!$~]/g, '\\$&')
    .replace(/[\r\n]+/g, ' ');
const label = (value) =>
  String(value).replace(
    /["\\&<>#%\r\n]/g,
    (c) => ({ '"': '#quot;', '\\': '#92;', '&': '#amp;', '#': '#35;', '%': '#37;', '<': '#lt;', '>': '#gt;', '\r': ' ', '\n': ' ' }[c])
  );

const safeName = (name) => /^[A-Za-z_][A-Za-z_0-9]*$/.test(name) && !['PK', 'FK', 'UK'].includes(name.toUpperCase());
function tableMermaid(table, alias) {
  const lines = [`  ${alias}["${label(tableName(table))}"] {`];
  const used = new Set(table.columns.filter((c) => safeName(c.name)).map((c) => c.name));
  table.columns.forEach((column, i) => {
    let name = column.name;
    if (!safeName(name)) {
      name = `__va_column_${i + 1}`;
      while (used.has(name)) name = '_' + name;
      used.add(name);
    }
    const keys = ['primary key', 'foreign key', 'unique']
      .filter((kind) => table.constraints.some((c) => c.kind === kind && c.columns.includes(column.name)))
      .map((kind) => ({ 'primary key': 'PK', 'foreign key': 'FK', unique: 'UK' }[kind]));
    const type = /^[A-Za-z_][A-Za-z_0-9\[\]]*$/.test(column.type) ? column.type : 'SQL';
    lines.push(`    ${type} ${name}${keys.length ? ' ' + keys.join(',') : ''} "${label(column.name + ' · ' + column.type)}"`);
  });
  lines.push('  }');
  return lines;
}
export function buildMermaid(schema) {
  const aliases = new Map(schema.tables.map((table, i) => [table.id, `T${i + 1}`]));
  const lines = ['erDiagram', ...schema.tables.flatMap((table) => tableMermaid(table, aliases.get(table.id)))];
  for (const relation of schema.relationships) {
    const left = relation.parentOptional ? '|o' : '||';
    const right = relation.childMax === 'one' ? 'o|' : 'o{';
    lines.push(
      `  ${aliases.get(relation.parent)} ${left}${relation.identifying ? '--' : '..'}${right} ${aliases.get(relation.child)} : "${label(
        relation.constraint ?? relation.columns.join(', ')
      )}"`
    );
  }
  return lines.join('\n') + '\n';
}

function constraintDictionary(c) {
  return `- ${markdown(c.name ?? '未指定名称')}：${markdown(c.kind)}；列组 ${markdown(c.columns.join(', ') || '表达式')}。${
    c.expression ? ' 条件：' + markdown(c.expression) : ''
  }${
    c.target
      ? ' 目标：' +
        markdown(c.target) +
        ' (' +
        markdown(c.targetColumns.join(', ')) +
        ')；MATCH ' +
        markdown(c.match) +
        '；ON DELETE ' +
        markdown(c.onDelete) +
        '；ON UPDATE ' +
        markdown(c.onUpdate)
      : ''
  } 来源 L${c.evidence.startLine}。`;
}
function indexDictionary(index) {
  return `- ${markdown(index.name ?? '未指定名称')}：${index.unique ? 'UNIQUE ' : ''}${markdown(index.method)} (${markdown(
    index.expressions.map((e) => `${e.sql}${e.order ? ' ' + e.order : ''}${e.nulls ? ' NULLS ' + e.nulls : ''}`).join(', ')
  )})；条件 ${markdown(index.predicate ?? '无')}；来源 L${index.evidence.startLine}。`;
}
export function tableDictionary(table) {
  const rows = table.columns.map(
    (col) =>
      `| ${markdown(col.name)} | ${markdown(col.type)} | ${col.nullable ? '是' : '否'} | ${markdown(
        col.default ?? col.generation
      )} | ${markdown(col.comment)} | L${col.evidence.startLine} |`
  );
  const constraints = table.constraints.map(constraintDictionary);
  const indexes = table.indexes.map(indexDictionary);
  return `## ${markdown(tableName(table))}\n\n${markdown(
    table.comment ?? '业务用途未提供，待代码或文档确认。'
  )}\n\n窄屏下字段表可左右滑动，查看默认值、注释与来源。\n\n| 字段 | DDL 声明类型 | 可空 | 声明默认值 / 生成 | DDL 注释 | 来源 |\n| --- | --- | --- | --- | --- | --- |\n${rows.join(
    '\n'
  )}\n\n### 约束\n\n${constraints.join('\n') || '未声明。'}\n\n### 显式索引\n\n${
    indexes.join('\n') || '未声明显式索引；主键及唯一约束的隐式索引不另计。'
  }\n`;
}
export function buildDictionary(schema) {
  return (
    `# 数据字典\n\n来源：${markdown(schema.source.file)}；版本：${markdown(
      schema.source.revision
    )}。仅记录输入 DDL 声明，运行库部署未验证。\n\n` + schema.tables.map(tableDictionary).join('\n')
  );
}
export function buildOverview(schema) {
  const rows = schema.tables.map(
    (t, i) => `| ${markdown(tableName(t))} | ${t.columns.length} | [字段与约束](tables/table-${i + 1}.html) |`
  );
  return `---\ntemplate: doc\ntheme: paper\ntitle: 数据库结构说明\n---\n\n## A 输入范围\n\n来源：${markdown(
    schema.source.file
  )}；版本：${markdown(schema.source.revision)}。未限定名称按 ${markdown(
    schema.source.defaultSchema
  )} 解释。\n\n本页描述静态 PostgreSQL DDL 声明，未连接数据库。表 ${schema.tables.length}，字段 ${schema.tables.reduce(
    (n, t) => n + t.columns.length,
    0
  )}，外键关系 ${
    schema.relationships.length
  }。\n\n[结构快照](schema.json) · [原始输入](source.sql) · [完整数据字典源码](dictionary.md) · [检查报告](report.json)\n\n## B 表与字段字典\n\n| 表 | 字段数 | 详细文档 |\n| --- | --- | --- |\n${rows.join(
    '\n'
  )}\n\n## C 实体关系\n\n[SVG 图](er.svg) · [PNG 图](er.png) · [Mermaid 原生源](er.mmd)\n\n常规字段保留原名，特殊名称使用安全别名，注释保留实际名称与类型。PK/FK/UK 表示键成员；组合键以完整列组解释。外键不保证每个父记录都有子记录，子端最小基数为0。\n\n## D 证据与待确认\n\n结构依据为输入声明，来源及行号记录在快照。DDL 注释保留为作者声明；业务状态、用途与规则须另查代码或文档。运行库部署状态未验证。\n\n没有声明外键的命名字段不会自动生成关系。人工说明保持在本目录之外的独立 annotations 文件，禁止用重新生成覆盖。结构更新请生成新版本目录。\n\n本工具只做静态结构一致性检查，未执行 SQL，也不替代 PostgreSQL 自身的语义与部署校验。\n`;
}
