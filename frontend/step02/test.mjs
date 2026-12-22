// Node.js 24。画面からも使用する TypeScript のロジックを検査。
import {
  origins, sites, findPlace, originLabel, searchSites, restore, initial,
} from './src/model.ts'
import catalog from '../safe-preview/places.json' with { type: 'json' }
import { buildWalk, lastSharedStep } from './src/navigation.ts'
import { draft } from '../safe-preview/logic.mjs'

let count = 0
function check(ok, label) {
  if (!ok) throw new Error('NG ' + label)
  count++
}

check(new Set(origins.map(o => o.id)).size === 5, '出発地点ID')
check(new Set(sites.map(s => s.id)).size === 5, '施設ID')
for (const group of ['origins', 'sites']) {
  for (const place of group === 'origins' ? origins : sites) {
    check(catalog[group].some(row => row.id === place.id && row.name === place.name), 'API一覧との一致 ' + place.id)
    const point = catalog[group].find(row => row.id === place.id)
    check(point.xy.length === 2 && point.xy.every(Number.isFinite) &&
      point.xy[0] >= 0 && point.xy[0] <= 7170 && point.xy[1] >= 0 && point.xy[1] <= 6657,
      '地図範囲内の座標 ' + place.id)
  }
}
check(searchSites('児童館', false).items.map(s => s.name).join('/') ===
  '厚木南児童館/ひまわり児童館', '児童館2件')
check(searchSites('  厚木　南 児童館', false).items.length === 1, '空白')
check(searchSites('ﾋﾞﾅﾚｯｼﾞ', false).items[0]?.id === sites[0].id, '半角カナ')
check(searchSites('びなれっじ', false).items[0]?.id === sites[0].id, 'ひらがな')
check(searchSites('Ｅ１４２１５００００１２０１', false).items[0]?.id === sites[0].id, '全角の英数字')
check(searchSites('e1421200008201', false).items[0]?.name === '厚木南公民館', '施設ID検索')
check(searchSites('　 ', false).items.length === 5, '全件')
check(searchSites('ZZZ', false).kind === 'empty', '検索0件')
check(searchSites('ZZZ', true).kind === 'missing', '未保存')
check(searchSites('児童館', true).items.length === 0, '未保存時に一覧なし')
check(searchSites('児童館', false).items.length === 2, '未保存の例から復帰')
const pair = origins.filter(o => o.name === '旭町一丁目')
check(pair.length === 2 && originLabel(pair[0]) !== originLabel(pair[1]), '同名の表示')
check(findPlace(origins, 'node/4525850320') === pair[1], '同名のID')
const review = { page: 'review', event: 'slide', originId: pair[1].id, siteId: sites[3].id }
check(restore(review).siteId === sites[3].id, '施設反映')
check(restore({ ...review, page: 'edit' }).page === 'edit', '経由地編集画面の履歴')
check(restore({ ...review, page: 'edit', siteId: null }) === initial, '編集元の施設を検査')
check(restore({ ...review, page: 'search' }).event === 'slide', '災害の引き継ぎ')
check(restore({ ...review, page: 'home' }).originId === pair[1].id, '出発地点の引き継ぎ')
check(restore({ ...review, page: 'search' }).siteId === null, '選び直しで施設を解除')
check(restore({ ...review, originId: 'unknown' }) === initial, '範囲外の起点')
check(restore({ ...review, siteId: null }) === initial, '施設なしの確認')
check(restore({ ...review, siteId: 'other' }) === initial, '範囲外の施設')
check(restore({ ...review, event: 'other' }) === initial, '未知の災害')
check(!('result' in restore({ ...review, result: 'old' })), '判定結果を復元しない')
check(restore(null) === initial && restore({}) === initial, '履歴の初期化')
function checkWalk(stops) {
  const { path, flags, size } = draft(stops, false)
  const { cells, arrivals } = buildWalk(stops)
  const same = (a, b) => a[0] === b[0] && a[1] === b[1]
  check(cells.length === size + 1 && same(cells[0], path[0]) && same(cells.at(-1), path.at(-1)),
    'ナビの両端と総マス数 ' + stops)
  check(cells.slice(1).every(([x, y], i) => Math.abs(x - cells[i][0]) + Math.abs(y - cells[i][1]) === 1),
    '1操作で1マス移動 ' + stops)
  check(arrivals.length === stops.length && arrivals.every((at, i) =>
    same(cells[at], flags[i]) && at > (arrivals[i - 1] ?? 0)), '経由地の順番 ' + stops)
  const detour = buildWalk(stops, true)
  const fork = lastSharedStep(cells, detour.cells)
  check(same(cells[fork], [7, 3]) && cells.slice(0, fork + 1).every((cell, i) => same(cell, detour.cells[i])),
    '分岐手前まで現在位置を維持 ' + stops)
  check(detour.arrivals.join() === arrivals.join() && same(detour.cells.at(-1), cells.at(-1)),
    '迂回しても経由地の順番と目的地を維持 ' + stops)
  check(detour.cells.length === cells.length + 2 &&
    detour.cells.slice(fork + 1, fork + 3).every(([, y]) => y === 4),
    '通行止め区間を回避 ' + stops)
  for (const id of ['A', 'B', 'C']) if (!stops.includes(id)) checkWalk([...stops, id])
}
checkWalk([])
console.log('フロントエンド OK  ' + count + ' tests')
