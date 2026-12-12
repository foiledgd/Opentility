CREATE TABLE `account_limits` (
	`id` text PRIMARY KEY NOT NULL,
	`hits` integer NOT NULL,
	`until` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `account_limits_until` ON `account_limits` (`until`);--> statement-breakpoint
CREATE TABLE `vaults` (
	`owner` text PRIMARY KEY NOT NULL,
	`login` text NOT NULL,
	`key` text NOT NULL,
	`salt` text NOT NULL,
	`verifier` text NOT NULL,
	`box` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `members`(`owner`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vaults_login_unique` ON `vaults` (`login`);--> statement-breakpoint
CREATE UNIQUE INDEX `vaults_key_unique` ON `vaults` (`key`);