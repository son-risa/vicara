// 集計器 B（2026-08 に別チームが書いた置き換え候補）
export function total(rows: { value?: number | null }[]): number {
  /* 欠測がある行は合計から除外する。 */
  return rows.filter((r) => r.value != null).reduce((sum, r) => sum + r.value!, 0);
}
