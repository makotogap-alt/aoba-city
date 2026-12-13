import { commitBuilding, findEntrance, occupiedPoints, planBuilding } from './BuildingSystem'
import { GAME_CONFIG } from './config'
import { civicSites, connectingRoads, exampleDistricts, landmarks, streetfronts, streetGrids } from './ExampleCityPlan'
import { GameSystem } from './GameSystem'
import { tileAt } from './MapSystem'
import { buildRoad, roadNeighbors } from './RoadSystem'
import { editUtilityLine } from './UtilityLineSystem'
import type { Bounds, Density, FacilityKind, GameState, Point, RoadKind, ZoneKind } from './types'

const EXAMPLE_SEED = 7284
const pointAt = ([x, y]: readonly [number, number]): Point => ({ x, y })

function layRoads(state: GameState) {
  const lay = (kind: RoadKind, start: Point, end: Point) => {
    const result = buildRoad(state, start, end, { kind })
    if (!result.ok) throw new Error(`見本道路 (${start.x}, ${start.y})–(${end.x}, ${end.y}) ${result.message}`)
  }
  for (const { columns, rows } of streetGrids) {
    for (const x of columns) lay('street', { x, y: rows[0] }, { x, y: rows[rows.length - 1] })
    for (const y of rows) lay('street', { x: columns[0], y }, { x: columns[columns.length - 1], y })
  }
  for (const [kind, ...points] of connectingRoads) {
    for (let i = 1; i < points.length; i++) lay(kind, pointAt(points[i - 1]), pointAt(points[i]))
  }
}

function addLandmarks(state: GameState) {
  const { map } = state
  for (const [kind, name, position, [width, height]] of landmarks) {
    const plot = { ...pointAt(position), width, height }
    const points = occupiedPoints(plot)
    if (points.some(point => {
      const tile = tileAt(map, point)
      return !tile || tile.terrain === 'water' || tile.road || tile.building !== undefined
    })) throw new Error(`見本の「${name}」に空き地がありません。`)
    commitBuilding(state, {
      ok: true, message: name, points,
      building: {
        ...plot, kind, name, scenic: true, density: 'low', level: 1, variant: 0, condition: 1,
        builtAt: -999, readyAt: -999, occupants: 0, capacity: 0, entrance: findEntrance(map, plot),
      },
    })
  }
  for (const { label } of exampleDistricts) if (label) map.landmarks.push({ ...label, kind: 'land' })
}

function addCivicSites(state: GameState) {
  for (const [kind, name, [x, y]] of civicSites) {
    const radius = kind === 'water' ? 9 : 4
    const sites = occupiedPoints({ x: x - radius, y: y - radius, width: radius * 2 + 1, height: radius * 2 + 1 })
    const distance = (point: Point) => Math.abs(point.x - x) + Math.abs(point.y - y)
    sites.sort((a, b) => distance(a) - distance(b))
    let placed = false
    for (const site of sites) {
      const plan = planBuilding(state, site, kind, 'auto')
      if (!plan.building) continue
      plan.building.name = name
      commitBuilding(state, plan)
      placed = true
      break
    }
    if (!placed) throw new Error(`見本の「${name}」を配置できません。`)
  }
}

function developBlock(state: GameState, area: Bounds, { kind, density }: { kind: ZoneKind; density: Exclude<Density, 'auto'> }) {
  for (const site of occupiedPoints(area)) {
    if (density === 'low' && (site.x * 5 + site.y * 3) % 7 < 2) continue
    const plan = planBuilding(state, site, kind, density)
    if (!plan.building || plan.building.x + plan.building.width > area.x + area.width ||
      plan.building.y + plan.building.height > area.y + area.height) continue
    commitBuilding(state, plan)
  }
}

function developDistricts(state: GameState) {
  for (const { columns, rows, blocks } of streetGrids) {
    for (const [row, streetBlocks] of blocks.entries()) {
      for (const [column, block] of streetBlocks.entries()) {
        if (!block) continue
        developBlock(state, {
          x: columns[column] + 1,
          y: rows[row] + 1,
          width: columns[column + 1] - columns[column] - 1,
          height: rows[row + 1] - rows[row] - 1,
        }, block)
      }
    }
  }
  for (const { block, ...area } of streetfronts) developBlock(state, area, block)
}

function addMagicSites(state: GameState) {
  const sites: readonly (readonly [FacilityKind, string, number, number])[] = [
    ['manaFire', '古森の晶脈炉', 20, 46], ['manaWater', '銀枝川の水の塔', 22, 65],
    ['manaWood', '古森の祭壇', 7, 52], ['manaTower', '南浜の魔導塔', 62, 84],
    ['manaStorage', '南浜の貯蔵庫', 62, 79], ['magicFarm', '南浜の成長菜園', 59, 82],
  ]
  for (const [kind, name, x, y] of sites) {
    const plan = planBuilding(state, { x, y }, kind, 'low')
    if (!plan.building) throw new Error(`見本の「${name}」を配置できません。`)
    plan.building.name = name
    commitBuilding(state, plan)
  }
}

function connectUtilities(state: GameState) {
  const { map } = state
  for (const [index, tile] of map.tiles.entries()) {
    if (!tile.road) continue
    const point = { x: index % map.width, y: Math.floor(index / map.width) }
    for (const next of roadNeighbors(map, point)) {
      if (next.y * map.width + next.x <= index) continue
      // Water pipes add an orthogonal corner under diagonal streets.
      editUtilityLine(state, point, next, 'powerLine', false, true)
      editUtilityLine(state, point, next, 'waterPipe', false, true)
    }
  }
}

export function createExampleCity(): GameSystem {
  const city = new GameSystem(EXAMPLE_SEED, 'diorama', 100)
  const { state } = city
  state.name = '銀枝の魔法都市'
  state.funds = 420_000
  state.map.center = { x: 49, y: 46 }
  layRoads(state)
  addLandmarks(state)
  addCivicSites(state)
  developDistricts(state)
  addMagicSites(state)
  connectUtilities(state)
  // Begin with the buildings completed, then let people move in and services run for a month.
  state.day = GAME_CONFIG.constructionDays
  city.advance(30)
  return city
}
