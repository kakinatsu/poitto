/** key の項目を 1 つ上（-1）か下（1）へ動かす。動かせないとき（端・key が無い）は、同じ配列をそのまま返す */
export const moveItem = <T extends { readonly key: string }>(
  items: readonly T[],
  key: string,
  direction: -1 | 1,
): readonly T[] => {
  const index = items.findIndex((item) => item.key === key);
  const targetIndex = index + direction;
  if (index < 0 || targetIndex < 0 || targetIndex >= items.length) {
    return items;
  }
  const current = items[index];
  const target = items[targetIndex];
  if (current === undefined || target === undefined) {
    return items;
  }
  return items.map((item, i) => (i === index ? target : i === targetIndex ? current : item));
};
