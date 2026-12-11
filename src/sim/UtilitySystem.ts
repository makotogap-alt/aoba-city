import { isReady } from './BuildingSystem'
import { FACILITIES, UTILITY_CONFIG, isFacilityKind, isZoneKind } from './config'
import { inBounds, tileAt, watersideTiles } from './MapSystem'
import { coveredFraction, servicesInOperation } from './PublicServiceSystem'
import type { Bounds, Building, CityMap, GameState, Point, UtilityKind } from './types'

export interface UtilitySupply {
  power: number
  water: number
  sewage: number
  garbage: number
  waterContamination: number
}

interface Component {
  supply: number
  demand: number
  treatment: number
  contaminated: number
}

interface Network {
  ids: Int32Array
  sites: Point[]
  components: Component[]
}

interface UtilityNetwork {
  at: (point: Point) => UtilitySupply
  lines: (kind: UtilityKind) => readonly Point[]
  activeLine: (kind: UtilityKind, point: Point) => boolean
  connected: (kind: UtilityKind, lot: Bounds) => boolean
}

const cached = new WeakMap<GameState, { day: number; revision: number; network: UtilityNetwork }>()
const topology = new WeakMap<CityMap, { revision: number; networks: Partial<Record<UtilityKind, Omit<Network, 'components'> & { count: number }>> }>()
const zero: UtilitySupply = { power: 0, water: 0, sewage: 0, garbage: 0, waterContamination: 0 }
const neighbors: readonly Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }]

export function intakeContamination(map: CityMap, lot: Bounds): number {
  const water = watersideTiles(map, lot)
  return water.reduce((sum, tile) => sum + (tile.pollution ?? 0), 0) / Math.max(1, water.length)
}

function networkFor({ map, revision }: GameState, kind: UtilityKind): Network {
  let entry = topology.get(map)
  if (entry?.revision !== revision) {
    entry = { revision, networks: {} }
    topology.set(map, entry)
  }
  const cachedTopology = entry.networks[kind]
  if (cachedTopology) {
    const { ids, sites, count } = cachedTopology
    return { ids, sites, components: Array.from({ length: count }, () => ({ supply: 0, demand: 0, treatment: 0, contaminated: 0 })) }
  }
  const ids = new Int32Array(map.tiles.length).fill(-1)
  const sites: Point[] = []
  const components: Component[] = []
  for (let index = 0; index < map.tiles.length; index++) {
    if (!map.tiles[index][kind]) continue
    sites.push({ x: index % map.width, y: Math.floor(index / map.width) })
    if (ids[index] >= 0) continue
    const id = components.length
    components.push({ supply: 0, demand: 0, treatment: 0, contaminated: 0 })
    const queue = [index]
    ids[index] = id
    for (let head = 0; head < queue.length; head++) {
      const cell = queue[head]
      const x = cell % map.width
      const y = Math.floor(cell / map.width)
      for (const offset of neighbors) {
        const next = { x: x + offset.x, y: y + offset.y }
        if (!inBounds(map, next)) continue
        const key = next.y * map.width + next.x
        if (ids[key] >= 0 || !map.tiles[key][kind]) continue
        ids[key] = id
        queue.push(key)
      }
    }
  }
  entry.networks[kind] = { ids, sites, count: components.length }
  return { ids, sites, components }
}

function componentsAt(map: CityMap, network: Network, lot: Bounds): Set<Component> {
  const result = new Set<Component>()
  for (let y = Math.max(0, lot.y - 1); y <= Math.min(map.height - 1, lot.y + lot.height); y++) {
    for (let x = Math.max(0, lot.x - 1); x <= Math.min(map.width - 1, lot.x + lot.width); x++) {
      const id = network.ids[y * map.width + x]
      if (id >= 0) result.add(network.components[id])
    }
  }
  return result
}

function preferred(networks: Set<Component>): Component | undefined {
  let best: Component | undefined
  for (const network of networks) {
    if (!best || network.supply > best.supply) best = network
  }
  return best
}

function fraction(component?: Component): number {
  return component ? Math.min(1, component.supply / Math.max(1, component.demand)) : 0
}

function splitSupply(components: Set<Component>, output: number, type: 'supply' | 'treatment', contamination = 0) {
  if (!components.size) return
  const share = output / components.size
  for (const component of components) {
    component[type] += share
    component.contaminated += share * contamination
  }
}

function active(building: Building, state: GameState): boolean {
  return !building.scenic && Boolean(building.entrance) && isReady(building, state.day)
}

