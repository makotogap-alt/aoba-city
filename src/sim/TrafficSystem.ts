import { allowsRoadDirection, ROAD_DIRECTIONS } from './RoadSystem'
import { TRAFFIC_CONFIG as config } from './TrafficConfig'
import { ROADS } from './config'
import type { Building, CityMap, GameState, Road, Speed, Vehicle } from './types'

interface RoadNode {
  key: number
  x: number
  y: number
  degree: number
  signal: boolean
  capacity: number
  road: Road
  exits: RoadEdge[]
}

interface RoadEdge {
  key: number
  from: RoadNode
  to: RoadNode
  span: number
  limit: number
  direction: number
}

interface Driver {
  edges: RoadEdge[]
  segment: number
  progress: number
  delayed: boolean
  pose: Vehicle
}

interface TripStops {
  homes: RoadNode[]
  work: RoadNode[]
  shops: RoadNode[]
  schools: RoadNode[]
  freight: RoadNode[]
  scenic: RoadNode[]
}

interface SearchEntry {
  node: RoadNode
  cost: number
  priority: number
}

/** Live traffic represents city trips, with a small amount of outside traffic on the starter roads. */
export class TrafficSystem {
  cars: Vehicle[] = []
  readonly congestion = new Map<number, number>()
  averageCongestion = 0

  private map?: CityMap
  private roadRevision = -1
  private cityRevision = -1
  private cityDay = -1
  private graph = new Map<number, RoadNode>()
  private centers: RoadNode[] = []
  private gateways: RoadNode[] = []
  private trips: TripStops = emptyStops()
  private drivers: Driver[] = []
  private clock = 0
  private spawnTimer = 0
  private congestionTimer = 0
  private randomState = 1
  private maximumSpeed = 1

  reset() {
    this.map = undefined
    this.roadRevision = -1
    this.cityRevision = -1
    this.cityDay = -1
    this.graph.clear()
    this.centers = []
    this.gateways = []
    this.trips = emptyStops()
    this.drivers = []
    this.cars = []
    this.clock = 0
    this.spawnTimer = 0
    this.congestionTimer = 0
    this.averageCongestion = 0
    this.congestion.clear()
  }

  advance(state: GameState, elapsedSeconds: number, speedMultiplier: Speed) {
    const newMap = this.map !== state.map
    if (newMap) {
      this.reset()
      this.map = state.map
      this.randomState = (state.seed | 0) || 1
    }
    const newRoads = this.roadRevision !== state.roadRevision
    if (newRoads) {
      this.roadRevision = state.roadRevision
      this.rebuildGraph(state.map)
    }
    if (newRoads || this.cityRevision !== state.revision || this.cityDay !== state.day) {
      this.cityRevision = state.revision
      this.cityDay = state.day
      this.indexTripStops(state)
    }

    const startingTraffic = Math.min(config.starterVehicles, Math.floor(this.graph.size / 3))
    const trafficTarget = Math.min(config.maxVehicles, startingTraffic + Math.ceil(state.metrics.population / 20) + Math.ceil(state.metrics.jobs / 45))
    if ((newMap || newRoads) && this.drivers.length === 0) {
      for (let index = 0; index < startingTraffic; index++) this.spawn(true)
      this.updateCongestion()
    }

    const elapsed = Math.min(0.075, Math.max(0, elapsedSeconds)) * config.travelScale[speedMultiplier]
    if (elapsed > 0) {
      this.clock += elapsed
      this.spawnTimer += elapsed
      if (this.drivers.length < trafficTarget && this.spawnTimer >= config.spawnInterval) {
        this.spawnTimer = 0
        this.spawn(false)
      }
      this.moveVehicles(elapsed)
      this.congestionTimer += elapsed
      if (this.congestionTimer >= config.congestionInterval) {
        this.congestionTimer = 0
        this.updateCongestion()
      }
    }
    this.cars.length = 0
    for (const driver of this.drivers) {
      const edge = driver.edges[driver.segment]
      if ((driver.progress < 0.5 ? edge.from : edge.to).road.kind === 'tunnel') continue
      updatePose(driver)
      this.cars.push(driver.pose)
    }
  }

  private random() {
    let next = this.randomState
    next ^= next << 13
    next ^= next >>> 17
    next ^= next << 5
    this.randomState = next
    return (next >>> 0) / 4294967296
  }

  private choose<T>(items: readonly T[]): T | undefined {
    return items[Math.floor(this.random() * items.length)]
  }

