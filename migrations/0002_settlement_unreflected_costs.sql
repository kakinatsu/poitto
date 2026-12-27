CREATE TABLE `settlement_unreflected_costs` (
	`settlement_id` integer NOT NULL,
	`recurring_cost_id` integer NOT NULL,
	PRIMARY KEY(`settlement_id`, `recurring_cost_id`),
	FOREIGN KEY (`settlement_id`) REFERENCES `settlements`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`recurring_cost_id`) REFERENCES `recurring_costs`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `settlement_unreflected_costs_recurring_cost` ON `settlement_unreflected_costs` (`recurring_cost_id`);