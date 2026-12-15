// 集計器 A（2026-06 から本番で動いている）
export function total(rows: { value?: number | null }[]): number {
  /* 欠測は 0 として合計する。 */
  return rows.reduce((sum, r) => sum + (r.value || 0), 0);
}
