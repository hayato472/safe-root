// 外接矩形による保守的な候補数。0件なら表示範囲にその区域の図形はない。
export function countA33Candidates(boxes: readonly number[][], view: readonly number[]) {
  return boxes.filter(box => box[0] <= view[2] && box[2] >= view[0] &&
    box[1] <= view[3] && box[3] >= view[1]).length
}
export function viewLeavesA33Bounds(view: readonly number[], bounds: readonly number[]) {
  return view[0] < bounds[0] || view[1] < bounds[1] || view[2] > bounds[2] || view[3] > bounds[3]
}
