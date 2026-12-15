CREATE TABLE `sku_departments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sku` text NOT NULL,
	`department` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_sku_departments_sku` ON `sku_departments` (`sku`);--> statement-breakpoint
CREATE INDEX `idx_items_sku` ON `items` (`sku`);