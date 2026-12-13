import { ROADS } from './config'
import { inPlayable, tileAt } from './MapSystem'
import type { ActionResult, CityMap, GameState, Point, Road, RoadKind, RoadOptions } from './types'

export const ROAD_DIRECTIONS: readonly Point[] = [
  { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: -1, y: 1 },
  { x: -1, y: 0 }, { x: -1, y: -1 }, { x: 0, y: -1 }, { x: 1, y: -1 },
]

export function isSurfaceRoad(kind?: RoadKind): boolean {
  return kind === 'street' || kind === 'cobble' || kind === 'avenue' || kind === 'arcane'
}

export function allowsRoadDirection(road: Road, index: number): boolean {
  if (road.direction === 'both') return true
  const heading = ROAD_DIRECTIONS[road.heading]
  if (!heading) return true
  const travel = ROAD_DIRECTIONS[index]
  const alignment = heading.x * travel.x + heading.y * travel.y
  return road.direction === 'forward' ? alignment >= 0 : alignment <= 0
}

interface RoadPlan {
  points: Point[]
  valid: boolean
  message: string
  cost: number
}

function add(point: Point, offset: Point): Point {
  return { x: point.x + offset.x, y: point.y + offset.y }
}

function directionFrom(from: Point, to: Point): number {
  return ROAD_DIRECTIONS.findIndex(delta => delta.x === to.x - from.x && delta.y === to.y - from.y)
}

function opposite(direction: number): number {
  return (direction + 4) % ROAD_DIRECTIONS.length
}

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y
}

function route(start: Point, end: Point, lead: number): Point[] {
  const horizontal = Math.abs(end.x - start.x)
  const vertical = Math.abs(end.y - start.y)
  const diagonal = Math.min(horizontal, vertical)
  const straight = Math.abs(horizontal - vertical)
  const dx = Math.sign(end.x - start.x)
  const dy = Math.sign(end.y - start.y)
  const ax = horizontal > vertical ? dx : 0
  const ay = vertical > horizontal ? dy : 0
  const first = Math.round(straight * lead)
  const points = [start]

  for (let index = 0; index < diagonal + straight; index++) {
    const last = points[points.length - 1]
    const slant = index >= first && index < first + diagonal
    points.push({ x: last.x + (slant ? dx : ax), y: last.y + (slant ? dy : ay) })
  }

  return points
}

function isGradeSeparated(kind: RoadKind): boolean {
  return kind === 'elevated' || kind === 'tunnel'
}

function roadLevel(kind: RoadKind): number {
  return kind === 'tunnel' ? -1 : kind === 'elevated' ? 1 : 0
}

function crossesDiagonal(map: CityMap, from: Point, to: Point, level: number): boolean {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (!dx || !dy) return false

  const corner = { x: to.x, y: from.y }
  const oppositeCorner = { x: from.x, y: to.y }
  const first = tileAt(map, corner)?.road
  const second = tileAt(map, oppositeCorner)?.road
  if (!first || !second || roadLevel(first.kind) !== level || roadLevel(second.kind) !== level) return false

  const direction = directionFrom(corner, oppositeCorner)
  return Boolean((first.links & (1 << direction)) && (second.links & (1 << opposite(direction))))
}

function checkRoute(state: GameState, points: Point[], options: RoadOptions): RoadPlan {
  let cost = 0
  let crossesWater = false
  const { map } = state
  const kind = options.kind

  for (let index = 0; index < points.length; index++) {
    const point = points[index]
    const tile = tileAt(map, point)
    if (!tile || !inPlayable(map, point)) {
      return { points, valid: false, message: map.layout === 'diorama' ? 'マップの中に道路を引いてください。' : 'この範囲を建設するには都市の拡張が必要です。', cost }
    }
    if (tile.terrain === 'water') {
      crossesWater = true
      if (isSurfaceRoad(kind)) {
        return { points, valid: false, message: '水面を渡るには橋を使ってください。', cost }
      }
    }
    if (tile.building !== undefined && !isGradeSeparated(kind)) {
      return { points, valid: false, message: '建物がある場所には道路を建設できません。', cost }
    }
    if (index && crossesDiagonal(map, points[index - 1], point, roadLevel(kind))) {
      return { points, valid: false, message: '交差点のマスを通るように道路を引いてください。', cost }
    }

    const prior = tile.road ? ROADS[tile.road.kind].cost : 0
    cost += Math.max(0, ROADS[kind].cost - prior)
  }

  if (crossesWater) {
    const isBankOrMatchingRoad = (point: Point) => {
      const tile = tileAt(map, point)
      return tile?.terrain !== 'water' || tile.road?.kind === kind
    }
    if (!isBankOrMatchingRoad(points[0]) || !isBankOrMatchingRoad(points[points.length - 1])) {
      return { points, valid: false, message: '水面を横断する道路の両端は陸地または接続できる道路に置いてください。', cost }
    }
  }
  if (cost > state.funds && cost > 0) {
    return { points, valid: false, message: '建設資金が不足しています。', cost }
  }
  return { points, valid: true, message: '建設できます。', cost }
}

