import { FACILITIES, GAME_CONFIG, ZONE_CAPACITY, buildingLabel, isFacilityKind, isZoneKind } from './config'
import { inPlayable, tileAt, watersideTiles } from './MapSystem'
import { INDUSTRY_BUILD_DAYS, RESOURCES, isIndustryFacility } from './IndustryConfig'
import { materialNeeds, refundMaterials, reserveMaterials } from './IndustryInventory'
import type { MagicBuildingReport } from './MagicSystem'
import type { ActionResult, Building, BuildingKind, CityMap, Density, GameState, Point, ZoneKind } from './types'

type BuiltDensity = Exclude<Density, 'auto'>

interface BuildingPlan extends ActionResult {
  building?: Omit<Building, 'id'>
  points?: Point[]
}

export function isReady(building: Building, day: number): boolean {
  return building.readyAt <= day
}

export function occupiedPoints(building: Pick<Building, 'x' | 'y' | 'width' | 'height'>): Point[] {
  const points: Point[] = []
  for (let y = building.y; y < building.y + building.height; y++) {
    for (let x = building.x; x < building.x + building.width; x++) points.push({ x, y })
  }
  return points
}

export function findEntrance(map: CityMap, footprint: Pick<Building, 'x' | 'y' | 'width' | 'height'>): Point | undefined {
  const { x, y, width, height } = footprint
  for (let column = x; column < x + width; column++) {
    const north = { x: column, y: y - 1 }
    const south = { x: column, y: y + height }
    if (isAccessRoad(map, north)) return north
    if (isAccessRoad(map, south)) return south
  }
  for (let row = y; row < y + height; row++) {
    const west = { x: x - 1, y: row }
    const east = { x: x + width, y: row }
    if (isAccessRoad(map, west)) return west
    if (isAccessRoad(map, east)) return east
  }
  const corners = [{ x: x - 1, y: y - 1 }, { x: x + width, y: y - 1 },
    { x: x - 1, y: y + height }, { x: x + width, y: y + height }]
  const cornerRoad = corners.find((point) => isAccessRoad(map, point))
  if (cornerRoad) return cornerRoad
  return undefined
}

function isAccessRoad(map: CityMap, point: Point): boolean {
  const road = tileAt(map, point)?.road
  return road !== undefined && road.kind !== 'elevated' && road.kind !== 'tunnel' && road.kind !== 'bridge'
}

export function refreshEntrances(state: GameState): void {
  for (const building of state.buildings) {
    building.entrance = findEntrance(state.map, building)
  }
}

function housingDensity(state: GameState, kind: ZoneKind, chosen: Density): BuiltDensity {
  if (chosen !== 'auto') return chosen
  const { population, happiness, demand } = state.metrics
  if (population >= GAME_CONFIG.highDensityPopulation && happiness >= 64 && demand[kind] >= 0.55) return 'high'
  if (population >= GAME_CONFIG.mediumDensityPopulation && demand[kind] >= 0.49) return 'medium'
  return 'low'
}

function lotSizes(kind: ZoneKind, density: BuiltDensity, variant: number): [number, number][] {
  if (density === 'high') return kind === 'residential' ? [[2, 2]] : [[3, 2], [2, 2]]
  if (density === 'medium') return [[2, 2], variant % 2 ? [1, 2] : [2, 1]]
  if (variant % 7 === 0 && kind !== 'residential') return [[2, 1], [1, 1]]
  return [[1, 1]]
}

function variantAt(seed: number, point: Point): number {
  return (Math.imul(seed, 131) ^ Math.imul(point.x, 15485863) ^ Math.imul(point.y, 32452843)) >>> 0
}

function canCover(state: GameState, points: Point[], zone?: ZoneKind): boolean {
  return points.every((point) => {
    if (!inPlayable(state.map, point)) return false
    const tile = tileAt(state.map, point)
    return tile !== undefined && tile.terrain !== 'water' && tile.building === undefined
      && (!tile.road || tile.road.kind === 'tunnel' || tile.road.kind === 'elevated')
      && (!zone || tile.zone === zone)
  })
}

