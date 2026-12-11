import { findEntrance, isReady, planBuilding } from '../sim/BuildingSystem'
import { FACILITIES } from '../sim/config'
import { incidentTravelReader } from '../sim/IncidentRouting'
import { inPlayable, tileAt, watersideTiles } from '../sim/MapSystem'
import { isSurfaceRoad, previewRoad, roadNeighbors } from '../sim/RoadSystem'
import { editUtilityLine } from '../sim/UtilityLineSystem'
import { utilityNetwork } from '../sim/UtilitySystem'
import type { Bounds, Building, FacilityKind, GameState, IncidentFacilityKind, Point, Tile, TutorialHint, UtilityKind, ZoneKind } from '../sim/types'

export const tutorialStages = [
  'road', 'zone', 'jobs', 'branch', 'police', 'hospital', 'utilitySites', 'open', 'utilities', 'services', 'inspect', 'finance', 'save',
] as const
export type TutorialStage = typeof tutorialStages[number] | 'done'
export type TutorialObservation = 'power' | 'water' | 'civic' | 'traffic' | 'inspection' | 'finance'
const directions: readonly Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }, { x: -1, y: 0 }]

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const location = (index: number, width: number): Point => ({ x: index % width, y: Math.floor(index / width) })

function surfaceRoad(tile?: Tile) {
  return isSurfaceRoad(tile?.road?.kind)
}

function emptyLand(tile?: Tile) {
  return Boolean(tile && tile.terrain !== 'water' && !tile.road && !tile.zone && tile.building === undefined)
}

/** Keep the ends of both streets available for later extensions. */
function streetPlan(entry?: Point) {
  if (!entry) return undefined
  const at = (x: number, y: number) => ({ x: entry.x + x, y: entry.y + y })
  return {
    main: [entry, at(8, 0)] as const,
    branch: [at(4, 0), at(4, 4)] as const,
    residential: { ...at(1, -1), width: 3, height: 1 },
    commercial: { ...at(5, -1), width: 2, height: 1 },
    police: at(3, 2),
    hospital: at(5, 3),
    power: at(6, 1),
  }
}

function firstBuilding(state: GameState, kind: Building['kind'], access?: Point): Building | undefined {
  const civic = kind === 'police' || kind === 'hospital'
  let earliest: Building | undefined
  for (const building of state.buildings) {
    if (building.kind !== kind || !building.entrance || building.scenic) continue
    if (earliest && earliest.readyAt <= building.readyAt) continue
    if (kind === 'water' && state.map.layout === 'diorama' && !watersideTiles(state.map, building).length) continue
    if (civic && access && incidentTravelReader(state, kind, building.entrance)(access) === undefined) continue
    earliest = building
  }
  return earliest
}

function zonedAccess(state: GameState, kind: ZoneKind): Point | undefined {
  const { map } = state
  for (const [index, tile] of map.tiles.entries()) {
    if (tile.zone !== kind || tile.building !== undefined) continue
    const { building } = planBuilding(state, location(index, map.width), kind, tile.density ?? 'auto', true)
    if (building?.entrance) return building.entrance
  }
}

export function tutorialNeighborhood(state: GameState) {
  const home = firstBuilding(state, 'residential')
  const shop = firstBuilding(state, 'commercial')
  const homeAccess = home?.entrance ?? zonedAccess(state, 'residential')
  const shopAccess = shop?.entrance ?? zonedAccess(state, 'commercial')
  const access = homeAccess ?? shopAccess
  return {
    home, homeAccess, shop, shopAccess, access,
    police: firstBuilding(state, 'police', access),
    hospital: firstBuilding(state, 'hospital', access),
    power: firstBuilding(state, 'power'),
    water: firstBuilding(state, 'water'),
  }
}

type Neighborhood = ReturnType<typeof tutorialNeighborhood>

type Connection = { kind: UtilityKind; from: Building; to: Building }

