# フロントエンドを変更する

現在のアプリは [src](src) です。[main.tsx](src/main.tsx) で起動し、[App.tsx](src/App.tsx) が表示する画面を決めます。各画面の見た目は同名の CSS Modules に置きます。既存の TypeScript を使うため、React の画面ファイルの拡張子は `.tsx` です。

## 画面の対応表

| 画面 | 表示と操作 | その画面のスタイル |
| --- | --- | --- |
| ホーム | [HomeScreen.tsx](src/pages/HomeScreen.tsx) | [HomeScreen.module.css](src/pages/HomeScreen.module.css) |
| 施設を探す | [SearchScreen.tsx](src/pages/SearchScreen.tsx) | [SearchScreen.module.css](src/pages/SearchScreen.module.css) |
| 出発地点を選択 | [OriginScreen.tsx](src/pages/OriginScreen.tsx) | [OriginScreen.module.css](src/pages/OriginScreen.module.css) |
| 避難施設の確認 | [ReviewScreen.tsx](src/pages/ReviewScreen.tsx) | [ReviewScreen.module.css](src/pages/ReviewScreen.module.css) |

## src の役割

| フォルダ | 何を置くか |
| --- | --- |
| [pages](src/pages) | 1画面のレイアウト、表示する文言、操作の入口 |
| [components](src/components) | 地図、区域の凡例、戻るボタン、開発中の注意書き、アイコン |
| [models](src/models) | 施設、出発地点、駅名ラベル、表示座標、災害種別、検索履歴、画面の状態、判定の型 |
| [context](src/context) | 選択中の施設と出発地点、災害種別、ブラウザの戻る・進む |
| [contact](src/contact) | 地点一覧、判定、A33 区域の通信。送信内容や URL を追う入口 |
| [hooks](src/hooks) | 通信中、失敗、再試行、中断など React の画面に関係する処理 |
| [services](src/services) | 検索、画面遷移の規則、判定応答の検証、表示文言、区域の表示範囲 |
| [repositories](src/repositories) | 最近選んだ施設を端末に読み書きする処理。保存できないときはメモリを使う |
| [data](src/data) | 表示用の地点名簿と背景地図。経路探索の道路網とは座標や用途が異なる |
| [styles](src/styles) | 検索2画面で使う共通スタイル。全画面共通のスタイルは [App.css](src/App.css) と [index.css](src/index.css) |

`.mjs` はブラウザと Node.js のテストで使う処理です。同名の `.d.mts` は TypeScript が引数や戻り値を確認するための型宣言です。新しいデータの型はまず [models](src/models) を確認します。

## 例として、検索結果に施設の標高を追加する場合

1. [Site.ts](src/models/Site.ts) の `height` を確認します。標高の単位は m で、値がない場合は `null` です。
2. [SearchScreen.tsx](src/pages/SearchScreen.tsx) の `row(site)` が、検索結果と最近選んだ施設の両方に使われます。住所の下に表示を追加する場合はここを修正します。欠損は「不明」とし、標高から安全性を推測しません。
3. この画面だけの文字サイズや色は [SearchScreen.module.css](src/pages/SearchScreen.module.css) に書きます。施設名と住所の共通デザインは [PlaceSearch.css](src/styles/PlaceSearch.css) にあります。
4. `frontend` で `npm.cmd test` と `npm.cmd run build` を実行し、施設を選んで確認画面へ進み、戻ったときの履歴も確認します。

## 新しい画面を追加する場合

1. `pages` に同名の `.tsx` と `.module.css` を作り、必要な共通部品を読み込みます。
2. [Navigation.ts](src/models/Navigation.ts) にページ名と操作の型を加えます。
3. [navigation.mjs](src/services/navigation.mjs) の `changeView` と `readView`、[App.tsx](src/App.tsx) の表示先を更新します。
4. [NavigationContext.tsx](src/context/NavigationContext.tsx) の `useNavigation()` から操作を呼びます。新しい画面は `push`、同じ画面の条件変更は `replace` が基本です。判定結果はブラウザ履歴に保存しません。
5. [application.test.mjs](tests/application.test.mjs) に遷移と戻り先のテストを加えます。

## 以前のファイルについて

`step02` と `safe-preview` は初期の試作です。`setup-step02.cjs` は通常の編集には使いません。`devreview/run.py` からも引き続き [バックエンドの起動処理](../backend/dev_server.py) を呼び出せます。
