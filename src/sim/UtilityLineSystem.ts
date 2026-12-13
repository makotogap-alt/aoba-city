import { UTILITY_LINES } from './config'
import { inPlayable, tileAt } from './MapSystem'
import { invalidateUtilityTopology } from './UtilityTopology'
import type { ActionResult, GameState, Point, UtilityKind } from './types'

interface LinePlan extends ActionResult {
  points: Point[]
  cost: number
}

function trace(start: Point, end: Point, first: 'x' | 'y'): Point[] {
  const points = [start]
  const position = { ...start }
  for (const axis of [first, first === 'x' ? 'y' : 'x'] as const) {
    const direction = Math.sign(end[axis] - position[axis])
    while (position[axis] !== end[axis]) {
      position[axis] += direction
      points.push({ ...position })
    }
  }
  return points
}

function diagonalTrace(start: Point, end: Point, diagonalFirst: boolean) {
  const points = [start]
  const horizontal = Math.abs(end.x - start.x)
  const vertical = Math.abs(end.y - start.y)
  const dx = Math.sign(end.x - start.x), dy = Math.sign(end.y - start.y)
  const diagonal = Math.min(horizontal, vertical)
  const straight = Math.abs(horizontal - vertical)
  for (let index = 0; index < diagonal + straight; index++) {
    const last = points.at(-1)!
    const slant = diagonalFirst ? index < diagonal : index >= straight
    points.push({ x: last.x + (slant || horizontal > vertical ? dx : 0), y: last.y + (slant || vertical > horizontal ? dy : 0) })
  }
  return points
}

export function editUtilityLine(state: GameState, start: Point, end: Point, kind: UtilityKind, remove: boolean, apply: boolean): LinePlan {
  const { map } = state
  const spec = UTILITY_LINES[kind]
  if (!inPlayable(map, start) || !inPlayable(map, end)) {
    return { ok: false, points: [], cost: 0, message: 'マップ内の始点と終点を選んでください。' }
  }
  const axisPaths = [trace(start, end, 'x'), trace(start, end, 'y')]
  const candidates = kind === 'powerLine' ? [...axisPaths, diagonalTrace(start, end, true), diagonalTrace(start, end, false)] : axisPaths
  const buildable = candidates.filter(points => remove || kind === 'waterPipe' || points.every(point => {
    const tile = tileAt(map, point)!
    return tile.terrain !== 'water' || tile.road?.kind === 'bridge' || tile.road?.kind === 'elevated' || tile.powerLine
  }))
  if (!buildable.length) {
    return { ok: false, points: candidates[0], cost: 0, message: '魔導管で水面を渡るには、橋や高架道路に沿わせてください。' }
  }
  const plans = buildable.map(points => ({
    points,
    changes: points.filter(point => Boolean(tileAt(map, point)?.[kind]) === remove),
  }))
  // Prefer reusing existing segments. Removal targets the bend with the most existing segments.
  plans.sort((a, b) => remove ? b.changes.length - a.changes.length : a.changes.length - b.changes.length || a.points.length - b.points.length)
  const { points, changes } = plans[0]
  const cost = remove ? 0 : spec.cost * changes.length
  if (!changes.length) return { ok: !remove, points, cost, message: remove ? `撤去する${spec.label}を選んでください。` : `${spec.label}は敷設済みです。` }
  if (state.funds < cost && cost > 0) return { ok: false, points, cost, message: '敷設資金が不足しています。' }
  if (apply) {
    for (const point of changes) {
      const tile = tileAt(map, point)!
      if (remove) delete tile[kind]
      else tile[kind] = true
    }
    state.funds -= cost
    state.revision++
    invalidateUtilityTopology(map, kind)
  }
  return { ok: true, points, cost, message: `${spec.label}を${changes.length}マス${remove ? '撤去' : '敷設'}しました。` }
}
