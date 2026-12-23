# Safe Root　STEP 9　Flask と React の接続テスト

対象は 2026-12-20 取得分の 2026-12-21 版です。検査対象の版は step8-5c059b8e701e61b7 です。

今回は、フロントエンドで指定した出発地点、災害の種類、施設に対応する判定を取り違えず表示できるかを見ます。入力は STEP 8 で計算した試験結果です。道路の再計算や防災データの再取得は行いません。実災害時の誘導や避難先の推奨には使えません。

## 1　展開と起動

ZIP 内は stage9 フォルダひとつです。既存の backend の直下に置きます。既存の app.py、frontend、STEP 8 と STEP 8.5 の保存データは変更しません。データ、.venv、node_modules は ZIP に含めていません。

ZIP を通常のダウンロード先に保存した場合の手順です。別の場所に保存した場合は $zip だけ変更します。すでに展開済みなら次のブロックから始めます。

~~~powershell
Set-Location -LiteralPath "$HOME\OneDrive\デスクトップ\safe-root\backend"
$zip = Join-Path $HOME "Downloads\safe-root-step9.zip"
if (Test-Path -LiteralPath ".\stage9") {
    Write-Host "stage9 は既にあります。展開せず内容を確認してください。"
} else {
    Expand-Archive -LiteralPath $zip -DestinationPath (Get-Location).Path -ErrorAction Stop
}
Test-Path -LiteralPath ".\stage9\run.py"
~~~

最後が True なら次へ進みます。端末は1つで構いません。通常の Flask サーバーや Vite の開発サーバーを別に起動する必要はありません。

~~~powershell
Set-Location -LiteralPath "$HOME\OneDrive\デスクトップ\safe-root\backend"
$py = ".\.venv\Scripts\python.exe"
& $py -V
node --version
& $py -B .\stage9\run.py --serve
~~~

通常は追加インストール不要です。手元で確認した環境は Python 3.12.10、Flask 3.1.3、Werkzeug 3.1.9、Node.js 24.16.0、React 19.3.1、Vite 8.4.4、TypeScript 7.0.2 です。

