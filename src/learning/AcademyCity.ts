import { commitBuilding, findEntrance, occupiedPoints, planBuilding } from '../sim/BuildingSystem'
import { GameSystem } from '../sim/GameSystem'
import { tileAt } from '../sim/MapSystem'
import { createManaFields, ensureMagic, manaCapacity } from '../sim/ManaResources'
import { buildRoad, removeRoad } from '../sim/RoadSystem'
import { editUtilityLine } from '../sim/UtilityLineSystem'
import type { Bounds, Building, BuildingKind, Density, GameState, Point, RoadKind, Terrain } from '../sim/types'
import { DEPOT_CAPACITY, WORKSHOP_BUFFER, type NaturalResource, type Quantities, type RecipeId } from '../sim/IndustryConfig'
import { ensureIndustry, setDepot } from '../sim/IndustryState'
import { setResourceSite } from '../sim/ResourceMap'

export const ACADEMY_SEED = 7284
export const ACADEMY_DAY = 90
export const academySites = {
  hall: { x: 31, y: 28 }, park: { x: 22, y: 44 },
  fire: { x: 16, y: 63 }, lowFire: { x: 24, y: 59 }, water: { x: 29, y: 63 }, wood: { x: 37, y: 63 },
  store: { x: 41, y: 63 }, tower: { x: 45, y: 63 }, home: { x: 48, y: 63 },
  workshop: { x: 49, y: 61 }, mill: { x: 47, y: 61 }, farm: { x: 50, y: 59 },
  bridgeNear: { x: 53, y: 46 }, bridgeFar: { x: 56, y: 46 }, remove: { x: 21, y: 44 },
  pipeStart: { x: 32, y: 62 }, pipeEnd: { x: 39, y: 62 }, pipeCut: { x: 27, y: 62 },
  campusHome: { x: 27, y: 35 }, intake: { x: 48, y: 32 }, treatment: { x: 45, y: 32 }, waste: { x: 17, y: 44 },
  clinic: { x: 18, y: 32 }, patrol: { x: 23, y: 33 },
} as const

export const academyPlots = {
  residential: { x: 15, y: 47, width: 4, height: 1 },
  commercial: { x: 30, y: 47, width: 4, height: 1 },
  industrial: { x: 39, y: 47, width: 4, height: 1 },
} as const

export const academyDistricts = [
  { label: '中央学園', center: academySites.hall },
  { label: '建設練習地区', center: { x: 25, y: 46 } },
  { label: '住宅・商業地区', center: { x: 29, y: 39 } },
  { label: '工業地区', center: { x: 42, y: 47 } },
  { label: '魔導実習地区', center: { x: 35, y: 62 } },
  { label: '農業地区', center: { x: 51, y: 60 } },
  { label: '環境保護地区', center: { x: 35, y: 70 } },
  { label: '産業実習地区', center: { x: 32, y: 81 } },
  { label: '研究地区予定地', center: { x: 60, y: 39 } },
  { label: '交易・物流地区予定地', center: { x: 64, y: 53 } },
] as const

type Starter = { kind: BuildingKind; point: Point; name?: string; density?: Density; occupants?: number; variant?: number; condition?: number; recipe?: RecipeId }
const fire: Starter = { kind: 'manaFire', point: academySites.fire, name: '学園の晶脈炉' }
const water: Starter = { kind: 'manaWater', point: academySites.water, name: '学園の水の塔' }
const wood: Starter = { kind: 'manaWood', point: academySites.wood, name: '学園の森の祭壇' }
const tower: Starter = { kind: 'manaTower', point: academySites.tower, name: '実習魔導塔' }
const home: Starter = { kind: 'residential', point: academySites.home, name: '実習住宅', occupants: 4 }
const workshop: Starter = { kind: 'industrial', point: academySites.workshop, name: '実習鍛冶屋', variant: 1, occupants: 4 }
const mill: Starter = { kind: 'industrial', point: academySites.mill, name: '実習製材所', variant: 3, occupants: 4 }
const farm: Starter = { kind: 'magicFarm', point: academySites.farm, name: '学園の成長菜園' }
const store: Starter = { kind: 'manaStorage', point: academySites.store, name: '予備魔力の貯蔵庫' }