  private rebuildGraph(map: CityMap) {
    const graph = new Map<number, RoadNode>()
    this.maximumSpeed = 1
    for (let key = 0; key < map.tiles.length; key++) {
      const road = map.tiles[key].road
      if (!road) continue
      const degree = ROAD_DIRECTIONS.reduce((count, _, index) => count + ((road.links >> index) & 1), 0)
      graph.set(key, {
        key,
        x: key % map.width + 0.5,
        y: Math.floor(key / map.width) + 0.5,
        road,
        degree,
        signal: road.signal === 'on' || (road.signal === 'auto' && degree >= 3),
        capacity: ROADS[road.kind].capacity * config.capacityScale,
        exits: [],
      })
      this.maximumSpeed = Math.max(this.maximumSpeed, road.speed)
    }

    for (const node of graph.values()) {
      const x = Math.floor(node.x)
      const y = Math.floor(node.y)
      for (let index = 0; index < ROAD_DIRECTIONS.length; index++) {
        if (!(node.road.links & (1 << index))) continue
        const direction = ROAD_DIRECTIONS[index]
        const nx = x + direction.x
        const ny = y + direction.y
        if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) continue
        const neighbor = graph.get(ny * map.width + nx)
        if (!neighbor || !(neighbor.road.links & (1 << ((index + 4) % 8)))) continue
        if (!allowsRoadDirection(node.road, index) || !allowsRoadDirection(neighbor.road, index)) continue
        node.exits.push({
          key: node.key * 8 + index,
          from: node,
          to: neighbor,
          span: Math.hypot(direction.x, direction.y),
          limit: Math.max(1, Math.min(node.road.speed, neighbor.road.speed)),
          direction: index,
        })
      }
    }

