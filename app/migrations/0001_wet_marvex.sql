ALTER TABLE `items` ADD `supply` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_items_shift_supply` ON `items` (`shift_id`,`supply`);--> statement-breakpoint
ALTER TABLE `scans` ADD `supply` text DEFAULT '' NOT NULL;