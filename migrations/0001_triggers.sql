-- Drizzle が生成しないトリガー（docs/schema.md §4.4・§4.5、決定 Q1）。drizzle-kit generate --custom で作ったファイルに、手で書いた。

-- 閉じたサイクルの支出・途中補充は、追加・修正・削除させない（schema §1.6・§4.5）。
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
CREATE TRIGGER `debit_top_ups_closed_cycle_insert` BEFORE INSERT ON `debit_top_ups`
WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = NEW.`cycle_id`) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'cycle_closed');
END;
--> statement-breakpoint
CREATE TRIGGER `debit_top_ups_closed_cycle_update` BEFORE UPDATE ON `debit_top_ups`
WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = OLD.`cycle_id`) IS NOT NULL
  OR (SELECT `closed_at` FROM `cycles` WHERE `id` = NEW.`cycle_id`) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'cycle_closed');
END;
--> statement-breakpoint
CREATE TRIGGER `debit_top_ups_closed_cycle_delete` BEFORE DELETE ON `debit_top_ups`
WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = OLD.`cycle_id`) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'cycle_closed');
END;
--> statement-breakpoint
-- デビット関連の変更回数（schema §4.4）。精算ステップ 3 の実残高が古くなったかを、この回数で判定する。
-- 支出は、デビット払いの追加・削除と、変更の前か後がデビット払いである修正で増やす。
CREATE TRIGGER `expenses_debit_change_insert` AFTER INSERT ON `expenses`
WHEN NEW.`payment_kind` = 'debit'
BEGIN
  UPDATE `cycles` SET `debit_change_count` = `debit_change_count` + 1 WHERE `id` = NEW.`cycle_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_debit_change_update` AFTER UPDATE ON `expenses`
WHEN OLD.`payment_kind` = 'debit' OR NEW.`payment_kind` = 'debit'
BEGIN
  UPDATE `cycles` SET `debit_change_count` = `debit_change_count` + 1 WHERE `id` = NEW.`cycle_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_debit_change_delete` AFTER DELETE ON `expenses`
WHEN OLD.`payment_kind` = 'debit'
BEGIN
  UPDATE `cycles` SET `debit_change_count` = `debit_change_count` + 1 WHERE `id` = OLD.`cycle_id`;
END;
--> statement-breakpoint
-- 途中補充は、追加・修正・削除のすべてで増やす。
CREATE TRIGGER `debit_top_ups_change_insert` AFTER INSERT ON `debit_top_ups`
BEGIN
  UPDATE `cycles` SET `debit_change_count` = `debit_change_count` + 1 WHERE `id` = NEW.`cycle_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `debit_top_ups_change_update` AFTER UPDATE ON `debit_top_ups`
BEGIN
  UPDATE `cycles` SET `debit_change_count` = `debit_change_count` + 1 WHERE `id` = NEW.`cycle_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `debit_top_ups_change_delete` AFTER DELETE ON `debit_top_ups`
BEGIN
  UPDATE `cycles` SET `debit_change_count` = `debit_change_count` + 1 WHERE `id` = OLD.`cycle_id`;
END;
--> statement-breakpoint
-- カテゴリの一覧を書き換えるバッチは、最初に版を「読んだ版 + 1」へ上げる（db/repositories/category-repository.ts）。
-- 読んだ後に別の書き込みが版を上げていれば、ここで止め、バッチ全体を取り消す（domain-design §7.1 の、古い一覧からの更新を拒む）。
-- db 層はメッセージの categories_changed で、この失敗を見分ける。
CREATE TRIGGER `settings_category_revision_guard` BEFORE UPDATE OF `category_revision` ON `settings`
WHEN NEW.`category_revision` <> OLD.`category_revision` + 1
BEGIN
  SELECT RAISE(ABORT, 'categories_changed');
END;
