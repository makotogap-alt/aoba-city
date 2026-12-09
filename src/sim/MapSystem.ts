import type { Bounds, CityMap, Point, Terrain, Tile } from './types'

const MAP_WIDTH = 80
const MAP_HEIGHT = 62
const PARCEL_SIZE = 16
const SAND_LINE = 1.2
const FOREST_LINE = 0.51

interface TerrainSample {
  elevation: number
  forest: number
  terrain: Terrain
}

function hash(seed: number, x: number, y: number): number {
  let value = seed ^ Math.imul(x, 0x45d9f3b) ^ Math.imul(y, 0x119de1f3)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 0x1_0000_0000
}

function mix(a: number, b: number, blend: number): number {
  return a + (b - a) * blend
}

function smooth(value: number): number {
  return value * value * (3 - 2 * value)
}

function noise(seed: number, x: number, y: number, scale: number): number {
  const gridX = x / scale
  const gridY = y / scale
  const ix = Math.floor(gridX)
  const iy = Math.floor(gridY)
  const tx = smooth(gridX - ix)
  const ty = smooth(gridY - iy)
  return mix(
    mix(hash(seed, ix, iy), hash(seed, ix + 1, iy), tx),
    mix(hash(seed, ix, iy + 1), hash(seed, ix + 1, iy + 1), tx),
    ty,
  )
}

function bump(value: number, center: number, radius: number): number {
  const offset = (value - center) / radius
  return Math.exp(-offset * offset / 2)
}

function ellipse(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (x - cx) / rx
  const dy = (y - cy) / ry
  return (1 - Math.sqrt(dx * dx + dy * dy)) * Math.min(rx, ry)
}

export function sampleTerrain(seed: number, x: number, y: number): TerrainSample {
  const variation = hash(seed, 13, 71) * 2 - 1
  const fine = noise(seed, x, y, 3) - 0.5
  const broad = noise(seed + 4, x, y, 13) - 0.5
  const coastX = 47 + 4.4 * Math.cos((y - 11) * 0.16)
    - 3.6 * bump(y, 22, 3.8) + 3.4 * bump(y, 32, 5.0) + 7.0 * bump(y, 57, 5.5)
    + variation * (0.25 + 1.5 * (1 - bump(y, 25, 13))) + broad * 2.8 + fine * 0.9
  // Blend the sheltered cove into the headlands.
  const coveMouth = 42.59 + 0.15 * (y - 29.26) ** 4
  const shoreBlend = Math.max(0, 0.5 - Math.abs(coastX - coveMouth))
  const coast = Math.min(coastX, coveMouth) - shoreBlend * shoreBlend / 2 - x

  const riverY = 42.5 + 3.2 * Math.sin((x - 9) * 0.137) + 2.0 * Math.sin((x + 2) * 0.252)
    - 1.6 * bump(x, 37, 7.5) + variation * 0.48 + broad * 1.6
  const riverWidth = 2.1 + 1.35 * bump(x, 37, 10) + 0.8 * bump(x, 50, 5) + fine * 0.45
  const river = Math.abs(y - riverY) - riverWidth

  const lake = ellipse(x + broad * 1.8, y + fine * 1.4, 13 + variation * 1.7, 10.3 + variation * 1.2,
    4.9 + variation * 0.8, 3.2 - variation * 0.45)
  const southLake = ellipse(x + fine * 2, y + broad * 1.5, 14.5 - variation * 3, 55, 5.8, 3.5 + variation)
  const islet = ellipse(x + fine * 2.8, y + broad * 2.2, 53.7 + variation * 1.7, 25.7, 3.2, 1.65)
  const eastIsland = ellipse(x + broad * 6.5, y + fine * 2.7, 73 + variation * 2.5, 20 + variation * 4, 10.5, 9.5)
  const lowerIslet = ellipse(x + broad * 3, y + fine, 59 + variation * 1.5, 46, 3.9, 2.4)

  const elevation = Math.max(Math.min(coast, river, -lake, -southLake), islet, eastIsland, lowerIslet)
  const outskirts = 0.27 * bump(x, 12, 9) * bump(y, 21, 13)
    + 0.23 * bump(x, 31, 14) * bump(y, 5, 5)
    + 0.19 * bump(x, 13, 15) * bump(y, 52, 10)
    + 0.18 * bump(x, 72, 11)
  const clearance = 0.18 * bump(x, 29, 7) * bump(y, 25, 6)
  const forest = Math.max(0, Math.min(1, 0.36 + outskirts - clearance + broad * 0.62 + fine * 0.29))
  const terrain: Terrain = elevation <= 0 ? 'water' : elevation < SAND_LINE ? 'sand' : forest > FOREST_LINE ? 'forest' : 'grass'

  return { terrain, elevation, forest }
}