interface Setup { buildings?: readonly Starter[]; conduits?: 'full' | 'gap'; funds?: number }
const scenarios = {
  campus: {}, roads: {}, finances: {},
  attributes: { buildings: [tower, home, mill, workshop, farm] },
  generation: { conduits: 'full' },
  brokenGrid: { buildings: [fire, water, wood, tower, home], conduits: 'gap' },
  shortage: { buildings: [fire, wood, tower, home], conduits: 'full' },
  storage: { buildings: [fire, tower, home], conduits: 'full' },
  priorities: { buildings: [fire, { ...water, condition: .075 }, wood, tower, home, workshop, farm], conduits: 'full' },
  fusion: { buildings: [fire, water, tower, workshop, mill, farm], conduits: 'full' },
  pollution: { buildings: [fire, water, tower, workshop], conduits: 'full' },
  budget: { buildings: [tower, home], conduits: 'full', funds: 1_200 },
  balance: { buildings: [fire, tower, home, workshop], conduits: 'full' },
  reserve: { buildings: [store, tower, home], conduits: 'full' },
  sustainable: { buildings: [tower, home], conduits: 'full' },
  compact: { buildings: [tower, farm], conduits: 'full' },
  waterworks: {},
  civic: {},
} satisfies Record<string, Setup>
const industrialScenarios = ['geology', 'logging', 'sawmilling', 'broken-chain', 'powered-sawmill',
  'growth-fields', 'limited-reserves', 'full-storage', 'artifice', 'industrial-city'] as const
export type IndustryScenario = typeof industrialScenarios[number]
export type AcademyScenario = keyof typeof scenarios | IndustryScenario
const isIndustryScenario = (scenario: AcademyScenario): scenario is IndustryScenario =>
  (industrialScenarios as readonly string[]).includes(scenario)

const position = (x: number, y: number): Point => ({ x, y })
export const industrySites = {
  forest: position(17, 85), timber: position(15, 82), saw: position(21, 79), quarry: position(26, 82),
  iron: position(35, 82), richIron: position(36, 86), smelter: position(34, 78), stoneWorks: position(28, 79),
  parts: position(40, 79), device: position(43, 78), warehouse: position(32, 79),
  farm: position(47, 82), vegetables: position(54, 82), food: position(49, 79),
  crystalFire: position(14, 86), crystalWater: position(43, 86), crystalWood: position(58, 82),
  manaFire: position(16, 78), manaWater: position(49, 86), manaWood: position(55, 86),
  towerWest: position(23, 82), towerEast: position(45, 82), remoteTimber: position(20, 87),
} as const

export function academyGame(state: GameState) {
  return new GameSystem(state, 'diorama', 100, { incidents: false })
}

export function row(y: number, start: number, end: number): Point[] {
  return Array.from({ length: end - start + 1 }, (_, i) => ({ x: start + i, y }))
}

function shape(state: GameState, area: Bounds, terrain: Terrain, elevation: number, forest = 0) {
  for (const point of occupiedPoints(area)) Object.assign(tileAt(state.map, point)!, { terrain, elevation, forest })
}

function lay(state: GameState, start: Point, end: Point, kind: RoadKind = 'street') {
  const result = buildRoad(state, start, end, { kind })
  if (!result.ok) throw new Error(`学園都市の道路 ${start.x},${start.y} ${result.message}`)
}

function pipe(state: GameState, y: number, from: number, to: number, kind: 'powerLine' | 'waterPipe' = 'powerLine') {
  const result = editUtilityLine(state, { x: from, y }, { x: to, y }, kind, false, true)
  if (!result.ok) throw new Error(result.message)
}

