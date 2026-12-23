// 画面表示専用。判定や経路生成には利用しない。
const presentation = Object.freeze({
  idle: ['未照会', '地点と災害種別を確認し、判定を照会してください。', 'neutral'],
  reset: ['条件が変更されました', '前の結果を消去しました。現在の条件で改めて照会してください。', 'neutral'],
  pending: ['照会中', '指定した条件を確認しています。', 'neutral'],
  origin_zone_contact: ['出発側が収録区域と重なります', '区域を避ける経路は提示できません。', 'caution'],
  destination_zone_contact: ['到着側が収録区域と重なります', '区域を避ける経路は提示できません。', 'caution'],
  mapped_avoidance_trial: ['収録区域を避ける試算があります', 'これは検査用の試算です。経路の安全性、通行可否、施設の開設状況は確認していません。', 'caution'],
  no_departure_edge: ['出発できる区間を確認できません', '今回の条件に合う出発区間はありません。別の出発地点を選んで再照会できます。', 'caution'],
  excluded_edges_block_route: ['今回の条件では到達できません', '指定の区間を除外すると到達できません。別の条件で再照会できます。', 'caution'],
  network_disconnected: ['今回の道路データでは到達できません', '今回の道路網と閉鎖条件では到達できません。別の条件で再照会できます。', 'caution'],
  origin_unverified: ['出発地点の接続が未確認です', '出発位置と道路の接続を確認できません。別の出発地点を選んで再照会できます。', 'caution'],
  site_not_eligible: ['この施設は今回の試験対象外です', '選択した災害種別について、この施設は試験対象に含まれていません。', 'caution'],
  no_eligible_site: ['対象施設の記録がありません', 'この災害に対応する施設の記録がありません。', 'caution'],
  unknown_event: ['災害種別を確認できません', '現在の条件は検査対象外です。条件を選び直してください。', 'error'],
  unknown_site: ['施設を確認できません', '施設を選び直し、もう一度照会してください。', 'error'],
  unknown_origin: ['出発地点を確認できません', '出発地点を選び直し、もう一度照会してください。', 'error'],
  version_mismatch: ['データの版が一致しません', '判定を表示できません。地点一覧を再照合してください。', 'error'],
  data_unavailable: ['検査データを確認できません', 'データの状態を確認してから再照会してください。', 'error'],
  invalid_request: ['照会条件を確認できません', '地点と災害種別を選び直してください。', 'error'],
  internal_error: ['判定処理に失敗しました', '時間をおいて再照会してください。', 'error'],
  timeout: ['応答が時間内に届きませんでした', '接続と検査用サーバーを確認し、再照会してください。', 'error'],
  network_error: ['通信できませんでした', '接続と検査用サーバーを確認し、再照会してください。', 'error'],
  invalid_response: ['応答を確認できません', '判定を表示できません。サーバーとデータの版を確認してください。', 'error'],
  offline: ['接続が切れました', '前の判定を取り消しました。接続を確認し、地点一覧を再照合してください。', 'error'],
});
export function presentReview(status) {
  const [heading, message, tone] = (Object.hasOwn(presentation, status) ? presentation[status] : null) ?? ['結果を確認できません', '判定を表示できません。再照会してください。', 'error'];
  return {heading, message, tone};
}
