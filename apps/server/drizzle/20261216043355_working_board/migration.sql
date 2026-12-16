CREATE TABLE `board_revisions` (
	`root_id` text NOT NULL,
	`cursor` integer NOT NULL,
	`block_id` text NOT NULL,
	`revision` integer NOT NULL,
	`author_thread_id` text NOT NULL,
	`request_key` text NOT NULL,
	`request` text NOT NULL,
	`block` text NOT NULL,
	`checked_through` text NOT NULL,
	CONSTRAINT `board_revisions_pk` PRIMARY KEY(`root_id`, `cursor`),
	CONSTRAINT `fk_board_revisions_root_id_threads_id_fk` FOREIGN KEY (`root_id`) REFERENCES `threads`(`id`) ON DELETE CASCADE,
	CONSTRAINT "board_version_positive" CHECK(cursor > 0 AND revision > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `board_revision` ON `board_revisions` (`root_id`,`block_id`,`revision`);--> statement-breakpoint
CREATE UNIQUE INDEX `board_request` ON `board_revisions` (`root_id`,`author_thread_id`,`request_key`);
--> statement-breakpoint
PRAGMA user_version = 13;