function install(state: GameState, site: Starter): Building {
  const plan = planBuilding(state, site.point, site.kind, site.density ?? 'low')
  if (!plan.building) throw new Error(`${site.kind} ${site.point.x},${site.point.y} ${plan.message}`)
  Object.assign(plan.building, { name: site.name, builtAt: ACADEMY_DAY - 60, readyAt: ACADEMY_DAY,
    occupants: Math.min(plan.building.capacity, site.occupants ?? 0),
    variant: site.variant ?? plan.building.variant, condition: site.condition ?? 1, recipe: site.recipe })
  commitBuilding(state, { ...plan, materials: undefined })
  return state.buildings.at(-1)!
}

function campus(state: GameState, scenario: AcademyScenario) {
  shape(state, { x: 9, y: 25, width: 60, height: 47 }, 'grass', 7)
  shape(state, { x: 13, y: 65, width: 8, height: 6 }, 'grass', 24)
  shape(state, { x: 28, y: 67, width: 6, height: 5 }, 'water', -3)
  shape(state, { x: 36, y: 66, width: 8, height: 6 }, 'forest', 12, .9)
  shape(state, { x: 47, y: 29, width: 6, height: 3 }, 'water', -4)
  shape(state, { x: 54, y: 43, width: 2, height: 12 }, 'water', -3)
  for (const tile of state.map.tiles) delete tile.road
  lay(state, { x: 12, y: 34 }, { x: 63, y: 34 }, 'cobble')
  lay(state, { x: 12, y: 34 }, { x: 12, y: 62 })
  lay(state, { x: 12, y: 62 }, { x: 66, y: 62 }, 'cobble')
  lay(state, { x: 12, y: 46 }, { x: 53, y: 46 })
  lay(state, { x: 56, y: 46 }, { x: 65, y: 46 })
  lay(state, { x: 21, y: 46 }, academySites.remove)
  if (scenario === 'roads') for (const point of row(46, 26, 28)) removeRoad(state, point)
  else lay(state, academySites.bridgeNear, academySites.bridgeFar, 'bridge')
  if (scenario === 'civic') for (const point of row(34, 20, 22)) removeRoad(state, point)

  const hall = { ...academySites.hall, width: 4, height: 4 }
  commitBuilding(state, { ok: true, message: '中央学園', points: occupiedPoints(hall), building: {
    ...hall, kind: 'hall', name: '王立アルカナ学園', scenic: true, density: 'low', level: 1, variant: 1,
    occupants: 0, capacity: 0, condition: 1, builtAt: 0, readyAt: 0, entrance: findEntrance(state.map, hall),
  } })
  for (const x of [15, 18, 21, 24, 27, 30, 34, 37]) {
    install(state, { kind: 'residential', point: { x, y: 35 }, density: 'medium', occupants: 20 })
  }
  for (const x of [41, 44, 47, 50]) install(state, { kind: 'commercial', point: { x, y: 35 }, density: 'medium', occupants: 12 })
  install(state, { kind: 'power', point: { x: 42, y: 32 }, name: '学園の基礎魔力炉' })
  if (scenario !== 'waterworks') {
    install(state, { kind: 'water', point: academySites.intake, name: '鏡池の取水塔' })
    install(state, { kind: 'sewage', point: academySites.treatment, name: '鏡池の浄化庭園' })
  }
  install(state, { kind: 'park', point: { x: 25, y: 32 }, name: '学園の中庭' })
  install(state, { kind: 'school', point: { x: 36, y: 32 }, name: '初等魔導学舎' })
  pipe(state, 34, 14, 52)
  if (scenario === 'waterworks') {
    pipe(state, 34, 14, 39, 'waterPipe')
    pipe(state, 34, 41, 52, 'waterPipe')
  } else pipe(state, 34, 14, 52, 'waterPipe')
  state.map.landmarks.push(...academyDistricts.map(({ label, center }) => ({ ...center, name: label, kind: 'land' as const })))
}

