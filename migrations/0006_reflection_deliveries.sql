CREATE TABLE `reflection_deliveries` (
	`cycle_id` integer NOT NULL,
	`subscription_id` integer NOT NULL,
	`claimed` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`cycle_id`, `subscription_id`),
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subscription_id`) REFERENCES `push_subscriptions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `cycles` ADD `reflection_started` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
-- 旧版には配信履歴がない。すでに通知日を過ぎた過去の精算を移行時に一斉配信しない。
UPDATE cycles SET reflection_started = 1
WHERE id IN (
  SELECT cycle_id FROM settlements WHERE status = 'completed'
  AND date(completed_at, '+9 hours', '+1 day') < date('now', '+9 hours')
);
