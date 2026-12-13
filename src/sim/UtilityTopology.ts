import { inBounds } from './MapSystem'
import type { Bounds, CityMap, Point, UtilityKind } from './types'

export interface UtilityTopology { ids: Int32Array; sites: Point[]; count: number }
const cache = new WeakMap<CityMap, Partial<Record<UtilityKind, UtilityTopology>>>()
const orthogonal: readonly Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }]
const diagonal: readonly Point[] = [{ x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 }, { x: 1, y: -1 }]
const eight = [...orthogonal, ...diagonal]
export const utilityDirections = (kind: UtilityKind) => kind === 'powerLine' ? eight : orthogonal

export function invalidateUtilityTopology(map: CityMap, kind?: UtilityKind) {
  const existing = cache.get(map)
  if (kind && existing) delete existing[kind]
  else cache.delete(map)
}

export function utilityTopology(map: CityMap, kind: UtilityKind): UtilityTopology {
  let entry = cache.get(map)
  if (!entry) { entry = {}; cache.set(map, entry) }
  const previous = entry[kind]
  if (previous) return previous

  const ids = new Int32Array(map.tiles.length).fill(-1)
  const sites: Point[] = []
  let count = 0
  const directions = utilityDirections(kind)
  for (let index = 0; index < map.tiles.length; index++) {
    if (!map.tiles[index][kind]) continue
    sites.push({ x: index % map.width, y: Math.floor(index / map.width) })
    if (ids[index] >= 0) continue
    const id = count++
    const queue = [index]
    ids[index] = id
    for (let head = 0; head < queue.length; head++) {
      const cell = queue[head]
      const x = cell % map.width
      const y = Math.floor(cell / map.width)
      for (const step of directions) {
        const nx = x + step.x, ny = y + step.y
        if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) continue
        const neighbor = ny * map.width + nx
        if (ids[neighbor] >= 0 || !map.tiles[neighbor][kind]) continue
        ids[neighbor] = id
        queue.push(neighbor)
      }
    }
  }
  return entry[kind] = { ids, sites, count }
}

export function lineComponent(map: CityMap, topology: UtilityTopology, point: Point) {
  return inBounds(map, point) ? topology.ids[point.y * map.width + point.x] : -1
}

export function adjacentComponents(map: CityMap, topology: UtilityTopology, lot: Bounds) {
  const result = new Set<number>()
  for (let y = Math.max(0, lot.y - 1); y <= Math.min(map.height - 1, lot.y + lot.height); y++) {
    for (let x = Math.max(0, lot.x - 1); x <= Math.min(map.width - 1, lot.x + lot.width); x++) {
      const id = topology.ids[y * map.width + x]
      if (id >= 0) result.add(id)
    }
  }
  return result
}