export function previewRoad(state: GameState, start: Point, end: Point, options: RoadOptions): RoadPlan {
  if (!inPlayable(state.map, start) || !inPlayable(state.map, end)) {
    return { points: [start, end], valid: false, message: '都市の建設可能範囲内を指定してください。', cost: 0 }
  }

  const centered = checkRoute(state, route(start, end, 0.5), options)
  if (centered.valid) return centered

  // Concentrating diagonal cells keeps junction angles legible, while the two
  // alternate alignments let the same endpoints clear a building or a bend.
  for (const lead of [0, 1]) {
    const alternative = checkRoute(state, route(start, end, lead), options)
    if (alternative.valid) return alternative
  }

  return centered
}

function linkRoads(map: CityMap, from: Point, to: Point): void {
  const direction = directionFrom(from, to)
  const first = tileAt(map, from)?.road
  const second = tileAt(map, to)?.road
  if (direction < 0 || !first || !second) return

  first.links |= 1 << direction
  second.links |= 1 << opposite(direction)
}

export function roadNeighbors(map: CityMap, point: Point): Point[] {
  const road = tileAt(map, point)?.road
  if (!road) return []

  const neighbors: Point[] = []
  ROAD_DIRECTIONS.forEach((delta, direction) => {
    if (!(road.links & (1 << direction))) return
    const neighbor = add(point, delta)
    const other = tileAt(map, neighbor)?.road
    if (other && (other.links & (1 << opposite(direction)))) neighbors.push(neighbor)
  })
  return neighbors
}

function snapToNeighbor(map: CityMap, endpoint: Point, path: Point[], inward?: Point): void {
  const tile = tileAt(map, endpoint)
  if (!tile?.road || tile.terrain === 'water') return

  const level = roadLevel(tile.road.kind)
  const candidates = ROAD_DIRECTIONS.map(delta => add(endpoint, delta)).filter(neighbor => {
    const nearby = tileAt(map, neighbor)
    return nearby?.road && nearby.terrain !== 'water'
      && Math.abs(roadLevel(nearby.road.kind) - level) < 2
      && !path.some(point => samePoint(point, neighbor))
      && !crossesDiagonal(map, endpoint, neighbor, level)
  })
  const ahead = inward && candidates.find(neighbor =>
    neighbor.x - endpoint.x === endpoint.x - inward.x && neighbor.y - endpoint.y === endpoint.y - inward.y)
  const cardinal = candidates.find(neighbor => endpoint.x === neighbor.x || endpoint.y === neighbor.y)
  const selected = ahead ?? cardinal ?? candidates[0]
  if (selected) linkRoads(map, endpoint, selected)
}

/** Pick up existing dead ends that point into the middle of the new road. */
function joinApproaches(map: CityMap, point: Point, level: number, planned: ReadonlySet<number>) {
  if (tileAt(map, point)?.terrain === 'water') return
  for (const [direction, step] of ROAD_DIRECTIONS.entries()) {
    const neighbor = add(point, step)
    const tile = tileAt(map, neighbor)
    if (!tile?.road || tile.terrain === 'water' || planned.has(neighbor.y * map.width + neighbor.x)) continue
    if (tile.road.links !== (1 << direction) || roadLevel(tile.road.kind) !== level) continue
    if (!crossesDiagonal(map, point, neighbor, level)) linkRoads(map, point, neighbor)
  }
}

function speedLimit(value: number | undefined, defaultSpeed: number): number {
  if (value === undefined || !Number.isFinite(value)) return defaultSpeed
  return Math.min(120, Math.max(10, Math.round(value / 5) * 5))
}

