-- Drizzle が生成しないトリガー（docs/schema.md §4.4・§4.5、決定 Q1）。drizzle-kit generate --custom で作ったファイルに、手で書いた。

-- 閉じたサイクルの支出は、追加・修正・削除させない（schema §1.6・§4.5）。
-- 精算の完了でサイクルが閉じる瞬間に、ショートカットの支出が紛れ込むのを防ぐ最終防衛線。
-- db 層はメッセージの cycle_closed で、この失敗を見分ける。
CREATE TRIGGER `expenses_closed_cycle_insert` BEFORE INSERT ON `expenses`
WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = NEW.`cycle_id`) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'cycle_closed');
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_closed_cycle_update` BEFORE UPDATE ON `expenses`
WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = OLD.`cycle_id`) IS NOT NULL
  OR (SELECT `closed_at` FROM `cycles` WHERE `id` = NEW.`cycle_id`) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'cycle_closed');
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_closed_cycle_delete` BEFORE DELETE ON `expenses`
WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = OLD.`cycle_id`) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'cycle_closed');
END;
--> statement-breakpoint
-- 支出の変更回数（schema §4.4）。精算ステップ 3 で写した残高が古くなったかを、この回数で判定する。
-- 支出の追加・修正・削除のすべてで増やす。
CREATE TRIGGER `expenses_change_insert` AFTER INSERT ON `expenses`
BEGIN
  UPDATE `cycles` SET `expense_change_count` = `expense_change_count` + 1 WHERE `id` = NEW.`cycle_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_change_update` AFTER UPDATE ON `expenses`
BEGIN
  UPDATE `cycles` SET `expense_change_count` = `expense_change_count` + 1 WHERE `id` IN (OLD.`cycle_id`, NEW.`cycle_id`);
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_change_delete` AFTER DELETE ON `expenses`
BEGIN
  UPDATE `cycles` SET `expense_change_count` = `expense_change_count` + 1 WHERE `id` = OLD.`cycle_id`;
END;
--> statement-breakpoint
-- 予算の枠・カテゴリ・定期支出・カードの一覧を書き換えるバッチは、最初に版を「読んだ版 + 1」へ上げる。
-- 読んだ後に別の書き込みが版を上げていれば、ここで止め、バッチ全体を取り消す（domain-design §7.2.1）。
CREATE TRIGGER `settings_budget_box_revision_guard` BEFORE UPDATE OF `budget_box_revision` ON `settings`
WHEN NEW.`budget_box_revision` <> OLD.`budget_box_revision` + 1
BEGIN
  SELECT RAISE(ABORT, 'budget_boxes_changed');
END;
--> statement-breakpoint
CREATE TRIGGER `settings_category_revision_guard` BEFORE UPDATE OF `category_revision` ON `settings`
WHEN NEW.`category_revision` <> OLD.`category_revision` + 1
BEGIN
  SELECT RAISE(ABORT, 'categories_changed');
END;
--> statement-breakpoint
CREATE TRIGGER `settings_recurring_cost_revision_guard` BEFORE UPDATE OF `recurring_cost_revision` ON `settings`
WHEN NEW.`recurring_cost_revision` <> OLD.`recurring_cost_revision` + 1
BEGIN
  SELECT RAISE(ABORT, 'recurring_costs_changed');
END;
--> statement-breakpoint
CREATE TRIGGER `settings_card_revision_guard` BEFORE UPDATE OF `card_revision` ON `settings`
WHEN NEW.`card_revision` <> OLD.`card_revision` + 1
BEGIN
  SELECT RAISE(ABORT, 'cards_changed');
END;
--> statement-breakpoint
-- 設定の更新とカテゴリのアーカイブが重なっても、アーカイブ済みを既定にできない（schema §4.5）。
CREATE TRIGGER `settings_shortcut_category_insert_guard` BEFORE INSERT ON `settings`
WHEN NEW.`shortcut_default_category_id` IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id`)
      THEN RAISE(ABORT, 'shortcut_category_not_found')
    WHEN EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id` AND `archived_at` IS NOT NULL)
      THEN RAISE(ABORT, 'shortcut_category_already_archived')
  END;
END;
--> statement-breakpoint
CREATE TRIGGER `settings_shortcut_category_guard` BEFORE UPDATE OF `shortcut_default_category_id` ON `settings`
WHEN NEW.`shortcut_default_category_id` IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id`)
      THEN RAISE(ABORT, 'shortcut_category_not_found')
    WHEN EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id` AND `archived_at` IS NOT NULL)
      THEN RAISE(ABORT, 'shortcut_category_already_archived')
  END;
END;
--> statement-breakpoint
CREATE TRIGGER `categories_shortcut_default_guard` BEFORE UPDATE OF `archived_at` ON `categories`
WHEN NEW.`archived_at` IS NOT NULL AND EXISTS (
  SELECT 1 FROM `settings` WHERE `shortcut_default_category_id` = NEW.`id`
)
BEGIN
  SELECT RAISE(ABORT, 'shortcut_default_category_archived');
END;
--> statement-breakpoint
-- 精算の完了時は、写した残高の時点から支出が変わっていないかを最終照合する（schema §4.5）。
-- IS NOT を使うので、片方が NULL の場合も一致しないとみなす。
CREATE TRIGGER `verify_settlement_completion` BEFORE UPDATE OF `status` ON `settlements`
WHEN OLD.`status` = 'draft' AND NEW.`status` = 'completed'
  AND NEW.`balances_change_count` IS NOT (
    SELECT `expense_change_count` FROM `cycles` WHERE `id` = NEW.`cycle_id`
  )
BEGIN
  SELECT RAISE(ABORT, 'settlement completion conflict');
END;