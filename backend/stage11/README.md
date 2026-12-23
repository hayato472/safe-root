# STEP 11 経路形状の開発検査

既存の STEP 7 の試験道路網と STEP 8 の判定を照合し、道路点間の試算経路を GeoJSON LineString として出力します。実際の避難案内には使用しません。現地の通行可否、災害の発生状況、施設の開設や入口までの接続は未確認です。出発側は乗降点に接続されていない仮想道路点です。

## 前提

- リポジトリに含まれない `data/processed/sagami3/2026-12-20` の STEP 2、7、8 の保存データと、STEP 8 が要求する原本・加工データが必要です。
- Python 環境に STEP 8 の依存関係を入れ、Node.js を使用できる状態にします。GitHubの `.venv` は別の端末では使わず、その端末で作り直します。
- `stage8.inputs` と `stage8_5.contract` が照合する版と一致しない場合は停止します。

## 模型テスト

リポジトリのルートで実行します。

```powershell
node .\backend\stage11\test.cjs
```

## 実データによる検査

リポジトリのルートで、既存ファイルを指定しないで実行します。通常は土砂災害の試験です。

```powershell
& .\backend\.venv\Scripts\python.exe -B .\backend\stage11\run.py --out .\trial-route-slide.json
```

洪水側の候補なしを確認する例です。

```powershell
& .\backend\.venv\Scripts\python.exe -B .\backend\stage11\run.py --event flood --out .\trial-route-flood.json
```

出力先は既存ファイルを上書きしません。別の組み合わせは `--origin` と `--site` で指定できます。ただし、既存の試験対象に含まれる地点・施設に限ります。

```powershell
Get-Content -LiteralPath .\trial-route-slide.json -Raw -Encoding UTF8
```

`geometry.coordinates` の順序は経度、緯度です。線はグラフのノード間を結んだ表示で、施設や乗降点までの未確認の接続は含みません。候補を返せない状態では `geometry` と距離は null です。施設の開設や実際の通行は判定していません。距離は検査用グラフ上の長さです。

地図担当者への受け渡しは、実データによる照合後の出力を開発用として扱ってください。現在のフロントエンドの表示用地図座標とは異なるため、そのまま重ねることはできません。対応する座標変換と一致検証が必要です。道路データは © OpenStreetMap contributors（ODbL 1.0）です。

## 確認範囲

模型データで経路復元、区域接触を避けた経路、候補なし、範囲外座標を検査します。実環境での STEP 8 データ照合・ブラウザ重ね合わせの実行結果は別途記録してください。既存の `/api/dev/route-status` や画面表示には接続していません。
