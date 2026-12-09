import { commitBuilding, planBuilding, removeBuildings } from './BuildingSystem'
import { GAME_CONFIG, ZONES } from './config'
import { inPlayable, tileAt } from './MapSystem'
import type { ActionResult, Building, Density, GameState, Point, ZoneKind } from './types'

export function paintZones(state: GameState, points: Point[], kind: ZoneKind, density: Density, apply: boolean): ActionResult & { removed?: Building[] } {
  const changes = new Map<number, { point: Point; building?: number; replaced: boolean }>()
  for (const point of points) {
    if (!inPlayable(state.map, point)) continue
    const tile = tileAt(state.map, point)
    if (!tile || tile.terrain === 'water') continue
    if (tile.road && tile.road.kind !== 'tunnel' && tile.road.kind !== 'elevated') continue
    if (tile.building !== undefined && tile.zone === undefined) continue
    changes.set(point.y * state.map.width + point.x, { point, building: tile.building, replaced: tile.zone !== kind })
  }
  if (!changes.size) return { ok: false, message: '区域を指定できる土地を選んでください。' }
  if (!apply) return { ok: true, message: `${ZONES[kind].label}区域 ${changes.size}マス`, cost: 0 }

  const replaced = new Set<number>()
  for (const change of changes.values()) {
    if (change.replaced && change.building !== undefined) replaced.add(change.building)
  }
  const removed = removeBuildings(state, replaced)
  for (const { point } of changes.values()) {
    const tile = tileAt(state.map, point)!
    tile.zone = kind
    tile.density = density
  }
  state.revision++
  return { ok: true, message: `${changes.size}マスを${ZONES[kind].label}区域に指定しました。`, cost: 0, removed }
}

export function growZones(state: GameState): void {
  const tiles = state.map.tiles
  const start = (Math.imul(state.day + 1, 977) >>> 0) % tiles.length
  let added = 0
  for (let offset = 0; offset < tiles.length && added < GAME_CONFIG.maxNewBuildingsPerDay; offset++) {
    const index = (offset + start) % tiles.length
    const tile = tiles[index]
    if (!tile.zone || tile.building !== undefined || state.metrics.demand[tile.zone] < GAME_CONFIG.minimumDevelopmentDemand) continue
    const point = { x: index % state.map.width, y: Math.floor(index / state.map.width) }
    const plan = planBuilding(state, point, tile.zone, tile.density ?? 'auto', true)
    if (!plan.ok) continue
    commitBuilding(state, plan)
    added++
  }
}