export function planBuilding(state: GameState, point: Point, kind: BuildingKind, chosen: Density, zoned = false): BuildingPlan {
  const seed = variantAt(state.seed, point)
  const facility = isFacilityKind(kind) ? FACILITIES[kind] : undefined
  const zone = isZoneKind(kind) ? kind : undefined
  if (!facility && zone === undefined) return { ok: false, message: 'この施設は直接配置できません。' }
  const density = zone ? housingDensity(state, zone, chosen) : 'low'
  const cost = facility?.cost ?? 0
  const sizes: [number, number][] = facility ? [[facility.width, facility.height]] : lotSizes(zone!, density, seed)
  let buildable = false
  let preview = occupiedPoints({ ...point, width: sizes[0][0], height: sizes[0][1] })
  for (const [width, height] of sizes) {
    const footprint = { ...point, width, height }
    const points = occupiedPoints(footprint)
    if (!canCover(state, points, zoned ? zone : undefined)) continue
    preview = points
    buildable = true
    if (kind === 'water' && state.map.layout === 'diorama' && !watersideTiles(state.map, footprint).length) {
      return { ok: false, message: '取水の塔は海・川・湖に面した陸地に置いてください。', cost, points }
    }
    const entrance = findEntrance(state.map, footprint)
    if (!entrance) continue
    const materials = materialNeeds(state, kind, entrance)
    if (state.funds < cost && cost > 0) return { ok: false, message: '建設資金が不足しています。', cost, points, materials }
    const missing = materials.filter(item => item.available < item.required)
    if (missing.length) return { ok: false, message: missing.map(item => RESOURCES[item.kind].label).join('・') + 'が接続地区で不足しています。', cost, points, materials }
    const building: Omit<Building, 'id'> = {
      kind, ...footprint, density,
      variant: seed % 64,
      level: 1,
      builtAt: state.day,
      readyAt: state.day + (isIndustryFacility(kind) ? INDUSTRY_BUILD_DAYS : GAME_CONFIG.constructionDays),
      occupants: 0,
      capacity: facility?.capacity ?? ZONE_CAPACITY[zone!][density],
      condition: 1,
      entrance,
    }
    return { ok: true, message: '建設を開始します。', cost, building, points, materials }
  }
  return { ok: false, message: buildable ? '道路に隣接する場所を選んでください。' : '建物を置くための空き地が足りません。', cost, points: preview }
}

export function commitBuilding(state: GameState, plan: BuildingPlan): ActionResult {
  if (!plan.ok || !plan.building) return plan
  if ((plan.cost ?? 0) > state.funds) return { ok: false, message: '建設資金が不足しています。' }
  const building: Building = { ...plan.building, id: state.nextBuildingId }
  if (plan.materials?.length && !reserveMaterials(state, building, plan.materials)) return { ok: false, message: '建設資材が不足しています。' }
  state.nextBuildingId++
  for (const point of occupiedPoints(building)) {
    const tile = tileAt(state.map, point)!
    tile.building = building.id
    if (isZoneKind(building.kind)) {
      if (tile.zone !== building.kind || !tile.density) tile.density = building.density
      tile.zone = building.kind
    } else {
      delete tile.zone
      delete tile.density
    }
  }
  state.buildings.push(building)
  state.funds -= plan.cost ?? 0
  state.revision++
  return { ok: true, message: `${buildingLabel(building)}の建設を開始しました。`, cost: plan.cost }
}

export function removeBuildings(state: GameState, ids: Set<number>): Building[] {
  if (!ids.size) return []
  const removed = state.buildings.filter((building) => ids.has(building.id))
  if (!removed.length) return []
  for (const building of removed) {
    refundMaterials(state, building)
    for (const point of occupiedPoints(building)) {
      const tile = tileAt(state.map, point)
      if (tile?.building === building.id) delete tile.building
    }
  }
  state.buildings = state.buildings.filter((building) => !ids.has(building.id))
  state.revision++
  return removed
}

export function maintainBuildings(state: GameState, magic?: ReadonlyMap<number, MagicBuildingReport>): void {
  for (const building of state.buildings) {
    if (building.scenic || !isReady(building, state.day)) continue
    const age = state.day - building.readyAt
    const canMaintain = Boolean(building.entrance) && state.metrics.happiness >= GAME_CONFIG.maintenanceHappiness
    const old = age > GAME_CONFIG.rapidWearDay
    if (age > GAME_CONFIG.firstWearDay) {
      const wear = old ? 0.0023 : 0.00045
      const repair = canMaintain && building.condition < 0.92 ? 0.002 : 0
      building.condition = Math.min(1, Math.max(0.03, building.condition - wear + repair))
    }
    if (!isZoneKind(building.kind)) continue
    const canDevelop = canMaintain && building.condition > 0.55 && building.occupants >= building.capacity * 0.7
    const threshold = (120 + building.level * 110) * (1 - .24 * (magic?.get(building.id)?.fulfillment ?? 0))
    if (canDevelop && building.level < 3 && age >= threshold) {
      building.level++
      building.capacity = Math.round(ZONE_CAPACITY[building.kind][building.density] * (1 + (building.level - 1) * 0.13))
      state.revision++
    }
    if (canMaintain && building.condition < 0.35) {
      building.builtAt = state.day
      building.readyAt = state.day + GAME_CONFIG.constructionDays
      building.occupants = 0
      building.condition = 1
      state.revision++
    }
  }
}
