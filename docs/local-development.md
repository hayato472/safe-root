# Windows で作業を分けて確認する

PowerShell を使用します。既存の作業フォルダのファイル、ブランチ、Python 環境は変更せず、別の作業フォルダを作ります。すでに整理後のブランチを開いている場合は「画面だけを確認する」から始めます。

## 1. 別の作業フォルダを作る

元の safe-root の直下で実行します。以下は PR のブランチを取得して、自分用のローカルブランチを作る手順です。ファイルを置き換える操作はありません。

```powershell
$original = (Get-Location).Path
git status --short --branch
if ($LASTEXITCODE -ne 0) { throw "safe-root の直下で実行してください" }
git fetch https://github.com/hayato472/safe-root.git refs/heads/refactor/role-based-app
if ($LASTEXITCODE -ne 0) { throw "ブランチを取得できませんでした" }

$work = Join-Path (Split-Path -Parent $original) "safe-root-app"
if (Test-Path -LiteralPath $work) { throw "safe-root-app は作成済みです。既存の作業を確認してください" }
git worktree add -b local/role-based-app $work FETCH_HEAD
if ($LASTEXITCODE -ne 0) { throw "作業フォルダを作れませんでした" }
Set-Location -LiteralPath $work -ErrorAction Stop
git status --short --branch
```

作業対象は新しい `safe-root-app` です。元の作業フォルダにしかない未コミット変更は、このフォルダには含まれません。

## 2. 画面だけを確認する

Node.js 24 で、新しい作業フォルダの直下から実行します。初回の `ci` は対象の `node_modules` を再作成します。

```powershell
npm.cmd --prefix frontend ci
if ($LASTEXITCODE -ne 0) { throw "フロントの依存関係を確認してください" }
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run dev
```

端末に出るローカル URL を開きます。Vite 単体で確認できるのは画面、検索、出発地点の選択などです。判定や区域データには開発サーバーが必要です。次へ進む前に Ctrl+C で終了します。

## 3. 地理データなしでバックエンドを検査する

同じ作業フォルダの直下で実行します。リポジトリ内に残っている以前の `backend/.venv` は別の端末の環境です。新しい端末ではコピーせずに独立した環境を作ります。以下の環境は API と模型テスト用です。

```powershell
if (-not (Test-Path -LiteralPath .\.venv-app)) { py -3.12 -m venv .venv-app }
$python = Join-Path (Get-Location).Path ".venv-app\Scripts\python.exe"
& $python -m pip install Flask==3.1.3 Werkzeug==3.1.9
& $python -B -m unittest discover -s backend/tests -v
node .\backend\stage11\test.cjs
```

Chrome がインストール済みで、ビルド済みの画面遷移を検査する場合は以下も実行できます。テスト用の判定を使い、外部にポートを開きません。

```powershell
& $python -m pip install playwright==1.66.1
& $python -B .\backend\tests\browser_smoke.py
```

## 4. 保存済みデータで 494 通りと A33 を確認する

この手順だけは元のフォルダに保存した STEP 8 と STEP 8.5、A33、対象範囲などのデータが必要です。初回は手順1と同じ PowerShell で次のコマンドを実行すると、新しい作業フォルダから元の加工済みデータを参照できます。

```powershell
$source = Join-Path $original "data\processed\sagami3"
$link = Join-Path $work "data\processed\sagami3"
if (-not (Test-Path -LiteralPath $source -PathType Container)) { throw "保存済みデータがありません" }
if (Test-Path -LiteralPath $link) { throw "参照先はすでに存在します。内容を確認してください" }
New-Item -ItemType Junction -Path $link -Target $source -ErrorAction Stop
```

ジャンクションの先は元データと同じです。ここでは読み取り用の検査だけを行います。元のデータを書き換える操作や削除は避けてください。画面を変更したら再ビルドしてから確認します。

```powershell
npm.cmd --prefix frontend run build
if ($LASTEXITCODE -ne 0) { throw "ビルドに失敗しました" }
& $python -B .\frontend\devreview\test-a33.py
if ($LASTEXITCODE -ne 0) { throw "版とデータの配置を確認してください" }
& $python -B .\backend\dev_server.py --serve
```

起動前の照合に合格すると [ローカル開発画面](http://127.0.0.1:5093/) が開けます。ポートを開かずに 494 通りの照合だけを行う場合は `--serve` を外してください。

[STEP 11 の実データによる経路復元](../backend/stage11/README.md) は独立した検査です。別途 STEP 7、原本データ、地理処理の依存関係が必要です。検査結果を実際の避難案内として扱わないでください。
