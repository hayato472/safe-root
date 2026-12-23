# バックエンドを変更する

まず [dev_server.py](dev_server.py) を開きます。画面と API を組み立てる場所は [development.py](src/development.py)、起動前に 494 通りを確かめる場所は [startup_checks.py](src/startup_checks.py) です。通常の [app.py](app.py) に登録した API は `GET /api/health` だけです。

## 例として「この条件で判定を照会」を追う

| 順序 | ファイル | 読むポイント |
| --- | --- | --- |
| 1 | [ReviewScreen.tsx](../frontend/src/pages/ReviewScreen.tsx) | ボタンを押すと施設 ID、出発地点 ID、災害種別を渡す |
| 2 | [useRouteReview.ts](../frontend/src/hooks/useRouteReview.ts) | 名簿の照合、通信の中断、結果の消去を管理する |
| 3 | [route-state.mjs](../frontend/src/services/route-state.mjs) と [routeStatus.mjs](../frontend/src/contact/routeStatus.mjs) | データ版と照会 ID を付け、`POST /api/dev/route-status` に送る |
| 4 | [route_controller.py](src/controllers/route_controller.py) | Flask が HTTP を受け付け、サイズ・形式・版を確認する |
| 5 | [route_request.py](src/dto/route_request.py) | 必須の5項目と各 ID の書式を確認する |
| 6 | [route_repository.py](src/repositories/route_repository.py) | 保存ファイルの版と内容を照合し、[Catalog](src/models/route_catalog.py) を組み立てる |
| 7 | [route_service.py](src/services/route_service.py) | 保留地点、対象外施設、区域との接触などを判定する |
| 8 | [route_response.py](src/dto/route_response.py) | HTTP ステータスと、画面に渡せる項目だけを返す |
| 9 | [review-presentation.mjs](../frontend/src/services/review-presentation.mjs) | 受信内容の検証後、状態コードを画面の見出しと説明に変換する |

判定ボタンを押すたびに道路網を探索する仕組みではありません。STEP 8 で作った検査結果を読み、現在の条件に対応する状態を確認します。照合失敗時には前の成功結果を使いません。

## ファイルを追加する基準

| 場所 | 担当 | このプロジェクトでの例 |
| --- | --- | --- |
| [controllers](src/controllers) | URL、HTTP メソッド、入力、応答 | [区域の取得](src/controllers/landslide_controller.py)、[地点一覧](src/controllers/options_controller.py) |
| [dto](src/dto) | 外部と受け渡すデータの型と項目 | 照会リクエスト、判定の応答、選択肢の応答 |
| [models](src/models) | アプリ内部で保持する値と組み合わせ | [判定状態](src/models/route_status.py)、出発地点・災害種別・施設 ID をキーにした名簿 |
| [services](src/services) | 判定規則、照合、地図用の変換 | [地点名の照合](src/services/options_service.py)、[区域の座標変換](src/services/landslide_service.py) |
| [repositories](src/repositories) | 保存データを読み、検査して返す | [判定の読み込み](src/repositories/route_repository.py)、[区域の読み込み](src/repositories/landslide_repository.py) |
| [database](database) | ローカルデータの保存場所と対象の版 | [review_dataset.py](database/review_dataset.py) が既存の `data/processed/sagami3` を参照 |
| [tests](tests) | 変更した機能が正しく動くか検査 | Flask・データの照合・Chrome での画面操作 |

現行のデータは JSON、CSV、GeoJSON です。アカウント機能や個人情報を保存する DB は追加していません。画面の最近選んだ施設は、ブラウザ内に施設 ID と選択時刻を最長24時間、最大8件保持します。

## 開発サーバーの通信

| URL | 画面の通信ファイル | バックエンドの入口 |
| --- | --- | --- |
| GET `/api/dev/route-options` | [routeOptions.mjs](../frontend/src/contact/routeOptions.mjs) | [options_controller.py](src/controllers/options_controller.py) |
| POST `/api/dev/route-status` | [routeStatus.mjs](../frontend/src/contact/routeStatus.mjs) | [route_controller.py](src/controllers/route_controller.py) |
| GET `/dev-data/a33` | [landslide.ts](../frontend/src/contact/landslide.ts) | [landslide_controller.py](src/controllers/landslide_controller.py) |

[接続元の制限](src/gateway.py) が同じ端末・ポートからのアクセスだけを許可します。状態判定の応答は `review_only=true`、`public_guidance=false`、`guidance=null` を維持します。経路の座標や距離は返しません。

## 過去の STEP との関係

| 場所 | 何をするか |
| --- | --- |
| `collectors`、`processors`、`routing`、STEP 5〜6.5 など | 元データの取得、加工、道路網や地点の事前検査 |
| [STEP 7](stage7) | 出発地点を試験用の道路網に結びつける |
| [STEP 8](stage8) | 災害種別ごとの試算と区域接触の検査結果を作る |
| [STEP 8.5](stage8_5) | 旧コマンドを維持しつつ、新しい実装を使って応答を検査する |
| [STEP 9](stage9) | 以前の結合検査用画面。判定 API と接続制限を現在のアプリと共有 |
| [STEP 10B](stage10b) と [STEP 11](stage11) | 道路接続・経路形状の独立した開発検査。画面や判定 API からは呼ばない |

19起点 × 13施設 × 2災害種別で 494 通りです。保存済みの試算は、保留中の8起点と災害種別ごとの対象外の1施設を除く 11 × 12 × 2 の 264 通りです。残る230通りにも保留・対象外という応答が必要なので、起動前の確認は494通りになります。