    this.graph = graph
    this.centers = [...graph.values()].filter(node => node.road.kind !== 'tunnel' && node.degree > 0)
    const endpoints = this.centers.filter(node => node.degree === 1)
    const mapEdges = map.startingConnection ? endpoints.filter(node =>
      node.x < 1 || node.x > map.width - 1 || node.y < 1 || node.y > map.height - 1,
    ) : []
    this.gateways = mapEdges.length ? mapEdges : endpoints
    for (const key of this.congestion.keys()) if (!graph.has(key)) this.congestion.delete(key)
    this.drivers = this.drivers.filter(driver => {
      const updated = driver.edges.map(edge => graph.get(edge.from.key)?.exits.find(candidate => candidate.to.key === edge.to.key))
      if (!updated.every(edge => edge !== undefined)) return false
      driver.edges = updated
      return true
    })
  }

  private indexTripStops(state: GameState) {
    this.trips = emptyStops()
    for (const building of state.buildings) {
      if (building.readyAt > state.day) continue
      const node = this.roadAccess(state.map, building)
      if (!node) continue
      switch (building.kind) {
        case 'residential':
          if (building.occupants > 0) this.trips.homes.push(node)
          break
        case 'commercial':
          this.trips.shops.push(node)
          this.trips.work.push(node)
          break
        case 'industrial':
          this.trips.work.push(node)
          this.trips.freight.push(node)
          break
        case 'school':
          this.trips.schools.push(node)
          break
        case 'harbor':
          this.trips.freight.push(node)
          this.trips.scenic.push(node)
          break
        default:
          if (building.scenic || building.kind === 'park') this.trips.scenic.push(node)
      }
    }
  }

  private roadAccess(map: CityMap, building: Building) {
    if (building.entrance) {
      const entrance = this.graph.get(building.entrance.y * map.width + building.entrance.x)
      if (entrance && entrance.degree > 0) return entrance
    }
    // Existing landmarks can draw visitors before private lots have developed.
    if (!building.scenic) return undefined
    let closest: RoadNode | undefined
    let distance = 5
    const x = building.x + building.width / 2
    const y = building.y + building.height / 2
    for (const node of this.centers) {
      const difference = Math.hypot(node.x - x, node.y - y)
      if (difference >= distance) continue
      closest = node
      distance = difference
    }
    return closest
  }

  private spawn(scatter: boolean) {
    const throughOnly = this.map?.startingConnection && this.gateways.length >= 2 &&
      Object.values(this.trips).every(stops => stops.length === 0)
    for (let attempt = 0; attempt < 5; attempt++) {
      const choice = this.random()
      const home = this.choose(this.trips.homes)
      let from: RoadNode | undefined
      let to: RoadNode | undefined
      let truck = false
      if (throughOnly) {
        from = this.choose(this.gateways)
        to = this.choose(this.gateways.filter(node => node !== from))
      } else if (home && choice < 0.72 && attempt < 2) {
        from = home
        to = this.choose(choice < 0.4 ? this.trips.work : choice < 0.62 ? this.trips.shops : this.trips.schools)
      } else if (choice < 0.2 && this.trips.freight.length) {
        truck = true
        from = this.choose(this.trips.freight)
        to = this.choose(this.gateways.length ? this.gateways : this.centers)
      } else {
        from = this.choose(choice < 0.6 && this.gateways.length ? this.gateways : this.centers)
        to = this.choose(choice < 0.68 && this.trips.scenic.length ? this.trips.scenic : this.centers)
      }
      if (!from || !to || Math.hypot(from.x - to.x, from.y - to.y) < 3.1) continue
      if (this.random() < 0.5) [from, to] = [to, from]
      const path = this.findRoute(from, to)
      if (!path.length) continue
      const segment = scatter ? Math.floor(this.random() * path.length) : 0
      const progress = scatter ? this.random() : 0
      const edge = path[segment]
      const spacing = followingDistance(edge)
      if (this.drivers.some(driver => driver.edges[driver.segment].key === edge.key && Math.abs(driver.progress - progress) * edge.span < spacing)) continue
      const color = this.choose(truck ? config.truckColors : config.colors) ?? '#f8dd98'
      this.drivers.push({ edges: path, segment, progress, delayed: false, pose: { x: 0, y: 0, angle: 0, color, kind: truck ? 'truck' : 'car' } })
      return
    }
  }

  private findRoute(start: RoadNode, end: RoadNode) {
    const visited = new Map<number, number>([[start.key, 0]])
    const cameFrom = new Map<number, RoadEdge>()
    const queue: SearchEntry[] = []
    const estimate = (node: RoadNode) => Math.hypot(node.x - end.x, node.y - end.y) / this.maximumSpeed
    pushQueue(queue, { node: start, cost: 0, priority: estimate(start) })

    while (queue.length) {
      const current = shiftQueue(queue)
      if (current.cost !== visited.get(current.node.key)) continue
      if (current.node === end) {
        const reversed: RoadEdge[] = []
        let node = end
        while (node !== start) {
          const edge = cameFrom.get(node.key)
          if (!edge) return []
          reversed.push(edge)
          node = edge.from
        }
        return reversed.reverse()
      }

      for (const edge of current.node.exits) {
        const congestion = this.congestion.get(edge.to.key) ?? 0
        const cost = current.cost + edge.span / edge.limit * (1 + 1.7 * congestion + (edge.to.signal ? 0.14 : 0))
        if (cost >= (visited.get(edge.to.key) ?? Infinity)) continue
        visited.set(edge.to.key, cost)
        cameFrom.set(edge.to.key, edge)
        pushQueue(queue, { node: edge.to, cost, priority: cost + estimate(edge.to) })
      }
    }
    return []
  }

  private moveVehicles(elapsed: number) {
    const lanes = new Map<number, Driver[]>()
    for (const driver of this.drivers) {
      const key = driver.edges[driver.segment].key
      const lane = lanes.get(key)
      if (lane) lane.push(driver)
      else lanes.set(key, [driver])
    }

    const arrived = new Set<Driver>()
    const entering = new Set<number>()
    for (const lane of lanes.values()) {
      lane.sort((a, b) => b.progress - a.progress)
      let ahead = Infinity
      for (const driver of lane) {
        const edge = driver.edges[driver.segment]
        const next = driver.edges[driver.segment + 1]
        const pace = edge.limit * config.cellsPerSecondPerKph * (driver.pose.kind === 'truck' ? 0.79 : 1)
        const step = pace * elapsed / edge.span
        const spacing = followingDistance(edge) / edge.span
        const nextLane = next && lanes.get(next.key)
        const waiting = nextLane?.some(candidate => candidate.edges[candidate.segment].key === next.key && candidate.progress * next.span < followingDistance(next))
        const signal = this.clock + (edge.to.key % 13) * 0.33
        const vertical = edge.direction === 2 || edge.direction === 6
        const phase = Math.floor(signal / config.signalSeconds) % 2
        const red = next && edge.to.signal && Number(vertical) === phase
        const reserve = next && (waiting || entering.has(next.key) || red) ? config.signalStop : Infinity
        const progress = Math.max(driver.progress, Math.min(driver.progress + step, ahead - spacing, reserve))
        driver.delayed = progress - driver.progress < step * 0.65
        driver.progress = progress
        if (progress >= 1) {
          if (next) {
            entering.add(next.key)
            driver.segment++
            driver.progress = (progress - 1) * edge.span / next.span
          } else {
            arrived.add(driver)
          }
        } else {
          ahead = progress
        }
      }
    }
    if (arrived.size) this.drivers = this.drivers.filter(driver => !arrived.has(driver))
  }

  private updateCongestion() {
    const readings = new Map<number, number>()
    for (const driver of this.drivers) {
      const { from, to } = driver.edges[driver.segment]
      const key = driver.progress >= 0.5 ? to.key : from.key
      readings.set(key, (readings.get(key) ?? 0) + (driver.delayed ? 0.86 : 0.32))
    }
    const keys = new Set([...this.congestion.keys(), ...readings.keys()])
    let total = 0
    for (const key of keys) {
      const capacity = this.graph.get(key)?.capacity
      if (!capacity) {
        this.congestion.delete(key)
        continue
      }
      const latest = Math.min(1, (readings.get(key) ?? 0) / capacity)
      const value = (this.congestion.get(key) ?? 0) * 0.62 + latest * 0.38
      if (value < 0.012) {
        this.congestion.delete(key)
        continue
      }
      this.congestion.set(key, value)
      total += value
    }
    this.averageCongestion = total / Math.max(1, this.graph.size)
  }
}

