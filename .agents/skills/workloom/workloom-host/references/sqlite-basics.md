# SQLite 日常开发：从建表到升级

先用内存库跑通 SQL，再用一次性文件库验证关闭、重开和升级。已有数据库且只需查看时，以只读模式打开实际文件；不要让错误路径意外创建新库。下面的表和版本号仅用于练习。

## 建表与约束

每条需要外键约束的连接都在事务开始前启用并读回 `PRAGMA foreign_keys`，确认结果为 `1`。不要依赖驱动默认值。示例的 `done` 用整数 `0/1`，由 `CHECK` 限制。

```sql
PRAGMA foreign_keys = ON;
BEGIN;
CREATE TABLE project (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE task (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES project(id),
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1))
);
CREATE INDEX task_by_project_done ON task(project_id, done);
PRAGMA user_version = 1;
COMMIT;
```

## 绑定参数做增删改查

下面每行作为一条预编译语句执行。通过实际驱动传入参数，不把外部值拼进 SQL。在练习库先插入项目 `(1, '示例项目')`；再插入任务 `(1, '整理资料')`、查询 `(1, 0)`，最后用读回的任务 ID 更新或删除。

```sql
INSERT INTO project (id, name) VALUES (?, ?);
INSERT INTO task (project_id, title) VALUES (?, ?);
SELECT id, title, done FROM task WHERE project_id = ? AND done = ? ORDER BY id;
UPDATE task SET done = ? WHERE project_id = ? AND id = ?;
DELETE FROM task WHERE project_id = ? AND id = ?;
```

查询应读到 `1 | 整理资料 | 0`。更新绑定 `(1, 1, 1)` 后，未完成列表为空。删除绑定 `(1, 1)` 后，已完成列表也为空。另验证不存在的项目 ID 和超出 `0/1` 的状态值会被拒绝。

## 验证事务与索引

- **回滚**：将两条必须同时成功的写入放在一次显式事务中。第二条违反约束时，由调用方回滚；不要假定任意语句错误都会回滚整个事务。回滚后读回第一条写入，确认也未留下。
- **索引**：给上面的列表查询加 `EXPLAIN QUERY PLAN`，绑定同一组值，再查看是否使用 `task_by_project_done`。索引以实际查询和数据分布为准，不在应用里解析查询计划文本。

## 用旧库验证迁移

在一个保留示例任务的 v1 文件副本上执行升级。实际项目沿用已选的版本机制与迁移入口；这里用 SQLite 的 `user_version` 演示版本和结构一起提交。只对 v1 执行此步。

```sql
BEGIN;
ALTER TABLE task ADD COLUMN priority INTEGER NOT NULL DEFAULT 0 CHECK (priority >= 0);
PRAGMA user_version = 2;
COMMIT;
```

关闭并重开升级后的库。读回 `user_version = 2`；旧任务仍在，且 `priority = 0`。用空库顺序执行 v1、v2，核对最终结构一致。让升级中途失败，再确认版本和表结构一并回滚。别在真实库上练习。

生产事务和在线备份另见 [WAL、Outbox 与备份](sqlite.md)。核对 SQL 行为时查 SQLite 官方[事务](../../../../references/standards/sqlite-3.54.1/lang_transaction.html)、[外键](../../../../references/standards/sqlite-3.54.1/foreignkeys.html)和[表结构变更](../../../../references/standards/sqlite-3.54.1/lang_altertable.html)。

做全文或中文搜索，先查 [FTS5](../../../../references/standards/sqlite-3.54.1/fts5.html) 的分词和外部内容表。索引是可重建的派生数据；用目标 SQLite 构建和实际语料核对命中及索引更新。