const initialMaterials: Quantities = { stone: 100, planks: 75, iron: 30, materials: 45 }
const resourcePlots = {
  timber: { x: 14, y: 84, width: 8, height: 4 },
  stone: { x: 26, y: 84, width: 6, height: 4 },
  ore: { x: 35, y: 85, width: 6, height: 4 },
  fireCrystal: { x: 16, y: 90, width: 6, height: 4 },
  waterCrystal: { x: 42, y: 90, width: 6, height: 3 },
  woodCrystal: { x: 58, y: 84, width: 6, height: 5 },
} as const

function industrialTraining(state: GameState, scenario: IndustryScenario) {
  const site = industrySites
  shape(state, { x: 9, y: 72, width: 59, height: 24 }, 'grass', 7)
  shape(state, resourcePlots.timber, 'forest', 12, .95)
  shape(state, resourcePlots.stone, 'grass', 22)
  shape(state, resourcePlots.ore, 'grass', 26)
  shape(state, resourcePlots.fireCrystal, 'grass', 27)
  shape(state, resourcePlots.woodCrystal, 'forest', 14, .95)
  shape(state, { x: 48, y: 90, width: 7, height: 5 }, 'water', -4)
  shape(state, { x: 55, y: 90, width: 7, height: 4 }, 'forest', 12, .95)
  shape(state, { x: 15, y: 73, width: 6, height: 4 }, 'grass', 23)
  lay(state, position(12, 62), position(12, 89), 'cobble')
  lay(state, position(12, 81), position(65, 81), 'cobble')
  lay(state, position(12, 89), position(65, 89), 'street')
  if (scenario === 'broken-chain') for (let y = 85; y <= 87; y++) removeRoad(state, position(12, y))
  for (const x of [17, 23, 29, 35, 41, 47]) install(state, { kind: 'residential', point: position(x, 47), density: 'medium', occupants: 20 })
  state.map.center = position(32, 81)
  setDepot(state, position(12, 81), initialMaterials)
  for (const [kind, area] of Object.entries(resourcePlots)) {
    for (const point of occupiedPoints(area)) setResourceSite(state, point, kind as NaturalResource, 100, 100)
  }
  for (const point of occupiedPoints({ x: 35, y: 90, width: 7, height: 4 })) setResourceSite(state, point, 'ore', 115)
  for (const point of occupiedPoints({ ...site.farm, width: 4, height: 4 })) setResourceSite(state, point, 'grain', 25)
  for (const point of occupiedPoints({ ...site.vegetables, width: 4, height: 4 })) setResourceSite(state, point, 'vegetables', 25)
  if (scenario === 'limited-reserves') {
    for (const point of occupiedPoints({ x: 32, y: 79, width: 10, height: 10 })) setResourceSite(state, point, 'ore', 0, 0, 0)
    setResourceSite(state, position(36, 85), 'ore', 45, 2)
    for (const point of occupiedPoints(resourcePlots.timber)) setResourceSite(state, point, 'timber', 100, 12)
  }

  const ready = (kind: BuildingKind, point: Point, recipe?: RecipeId) => install(state, { kind, point, recipe })
  if (['sawmilling', 'powered-sawmill', 'limited-reserves', 'full-storage', 'artifice', 'industrial-city'].includes(scenario)) ready('loggingCamp', site.timber)
  if (scenario === 'broken-chain') ready('loggingCamp', site.remoteTimber)
  if (scenario === 'powered-sawmill' || scenario === 'broken-chain' || scenario === 'artifice') ready('sawmill', site.saw)
  if (scenario === 'limited-reserves') ready('ironMine', site.iron)
  if (scenario === 'growth-fields') ready('farm', site.farm)
  if (scenario === 'artifice' || scenario === 'industrial-city') {
    ready('quarry', site.quarry)
    ready('ironMine', site.iron)
    ready('smelter', site.smelter)
    ready('crystalMine', site.crystalFire, 'fireCrystal')
    ready('crystalMine', site.crystalWater, 'waterCrystal')
    ready('crystalMine', site.crystalWood, 'woodCrystal')
    if (scenario === 'artifice') ready('partsWorks', site.parts)
  }

  const wire = (a: Point, b: Point) => {
    const out = editUtilityLine(state, a, b, 'powerLine', false, true)
    if (!out.ok) throw new Error(out.message)
  }
  if (scenario === 'powered-sawmill') {
    ready('manaFire', site.manaFire)
    ready('manaTower', site.towerWest)
    pipe(state, 81, 15, 18)
    pipe(state, 81, 21, 40)
  }
  if (scenario === 'growth-fields') {
    ready('manaTower', site.towerEast)
    ready('manaWater', site.manaWater)
    ready('manaWood', site.manaWood)
    pipe(state, 81, 42, 58)
    pipe(state, 89, 48, 52)
    pipe(state, 89, 55, 59)
    wire(position(48, 81), position(48, 83))
    wire(position(48, 86), position(48, 89))
    wire(position(57, 81), position(57, 83))
    wire(position(57, 86), position(57, 89))
  }
  if (scenario === 'artifice' || scenario === 'industrial-city') {
    ready('manaFire', site.manaFire)
    ready('manaWater', site.manaWater)
    ready('manaWood', site.manaWood)
    ready('manaTower', site.towerWest)
    ready('manaTower', site.towerEast)
    pipe(state, 81, 15, 63)
    pipe(state, 89, 16, 63)
    wire(position(62, 81), position(62, 89))
  }
  const stock: Quantities = scenario === 'powered-sawmill' ? { timber: 185 } : scenario === 'full-storage'
    ? { timber: DEPOT_CAPACITY } : scenario === 'artifice' || scenario === 'industrial-city' ? initialMaterials : {}
  setDepot(state, position(12, 81), stock)
  if (scenario === 'full-storage') {
    const logger = state.buildings.find(building => building.kind === 'loggingCamp')!
    ensureIndustry(state).stores['b' + logger.id] = { anchor: logger.entrance!, stock: { timber: WORKSHOP_BUFFER } }
  }
}