export function generateMap(seed: number): CityMap {
  const tiles = Array.from({ length: MAP_WIDTH * MAP_HEIGHT }, (_, index) =>
    sampleTerrain(seed, index % MAP_WIDTH + 0.5, Math.floor(index / MAP_WIDTH) + 0.5),
  )

  return {
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    tiles,
    playable: { x: 17, y: 18, width: 16, height: 16 },
    purchasedParcels: [],
    center: { x: 25, y: 26 },
    landmarks: [
      { name: '青羽湾', x: 52, y: 31, kind: 'water' },
      { name: '凪見川', x: 30, y: 43, kind: 'water' },
      { name: '風見の森', x: 14, y: 16, kind: 'land' },
      { name: '水鏡湖', x: 13, y: 10, kind: 'water' },
    ],
  }
}

export function inBounds(map: CityMap, point: Point): boolean {
  return Number.isInteger(point.x) && Number.isInteger(point.y)
    && point.x >= 0 && point.y >= 0 && point.x < map.width && point.y < map.height
}

export function inPlayable(map: CityMap, point: Point): boolean {
  if (!inBounds(map, point)) return false
  return ownedParcels(map).some(({ x, y, width, height }) =>
    point.x >= x && point.y >= y && point.x < x + width && point.y < y + height,
  )
}

export function tileAt(map: CityMap, point: Point): Tile | undefined {
  return inBounds(map, point) ? map.tiles[point.y * map.width + point.x] : undefined
}

export interface LandParcel extends Bounds {
  id: string
  land: number
}

interface ParcelLayout {
  byId: Map<string, LandParcel>
  owned: Bounds[]
  available: LandParcel[]
}

const layouts = new WeakMap<CityMap, { base: Bounds; purchased?: string[]; layout: ParcelLayout }>()

function axisSegments(start: number, size: number, limit: number): [number, number][] {
  const end = start + size
  const segments: [number, number][] = [[start, end]]
  for (let edge = start; edge > 0; edge -= PARCEL_SIZE) segments.unshift([Math.max(0, edge - PARCEL_SIZE), edge])
  for (let edge = end; edge < limit; edge += PARCEL_SIZE) segments.push([edge, Math.min(limit, edge + PARCEL_SIZE)])
  return segments
}

function sharesEdge(a: Bounds, b: Bounds): boolean {
  const horizontalEdge = a.y + a.height === b.y || b.y + b.height === a.y
  const verticalEdge = a.x + a.width === b.x || b.x + b.width === a.x
  return (horizontalEdge && a.x < b.x + b.width && b.x < a.x + a.width)
    || (verticalEdge && a.y < b.y + b.height && b.y < a.y + a.height)
}

function parcelLayout(map: CityMap): ParcelLayout {
  const { playable: base, purchasedParcels } = map
  const cached = layouts.get(map)
  if (cached && cached.base === base && cached.purchased === purchasedParcels) return cached.layout

  const all: LandParcel[] = []
  const columns = axisSegments(base.x, base.width, map.width)
  const rows = axisSegments(base.y, base.height, map.height)
  for (const [row, [y, bottom]] of rows.entries()) {
    for (const [column, [x, right]] of columns.entries()) {
      if (x === base.x && y === base.y) continue
      let land = 0
      for (let yy = y; yy < bottom; yy++) {
        for (let xx = x; xx < right; xx++) {
          if (map.tiles[yy * map.width + xx].terrain !== 'water') land++
        }
      }
      all.push({ id: `${String.fromCharCode(65 + column)}${row + 1}`, x, y, width: right - x, height: bottom - y, land })
    }
  }
  const byId = new Map(all.map(parcel => [parcel.id, parcel]))
  const purchased = new Set(purchasedParcels)
  const owned = [base, ...all.filter(parcel => purchased.has(parcel.id))]
  const available = all.filter(parcel => !purchased.has(parcel.id) && owned.some(bounds => sharesEdge(bounds, parcel)))
  const layout = { byId, owned, available }
  layouts.set(map, { base, purchased: purchasedParcels, layout })
  return layout
}

export const ownedParcels = (map: CityMap) => parcelLayout(map).owned
export const availableParcels = (map: CityMap) => parcelLayout(map).available
export const parcelById = (map: CityMap, id: string) => parcelLayout(map).byId.get(id)
