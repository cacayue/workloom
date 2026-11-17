# Read-only database documentation (P0)

Read this guide only for database documentation from supplied PostgreSQL DDL. This is a domain workflow inside Visual Answer, not a fifth renderer. It reuses HTML and Mermaid; the Excalidraw editor/exporter remains available, but automated Schema-to-Excalidraw ER mapping is not implemented.

## Input and authority

Use a user-authorized static DDL file with an explicit version label. Do not connect to a database, execute SQL, call the external `database-design` CLI, run migrations, create indexes, seed data, or read business records. A request to explain a schema does not authorize those actions.

The owning DDL/model/metadata stays the fact source. `schema.json` is a derived snapshot of the supplied declarations, with source filename, revision label and line evidence. Read complete declarations in the unchanged `source.sql`; parser node fragments are not treated as complete SQL. A revision label records the caller's identity claim; it does not prove that a migration was deployed. Preserve DDL comments as author-supplied statements, and seek code/document evidence for business meaning. Do not infer foreign keys from names or JOINs.

First choose a useful input scope. All referenced tables/columns must be included. Unqualified table references use the declared `--schema` (default `public`), not an inferred search_path. Conflicting or unsupported constructs fail; do not strip them and claim a complete database inventory.

## Actual supported subset

- Plain `CREATE TABLE` columns: declared types, arrays, defaults, NULL/NOT NULL, PK, UNIQUE, CHECK and explicit-column REFERENCES. Serial shorthand retains its declared type and notes unresolved implicit sequence naming.
- Table PK/UNIQUE/CHECK/FK, including composite keys; `ALTER TABLE [ONLY] ... ADD CONSTRAINT`.
- `CREATE [UNIQUE] INDEX`: expressions, ordering, NULLS ordering, method and optional predicate. Partial/expression unique indexes do not establish a column candidate key.
- Numeric expressions that would be rounded by the parser are rejected before output creation. The original DDL remains authoritative; high-precision literals require a lossless adapter in a future extension. No automatic SQL rewriting is performed.
- Simple `CREATE SCHEMA`; `COMMENT ON TABLE` and `COMMENT ON COLUMN`.

This is not a complete PostgreSQL dump/migration interpreter. SET/search_path, sequence/type/function/view statements, identity/generated columns, inheritance, partitioning, LIKE, collations/opclasses, IF NOT EXISTS and other unsupported syntax/options stop generation. EF Core C# migrations/ModelSnapshot, other ORM formats and other SQL dialects require their own adapter. Never execute their code to work around this boundary.

## Generate a new version package

The same Node >=22.13.0 and prepared local browser environment as [backends](backends.md) applies. The lockfile additionally pins `pgsql-ast-parser` 12.0.2. No database driver or credentials are required.

```text
node "ROOT/runtime/database/document.mjs" --input "INPUT/schema.sql" --out "OUT/database-v1" --revision "confirmed-source-label" --schema public --browser "LOCAL_BROWSER"
```

`OUT/database-v1` must not exist. Existing directories are refused, even if empty, so regenerating cannot erase annotations or manual work. Revisions use new directories; incrementally merging existing documentation is not implemented.

Outputs:

- `source.sql`, `schema.json`, `dictionary.md`: unchanged supplied text, normalized snapshot and complete structural dictionary.
- `tables/table-N.md` and `.html`: per-table fields, grouped constraints, defaults, DDL comments and explicit indexes.
- `er.mmd`, `.svg`, `.png`: the same snapshot's declared FK graph and attributes.
- `answer.md`, `index.html`, `report.json`: summary/links, generated page and execution status.

The report becomes `generated` only after all steps succeed. `visualInspection: REQUIRED` still needs actual image/page inspection; deployed database state stays `unverified`. A render failure leaves an `incomplete` report and useful source material. Repair the cause and use a new output directory. Parse/structural failures occur before output creation.

For explicit source-only requests, use the exported `extractSchema`, `buildDictionary` or `buildMermaid` functions and write only the requested files. Do not run the full package command, which intentionally generates previews and HTML. Missing required parser capability must remain explicit.

## Verify meaning and presentation

- Compare table/column collections and grouped PK/FK/UNIQUE/CHECK/index declarations against the supplied input; use source line evidence. Structural checks are not PostgreSQL's own execution/type/catalog validation.
- PK implies NOT NULL. A nullable FK can permit no parent; composite MATCH FULL requires all columns nullable for that option. Parent-side mandatory children cannot be inferred from a FK alone.
- Derive child maximum from applicable full-column PK/UNIQUE or unconditional simple unique indexes. Keep composite key members grouped. Mermaid PK/FK/UK annotations denote membership, not independent uniqueness of each component.
- Normal field names remain visible. Special names use safe diagram aliases with original names/types in comments and the dictionary. File paths are generated ordinal names, never database identifiers.
- Inspect actual SVG/PNG and the summary/table HTML for labels, cardinality, clipping and links. Keep `annotations` separately; never claim manual notes or editable-canvas layouts were merged automatically.
- Review defaults/comments for sensitive content before sharing. Keep this package local; publishing and database access have their own authorization.

P1 (business evidence and automated Excalidraw ER mapping), P2 (version diffs and annotation/layout merging), design advice and database operations remain separate future scope.
