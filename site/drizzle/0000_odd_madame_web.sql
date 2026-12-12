CREATE TABLE `activity` (
	`op` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`action` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `actions_by_owner` ON `activity` (`owner`,`created`);--> statement-breakpoint
CREATE INDEX `actions_recent` ON `activity` (`created`);--> statement-breakpoint
CREATE TABLE `presets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`owner` text NOT NULL,
	`fingerprint` text NOT NULL,
	`payload` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `preset_content` ON `presets` (`fingerprint`);--> statement-breakpoint
CREATE INDEX `preset_recency` ON `presets` (`created`);--> statement-breakpoint
CREATE TABLE `reactions` (
	`post` integer NOT NULL,
	`owner` text NOT NULL,
	`action` text NOT NULL,
	PRIMARY KEY(`post`, `owner`, `action`),
	FOREIGN KEY (`post`) REFERENCES `presets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `reactions_by_action` ON `reactions` (`post`,`action`);