export function buildRoad(state: GameState, start: Point, end: Point, options: RoadOptions): ActionResult {
  const plan = previewRoad(state, start, end, options)
  if (!plan.valid) return { ok: false, message: plan.message, cost: plan.cost }

  const { points } = plan
  const { map } = state
  const startExisted = Boolean(tileAt(map, points[0])?.road)
  const endExisted = Boolean(tileAt(map, points[points.length - 1])?.road)
  const kind = options.kind

  points.forEach((point, index) => {
    const tile = map.tiles[point.y * map.width + point.x]
    const existing = tile.road
    const next = points[index + 1]
    const previous = points[index - 1]
    const pathHeading = next ? directionFrom(point, next) : previous ? directionFrom(previous, point) : undefined
    const preserveHeading = existing && options.direction === undefined
    tile.road = {
      kind,
      speed: speedLimit(options.speed, existing?.kind === kind ? existing.speed : ROADS[kind].speed),
      direction: options.direction ?? existing?.direction ?? 'both',
      signal: options.signal ?? existing?.signal ?? 'auto',
      links: existing?.links ?? 0,
      heading: preserveHeading ? existing.heading : pathHeading ?? existing?.heading ?? 0,
      builtAt: existing?.kind === kind ? existing.builtAt : state.day,
    }
    if (!isGradeSeparated(kind)) {
      delete tile.zone
      delete tile.density
    }
  })

  for (let index = 1; index < points.length; index++) linkRoads(map, points[index - 1], points[index])
  if (points.length > 2) {
    const planned = new Set(points.map(({ x, y }) => y * map.width + x))
    const level = roadLevel(kind)
    for (let index = 1; index < points.length - 1; index++) joinApproaches(map, points[index], level, planned)
  }
  if (!startExisted) snapToNeighbor(map, points[0], points, points[1])
  if (points.length > 1 && !endExisted) snapToNeighbor(map, points[points.length - 1], points, points[points.length - 2])

  state.funds -= plan.cost
  state.revision++
  state.roadRevision++
  const message = samePoint(start, end) && startExisted ? '道路の設定を更新しました。' : '道路を建設しました。'
  return { ok: true, message, cost: plan.cost }
}

export function removeRoad(state: GameState, point: Point): boolean {
  const tile = tileAt(state.map, point)
  if (!tile?.road) return false

  for (const neighbor of roadNeighbors(state.map, point)) {
    const other = tileAt(state.map, neighbor)?.road
    if (other) other.links &= ~(1 << directionFrom(neighbor, point))
  }
  delete tile.road
  state.revision++
  state.roadRevision++
  return true
}

function seedLine(map: CityMap, waypoints: readonly Point[], surface: 'street' | 'avenue'): void {
  for (let index = 1; index < waypoints.length; index++) {
    const points = route(waypoints[index - 1], waypoints[index], 0.5)
    points.forEach((point, pointIndex) => {
      const tile = tileAt(map, point)
      if (!tile) return

      if (!tile.road) {
        const kind = tile.terrain === 'water' ? 'bridge' : surface
        const next = points[pointIndex + 1]
        const previous = points[pointIndex - 1]
        const heading = next ? directionFrom(point, next) : directionFrom(previous, point)
        const road: Road = {
          kind, speed: surface === 'avenue' ? 80 : ROADS.street.speed,
          signal: surface === 'avenue' ? 'off' : 'auto', direction: 'both', links: 0, heading, builtAt: -999,
        }
        tile.road = road
      }
      if (pointIndex) linkRoads(map, points[pointIndex - 1], point)
    })
  }
}

export function seedRoads(map: CityMap): void {
  if (map.layout === 'diorama') {
    const at = (x: number, y: number): Point => ({ x: Math.round(x * map.width / 100), y: Math.round(y * map.height / 100) })
    const junction = at(23, 49)
    seedLine(map, [
      at(28, 0), at(26, 16), at(21, 31), at(23, 39),
      junction, at(23, 56), at(27, 63), at(28, 76), at(31, 89),
      { x: at(31, 0).x, y: map.height - 1 },
    ], 'avenue')
    const connection = { x: junction.x + 4, y: junction.y }
    seedLine(map, [junction, connection], 'street')
    map.startingConnection = connection
    return
  }
  const junction = { x: 19, y: 25 }
  seedLine(map, [
    { x: 22, y: 0 }, { x: 22, y: 11 }, { x: junction.x, y: 16 },
    { x: junction.x, y: 29 }, { x: 22, y: 33 }, { x: 22, y: 47 },
    { x: 27, y: 53 }, { x: 27, y: map.height - 1 },
  ], 'avenue')
  const connection = { x: 22, y: junction.y }
  seedLine(map, [junction, connection], 'street')
  map.startingConnection = connection
}
