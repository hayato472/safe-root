# Safe Root　STEP 8　災害区域を避ける経路の判定

対象は sagami3 の取得分 2026-12-20、資料版 2026-12-21、STEP 7 の11仮想起点と13施設です。洪水・土砂災害ごとに対象の12施設を使います。確認メモ19件の再入力は不要です。

**開発検査専用です。** 収録範囲、施設の開設、現時点の道路・橋の通行、施設内への進入は確認できません。出発地点から仮想道路点までと、到着道路点から施設内までを含みません。全結果で public_guidance は false、guidance は null を維持します。既存のグラフ、Flask、フロントエンドを更新しません。

## 1　実行方法

ダウンロードした ZIP を、STEP 7 を実行したPCで展開します。PowerShell を使用します。既存の Python 3.12 仮想環境、Shapely、GeoPandas、pyproj、NumPy、Node.js を使います。追加インストールは不要です。

~~~powershell
Set-Location -LiteralPath "$HOME\OneDrive\デスクトップ\safe-root\backend"
$zip8 = Join-Path $HOME "Downloads\safe-root-step8.zip"
$py = ".\.venv\Scripts\python.exe"
$out8 = "..\data\processed\sagami3\2026-12-20\stage8\2026-12-21"
if (Test-Path -LiteralPath ".\stage8") { throw "既存の stage8 を確認してください" }
Expand-Archive -LiteralPath $zip8 -DestinationPath . -ErrorAction Stop
~~~

ZIP のファイル名が変わっていたら $zip8 を合わせます。STEP 7 の標準出力フォルダを直接読みます。チャット添付時の summary(1).json への改名やファイルの差し替えは必要ありません。

~~~powershell
& $py -B .\stage8\build.py --out $out8
if ($LASTEXITCODE -ne 0) { throw "生成に失敗しました。先にエラーを確認してください" }

& $py -B .\stage8\test.py --out $out8
if ($LASTEXITCODE -ne 0) { throw "テストに失敗しました" }

Get-Content -LiteralPath "$out8\summary.json" -Raw -Encoding UTF8
Invoke-Item -LiteralPath "$out8\report.html"
~~~

原本の26万件以上を読み、全道路を照合してから複数の探索を行うので、処理には時間がかかります。1/5 から 5/5 まで進み、以下の集計とテスト結果を確認してください。

~~~text
flood 区域接触を除いた試算 0 / 132
slide 区域接触を除いた試算 132 / 132
照合 264 通り
Ran 8 tests
OK
~~~

出力先がすでにある場合は上書きせず停止します。再実行時に ZIP は展開し直さず、以下のように未使用の出力先を指定して生成から行います。

~~~powershell
$out8 = "..\data\processed\sagami3\2026-12-20\stage8\2026-12-21-run2"
~~~

入力の版が違う場合は、表示されたファイルと STEP 7 の出力版を確認します。古い出力との混在を防ぐため、照合値を変更して実行しないでください。エラーで中止した場合は、別の実行の結果を今回のものとして扱わないでください。

## 2　結果の見方

| 出力ファイル | 内容 |
|---|---|
| report.html | オフラインの比較画面。起点名をクリックすると12施設の距離を比較できます |
| summary.json | 災害別の件数、構造物、閉鎖試験、原本の照合結果 |
| comparison8.csv | 264通りの前回との比較。空欄と距離0は別の値です |
| trials.json | 試験状態、調整後の距離、閉鎖試験の結果。経路座標を含みません |
| point-audit.json | 乗降位置と道路点、施設代表点と道路点の内外判定 |
| flood-diagnostic.json | 一度退出する条件を満たせるかを調べた22件の数値。案内には使いません |
| inputs.json / checksums.json | 入力・出力の版照合用 |

必要なら PowerShell でも主要な数値を取り出せます。

~~~powershell
$s8 = Get-Content -LiteralPath "$out8\summary.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$s8.events.flood
$s8.events.slide
$s8.changed_cases | Format-Table name, target, before_mm, after_mm, extra_mm
$s8.flood_diagnostic
~~~

changed_cases の数値はミリメートル単位です。CSVとHTMLはメートル単位です。計算結果の桁数は実際の測位精度を表しません。

### 洪水

11起点すべてが想定区域内で、洪水に対応する12施設中10施設の接続点が想定区域に重なります。これは静的な平面上の重なりです。現在の浸水や施設の利用可否は判定できません。自動的に通常の最短経路に切り替えません。

