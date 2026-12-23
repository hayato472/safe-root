import { draft } from '../../safe-preview/logic.mjs'

export function buildWalk(stops: string[], detour = false) {
  const { path, flags } = draft(stops, detour)
  const cells = [path[0]]
  const arrivals: number[] = []
  for (const [targetX, targetY] of path.slice(1)) {
    let [x, y] = cells[cells.length - 1]
    while (x !== targetX || y !== targetY) {
      x += Math.sign(targetX - x)
      y += Math.sign(targetY - y)
      cells.push([x, y])
      const next = flags[arrivals.length]
      if (next && x === next[0] && y === next[1]) arrivals.push(cells.length - 1)
    }
  }
  return { cells, arrivals }
}

export function lastSharedStep(original: number[][], detour: number[][]) {
  const fork = original.findIndex(([x, y], step) =>
    x !== detour[step]?.[0] || y !== detour[step]?.[1])
  return fork === -1 ? original.length - 1 : fork - 1
}