export function neededConnection(state: GameState, { home, shop, hospital, power, water }: Neighborhood): Connection | undefined {
  if (state.map.layout !== 'diorama' || !power || !water || !isReady(power, state.day) || !isReady(water, state.day)) return
  const district = streetPlan(state.map.startingConnection)
  const street = district && state.buildings.filter(building => {
    if ((building.kind !== 'residential' && building.kind !== 'commercial') || !building.entrance) return false
    const lot = district[building.kind]
    return building.y === lot.y && building.x >= lot.x && building.x < lot.x + lot.width
  })
  const customers = [home, shop, ...(street ?? []), hospital]
  const { at } = utilityNetwork(state)
  const needsPower = [water, ...customers].find(building => building && !at(building).power)
  if (needsPower) return { kind: 'powerLine', from: power, to: needsPower }
  const needsWater = customers.find(building => building && !at(building).water)
  if (needsWater) return { kind: 'waterPipe', from: water, to: needsWater }
}

function hasLocalBranch(state: GameState, access?: Point): boolean {
  const { map } = state
  const origin = access ?? map.startingConnection
  const canReach = origin ? incidentTravelReader(state, 'hospital', origin) : undefined
  return map.tiles.some((tile, index) => {
    if (!surfaceRoad(tile) || !tile.road?.links) return false
    const point = location(index, map.width)
    const neighbors = roadNeighbors(map, point)
    return neighbors.length >= 3 && (!canReach || canReach(point) !== undefined) &&
      neighbors.some(neighbor => (tileAt(map, neighbor)?.road?.builtAt ?? -1) >= 0)
  })
}

export function tutorialStage(
  state: GameState, neighborhood: Neighborhood, observed: ReadonlySet<TutorialObservation>, firstStep: number, saved: boolean,
): TutorialStage {
  const { homeAccess, shop, shopAccess, access, police, hospital, power, water } = neighborhood
  const complete: Record<typeof tutorialStages[number], () => boolean> = {
    road: () => Boolean(access) || state.map.tiles.some(tile => surfaceRoad(tile) && Boolean(tile.road?.links) && (tile.road?.builtAt ?? -1) >= 0),
    zone: () => Boolean(homeAccess) || state.metrics.population > 0,
    jobs: () => Boolean(shopAccess),
    branch: () => Boolean(police && hospital) || hasLocalBranch(state, access),
    police: () => Boolean(police),
    hospital: () => Boolean(hospital),
    utilitySites: () => Boolean(power && water),
    open: () => (!homeAccess || state.metrics.population > 0) && (!shopAccess || Boolean(shop)) &&
      [shop, police, hospital, power, water].every(building => !building || isReady(building, state.day)),
    utilities: () => !power || !water || (isReady(power, state.day) && isReady(water, state.day) &&
      !neededConnection(state, neighborhood) && observed.has('power') && observed.has('water')),
    services: () => observed.has('civic'),
    inspect: () => observed.has('inspection') && observed.has('traffic'),
    finance: () => observed.has('finance'),
    save: () => saved,
  }
  return tutorialStages.find((stage, index) => index >= firstStep && !complete[stage]()) ?? 'done'
}

function routeHint(state: GameState, start: Point, end: Point): TutorialHint | undefined {
  const plan = previewRoad(state, start, end, { kind: 'street' })
  const { map } = state
  if (!plan.valid || !plan.points.slice(1).some(point => emptyLand(tileAt(map, point)))) return
  if (!plan.points.every(point => {
    const tile = tileAt(map, point)
    return emptyLand(tile) || surfaceRoad(tile)
  })) return
  return { kind: 'line', tool: 'road', points: plan.points }
}

function zoneHint(state: GameState, area: Bounds, kind: ZoneKind): TutorialHint | undefined {
  const { map } = state
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const point = { x, y }
      if (!emptyLand(tileAt(map, point)) || !planBuilding(state, point, kind, 'low').ok) return
    }
  }
  return { kind: 'zone', point: { x: area.x, y: area.y }, width: area.width, height: area.height, zone: kind }
}

function lineHint(state: GameState, connection: Connection): TutorialHint | undefined {
  const { kind, from, to } = connection
  const network = utilityNetwork(state)
  const destination = to.entrance ?? to
  const nearby = network.lines(kind).filter(point => network.activeLine(kind, point))
    .sort((a, b) => distance(a, destination) - distance(b, destination)).slice(0, 5)
  for (const origin of [...nearby, from.entrance ?? from, from]) {
    for (const end of [destination, to]) {
      const plan = editUtilityLine(state, origin, end, kind, false, false)
      if (plan.ok && plan.cost > 0 && plan.points.length > 1) return { kind: 'line', tool: kind, points: plan.points }
    }
  }
}

