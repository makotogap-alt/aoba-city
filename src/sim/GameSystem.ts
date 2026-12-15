import { commitBuilding, occupiedPoints, planBuilding, refreshEntrances, removeBuildings, maintainBuildings } from './BuildingSystem'
import { GAME_CONFIG } from './config'
import { calculateMetrics, settleMonth } from './EconomySystem'
import { advanceIncidents, reconcileIncidents } from './IncidentSystem'
import { emptyIncidentState } from './IncidentStatus'
import { advanceMagic, magicSnapshot, setMagicPriority } from './MagicSystem'
import type { MagicPriority } from './MagicConfig'
import { ensureMagic } from './ManaResources'
import { availableParcels, DEFAULT_MAP_SIZE, generateMap, inPlayable, tileAt, unlockDiorama, type MapSize } from './MapSystem'
import { migrate } from './PopulationSystem'
import { advancePollution } from './PollutionSystem'
import { PRODUCTION_MODES, productionRecipe, recipesFor, type ProductionMode, type RecipeId } from './IndustryConfig'
import { ensureIndustry } from './IndustryState'
import { advanceIndustry } from './IndustrySystem'
import { buildRoad, previewRoad, removeRoad, seedRoads } from './RoadSystem'
import { startsNewMonth } from './TimeSystem'
import { editUtilityLine } from './UtilityLineSystem'
import { invalidateUtilityTopology } from './UtilityTopology'
import { growZones, paintZones } from './ZoneSystem'
import type { ActionResult, Building, BuildingKind, Density, GameState, MapLayout, Metrics, Point, RoadOptions, UtilityKind, ZoneKind } from './types'

const INITIAL_METRICS: Metrics = {
  population: 0, housing: 0, jobs: 0, employed: 0, unemployed: 0, households: 0,
  happiness: 72, health: 78, education: 44, income: 0, power: 0, water: 0,
  monthBalance: 0, taxIncome: 0, maintenance: 0,
  demand: { residential: 0.78, commercial: 0.48, industrial: 0.56 },
}

function createState(seed: number, layout: MapLayout, size: MapSize): GameState {
  const map = generateMap(seed, layout, size)
  seedRoads(map)
  const tax = GAME_CONFIG.initialTaxRate
  const state: GameState = {
    seed, map, buildings: [],
    name: GAME_CONFIG.initialName,
    day: 0,
    funds: GAME_CONFIG.initialFunds,
    expansionSavings: 0,
    taxes: { residential: tax, commercial: tax, industrial: tax },
    nextBuildingId: 1,
    history: [],
    metrics: INITIAL_METRICS,
    revision: 1, roadRevision: 1, terrainRevision: 1,
    incidents: emptyIncidentState(),
  }
  ensureMagic(state)
  ensureIndustry(state)
  state.metrics = calculateMetrics(state)
  return state
}

export class GameSystem {
  state: GameState
  private congestion = 0

  constructor(seedOrSave: number | GameState = GAME_CONFIG.initialSeed, layout: MapLayout = 'diorama', size: MapSize = DEFAULT_MAP_SIZE,
    private readonly rules: { incidents?: boolean } = {}) {
    this.state = typeof seedOrSave === 'number' ? createState(seedOrSave >>> 0, layout, size) : seedOrSave
    if (typeof seedOrSave !== 'number') this.replaceState(seedOrSave)
  }

  advance(days = 1, congestion = this.congestion): void {
    if (!Number.isFinite(days) || days <= 0) return
    this.congestion = Math.min(1, Math.max(0, Number.isFinite(congestion) ? congestion : 0))
    for (let index = 0; index < Math.floor(days); index++) {
      this.state.day++
      if (this.state.buildings.some((building) => building.readyAt === this.state.day)) this.state.revision++
      const effects = advanceMagic(this.state)
      advanceIndustry(this.state, magicSnapshot(this.state), effects)
      migrate(this.state, this.congestion)
      maintainBuildings(this.state, magicSnapshot(this.state).buildings)
      advancePollution(this.state, effects)
      if (this.rules.incidents !== false) advanceIncidents(this.state, this.congestion)
      this.refreshMetrics()
      growZones(this.state)
      if (startsNewMonth(this.state.day)) settleMonth(this.state)
    }
  }

  roadLine(start: Point, end: Point, options: RoadOptions, apply = true): ActionResult & { points: Point[] } {
    const preview = previewRoad(this.state, start, end, options)
    if (!apply || !preview.valid) return { ...preview, ok: preview.valid }
    const result = buildRoad(this.state, start, end, options)
    if (result.ok) {
      refreshEntrances(this.state)
      reconcileIncidents(this.state)
      this.refreshMetrics()
    }
    return { ...result, points: preview.points }
  }

  editRoad(point: Point, options: RoadOptions): ActionResult {
    if (!tileAt(this.state.map, point)?.road) return { ok: false, message: '編集する道路を選んでください。' }
    return this.roadLine(point, point, options)
  }

  utilityLine(start: Point, end: Point, kind: UtilityKind, remove = false, apply = true) {
    const result = editUtilityLine(this.state, start, end, kind, remove, apply)
    if (apply && result.ok) {
      reconcileIncidents(this.state)
      this.refreshMetrics()
    }
    return result
  }

  zone(points: Point[], kind: ZoneKind, density: Density, apply = true): ActionResult & { removed?: Building[] } {
    const result = paintZones(this.state, points, kind, density, apply)
    if (result.ok && apply) {
      if (result.removed?.length) reconcileIncidents(this.state)
      this.refreshMetrics()
    }
    return result
  }

