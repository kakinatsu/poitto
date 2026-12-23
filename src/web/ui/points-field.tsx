// 使ったポイントの入力欄。記録と編集のシートで共有する
import { formatYen } from "../format/yen";
import { TextField } from "./parts";

type Props = {
  readonly value: string;
  /** ポイントを引いた支払額。ポイントを使っていない・入力が正しくないときは null */
  readonly paidAmount: number | null;
  readonly error?: string | null;
  readonly disabled: boolean;
  readonly onChange: (text: string) => void;
};

export const PointsField = ({ value, paidAmount, error = null, disabled, onChange }: Props) => (
  <TextField
    label="使ったポイント（任意）"
    placeholder="例：200"
    inputMode="numeric"
    suffix="ポイント"
    {...(paidAmount === null ? {} : { hint: `支払額 ${formatYen(paidAmount)}` })}
    value={value}
    error={error}
    disabled={disabled}
    onChange={onChange}
  />
);