- 494 / 494 一致、案内出力 0 件、HTTP 11 / 11 一致のすべてを確認します。
- 端末を開いたまま [接続テスト画面](http://127.0.0.1:5090/dev/step9/) を開きます。末尾の / を付けます。ブラウザで「開発検査専用」と表示されることを確認します。
- 終了は端末で Ctrl+C です。通常のアプリはこれまでのコマンドで起動できます。通常起動では検査用の URL は追加されません。

## 2　画面で確認する項目

画面下部の「代表例をすぐに照会」は条件の設定と API 送信を同時に行います。手動で災害、出発地点、施設を変更した場合は「この条件で判定を照会」を押します。

| 代表例 | 期待するコード | 見る箇所 |
|---|---|---|
| 洪水・両端が重なる | origin_zone_contact | 出発側・到着側がともに「重なりあり」 |
| 土砂・試算あり | mapped_avoidance_trial | 両端が「収録区域との重なりなし」。地図上の経路は表示しない |
| 駅・接続保留 | origin_unverified | 海老名駅 小田急改札前 OH32-C、理由 station_trial_only。両端は「未判定」 |
| 洪水・対象外施設 | site_not_eligible | 厚木南児童館が今回の洪水試験の対象外。両端は「未判定」 |

続けて、同名地点を取り違えないことを検査します。

1. 「土砂・試算あり」を押し、対象施設が「えびな市民活動センター（ビナレッジ）」であることを確認します。
2. 出発地点を「旭町一丁目 ｜ node/4525850319」に変更します。ボタンを押す前に reset となり、両端が「未判定」に戻れば正常です。照会すると mapped_avoidance_trial になります。
3. もう一方の「旭町一丁目 ｜ node/4525850320」に切り替えます。再び reset を確認して照会すると origin_unverified と road_conflict が表示されます。
4. 別のタブを開いて戻ります。ページが非表示になった場合は判定が消えます。再照会するまで古い判定を使いません。
5. 任意で、画面を開いたまま端末を Ctrl+C で止めて照会します。通信失敗などが表示され、直前の判定が残らないことを確認します。

全例で「開設状況 不明」「案内出力 なし」を確認します。線、誘導開始ボタン、所要時間、「安全」「開設中」の断定が出た場合は連携を止め、選択した ID と結果を記録してください。

## 3　結果の保存と見方

成功時、端末に今回の summary.json の絶対パスを表示します。実行ごとに新規フォルダができます。標準の保存先は safe-root の data\processed\sagami3\2026-12-20\stage9\2026-12-21\run-日時\summary.json です。失敗した回の結果と前回成功分を混同しないよう、必ず今回の「結果」行のパスを使います。

~~~powershell
# サーバーを終了した後でも実行できます。表示されたパスを引用符なしで貼り付けます。
$resultPath = Read-Host "今回の結果のフルパス"
Get-Content -LiteralPath $resultPath -Raw -Encoding UTF8
~~~

| 項目 | --serve または --http-test の合格値 |
|---|---|
| matched / verified_pairs | 494 / 264 |
| health_unchanged / base_dev_routes_absent | true / true |
| client_checks_passed / ui_build_passed / data_failure_503 | すべて true |
| loopback_http_checked / loopback_examples_matched | true / 11 |
| guidance_count / public_guidance / guidance | 0 / false / null |
| review_only / coverage_confirmed / opening_status | true / false / unknown |
| browser_check | manual。自動試験後に画面を確認するための印。結果は別にメモする |

集計は、19 起点 × 2 災害 × 13 施設の 494 通りです。STEP 8 との照合対象は、11 起点 × 2 災害 × 各 12 施設の 264 通りです。残る 230 通りは保留起点 208 通りと対象外施設 22 通りです。保留起点は施設の適否より先に判定します。

| 災害 | 出発側が重なる | 収録区域を避ける試算 | 対象外施設 | 保留起点 |
|---|---:|---:|---:|---:|
| 洪水 | 132 | 0 | 11 | 104 |
| 土砂災害 | 0 | 132 | 11 | 104 |

洪水の132通りは出発側が想定区域に重なり、うち110通りでは到着側も重なります。残る22通りの退出分析は案内に転用しません。施設の指定、施設の開設状況、そこまでの経路の通行可否は区別します。土砂災害の試算も、実際に通れることの確認は含みません。保留8起点の内訳は道路接続の再確認4、道路網の欠落1、海老名駅の試験用3です。この一覧では本厚木駅・厚木駅の全出入口の接続は検証できません。

## 4　バックエンドとフロントエンドの分担

| URL | 動作 |
|---|---|
| GET /api/health | 既存 app.py の応答。project は safe root、status は ok |
| GET /api/dev/route-options | ID と表示名、災害種別、版、検査用の指定を返す。経路や全494件の正解表は配信しない |
| POST /api/dev/route-status | STEP 8.5 の5項目を受け取り、STEP 8 のファイルを要求ごとに照合。判定と接触の有無だけを返す |
| GET /dev/step9/ | 検査用 React 画面。既存の App.tsx とは独立してビルド |

サーバー起動中、別の PowerShell で照会できます。次の2つの結果は順に origin_zone_contact と mapped_avoidance_trial です。

~~~powershell
$base = "http://127.0.0.1:5090"
Invoke-RestMethod -Uri "$base/api/health"
foreach ($eventName in @("flood", "slide")) {
    $payload = @{
        request_id = [guid]::NewGuid().ToString("N")
        dataset    = "step8-5c059b8e701e61b7"
        origin_id  = "node/4834457807"
        event      = $eventName
        site_id    = "emergency:E1421500001201"
    } | ConvertTo-Json -Compress
    Invoke-RestMethod -Method Post -Uri "$base/api/dev/route-status" -ContentType "application/json" -Body $payload |
        Select-Object status, origin_contact, destination_contact, opening_status, public_guidance, guidance
}
~~~

開発用画面と API は同じ端末の同じポートを使います。既存の Vite 開発サーバーのポートから直接アクセスする構成は今回の対象外です。フロントエンド担当との確認にはこの手順書と画面の結果を共有できます。別の PC の 127.0.0.1 はその PC 自身を指します。外部公開用にホスト設定や CORS の制限を外さないでください。

| ファイル | 役割 |
|---|---|
| run.py | 検査と起動。ポートを開く場合は同一 PC の 127.0.0.1 のみ。結果を保存 |
| gateway.py | 既存 Flask と STEP 8.5 の Flask を WSGI で振り分ける。地点一覧の照合、検査画面の配信 |
| verify.py | 494 組の重複・欠落、応答全項目、異常入力9件、一時コピーの欠損・変更、実通信11件を検査 |
| build-ui.mjs | frontend のインストール済みパッケージで型検査し、一時フォルダ内でビルド |
| client-check.mjs | 実際の結合試験で得た応答を画面の受信コードに入力。一覧の不整合や通信失敗を検査 |
| ui/main.tsx・style.css・index.html | 画面本体。判定だけを表示し、経路描画は行わない |
| ui/options.mjs・options.d.mts | 版、ID と表示名の対応、検査用フラグ、キャッシュの禁止を確認 |
| ui/route-state.mjs・route-state.d.mts | STEP 8.5 と同じ通信・応答検査・中断処理と型定義 |

フロント担当が既存の画面に組み込む際は、判定の状態管理を共用し、選択変更時と再照会時には地図の線、ピン、時間、距離、下部カードも消してください。通信失敗、版不一致、古い要求の応答から以前の判定を復元しません。検査用 API は Service Worker のキャッシュと IndexedDB の保存対象から外します。PWA 本体のオフライン動作は別工程で試験します。

## 5　切り分け

- ポートが使用中なら、起動コマンド末尾に --port 5091 を追加し、端末に表示された 127.0.0.1 の URL を使います。別ポートのアプリを停止する必要はありません。
- ポートを開かない自動検査には --serve を省きます。loopback_http_checked は false になります。HTTP の確認まで行い自動終了する場合は --serve の代わりに --http-test を指定します。
- 既存の frontend に依存関係が足りない場合だけ、担当者と package-lock.json の版を合わせて frontend で npm.cmd install を実行します。すでに動いている場合は再インストール不要です。
- データの版が異なる場合は、指定バッチ、版、STEP 8 と STEP 8.5 の保存場所を確認します。照合値を手で書き換えたり古いデータを混ぜたりしません。STEP 8.5 の名称一覧は起動時に検証してメモリに保持するので、入力一式の更新後はサーバーを再起動します。
- 画面が開かない場合は、サーバーの端末が起動中か、URL が正しいかを確認します。検査用のポートで以前の Service Worker が有効な場合は別の未使用ポートで再起動します。
- 次の工程の判断には今回の summary.json と、画面の代表例4件、同名停留所の切替結果を使います。実データの再取得や、開設状況を確認済みに変更する作業は今回行いません。

参考資料　[Flask のアプリケーションの振り分け](https://flask.palletsprojects.com/en/stable/patterns/appdispatch/) ／ [Werkzeug のテストクライアント](https://werkzeug.palletsprojects.com/en/stable/test/) ／ [Vite JavaScript API](https://vite.dev/guide/api-javascript.html)
