# Safe-root

海老名駅・厚木駅・本厚木駅周辺を対象に、施設検索や区域との重なりを確認する開発プロジェクトです。**実際の避難案内には使えません。** 施設の開設状況、現在の道路の通行可否、乗降点や施設入口との接続は未確認です。

## 最初に開く場所

| やりたいこと | 最初に開くファイル | そこから読む場所 |
| --- | --- | --- |
| 画面を直す | [App.tsx](frontend/src/App.tsx) | [画面の TSX と CSS](frontend/src/pages) |
| 施設に項目を追加する | [Site.ts](frontend/src/models/Site.ts) | [名簿の取り込み](frontend/src/data/places.ts) と表示する画面 |
| 施設名や住所の検索方法を変える | [placeSearch.mjs](frontend/src/services/placeSearch.mjs) | [検索のテスト](frontend/tests/application.test.mjs) |
| 地図のピンやズームを変える | [ReferenceMap.tsx](frontend/src/components/ReferenceMap.tsx) | [地図の CSS](frontend/src/components/ReferenceMap.css) |
| 判定の通信を追う | [routeStatus.mjs](frontend/src/contact/routeStatus.mjs) | [受付](backend/src/controllers/route_controller.py) と [判定規則](backend/src/services/route_service.py) |
| 判定の根拠となるデータを調べる | [保存先と版](backend/database/review_dataset.py) | [読み込みと検証](backend/src/repositories/route_repository.py) |

- [フロントエンド開発ガイド](frontend/README.md) に画面の対応表と、変更例があります。
- [バックエンド開発ガイド](backend/README.md) で API ごとの処理と、過去の STEP との関係を確認できます。
- [Windows で別の作業フォルダを作る手順](docs/local-development.md) では、作業中のフォルダをそのまま残せます。

## 画面から判定まで

```mermaid
flowchart TD
  Home[ホーム] --> Search[施設検索]
  Home --> Review[施設の確認]
  Search --> Review
  Home --> Origin[出発地点の選択]
  Review --> Origin
  Origin -->|元の画面へ| Home
  Origin -->|元の画面へ| Review
  Search --> Unavailable[未ダウンロード案内]
  Unavailable --> Data[データ管理]
  Home --> Data
  Data <-->|予約・取消| Reserved[予約済み]
  Review --> Editor[デモ経由地編集]
  Editor --> Guidance[デモナビ]
  Guidance <-->|比較・適用| Detour[迂回ルート比較]
  Guidance --> Arrival[デモ到着]
  Arrival --> Home
  Review -->|条件を照会| API[開発用 API]
  API --> Check[保存版の照合]
  Check -->|一致| Status[検査結果のみ返す]
  Check -->|不一致| Error[照会を停止]
```

## 共同開発での確認

リポジトリ直下で実行します。フロントエンドだけを編集する場合、Python と保存済みの STEP データは不要です。

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run dev
```

初回の依存関係導入には Node.js 24 を使います。`npm ci` は対象フォルダの依存関係を作り直すので、新規作業フォルダでの初回やロックファイルの更新時に実行します。Vite 単体では検査 API と区域の照合はできません。

PR の自動検査では、地理データをアップロードせずに、Flask・画面ロジック・STEP 11 の模型・ビルド・Chrome の画面操作を確認します。保存済みデータによる 494 通りの照合は [ローカル検査](docs/local-development.md) で行います。
