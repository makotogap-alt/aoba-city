import { commitBuilding, findEntrance, occupiedPoints, planBuilding } from '../sim/BuildingSystem'
import { GameSystem } from '../sim/GameSystem'
import { tileAt } from '../sim/MapSystem'
import { createManaFields, ensureMagic, manaCapacity } from '../sim/ManaResources'
import { buildRoad, removeRoad } from '../sim/RoadSystem'
import { editUtilityLine } from '../sim/UtilityLineSystem'
import type { Bounds, Building, BuildingKind, Density, GameState, Point, RoadKind, Terrain } from '../sim/types'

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
  { label: '研究地区予定地', center: { x: 60, y: 39 } },
  { label: '交易・物流地区予定地', center: { x: 64, y: 53 } },
] as const

type Starter = { kind: BuildingKind; point: Point; name?: string; density?: Density; occupants?: number; variant?: number; condition?: number }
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
export type AcademyScenario = keyof typeof scenarios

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
    variant: site.variant ?? plan.building.variant, condition: site.condition ?? 1 })
  commitBuilding(state, plan)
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

export function createAcademyCity(scenario: AcademyScenario): GameSystem {
  const { state } = new GameSystem(ACADEMY_SEED, 'diorama', 100)
  state.name = 'アルカナ学園都市'
  state.day = ACADEMY_DAY
  state.funds = 100_000
  state.map.center = { x: 33, y: 34 }
  campus(state, scenario)
  const setup: Setup = scenarios[scenario]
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
  return academyGame(state)
}
