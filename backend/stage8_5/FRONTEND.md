# Safe Root　画面担当向けの引き継ぎ

まず review.html を保存してブラウザで開きます。通信先の用意は不要です。examples.json には具体的な要求と応答があります。検査用の mock データは配信用の public フォルダに置かないでください。

## 状態照会

STEP 8.5 はテストクライアントの中で POST /api/dev/route-status を呼びます。既存の app.py にこのエンドポイントはまだありません。実際の連携は STEP 9 で行います。

| 要求フィールド | 形式 |
|---|---|
| request_id | 1〜64文字の英数とハイフン、アンダースコア。画面側で要求ごとに生成 |
| dataset | step8-5c059b8e701e61b7。検査した STEP 8 出力の版 |
| origin_id | node/4834457807 などの乗降点ID、または OH32-C などの駅起点ID |
| event | flood または slide |
| site_id | emergency:E1421500001201 などの施設ID |

要求は application/json で上記5項目に限定します。リクエストに現在地や氏名を含めません。応答の selection は origin_id、event、site_id を含みます。両端の区域接触は origin_contact と destination_contact に保持します。判定していない場合は null です。false との取り違えに注意してください。

| HTTP | status | 画面の意味 |
|---|---|---|
| 200 | origin_zone_contact / destination_zone_contact | 出発側または到着側が想定区域に重なる |
| 200 | mapped_avoidance_trial | 収録区域との接触を避けた試算がある。案内は表示しない |
| 200 | origin_unverified | reason に road_conflict、graph_gap、station_trial_only のいずれか |
| 200 | site_not_eligible | 選んだ施設がこの災害の試験対象に含まれない |
| 200 | no_eligible_site | 災害に対応する試験対象施設自体が0件 |
| 200 | no_departure_edge | 出発できる道路区間がない |
| 200 | excluded_edges_block_route | 条件適用前は到達できるが、除外後は到達できない |
| 200 | network_disconnected | 今回の道路網・閉鎖条件で経路がない |
| 400 / 413 / 415 | invalid_request / request_too_large / unsupported_media | 入力形式、サイズ、Content-Type を確認 |
| 404 / 422 | unknown_origin / unknown_site / unknown_event | 検査対象のIDまたは災害が不明 |
| 409 | version_mismatch | 版の不一致。以前の表示を取り消す |
| 503 / 500 | data_unavailable / internal_error | 照合失敗や内部エラー。前回の成功結果に戻さない |

HTTP 200 は判定処理が完了したことを表します。開設状況は unknown、coverage_confirmed は false、public_guidance は false、guidance は null です。状態照会に経路の座標や距離は含めません。受信データの照合に失敗した場合、画面側は invalid_response として扱います。入力自体を解析できず要求IDがない応答も同様です。

## React との接続方針

route-state.mjs と route-state.d.mts を同じ場所に保ちます。地図の描画処理や React の既存ファイルは今回変更していません。以下は STEP 9 で通信先を用意した後の組み込み例です。

~~~tsx
import { useEffect, useRef, useState } from "react";
import { createStatusController, type ScreenState } from "./route-state.mjs";

export function useRouteStatus(clearMap: () => void) {
  const [status, setStatus] = useState<ScreenState | null>(null);
  const ref = useRef<ReturnType<typeof createStatusController> | null>(null);

  useEffect(() => {
    const controller = createStatusController({
      clearRoute: clearMap,
      onState: setStatus
    });
    ref.current = controller;
    controller.reset("idle");
    const offline = () => controller.reset("offline");
    const clear = () => controller.reset();
    const hidden = () => { if (document.hidden) clear(); };
    const restored = (e: PageTransitionEvent) => { if (e.persisted) clear(); };
    window.addEventListener("offline", offline);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", restored);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", hidden);
      controller.dispose();
      ref.current = null;
    };
  }, [clearMap]);
  return { status, ref };
}
~~~

- clearMap は useCallback などで固定します。地図の線、目的地ピン、距離、所要時間、案内文、直前の選択結果を消す処理を渡します。地図上の経路表示だけを消して下部カードを残さないようにします。
- 起点、災害種別、目的地が変わるたび、選択変更ハンドラー内で ref.current?.reset() を先に呼びます。検索ボタンでは ref.current?.run({origin_id, event, site_id}) を呼びます。
- 同じ条件での連続検索でも別の要求IDを使います。通信中断が効かなかった場合も、古い応答は表示しません。通信失敗、タイムアウト、無効な応答時は status.text を表示し、経路を復元しません。
- 画面デモのタイムアウトは1.6秒、コントローラーの既定値は8秒です。動作確認用の設定です。
- 状態照会は HTTP キャッシュを使用せず、Service Worker、IndexedDB、localStorage から過去の応答を再生しません。オフライン用の静的地図や道路網は別に管理します。既存の PWA への結合試験は後続工程です。

参考　[RFC 9111 HTTP Caching §5.2.2.5](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.5) ／ [WHATWG Fetch](https://fetch.spec.whatwg.org/#concept-request-cache-mode)
