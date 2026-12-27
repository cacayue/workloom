CREATE TABLE `conversation_tools` (
	`attempt_id` text NOT NULL,
	`tool_id` text NOT NULL,
	`turn` text NOT NULL,
	`name` text NOT NULL,
	`status` text NOT NULL,
	CONSTRAINT `conversation_tools_pk` PRIMARY KEY(`attempt_id`, `tool_id`),
	CONSTRAINT `fk_conversation_tools_attempt_id_attempts_id_fk` FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON DELETE CASCADE
);