export function tutorialTarget(
  state: GameState, neighborhood: Neighborhood, stage: TutorialStage, facility?: FacilityKind, connection?: Connection,
): TutorialHint | undefined {
  const { map } = state
  const { access, home } = neighborhood
  const district = streetPlan(map.startingConnection)
  const center = access ?? map.center
  const nearCenter = (a: Point, b: Point) => distance(a, center) - distance(b, center)
  const lots = () => map.tiles.flatMap((tile, index) => {
    if (!emptyLand(tile)) return []
    const point = location(index, map.width)
    return inPlayable(map, point) ? [point] : []
  })
  const streets = () => map.tiles.flatMap((tile, index) => {
    if (!surfaceRoad(tile)) return []
    const point = location(index, map.width)
    return inPlayable(map, point) ? [point] : []
  })
  const frontages = (width: number, height: number) => {
    const candidates = new Map<number, Point>()
    for (const street of streets()) {
      for (let y = street.y - height; y <= street.y + 1; y++) {
        for (let x = street.x - width; x <= street.x + 1; x++) {
          const point = { x, y }
          if (emptyLand(tileAt(map, point)) && inPlayable(map, point)) candidates.set(y * map.width + x, point)
        }
      }
    }
    return [...candidates.values()]
  }

  if (stage === 'road' || stage === 'branch') {
    const branch = stage === 'branch'
    const planned = branch ? district?.branch : district?.main
    const canReach = branch && access ? incidentTravelReader(state, 'hospital', access) : undefined
    const reachable = (point: Point) => !canReach || canReach(point) !== undefined
    if (planned && surfaceRoad(tileAt(map, planned[0])) && reachable(planned[0])) {
      const hint = routeHint(state, ...planned)
      if (hint) return hint
    }
    const roads = streets().sort(nearCenter)
    const starts = branch ? roads.filter(point => reachable(point) && roadNeighbors(map, point).length >= 2)
      : roads.length ? roads : lots().sort(nearCenter)
    for (const start of starts) {
      for (const length of branch ? [4, 2] : [8, 5, 3]) {
        for (const step of directions) {
          const end = { x: start.x + step.x * length, y: start.y + step.y * length }
          const hint = routeHint(state, start, end)
          if (hint) return hint
        }
      }
    }
  }

  if (stage === 'zone' || stage === 'jobs') {
    const kind = stage === 'zone' ? 'residential' : 'commercial'
    if (district) {
      const hint = zoneHint(state, district[kind], kind)
      if (hint) return hint
    }
    const score = (point: Point, entrance: Point) => distance(point, center) + ((tileAt(map, entrance)?.road?.builtAt ?? -1) >= 0 ? 0 : 7)
    const options = frontages(1, 1).flatMap(point => {
      const entrance = findEntrance(map, { ...point, width: 1, height: 1 })
      return entrance ? [{ point, score: score(point, entrance) }] : []
    }).sort((a, b) => a.score - b.score)
    if (options[0]) return zoneHint(state, { ...options[0].point, width: 1, height: 1 }, kind)
  }

  if (facility && state.funds >= FACILITIES[facility].cost) {
    const plot = (point: Point): TutorialHint | undefined => {
      const plan = planBuilding(state, point, facility, 'auto')
      if (!plan.building?.entrance || !plan.points?.every(item => emptyLand(tileAt(map, item)))) return
      if ((facility === 'police' || facility === 'hospital') && access &&
        incidentTravelReader(state, facility, plan.building.entrance)(access) === undefined) return
      const { width, height } = FACILITIES[facility]
      return { kind: 'plot', point, width, height, tone: facility }
    }
    const reserved = facility === 'police' || facility === 'hospital' || facility === 'power' ? district?.[facility] : undefined
    if (reserved) {
      const hint = plot(reserved)
      if (hint) return hint
    }
    const { width, height } = FACILITIES[facility]
    for (const point of frontages(width, height).sort(nearCenter)) {
      const hint = plot(point)
      if (hint) return hint
    }
  }

  if (connection) return lineHint(state, connection)

  if (stage === 'inspect') {
    if (home) return { kind: 'plot', point: { x: home.x, y: home.y }, width: home.width, height: home.height, tone: 'inspect' }
    const road = streets().sort(nearCenter)[0]
    if (road) return { kind: 'plot', point: road, width: 1, height: 1, tone: 'inspect' }
  }
}
