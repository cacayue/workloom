CREATE TABLE `board_access_cursors` (
	`root_id` text PRIMARY KEY,
	`cursor` integer NOT NULL,
	CONSTRAINT `fk_board_access_cursors_root_id_threads_id_fk` FOREIGN KEY (`root_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE,
	CONSTRAINT "board_access_cursor_positive" CHECK(cursor > 0)
);
--> statement-breakpoint
-- A v13 cursor cannot tell which membership projection the reader cached.
INSERT INTO board_access_cursors (root_id, cursor)
SELECT root_id, max(cursor) + 1 FROM board_revisions GROUP BY root_id;
--> statement-breakpoint
PRAGMA user_version = 14;
