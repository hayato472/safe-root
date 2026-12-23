# Safe Root　STEP 5　災害別の避難先比較

7つの駅側起点から指定緊急避難場所まで、既存の経路エンジンを使って試算します。新しく収集するデータや追加のnpmパッケージはありません。施設の入口・駅の出口・災害時の受け入れ状況や道路の通行可否を保証するものではありません。開発用の比較に限って利用してください。

## 1　導入と実行

ダウンロードしたZIP内の stage5 フォルダを backend 直下に置きます。STEP 2、STEP 3.5、station_exits、arrival_points の verify までが終わったプロジェクトを使います。出力先を新設し、既存のグラフや確認記録は変更しません。

PowerShellで次を実行します。

```powershell
Set-Location -LiteralPath "$HOME\OneDrive\デスクトップ\safe-root\backend"
$review = Join-Path $HOME "Downloads\arrival-review.json"
$out = "..\data\processed\sagami3\2026-12-20\stage5\2026-12-21"
node .\stage5\test.cjs
if ($LASTEXITCODE -eq 0) {
    node .\stage5\build.cjs --review $review --audit
    if ($LASTEXITCODE -eq 0) { Invoke-Item -LiteralPath "$out\review.html" }
}
```

初回は --audit を付けます。全候補を個別に検索し直して比較するため、通常実行より時間がかかります。2回目以降の確認は次でも実行できます。

```powershell
node .\stage5\build.cjs --review $review
if ($LASTEXITCODE -eq 0) { Invoke-Item -LiteralPath "$out\review.html" }
```

--review は、STEP 4の verify に使用したJSONと同じファイルを指定します。ファイル名が変更された場合は $review を修正してください。チームメンバーがローカルの確認記録を持っていない場合は --review とその引数を省略できます。その場合は verify レポートの確認記録を使い、元のJSONとの照合は行いません。

## 2　最初の確認

次の結果は2026-12-20の本体、2026-12-21の追加版を組み合わせた今回のデータでの目安です。道路点を編集したら結果は変わり得ます。

| 試験 | 結果 |
|---|---:|
| 通常条件で入口の確認記録がある施設に到達できる | 14 / 14 |
| 基準施設直前の1区間閉鎖後も同じ施設に到達できる | 12 / 14 |
| 同じ閉鎖条件で別施設も含めて記録のある施設に到達できる | 14 / 14 |
| さらに構造物等の要確認区間を一律に除外した場合 | 8 / 14 |
| 最後の条件で起点から出られない | 6 / 14 |

1. **厚木駅・洪水**で「通常」を選びます。中新田コミュニティセンターへの経路は約383 m、その全区間が取得した浸水想定区域と重なります。
2. **基準施設の直前を閉鎖**に変更します。中新田は到達不能です。厚木南公民館への重み付き経路は約1,865 m、重複長は約782 mです。「閉鎖区間を拡大」で通行止めの場所も確認します。比較のための計算であり、この経路を推奨するものではありません。
3. **土砂災害**に切り替え、同じ条件で経路が変わるかを確認します。「未照合の試算」を押すと、後から入口調査が必要な施設を確認できます。
4. **海老名駅・東口方面**で「直前閉鎖 ＋ 構造物等も除外」を選びます。この起点の最初の3辺すべてが除外され、地図に経路が残らないのが今回の結果です。中央は1辺、西口は4辺がすべて除外されます。現実の通行止めの情報は含まれていません。
5. 条件を「通常」に戻し、海老名駅から国分コミュニティセンターへの道路点が 5894594086 であることを確認します。

## 3　比較の考え方

