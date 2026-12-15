CREATE TABLE `debt_settlements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_id` integer NOT NULL,
	`scan_id` integer NOT NULL,
	`shift_id` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`scan_id`) REFERENCES `scans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`shift_id`) REFERENCES `shifts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_debt_item_scan` ON `debt_settlements` (`item_id`,`scan_id`);--> statement-breakpoint
CREATE INDEX `idx_debt_item` ON `debt_settlements` (`item_id`);--> statement-breakpoint
CREATE INDEX `idx_debt_scan` ON `debt_settlements` (`scan_id`);