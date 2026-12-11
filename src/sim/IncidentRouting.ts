import { findEntrance, isReady, planBuilding } from './BuildingSystem'
import { FACILITIES, INCIDENT_CONFIG } from './config'
import { inBounds, tileAt } from './MapSystem'
import { allowsRoadDirection, ROAD_DIRECTIONS, roadNeighbors } from './RoadSystem'
import { utilityNetwork } from './UtilitySystem'
import type { Building, CityMap, GameState, IncidentFacilityKind, IncidentKind, Point } from './types'

interface Network {
  revision: number
  outgoing: (number[] | undefined)[]
  incoming: (number[] | undefined)[]
  gateways: number[]
  searches: Map<string, Map<number, number>>
}

const networks = new WeakMap<CityMap, Network>()
const MAX_CACHED_SEARCHES = 128
const facilityKinds: Record<IncidentKind, IncidentFacilityKind> = { medical: 'hospital', crime: 'police' }

export function incidentFacility(kind: IncidentKind): IncidentFacilityKind {
  return facilityKinds[kind]
}

export function incidentFacilityCapacity(state: GameState, building: Building): number {
  if (building.kind !== 'hospital' && building.kind !== 'police') return 0
  if (!isReady(building, state.day) || !building.entrance || !tileAt(state.map, building.entrance)?.road) return 0
  const utilities = building.kind === 'hospital' && state.map.layout === 'diorama' ? utilityNetwork(state).at(building) : undefined
  const operation = utilities ? .40 + .60 * Math.min(utilities.power, utilities.water) : 1
  return Math.round(INCIDENT_CONFIG.local[building.kind].capacity * building.condition * operation)
}

function cell(map: CityMap, point: Point): number {
  return point.y * map.width + point.x
}

function networkFor(state: GameState): Network {
  const { map, roadRevision } = state
  const previous = networks.get(map)
  if (previous?.revision === roadRevision) return previous
  const outgoing = new Array<number[] | undefined>(map.tiles.length)
  const incoming = new Array<number[] | undefined>(map.tiles.length)
  const gateways: number[] = []
  for (let index = 0; index < map.tiles.length; index++) {
    const road = map.tiles[index].road
    if (!road) continue
    const x = index % map.width
    const y = Math.floor(index / map.width)
    if (road.links && (x === 0 || x === map.width - 1 || y === 0 || y === map.height - 1)) gateways.push(index)
    for (const next of roadNeighbors(map, { x, y })) {
      const destination = cell(map, next)
      const direction = ROAD_DIRECTIONS.findIndex(delta => delta.x === next.x - x && delta.y === next.y - y)
      const neighbor = map.tiles[destination].road!
      if (!allowsRoadDirection(road, direction) || !allowsRoadDirection(neighbor, direction)) continue
      const exits = outgoing[index] ??= []
      const entries = incoming[destination] ??= []
      exits.push(destination)
      entries.push(index)
    }
  }
  const network = { revision: roadRevision, outgoing, incoming, gateways, searches: new Map<string, Map<number, number>>() }
  networks.set(map, network)
  return network
}

function search(network: Network, starts: readonly number[], range: number, reverse: boolean, key: string): Map<number, number> {
  const cached = network.searches.get(key)
  if (cached) return cached
  const links = reverse ? network.incoming : network.outgoing
  const steps = new Map<number, number>()
  const queue = starts.slice()
  for (const start of starts) steps.set(start, 0)
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]
    const distance = steps.get(current)!
    if (distance >= range) continue
    for (const next of links[current] ?? []) {
      if (steps.has(next)) continue
      steps.set(next, distance + 1)
      queue.push(next)
    }
  }
  if (network.searches.size >= MAX_CACHED_SEARCHES) {
    const oldest = network.searches.keys().next().value
    if (oldest !== undefined) network.searches.delete(oldest)
  }
  network.searches.set(key, steps)
  return steps
}

export function incidentTravelReader(
  state: GameState, kind: IncidentFacilityKind, start: Point,
): (entrance: Point | undefined) => number | undefined {
  const { map } = state
  const distance = FACILITIES[kind].range
  const source = cell(map, start)
  const network = networkFor(state)
  const outbound = search(network, [source], distance, false, `out:${source}:${distance}`)
  const returning = kind === 'hospital' ? search(network, [source], distance, true, `in:${source}:${distance}`) : undefined
  return entrance => {
    if (!entrance || !inBounds(map, entrance)) return undefined
    const index = cell(map, entrance)
    const outwardSteps = outbound.get(index)
    const returnSteps = returning ? returning.get(index) : outwardSteps
    return outwardSteps === undefined || returnSteps === undefined ? undefined : Math.max(outwardSteps, returnSteps)
  }
}

export function regionalIncidentTravelReader(state: GameState, kind: IncidentKind): (point?: Point) => number | undefined {
  const network = networkFor(state)
  const outbound = search(network, network.gateways, Infinity, false, 'regional-out')
  const returning = kind === 'medical' ? search(network, network.gateways, Infinity, true, 'regional-in') : undefined
  return entrance => {
    if (!entrance || !inBounds(state.map, entrance)) return undefined
    const index = cell(state.map, entrance)
    const outwardSteps = outbound.get(index)
    const returnSteps = returning ? returning.get(index) : outwardSteps
    return outwardSteps === undefined || returnSteps === undefined ? undefined : Math.max(outwardSteps, returnSteps)
  }
}

export function createIncidentCoverageReader(state: GameState, kind: IncidentFacilityKind, candidate?: Point): (point: Point) => number {
  const { map } = state
  const spec = FACILITIES[kind]
  const building = candidate ? planBuilding(state, candidate, kind, 'auto').building : undefined
  if (candidate && !building?.entrance) return () => 0
  const facilities = building ? [building] : state.buildings.filter(item => item.kind === kind && incidentFacilityCapacity(state, item) > 0)
  const readers = facilities.flatMap(facility => facility.entrance ? [incidentTravelReader(state, kind, facility.entrance)] : [])
  if (!readers.length) return () => 0
  const byId = new Map(state.buildings.map(item => [item.id, item]))
  return point => {
    const tile = tileAt(map, point)
    if (!tile) return 0
    const isCandidateTile = building && point.x >= building.x && point.y >= building.y &&
      point.x < building.x + spec.width && point.y < building.y + spec.height
    const entrance = isCandidateTile ? building?.entrance
      : tile.building !== undefined ? byId.get(tile.building)?.entrance
        : tile.road ? point : tile.terrain !== 'water' ? findEntrance(map, { ...point, width: 1, height: 1 }) : undefined
    if (!entrance) return 0
    let nearest = Infinity
    for (const read of readers) nearest = Math.min(nearest, read(entrance) ?? Infinity)
    return Number.isFinite(nearest) ? 1 - (nearest / Math.max(1, spec.range)) * .55 : 0
  }
}
