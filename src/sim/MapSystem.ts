import type { Bounds, CityMap, MapLayout, Point, Terrain, Tile } from './types'

export const MAP_SIZES = [100, 200, 300, 500] as const
export type MapSize = typeof MAP_SIZES[number]
export const DEFAULT_MAP_SIZE: MapSize = 300
const DISTRICT_SIZE = 20
const COASTAL_PARCEL_SIZE = 16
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

function sampleCoastalTerrain(seed: number, x: number, y: number): TerrainSample {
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
  return terrainSample(elevation, 0.36 + outskirts - clearance + broad * 0.62 + fine * 0.29)
}

function lakePosition(variation: number) {
  return { x: 15 + variation * 2, y: 25 + variation * 1.6 }
}

function dioramaRiverY(x: number, variation: number) {
  return 70.5 + 3.9 * Math.sin((x + 3) * 0.115) + 1.9 * Math.sin(x * 0.233)
    - 2.1 * bump(x, 59, 8) + 1.8 * bump(x, 76, 10) + variation * 0.75
}

function sampleDioramaTerrain(seed: number, x: number, y: number): TerrainSample {
  const variation = hash(seed, 13, 71) * 2 - 1
  const fine = noise(seed, x, y, 3) - 0.5
  const broad = noise(seed + 4, x, y, 13) - 0.5
  // A broad inland plain meets the river to the south and the bay to the east.
  const shore = 83 + 4.6 * Math.cos((y - 7) * 0.115) - 12.5 * bump(y, 55, 10)
    + 4.9 * bump(y, 84, 7) + variation * 2.8 + broad * 3.2 + fine * 1.1 - x
  const riverWidth = 1.7 + 1.35 * bump(x, 73, 13) + fine * 0.65
  const river = Math.abs(y - dioramaRiverY(x, variation) - broad * 1.6) - riverWidth
  const lake = lakePosition(variation)
  const westernLake = ellipse(x + broad * 2.2, y + fine * 1.6, lake.x, lake.y, 7.6 + variation, 5.3)
  const southernPond = ellipse(x + fine * 1.8, y + broad * 1.8, 56 - variation * 2, 89, 5.6, 3.4)
  const island = ellipse(x + broad * 3, y + fine * 1.6, 91 + variation * 1.7, 37 + variation * 3, 5.6, 8.4)
  const shoal = ellipse(x + fine * 1.7, y + broad * 2, 89, 61 - variation * 2, 4.2, 2.7)
  const elevation = Math.max(Math.min(shore, river, -westernLake, -southernPond), island, shoal)

  const woods = 0.33 * bump(x, 9, 10) * bump(y, 49, 26)
    + 0.28 * bump(x, 40, 20) * bump(y, 13, 10)
    + 0.24 * bump(x, 17, 15) * bump(y, 89, 11)
    + 0.24 * bump(x, 66, 11) * bump(y, 32, 15)
  const meadow = 0.19 * bump(x, 31, 10) * bump(y, 50, 9)
  return terrainSample(elevation, 0.36 + woods - meadow + broad * 0.60 + fine * 0.23)
}

function terrainSample(elevation: number, cover: number): TerrainSample {
  const forest = Math.max(0, Math.min(1, cover))
  const terrain: Terrain = elevation <= 0 ? 'water' : elevation < SAND_LINE ? 'sand' : forest > FOREST_LINE ? 'forest' : 'grass'
  return { terrain, elevation, forest }
}

export function sampleTerrain(seed: number, x: number, y: number, layout: MapLayout = 'coastal'): TerrainSample {
  return layout === 'diorama' ? sampleDioramaTerrain(seed, x, y) : sampleCoastalTerrain(seed, x, y)
}

export function mapTile(seed: number, x: number, y: number, width: number, height: number, layout?: MapLayout): Tile {
  if (layout !== 'diorama' || (width === 100 && height === 100)) return sampleTerrain(seed, x + .5, y + .5, layout)
  const base = sampleDioramaTerrain(seed, (x + .5) * 100 / width, (y + .5) * 100 / height)
  const cover = base.forest + .24 * (noise(seed ^ 0x62af, x, y, 7) - .5)
  return terrainSample(base.elevation, cover)
}

export function generateMap(seed: number, layout: MapLayout = 'diorama', size: MapSize = DEFAULT_MAP_SIZE): CityMap {
  const diorama = layout === 'diorama'
  const width = diorama ? size : 80
  const height = diorama ? size : 62
  const tiles = Array.from({ length: width * height }, (_, index) =>
    mapTile(seed, index % width, Math.floor(index / width), width, height, layout),
  )
  const variation = hash(seed, 13, 71) * 2 - 1
  const scale = size / 100
  const landmark = (name: string, x: number, y: number, kind: 'water' | 'land') => ({ name, x: x * scale, y: y * scale, kind })

  return {
    width,
    height,
    layout,
    tiles,
    playable: diorama ? { x: 0, y: 0, width, height }
      : { x: 17, y: 18, width: COASTAL_PARCEL_SIZE, height: COASTAL_PARCEL_SIZE },
    purchasedParcels: [],
    center: diorama ? { x: Math.round(23 * scale) + 7, y: Math.round(49 * scale) + 1 } : { x: 25, y: 26 },
    landmarks: diorama ? [
      landmark('ルーン湾', 86, 53, 'water'),
      landmark('銀枝川', 48, dioramaRiverY(48, variation), 'water'),
      landmark('古森', 12, 43, 'land'),
      landmark('月鏡湖', lakePosition(variation).x, lakePosition(variation).y, 'water'),
    ] : [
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

export function unlockDiorama(map: CityMap): void {
  if (map.layout !== 'diorama') return
  map.playable = { x: 0, y: 0, width: map.width, height: map.height }
  delete map.purchasedParcels
}

/** Take water only from the four edges of the lot, leaving diagonal corners out. */
export function watersideTiles(map: CityMap, { x, y, width, height }: Bounds): Tile[] {
  const water: Tile[] = []
  for (let row = y - 1; row <= y + height; row++) {
    for (let column = x - 1; column <= x + width; column++) {
      const withinX = column >= x && column < x + width
      const withinY = row >= y && row < y + height
      if (withinX === withinY) continue
      const tile = tileAt(map, { x: column, y: row })
      if (tile?.terrain === 'water') water.push(tile)
    }
  }
  return water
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

function axisSegments(start: number, size: number, limit: number, step: number): [number, number][] {
  const end = start + size
  const segments: [number, number][] = [[start, end]]
  for (let edge = start; edge > 0; edge -= step) segments.unshift([Math.max(0, edge - step), edge])
  for (let edge = end; edge < limit; edge += step) segments.push([edge, Math.min(limit, edge + step)])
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
  const step = map.layout === 'diorama' ? DISTRICT_SIZE : COASTAL_PARCEL_SIZE
  const columns = axisSegments(base.x, base.width, map.width, step)
  const rows = axisSegments(base.y, base.height, map.height, step)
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
export const parcelCount = (map: CityMap) => parcelLayout(map).byId.size + 1
