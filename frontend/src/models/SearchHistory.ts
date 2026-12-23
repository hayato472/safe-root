/** 施設の選択履歴。at は選択時刻（Unix ミリ秒）。 */
export type HistoryEntry = { id: string, at: number }

/** temporary はブラウザへの保存に失敗しメモリだけに保持している状態。 */
export type HistoryState = { entries: HistoryEntry[], temporary: boolean }