  place(point: Point, kind: BuildingKind, density: Density, apply = true): ActionResult & { points?: Point[] } {
    const plan = planBuilding(this.state, point, kind, density)
    if (!apply || !plan.ok) return plan
    const result = commitBuilding(this.state, plan)
    this.refreshMetrics()
    return { ...result, points: plan.points }
  }

  demolish(points: Point[], apply = true): ActionResult {
    const targets = new Map<number, Point>()
    const ids = new Set<number>()
    for (const point of points) {
      if (!inPlayable(this.state.map, point)) continue
      const tile = tileAt(this.state.map, point)
      if (!tile || !(tile.road || tile.zone || tile.building !== undefined)) continue
      targets.set(point.y * this.state.map.width + point.x, point)
      if (tile.building !== undefined) ids.add(tile.building)
    }
    if (!targets.size) return { ok: false, message: '撤去する道路、建物、または区域を選んでください。' }
    const cost = targets.size * GAME_CONFIG.demolitionCost
    if (this.state.funds < cost) return { ok: false, message: '撤去資金が不足しています。', cost }
    if (!apply) return { ok: true, message: `${targets.size}マスを撤去`, cost }
    const removed = removeBuildings(this.state, ids)
    for (const point of [...targets.values(), ...removed.flatMap(occupiedPoints)]) {
      const tile = tileAt(this.state.map, point)!
      delete tile.zone
      delete tile.density
    }
    for (const point of targets.values()) removeRoad(this.state, point)
    this.state.revision++
    this.state.funds -= cost
    refreshEntrances(this.state)
    reconcileIncidents(this.state)
    this.refreshMetrics()
    return { ok: true, message: '選択した場所を撤去しました。', cost }
  }

  expansionPrice(): number {
    return GAME_CONFIG.expansionCost + (this.state.map.purchasedParcels?.length ?? 0) * 600
  }

  expand(parcelId: string): ActionResult {
    const { map, funds, expansionSavings = 0 } = this.state
    const parcel = availableParcels(map).find(candidate => candidate.id === parcelId)
    if (!parcel) return { ok: false, message: '購入可能な隣接区画を選んでください。' }
    const cost = this.expansionPrice()
    if (funds < cost || expansionSavings < cost) return { ok: false, message: '区画購入に使える黒字の積み立て、または市の資金が不足しています。', cost }
    map.purchasedParcels = [...(map.purchasedParcels ?? []), parcel.id]
    this.state.funds -= cost
    this.state.expansionSavings = expansionSavings - cost
    this.state.revision++
    return { ok: true, message: `区画 ${parcel.id} を購入しました。道路を延ばして開発できます。`, cost }
  }

  renameBuilding(id: number, name: string): ActionResult {
    const building = this.state.buildings.find((candidate) => candidate.id === id)
    if (!building) return { ok: false, message: '建物が見つかりません。' }
    const trimmed = [...name.trim()].slice(0, 28).join('')
    if (trimmed) building.name = trimmed
    else delete building.name
    this.state.revision++
    return { ok: true, message: '建物の名称を更新しました。' }
  }

  renameCity(name: string): ActionResult {
    const trimmed = [...name.trim()].slice(0, 28).join('')
    if (!trimmed) return { ok: false, message: '都市名を入力してください。' }
    this.state.name = trimmed
    this.state.revision++
    return { ok: true, message: '都市名を更新しました。' }
  }

  setTaxes(kind: ZoneKind, rate: number): ActionResult {
    if (!Number.isFinite(rate) || rate < 0 || rate > 30) return { ok: false, message: '税率は0〜30％で設定してください。' }
    const value = Math.round(rate)
    this.state.taxes[kind] = value
    this.state.revision++
    this.refreshMetrics()
    return { ok: true, message: `税率を${value}％に変更しました。` }
  }

  prioritizeMagic(priority: readonly MagicPriority[]): ActionResult {
    if (!setMagicPriority(this.state, priority)) return { ok: false, message: '供給の優先順位を確認してください。' }
    this.refreshMetrics()
    return { ok: true, message: '魔力供給の優先順位を変更しました。' }
  }

  configureProduction(id: number, mode: ProductionMode, recipe?: RecipeId, all = false): ActionResult {
    const building = this.state.buildings.find(item => item.id === id)
    if (!building || !productionRecipe(building) || !Object.hasOwn(PRODUCTION_MODES, mode) || recipe && !recipesFor(building.kind).includes(recipe)) {
      return { ok: false, message: '生産モードとレシピを確認してください。' }
    }
    for (const item of all ? this.state.buildings.filter(candidate => candidate.kind === building.kind && !candidate.scenic) : [building]) {
      item.productionMode = mode
    }
    if (recipe) building.recipe = recipe
    this.state.revision++
    this.refreshMetrics()
    return { ok: true, message: all ? '同種施設の生産モードを更新しました。' : '生産設定を更新しました。' }
  }

  replaceState(state: GameState): void {
    this.state = state
    state.incidents ??= emptyIncidentState()
    unlockDiorama(state.map)
    ensureMagic(state)
    ensureIndustry(state)
    invalidateUtilityTopology(state.map)
    this.state.revision++
    this.state.terrainRevision++
    this.state.roadRevision++
    this.congestion = 0
    this.refreshMetrics()
  }

  private refreshMetrics(): void {
    this.state.metrics = calculateMetrics(this.state, this.congestion)
  }

}
