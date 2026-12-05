-- Issue #18 の確認用（本番には当てない）。drizzle-kit 0.31.11 の generate --custom で作った空のファイルに、手でトリガーを書いた。
-- docs/schema.md §4.4 の変更回数のうち、デビット支出の追加と削除の 2 つだけを書いている。
CREATE TRIGGER `expenses_debit_insert` AFTER INSERT ON `expenses`
WHEN NEW.`payment_kind` = 'debit'
BEGIN
  UPDATE `cycles` SET `debit_change_count` = `debit_change_count` + 1 WHERE `id` = NEW.`cycle_id`;
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_debit_delete` AFTER DELETE ON `expenses`
WHEN OLD.`payment_kind` = 'debit'
BEGIN
  UPDATE `cycles` SET `debit_change_count` = `debit_change_count` + 1 WHERE `id` = OLD.`cycle_id`;
END;
