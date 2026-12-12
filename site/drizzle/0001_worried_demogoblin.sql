CREATE TABLE `member_requests` (
	`operation` text PRIMARY KEY NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `request_age` ON `member_requests` (`created`);--> statement-breakpoint
CREATE TABLE `member_links` (
	`code` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `members`(`owner`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `links_by_owner` ON `member_links` (`owner`);--> statement-breakpoint
CREATE INDEX `links_expire` ON `member_links` (`expires`);--> statement-breakpoint
CREATE TABLE `members` (
	`owner` text PRIMARY KEY NOT NULL,
	`handle` text NOT NULL,
	`folded` text NOT NULL,
	`created` integer NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`updated` integer,
	`quantity` integer,
	`workspace` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `members_folded_unique` ON `members` (`folded`);