接続点と施設代表点がどちらも区域外の2施設を対象に、11×2の独立した分析を行います。区域内の辺、内側から外側へ一度だけ境界を横切る辺、その後は一切区域に触れない辺を使います。1,543本の退出候補のうち、交点を一つと判定できた1,359本に限定します。最初に最大浸水深ランクの最小値を求め、その上限内で重複長、次に総距離を最小化します。これは開発上の比較仮説です。最も安全な経路を表す尺度ではありません。

12通りは重複が残り、10通りはこの条件で到達できません。22通りとも案内は出しません。区域の内側から移動すべきという判断にも利用しません。

### 土砂災害

前回は道路長に区域重複長の3倍を加えて比較しました。今回は区域に触れる区間の両方向・並行辺ごと除いたうえで、残る道路網で距離を最小化します。区域を避ける経路がない場合は通常最短へ自動で戻しません。

| 起点から国分コミュニティセンターまで | STEP 7 調整後 | STEP 8 試算 | 重複長の変化 |
|---|---:|---:|---:|
| 海老名駅（ビナガーデンズ） | 1,385.449 m | 1,511.520 m | 14.866 m → 0 m |
| 三川公園入口 | 2,282.316 m | 2,408.387 m | 14.866 m → 0 m |

- 区域接触の除外後は132通りすべてで経路が残ります。うち105通りは構造物、45通りは階段を含み、両者は重複します。
- 各経路の長さの半分に位置する1区間を個別に閉じると132通りに迂回路があります。全区間の閉鎖耐性は検証していません。
- 構造物フラグのある道路を一括して除いた独立試験では60通りが残ります。実際の橋の閉鎖情報は使っていません。

### 河川データの注意

flood10 と flood20 はこのプロジェクトの河川区分名です。両方とも想定最大規模の層を利用しています。flood20 の原本は A31b-25_20_5339_GEOJSON.zip です。この版では266,839地物のうち取得範囲 outer と交差するものは0件で、既存の切り出し結果に一致しました。区域外の安全や内水氾濫等を含む網羅性の証明にはなりません。

## 3　状態を区別する

| 状態 | バックエンドの意味 |
|---|---|
| mapped_avoidance_trial | 収録された当該区域に接触しない道路点間の試験経路がある |
| origin_zone_contact | 出発道路点か乗降位置が区域内・境界上にある |
| destination_zone_contact | 到着道路点か施設代表点が区域内・境界上にある |
| no_departure_edge | 条件適用後に利用できる出発辺がない |
| excluded_edges_block_route | 区域や構造物を除くと到達できない |
| network_disconnected | 道路閉鎖を反映した通常の道路網でも到達できない |
| origin_unverified | 今回の仮想起点の対象外。保留5地点と駅3起点を含む |
| no_eligible_site | 当該災害に対応する対象施設がない |
| unknown_event / data_unavailable | 未対応の災害または判定に必要な情報がない |

対象ファイル自体の欠落・版違いでは処理を中止します。出発側と到着側の両方が重なる場合は出発側を主な理由とし、到着側も別のフラグで残します。案内を許可するAPIはありません。

## 4　コードと検査範囲

- build.py が版・入力・出力を管理し、report.py が画面を作ります。
- geometry.py は原本ZIP、区域内外、境界と道路の交点を検査します。
- policy.cjs と run.cjs は既存の RouteEngine を使って接触辺除外と閉鎖試験を行います。
- diagnostic.py は施設側から逆向きに試験経路の距離を検算し、洪水の独立分析を行います。
- test.py と test.cjs は区域への再進入、点接触、逆方向・並行辺、起点除外、通常経路への自動切替防止などを検証します。

配布前の検証では、元データと各工程を個別に照合し、生成した結果で8テストが成功しました。検証環境では Visual Studio のテレメトリに関する自動審査で一括実行が中断されました。手元では上の生成・テストの両コマンドが成功したことをご確認ください。

## 5　次に進む条件

次は失敗時にフロントエンドへ返す情報を整理します。洪水時の区域内出発、対象施設なし、区域データ不足、道路網の分断を区別し、未確認の開設状況や以前の経路を誤表示しないことを優先します。公開用案内は未実装です。

参考資料　[国土交通省 洪水浸水想定区域 A31b](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-A31b-2025.html) ／ [土砂災害警戒区域等 A33](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-A33-2025.html) ／ [国土地理院 指定緊急避難場所](https://www.gsi.go.jp/bousaichiri/hinanbasho.html) ／ [© OpenStreetMap contributors（ODbL）](https://www.openstreetmap.org/copyright)。神奈川県・海老名市・厚木市のデータを使用しました。