function emptyStops(): TripStops {
  return { homes: [], work: [], shops: [], schools: [], freight: [], scenic: [] }
}

function followingDistance(edge: RoadEdge) {
  const normalCapacity = ROADS.street.capacity * config.capacityScale
  const capacity = (edge.from.capacity + edge.to.capacity) / 2
  return Math.max(config.minimumCarSpacing, config.carSpacing * Math.sqrt(normalCapacity / capacity))
}

function pushQueue(queue: SearchEntry[], entry: SearchEntry) {
  let index = queue.length
  queue.push(entry)
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2)
    if (queue[parent].priority <= entry.priority) break
    queue[index] = queue[parent]
    index = parent
  }
  queue[index] = entry
}

function shiftQueue(queue: SearchEntry[]) {
  const first = queue[0]
  const last = queue.pop()!
  if (queue.length === 0) return first
  let index = 0
  while (index * 2 + 1 < queue.length) {
    let next = index * 2 + 1
    if (next + 1 < queue.length && queue[next + 1].priority < queue[next].priority) next++
    if (queue[next].priority >= last.priority) break
    queue[index] = queue[next]
    index = next
  }
  queue[index] = last
  return first
}

function updatePose(driver: Driver) {
  const edge = driver.edges[driver.segment]
  const previous = driver.edges[driver.segment - 1]
  const next = driver.edges[driver.segment + 1]
  const start = edge.from
  const end = edge.to
  const dx = end.x - start.x
  const dy = end.y - start.y
  const startBend = start.degree === 2 ? 0.48 : 0.23
  const endBend = end.degree === 2 ? 0.48 : 0.23
  const progress = driver.progress
  let x = start.x + progress * dx
  let y = start.y + progress * dy
  let angle = Math.atan2(dy, dx)

  if (previous && progress < startBend) {
    const point = curvePose(previous, edge, startBend, 0.5 + progress * 0.5 / startBend)
    x = point.x
    y = point.y
    angle = point.angle
  } else if (next && progress > 1 - endBend) {
    const point = curvePose(edge, next, endBend, (progress - (1 - endBend)) * 0.5 / endBend)
    x = point.x
    y = point.y
    angle = point.angle
  }
  driver.pose.x = x + Math.sin(angle) * config.laneOffset
  driver.pose.y = y - Math.cos(angle) * config.laneOffset
  driver.pose.angle = angle
}

function curvePose(incoming: RoadEdge, outgoing: RoadEdge, bend: number, t: number) {
  const junction = incoming.to
  const aX = junction.x + (incoming.from.x - junction.x) * bend
  const aY = junction.y + (incoming.from.y - junction.y) * bend
  const bX = junction.x + (outgoing.to.x - junction.x) * bend
  const bY = junction.y + (outgoing.to.y - junction.y) * bend
  const past = 1 - t
  return {
    x: past * past * aX + 2 * past * t * junction.x + t * t * bX,
    y: past * past * aY + 2 * past * t * junction.y + t * t * bY,
    angle: Math.atan2(past * (junction.y - aY) + t * (bY - junction.y), past * (junction.x - aX) + t * (bX - junction.x)),
  }
}
