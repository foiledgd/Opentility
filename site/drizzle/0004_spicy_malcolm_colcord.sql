CREATE TABLE `community_bans` (
	`owner` text PRIMARY KEY NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`reason` text NOT NULL,
	`actor` text NOT NULL,
	`updated` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `moderation_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target` text NOT NULL,
	`reason` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `moderation_audit_created` ON `moderation_audit` (`created`);--> statement-breakpoint
CREATE TABLE `preset_moderation` (
	`post` integer PRIMARY KEY NOT NULL,
	`removed` integer DEFAULT 1 NOT NULL,
	`reason` text NOT NULL,
	`actor` text NOT NULL,
	`updated` integer NOT NULL,
	FOREIGN KEY (`post`) REFERENCES `presets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `support_tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`fingerprint` text NOT NULL,
	`category` text NOT NULL,
	`subject` text NOT NULL,
	`message` text NOT NULL,
	`reply_email` text DEFAULT '' NOT NULL,
	`diagnostics` text,
	`created` integer NOT NULL,
	`updated` integer NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`delivery` text DEFAULT 'queued' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `support_tickets_created` ON `support_tickets` (`created`);--> statement-breakpoint
CREATE INDEX `support_tickets_status` ON `support_tickets` (`status`,`created`);