function legacyUtilities(state: GameState): UtilityNetwork {
  const services = servicesInOperation(state)
  const { population, jobs } = state.metrics
  const demand = population + jobs * .48
  return {
    at: point => ({
      power: coveredFraction(services, 'power', point, demand),
      water: coveredFraction(services, 'water', point, demand),
      sewage: coveredFraction(services, 'sewage', point, demand),
      garbage: coveredFraction(services, 'waste', point, population),
      waterContamination: 0,
    }),
    lines: () => [],
    activeLine: () => false,
    connected: () => false,
  }
}

function calculateNetwork(state: GameState): UtilityNetwork {
  const { map } = state
  const electric = networkFor(state, 'powerLine')
  const pipes = networkFor(state, 'waterPipe')
  const networks = { powerLine: electric, waterPipe: pipes }
  const buildings = state.buildings.filter(building => active(building, state))
  const occupied = new Map(state.buildings.map(building => [building.id, building]))
  const powerByBuilding = new Map<number, Component | undefined>()
  const pipesByBuilding = new Map<number, Component | undefined>()

  for (const building of buildings) {
    if (building.kind !== 'power') continue
    splitSupply(componentsAt(map, electric, building), building.capacity * building.condition, 'supply')
  }
  for (const building of buildings) {
    const source = preferred(componentsAt(map, electric, building))
    powerByBuilding.set(building.id, source)
    if (!source) continue
    if (isZoneKind(building.kind)) source.demand += building.capacity * UTILITY_CONFIG.privatePowerDemand[building.kind]
    else if (isFacilityKind(building.kind)) source.demand += UTILITY_CONFIG.facilityPowerDemand[building.kind]
  }

  const waste: { building: Building; capacity: number }[] = []
  let wasteDemand = 0
  for (const building of buildings) {
    const load = fraction(powerByBuilding.get(building.id))
    const supply = building.capacity * building.condition * load
    if (building.kind === 'water' && watersideTiles(map, building).length) {
      splitSupply(componentsAt(map, pipes, building), supply, 'supply', intakeContamination(map, building) * .72)
    } else if (building.kind === 'sewage') {
      splitSupply(componentsAt(map, pipes, building), supply, 'treatment')
    } else if (building.kind === 'waste') {
      // A road-served landfill still accepts some waste during a power cut.
      waste.push({ building, capacity: building.capacity * building.condition * (.35 + .65 * load) })
    }
  }
  for (const building of buildings) {
    const source = preferred(componentsAt(map, pipes, building))
    pipesByBuilding.set(building.id, source)
    if (isZoneKind(building.kind)) {
      wasteDemand += building.capacity * (building.kind === 'industrial' ? .73 : .52)
      if (source) source.demand += building.capacity * UTILITY_CONFIG.privateWaterDemand[building.kind]
    } else if (source && isFacilityKind(building.kind)) {
      source.demand += UTILITY_CONFIG.facilityWaterDemand[building.kind]
    }
  }

  const garbageAt = (point: Point) => {
    let capacity = 0
    const rangeSquared = FACILITIES.waste.range ** 2
    for (const facility of waste) {
      const site = facility.building
      const distance = (point.x - site.x - (site.width - 1) / 2) ** 2 + (point.y - site.y - (site.height - 1) / 2) ** 2
      if (distance <= rangeSquared) capacity += facility.capacity * (1 - .22 * distance / rangeSquared)
    }
    return Math.min(1, capacity / Math.max(wasteDemand, 1))
  }

  return {
    at: point => {
      const tile = tileAt(map, point)
      if (!tile) return zero
      const building = tile.building === undefined ? undefined : occupied.get(tile.building)
      const lot = building ?? { ...point, width: 1, height: 1 }
      const power = building && powerByBuilding.has(building.id) ? powerByBuilding.get(building.id)
        : preferred(componentsAt(map, electric, lot))
      const water = building && pipesByBuilding.has(building.id) ? pipesByBuilding.get(building.id)
        : preferred(componentsAt(map, pipes, lot))
      const supplied = fraction(water)
      return {
        power: fraction(power),
        water: supplied,
        sewage: water ? Math.min(supplied, water.treatment / Math.max(1, water.demand)) : 0,
        garbage: garbageAt(point),
        waterContamination: water?.supply ? water.contaminated / water.supply : 0,
      }
    },
    lines: kind => networks[kind].sites,
    activeLine: (kind, point) => {
      const network = networks[kind]
      return Boolean(network.components[network.ids[point.y * map.width + point.x]]?.supply)
    },
    connected: (kind, lot) => componentsAt(map, networks[kind], lot).size > 0,
  }
}

export function utilityNetwork(state: GameState): UtilityNetwork {
  const previous = cached.get(state)
  if (previous?.day === state.day && previous.revision === state.revision) return previous.network
  const network = state.map.layout === 'diorama' ? calculateNetwork(state) : legacyUtilities(state)
  cached.set(state, { day: state.day, revision: state.revision, network })
  return network
}
