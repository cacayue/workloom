-- Additive v17 extension. Older Hosts can still open and write the core schema.
CREATE TABLE execution_tool_versions (
  attempt_id TEXT NOT NULL, tool_id TEXT NOT NULL, recorded_seq INTEGER NOT NULL,
  turn TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL, summary TEXT,
  import_batch TEXT, captured INTEGER NOT NULL,
  PRIMARY KEY (attempt_id, tool_id, recorded_seq),
  FOREIGN KEY (attempt_id, tool_id) REFERENCES conversation_tools (attempt_id, tool_id) ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO execution_tool_versions
SELECT t.attempt_id, t.tool_id, coalesce(c.high_water, 0), t.turn, t.name, t.status, t.summary, t.import_batch, 0
FROM conversation_tools t JOIN attempts a ON a.id=t.attempt_id JOIN runs r ON r.id=a.run_id
LEFT JOIN thread_clocks c ON c.thread_id=r.thread_id;
--> statement-breakpoint
CREATE TABLE execution_outcome_goals (
  attempt_id TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL, target_version INTEGER NOT NULL,
  import_batch TEXT REFERENCES conversation_imports(id) ON DELETE CASCADE,
  recorded_seq INTEGER NOT NULL, payload TEXT NOT NULL,
  PRIMARY KEY (goal_id, target_version)
);
--> statement-breakpoint
CREATE INDEX execution_goals_attempt ON execution_outcome_goals(attempt_id, recorded_seq);
--> statement-breakpoint
CREATE INDEX execution_goals_import ON execution_outcome_goals(import_batch);
--> statement-breakpoint
CREATE TABLE execution_outcome_evidence (
  evidence_id TEXT PRIMARY KEY NOT NULL, goal_id TEXT NOT NULL, target_version INTEGER NOT NULL,
  recorded_seq INTEGER NOT NULL, payload TEXT NOT NULL,
  FOREIGN KEY (goal_id, target_version) REFERENCES execution_outcome_goals(goal_id, target_version) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX execution_evidence_goal ON execution_outcome_evidence(goal_id, target_version, recorded_seq);
--> statement-breakpoint
-- Present only inside a new Host's write transaction, to keep one cursor per atomic write.
CREATE TABLE execution_journal_guard (id INTEGER PRIMARY KEY CHECK (id=1));
--> statement-breakpoint
CREATE TRIGGER execution_legacy_tool_insert AFTER INSERT ON conversation_tools
WHEN NOT EXISTS (SELECT 1 FROM execution_journal_guard)
BEGIN
  INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
  SELECT r.thread_id,coalesce(c.high_water,0)+1,'historyChanged',
    strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{"kind":"historyChanged"}'
  FROM attempts a JOIN runs r ON r.id=a.run_id LEFT JOIN thread_clocks c ON c.thread_id=r.thread_id
  WHERE a.id=NEW.attempt_id;
  INSERT INTO execution_tool_versions
  SELECT NEW.attempt_id,NEW.tool_id,c.high_water,NEW.turn,NEW.name,NEW.status,NEW.summary,NEW.import_batch,0
  FROM attempts a JOIN runs r ON r.id=a.run_id JOIN thread_clocks c ON c.thread_id=r.thread_id
  WHERE a.id=NEW.attempt_id;
END;
--> statement-breakpoint
CREATE TRIGGER execution_legacy_tool_update AFTER UPDATE ON conversation_tools
WHEN NOT EXISTS (SELECT 1 FROM execution_journal_guard)
  AND (NEW.status IS NOT OLD.status OR NEW.summary IS NOT OLD.summary OR NEW.import_batch IS NOT OLD.import_batch)
BEGIN
  INSERT INTO thread_events(thread_id,seq,event_type,created_at,payload_json)
  SELECT r.thread_id,coalesce(c.high_water,0)+1,'historyChanged',
    strftime('%Y-%m-%dT%H:%M:%fZ','now'),'{"kind":"historyChanged"}'
  FROM attempts a JOIN runs r ON r.id=a.run_id LEFT JOIN thread_clocks c ON c.thread_id=r.thread_id
  WHERE a.id=NEW.attempt_id;
  INSERT INTO execution_tool_versions
  SELECT NEW.attempt_id,NEW.tool_id,c.high_water,NEW.turn,NEW.name,NEW.status,NEW.summary,NEW.import_batch,0
  FROM attempts a JOIN runs r ON r.id=a.run_id JOIN thread_clocks c ON c.thread_id=r.thread_id
  WHERE a.id=NEW.attempt_id;
END;
--> statement-breakpoint
CREATE TRIGGER execution_import_rolled_back AFTER UPDATE OF state ON conversation_imports
WHEN NEW.state='rolled_back' AND OLD.state<>'rolled_back'
BEGIN
  DELETE FROM execution_outcome_goals WHERE import_batch=NEW.id;
END;
