// セットアップ直後の初期カテゴリ登録（要件 §5.9、ui-design §3.1・§6.1）
import { ChipGroup } from "./controls";
import { Badge, Banner } from "./feedback";
import { Button, Card, Note, TextField } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

/** category-settings-view.tsx（#104 で更新対象）が参照しているため型定義を残す */
export type PaymentKindOption = "debit" | "external";

type Row = {
  readonly name: string;
  readonly budgetBoxId: number;
  readonly selected: boolean;
};

type BudgetBoxChoice = {
  readonly id: number;
  readonly name: string;
};

type Props = {
  readonly rows: readonly Row[];
  readonly budgetBoxes: readonly BudgetBoxChoice[];
  readonly alreadyRegisteredCount: number;
  readonly newName: string;
  readonly addError: string | null;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly submitting: boolean;
  readonly onToggle: (index: number) => void;
  readonly onBudgetBox: (index: number, budgetBoxId: number) => void;
  readonly onNewName: (name: string) => void;
  readonly onAdd: () => void;
  readonly onSubmit: () => void;
  readonly onSkip: () => void;
  readonly onOpenCategorySettings: () => void;
  readonly onReload: () => void;
};

export const CategorySetupView = (props: Props) => {
  const boxOptions = props.budgetBoxes.map((box) => ({ value: box.id, label: box.name }));

  if (props.alreadyRegisteredCount > 0) {
    return (
      <FocusShell title="初期カテゴリの登録" topTrailing={<Badge tone="neutral">導入 2 / 3</Badge>}>
        <Card>
          <h2 className="break-words font-bold text-lg text-text">
            カテゴリはすでに登録されています
          </h2>
          <Note>
            現在 {props.alreadyRegisteredCount} 件のカテゴリが登録されています。追加や変更は「設定 →
            カテゴリ管理」から行えます。
          </Note>
          <div className="flex flex-col gap-2">
            <Button onClick={props.onSkip}>定期支出の登録へ進む</Button>
            <Button variant="secondary" onClick={props.onOpenCategorySettings}>
              カテゴリ管理を開く
            </Button>
          </div>
        </Card>
      </FocusShell>
    );
  }

  return (
    <FocusShell
      title="初期カテゴリの登録"
      topTrailing={<Badge tone="neutral">導入 2 / 3</Badge>}
      footer={
        <StickyActionBar
          secondaryLabel="あとで登録する"
          onSecondary={props.onSkip}
          secondaryDisabled={props.submitting}
          primaryLabel={props.submitting ? "登録しています…" : "登録して次へ"}
          onPrimary={props.onSubmit}
          primaryDisabled={props.submitting}
        />
      }
    >
      {props.bannerError === null ? null : (
        <Banner
          tone="danger"
          message={props.bannerError}
          {...(props.bannerReload
            ? { action: { label: "最新の状態を読み込む", onClick: props.onReload } }
            : {})}
        />
      )}

      <Card>
        <h2 className="break-words font-bold text-lg text-text">支出のカテゴリを選んでください</h2>
        <Note>
          支出を記録するときに選ぶ分類です。使わないものはチェックを外してください。迷ったら、このまま進んで大丈夫です。
        </Note>
        <Note>
          それぞれ属する予算の枠を選びます。記録した支出は、選んだ枠の残りから引かれます。
        </Note>
        {/* 保存と一覧の読み直しが終わるまで、入力を止める */}
        <fieldset disabled={props.submitting} className="contents">
          <ul className="flex flex-col divide-y divide-border">
            {props.rows.map((row, index) => (
              <li key={row.name} className="flex min-w-0 flex-col gap-2 py-3">
                <label className="flex min-h-11 min-w-0 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    checked={row.selected}
                    disabled={props.submitting}
                    onChange={() => props.onToggle(index)}
                  />
                  <span className="min-w-0 break-words font-medium text-sm text-text">
                    {row.name}
                  </span>
                </label>
                <ChipGroup
                  legend={`${row.name}の属する枠`}
                  options={boxOptions}
                  value={row.budgetBoxId}
                  disabled={props.submitting}
                  onChange={(budgetBoxId) => props.onBudgetBox(index, budgetBoxId)}
                />
              </li>
            ))}
          </ul>
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              props.onAdd();
            }}
          >
            <TextField
              label="ほかのカテゴリを足す"
              placeholder="例：趣味"
              maxLength={50}
              value={props.newName}
              error={props.addError}
              disabled={props.submitting}
              onChange={props.onNewName}
            />
            <div className="flex">
              <Button type="submit" variant="secondary" disabled={props.submitting}>
                カテゴリを追加
              </Button>
            </div>
          </form>
        </fieldset>
      </Card>
    </FocusShell>
  );
};