export function createAcademyCity(scenario: AcademyScenario): GameSystem {
  const { state } = new GameSystem(ACADEMY_SEED, 'diorama', 100)
  state.name = 'アルカナ学園都市'
  state.day = ACADEMY_DAY
  state.funds = 100_000
  state.map.center = { x: 33, y: 34 }
  campus(state, scenario)
  const industry = isIndustryScenario(scenario)
  if (industry) industrialTraining(state, scenario)
  const setup: Setup = industry ? {} : scenarios[scenario]
  for (const site of setup.buildings ?? []) install(state, site)
  if (setup.conduits === 'gap') {
    pipe(state, 62, 14, academySites.pipeStart.x)
    pipe(state, 62, academySites.pipeEnd.x, 65)
  } else if (setup.conduits === 'full') pipe(state, 62, 14, 65)
  if (scenario === 'reserve') editUtilityLine(state, { x: 43, y: 62 }, { x: 43, y: 62 }, 'powerLine', true, true)
  const magic = ensureMagic(state)
  magic.concentrations = createManaFields(state.map, state.seed)
  magic.lastDay = state.day
  for (const point of occupiedPoints({ x: 15, y: 65, width: 5, height: 4 })) magic.concentrations.FIRE[point.y * 100 + point.x] = 92
  if (scenario === 'finances') state.taxes = { residential: 0, commercial: 0, industrial: 0 }
  if (scenario === 'pollution') {
    tileAt(state.map, academySites.workshop)!.pollution = .39
    const fireStock = magic.deposits.FIRE ??= {}
    for (const { x, y } of occupiedPoints({ x: 15, y: 65, width: 5, height: 4 })) {
      const index = y * 100 + x
      fireStock[index] = { day: state.day, remaining: .35 * manaCapacity('FIRE', 92) }
    }
  }
  if (scenario === 'reserve') state.buildings.find(building => building.kind === 'manaStorage')!.manaStock = { FIRE: 12, WATER: 24 }
  state.funds = setup.funds ?? 40_000
  const game = academyGame(state)
  if (industry) game.advance(1)
  return game
}
