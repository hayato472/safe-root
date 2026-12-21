# Safe Root　STEP 5.5　施設を利用できない場合の比較と追加の入口調査

STEP 5の基準施設を1施設ずつ利用不可と仮定します。道路は通常時のまま残し、同じ起点・災害で到達できる別施設を比較します。実際の開設状況、施設の受け入れ、道路の安全、駅デッキの通行可否は未確認です。開発専用です。

## 1　準備

ZIPの中の stage5_5 フォルダを safe-root の backend 直下に置きます。これまでの STEP 5 は残します。Node.js と取得済みのデータ、既存の Leaflet を使います。新しいパッケージのインストールは不要です。

```powershell
Set-Location -LiteralPath "$HOME\OneDrive\デスクトップ\safe-root\backend"
$out = "..\data\processed\sagami3\2026-12-20\stage5_5\2026-12-21"
node .\stage5_5\test.cjs
if ($LASTEXITCODE -eq 0) {
    node .\stage5_5\run.cjs prepare
    if ($LASTEXITCODE -eq 0) { Invoke-Item -LiteralPath "$out\prepare\review.html" }
}
```

起動時に既存の STEP 5 の全結果を再計算し、保存版と照合します。今回のデータで初期状態は入口調査の候補10施設、元の記録3施設、追加0施設、仮定した14条件のすべてで別施設への経路あり、です。これは施設の受け入れを保証しません。

## 2　最初に見る3施設

以下は各駅で基準施設を使えないときの洪水の試算です。各経路のコストは距離 ＋ 3 × 区域重複長です。データのばらつきを確認するために3駅から各1施設を選びました。優先順位は入口調査の順番です。

| 起点 | 使えない想定の施設 | 従来の記録付き代替先まで | 調査候補の仮点まで | 仮点経路の洪水区域重複 |
|---|---|---:|---:|---:|
| 厚木駅 | 中新田コミュニティセンター | 1,865.0 m | ビナレッジ 663.9 m | 660.7 m |
| 本厚木駅 南口側 | 厚木南公民館 | 2,162.1 m | 厚木第二小学校 760.5 m | 760.5 m |
| 海老名駅 小田急改札前 | 国分コミュニティセンター | 1,695.7 m | 上今泉コミュニティセンター 2,417.6 m | 495.5 m |

重複長は道路区間と収録した区域が重なる延長です。0 mでも安全性は不明です。仮点までの距離に道路点から建物までの未検証の区間は含まれません。

1. [ビナレッジ](https://www.bousai.city.ebina.kanagawa.jp/shelter/1913/)　海老名市さつき町51-2。仮点は 9608151203 で、北からの進入元が1つです。隣のビナスポとの取り違えに注意します。[交流館の案内](https://www.city.ebina.kanagawa.jp/shisetsu/community/vina/1005744.html)も参照できます。
2. [厚木第二小学校](https://www.city.atsugi.kanagawa.jp/bousai/5/8/20214.html)　厚木市旭町5-38-1。仮点は 5122990820 で一般道路と敷地への通路の接続候補です。災害時に使える門の位置は市の一覧だけでは判断できません。学校内に立ち入らず、外から確認可能な情報を使います。
3. [上今泉コミュニティセンター](https://www.bousai.city.ebina.kanagawa.jp/shelter/1880/)　海老名市上今泉1-5-32。仮点は 2157377342 です。[公式マニュアル](https://www.bousai.city.ebina.kanagawa.jp/wp-content/uploads/2024/03/kamiimaizumikomisen.pdf#page=10) のPDF 10・11ページに全体図・1階利用図があります。道路のどちら側から進めるか確認します。

## 3　入口の記録

- 画面上部の施設名で対象を選びます。市の資料や写真と地図の位置関係を比較してください。外部リンクを開くときだけ通信が必要です。周辺にある門や入口のタグが対象施設に属するとは限りません。
- 地図かリストから歩行路の点を選びます。道路点の選択だけでは照合済みになりません。150 m は候補を表示する半径です。点が門から遠い場合や道路の反対側の場合は保留し、次回の道路分割の候補とします。
- 確認日、写真や資料を特定できる出典、道路点から門までの動線を記録します。3項目すべて確認できたときに「この点の照合を記録」を押してください。災害時に使える門や歩行者の通行に不明点があれば「保留」を押し、理由を残します。
- 別の施設へ移り、ひと通り記録したら「JSONを保存」を押します。未選択の施設が残っていても保存できます。今回使う追加記録は additional-review.json です。既存の arrival-review.json とは別に置いてください。後日続ける場合は「記録を開く」で前回分を読み込んでから追記してください。保存した各JSONは追記分を含む全体の記録として扱います。
- 画面の表は作成時点の試算です。入力後の結果は次の apply で更新されます。

## 4　追加分を反映して検証する

同じPowerShellで実行します。ブラウザでファイル名に (1) が付いたときは実際のファイル名に合わせてください。初回の --audit では個別探索との照合を行うため少し時間がかかります。

```powershell
$review = Join-Path $HOME "Downloads\additional-review.json"
node .\stage5_5\run.cjs apply --review $review --audit
if ($LASTEXITCODE -eq 0) {
    Get-Content -LiteralPath "$out\apply\summary.json" -Raw -Encoding UTF8
    Invoke-Item -LiteralPath "$out\apply\review.html"
}
```

画面下の「施設自体を使えない場合」で追加前後の比較を確認します。全件保留であれば合計3施設のままです。3施設に正当な記録を追加した場合は合計6施設です。候補の順位が変わらなくてもエラーではありません。

```powershell
Invoke-Item -LiteralPath "$out\apply\comparison.html"
Import-Csv -LiteralPath "$out\apply\fallback.csv" -Encoding UTF8 |
    Select-Object 起点,災害,追加前の候補,追加後の候補,第一候補の変化 |
    Format-Table -AutoSize
```

- review.html は記録フォームと、施設そのものを候補から除外した前後比較です。
- comparison.html は従来の通常・直前閉鎖・構造物等の一律除外を、新しい確認記録で再計算した地図です。
- comparison.json の matrix 各行には facility_unavailable を追加しました。first は比較コスト順の先頭IDです。該当がない場合は null です。経路は同じ行の normal.rows から対応するIDを使って取得できます。未確認施設には自動で切り替えません。
- fallback.csv と fallback.json は14件の前後比較です。JSONの pending_example は未照合の参考情報です。
- station-edges.json は駅側の起点に接続する道路のタグです。海老名駅は既存の3起点から出る合計8辺すべてに bridge が付いているため、一律除外の試験で出発できません。これはデータ上の条件であり、通行止めの事実ではありません。追加施設を確定してもこの問題は残ります。

## 5　確認事項

開発フォルダの元の STEP 5 や入口記録を上書きせず、stage5_5 の prepare と apply 配下に出力します。同じ処理を再実行すると同じモードの出力を更新します。検証でエラーが出た場合は以前の出力を新結果として使わず、元のデータ版と入力ファイルを確認してください。

次の作業に進む目安は、最初の3件に確認済みの根拠または保留の理由が残り、追加前後の結果と個別探索の照合ができたことです。ほかの7施設は後から同じ記録に追加できます。

データ出典　[© OpenStreetMap contributors（ODbL）](https://www.openstreetmap.org/copyright)、国土地理院、国土交通省、神奈川県、厚木市、海老名市。地図表示は既存のLeafletを利用します。