- 基準施設は厚木駅から中新田コミュニティセンター、本厚木駅から厚木南公民館、海老名駅から国分コミュニティセンターです。末端閉鎖のテストではその起点・災害での基準施設への重み付き経路の最後の1区間を全候補について閉じます。同じ2点間の逆方向と並行の辺も対象です。起点別の元の規制も保持します。
- 災害の種類ごとに国土地理院・市・県の対象フラグを照合します。指定避難所だけの施設、要確認・対象外の施設、通行可能な道路点がない施設、STEP 3.5で除外した休館施設は候補に含めません。指定と開設は別の情報です。開設不明の施設を開設中とは表示しません。
- 対象は経路探索用に準備済みの中心部と周辺部で、洪水44施設、土砂56施設です。両方に該当する施設があるため合計は延べ数です。いずれの災害でも3施設が今回の入口記録ありのグループです。駅の起点は引き続き未検証です。入口の確認記録の根拠欄は3件とも「写真」のため、今後は写真の出典・撮影時期・道路から入口までの動線も記録しておくと再検証しやすくなります。
- 重み付きコストは経路長 ＋ 3 × 災害区域との重複長。STEP 3の試験係数を継続しています。安全度や被災確率を表しません。同じ施設の最短経路と比べて洪水の最大ランクが上がる場合、または土砂の特別警戒区域に新しく入る場合は条件を加えて再探索します。異なる施設間のランクの優劣まで保証する仕組みではありません。
- 「最短経路の距離順」は最短経路の距離、「重み付き経路の重複長順」は各施設の重み付き経路の区域重複長で並べます。標高は施設代表点の参考値です。標高・人数・混雑・開設不明などに恣意的な加点はしていません。
- 「直前閉鎖 ＋ 構造物等も除外」は bridge、tunnel、layer を基に作成した既存の要確認フラグを使います。実際に通行禁止であることは意味しません。海老名駅のようにデッキからの最初の辺がすべて除外されることがあります。
- 洪水レイヤーは現在 flood10 が4,685件、flood20 が0件です。分布域外、未収録、精度、橋上などの高低差に注意してください。重複長が0 mでも安全とは限りません。

## 4　フロントエンド担当との確認

生成先は data/processed/sagami3/2026-12-20/stage5/2026-12-21 です。

| ファイル | 用途 |
|---|---|
| review.html | 通信不要の確認画面。未照合の候補は重み付き上位3件、最短距離と重複長が各1位の施設を抜粋します |
| summary.json | 各条件の到達件数と個別検索の照合件数 |
| comparison.json | 全候補の比較結果。エッジ番号は同じ版の graph.exits.json にのみ対応します |
| review-queue.csv | 未照合の候補について、通常と直前閉鎖の各条件で上位3件に入った回数を集計した入口調査用リスト |

```powershell
Get-Content -LiteralPath "$out\summary.json" -Raw -Encoding UTF8
Import-Csv -LiteralPath "$out\review-queue.csv" -Encoding UTF8 |
    Select-Object -First 6 施設名,仮の道路点,通常上位3件の出現回数,末端閉鎖時の出現回数 |
    Format-Table -AutoSize
```

comparison.json の matrix は station と event の組み合わせごとに normal、last、stress を持ちます。これらは順に通常、直前閉鎖、直前閉鎖と構造物等の除外です。対象の基準施設に有効な記録がなければ閉鎖試験は null です。各条件の recorded と provisional を混ぜず、recorded.first が null なら「入口を確認した施設への経路なし」と表示します。origin_edges_usable が0の場合は起点から出られないことも表示できます。

```javascript
// backend から node で確認する場合
const fs = require("node:fs");
const file = "../data/processed/sagami3/2026-12-20/stage5/2026-12-21/comparison.json";
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const pair = data.matrix.find(x => x.station === "OH33-MAIN" && x.event === "flood");
const result = pair.last;
if (!result) console.log("試験未実施");
else if (!result.recorded.first) console.log("入口を確認した施設への経路なし");
else {
  const id = result.recorded.first;
  const row = result.rows.find(x => x.id === id);
  console.log("開発用の比較結果", data.sites[id].name,
    row.adjusted.distance_m, row.adjusted.overlap_m, data.sites[id].opening_status);
}
```

システムが持つ「記録あり」は写真などを根拠に入力した確認記録を意味します。災害時の受け入れや道路の安全性は判定していません。現在のアプリ本体・APIに自動組み込みは行いません。

## 5　エラー時の確認

- 関連ファイルが見つからない場合は作業場所が backend で、stage5 のすぐ下に build.cjs があるか確認します。
- 確認記録が異なる場合、使用する記録を確かめてから同じファイルで STEP 4 の verify と STEP 5 を順に実行します。グラフが異なる場合は古い記録を新しい版に無理に適用しないでください。
- エラーが表示されたときは前回の出力を新しい結果として使わないでください。

出典　[国土地理院の指定緊急避難場所・指定避難所データ](https://www.gsi.go.jp/bousaichiri/hinanbasho.html) 、[地理院の注意事項](https://hinanmap.gsi.go.jp/index.html) 、[© OpenStreetMap contributors（ODbL）](https://www.openstreetmap.org/copyright)、国土交通省、神奈川県、厚木市、海老名市。地図表示にプロジェクト内のLeafletを使用します。
