# Safe Root　STEP 8.5　経路の状態を返す処理と画面のリセット

2026-12-20 取得分、2026-12-21 資料版の STEP 8 出力を使います。手元の Flask のテストクライアントで応答を作り、ブラウザには保存済みの応答を再生します。サーバーを起動せずに実行できます。既存の app.py、フロントエンド、道路網、確認メモは書き換えません。

**全件が開発検査用です。** 経路の座標・距離・避難先の推薦は返しません。資料上の想定区域から現在の浸水や通行可否は判断できません。開設状況は不明です。

## 1　準備

STEP 8 を完了したPCで ZIP を「ダウンロード」に保存します。既存の Python 仮想環境、Flask、Node.js を使います。PowerShell で順に実行してください。

~~~powershell
Set-Location -LiteralPath "$HOME\OneDrive\デスクトップ\safe-root\backend"
$zip85 = Join-Path $HOME "Downloads\safe-root-step8-5.zip"
$py = ".\.venv\Scripts\python.exe"
$out85 = "..\data\processed\sagami3\2026-12-20\stage8_5\2026-12-21"
if (Test-Path -LiteralPath ".\stage8_5") { throw "既存の stage8_5 を確認してください" }
Expand-Archive -LiteralPath $zip85 -DestinationPath . -ErrorAction Stop
~~~

ダウンロードファイル名が変わったときは $zip85 を合わせてください。入力は標準の stage8 出力フォルダと、起点名を照合する stage7 の audit.json です。添付時に連番が付いた summary(2).json はコピーしません。

## 2　生成とテスト

~~~powershell
& $py -B .\stage8_5\build.py --out $out85
if ($LASTEXITCODE -ne 0) { throw "生成を中止しました。旧出力を使わずエラーを確認してください" }

& $py -B .\stage8_5\test.py --out $out85
if ($LASTEXITCODE -ne 0) { throw "テストに失敗しました" }

Get-Content -LiteralPath "$out85\summary.json" -Raw -Encoding UTF8
Invoke-Item -LiteralPath "$out85\review.html"
~~~

成功時は「検査完了　応答494通り　案内出力0件」「Ran 11 tests」「OK」が出ます。既存の出力先は上書きしません。同じ版で再実行するときは、ZIP を再展開せず次のように $out85 を変えてから「生成とテスト」を実行します。

~~~powershell
$out85 = "..\data\processed\sagami3\2026-12-20\stage8_5\2026-12-21-run2"
~~~

入力の照合に失敗した場合は、表示されたファイルが同じ版かを確認します。照合値や期待件数は書き換えないでください。旧結果を画面に残さず、原因を解消してからやり直してください。

## 3　画面での確認

この手順はオフラインで試せます。比較用の応答と画面処理をHTML内に収録しました。通信失敗等は模擬しています。

| 操作 | 期待する状態 |
|---|---|
| 「土砂・試算あり」を押す | mapped_avoidance_trial と表示され、案内ルートは表示なし |
| 上記の直後に災害種別を洪水へ変更する | 判定とJSONが即時に消える。再判定には「状態を確認」を押す |
| 「洪水・両端が区域内」を押す | 出発側と到着側の両方の接触を表示し、経路座標は表示しない |
| 「起点の接続が未確定」「施設が対象外」を押す | 別の理由が表示される |
| 「応答の順序を逆転」を押し、約1秒待つ | 最後の判定は洪水。動作履歴に「旧応答を破棄　土砂災害」が残る |
| 「通信失敗」「時間切れ」「版の不一致」を順に押す | network_error、timeout、version_mismatch が表示され、前のJSONは残らない |
| 別タブへ移動して戻る | 表示はリセットされ、再度判定が必要 |

「時間切れ」は約1.6秒で表示し、約2.5秒後に遅れた返答を破棄します。通信の遅延値は動作確認用の設定です。動作履歴は判定を適用した画面とは独立しています。

## 4　集計の意味

| 状態 | 件数 | 解釈 |
|---|---:|---|
| origin_zone_contact | 132 | 洪水の出発側が想定区域に重なる。うち110件は到着側も重なる |
| mapped_avoidance_trial | 132 | 土砂災害の収録区域への接触を避けた試算。実際の通行・開設は未確認 |
| site_not_eligible | 22 | 試験対象の11起点につき、災害ごとに1施設が今回の対象外 |
| origin_unverified | 208 | 保留8起点 × 2災害 × 13施設。施設の判定より起点の保留理由を優先 |

全494通りの内訳は、既存の道路網で計算済みの264通りと、条件に合わない230通りです。洪水の退出分析22件は別の分析です。うち12件に距離があっても、案内データへ変換しません。緊急避難場所の指定そのものを否定する判定は行っていません。

## 5　生成物とコード

| 生成物 | 説明 |
|---|---|
| summary.json | 件数と検査版 |
| examples.json | フロントエンド担当が使える要求・応答例。通信エラーは画面で模擬 |
| cases.json | 全494通りの要求・応答と表示名。検査用 |
| review.html | 外部依存のない画面デモ |
| checksums.json | 成果物の照合値 |

| ソース | 担当処理 |
|---|---|
| contract.py | 元データの照合、対象判定、応答に含める項目の制限 |
| adapter.py | Flask の検査用 POST を独立したアプリで定義 |
| build.py | 応答の作成・照合、画面の生成 |
| route-state.mjs / route-state.d.mts | フロントエンド向けの状態管理とTypeScript型定義 |
| demo.html | オフライン検査画面のテンプレート。開くのは生成後の review.html |
| test.py / check.mjs / demo-test.cjs | 結合テスト、遅延応答の検査、簡易DOMでの画面操作テスト |
| FRONTEND.md | フロントエンド担当への引き継ぎ事項 |

## 6　合格後

次の作業は、STEP 9 で既存の Flask アプリに検査用の状態照会を組み込むことです。先に /api/health を壊さないことと、検査用の応答を実際の案内画面へ流さないことをテストします。今回の段階で利用者向けの経路案内を開始する設定はありません。
