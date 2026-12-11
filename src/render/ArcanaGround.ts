import { tileAt } from '../sim/MapSystem'
import { ROAD_DIRECTIONS } from '../sim/RoadSystem'
import type { Bounds, CityMap, GameState, Point, Road, RoadKind, Tile } from '../sim/types'
import { arcana } from './ArcanaPalette'
import { ART_CELL, type Scenery } from './ArcanaSprites'
import { Pixels, SpriteAtlas, pixelCanvas, pixelSeed, type Pixel } from './PixelArt'

export const CHUNK_SIZE = 25
type GroundKind = 'grass' | 'woodland' | 'earth' | 'sand' | 'rock' | 'ore' | 'water'
type Surface = { fill: string; edge: string; detail: string; width: number }
const roads: Record<RoadKind, Surface> = {
  street: { fill: '#a58257', edge: '#63533c', detail: '#bf9c68', width: 5 },
  cobble: { fill: '#9d9683', edge: '#625f56', detail: '#c8b99c', width: 7 },
  avenue: { fill: '#aaa18b', edge: '#625f54', detail: '#d4c19d', width: 8 },
  arcane: { fill: '#716b88', edge: '#4c465f', detail: '#b89ff0', width: 8 },
  bridge: { fill: '#a19a86', edge: '#535753', detail: '#d4c8ab', width: 8 },
  elevated: { fill: '#8e8b83', edge: '#574f4d', detail: '#bdb69e', width: 7 },
  tunnel: { fill: '#71545e', edge: '#3b3645', detail: '#d4a4c2', width: 6 },
}
const corners: readonly Pixel[] = [[16, 0], [32, 8], [16, 16], [0, 8]]
const edgeDirections: readonly Point[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }]

export interface ScenerySite extends Point { kind: Scenery; variant: number; sway: number }
interface ChunkLayer { canvas: HTMLCanvasElement; x: number; y: number }
interface TerrainLayer extends ChunkLayer { scenery: ScenerySite[]; water: Point[] }
interface ChunkRoadLayer extends ChunkLayer { lights: Point[]; magic: Point[]; tunnels: Path2D }

function groundKind(tile: Tile, x: number, y: number, seed: number): GroundKind {
  if (tile.terrain === 'water' || tile.terrain === 'sand') return tile.terrain
  const region = pixelSeed(Math.floor(x / 7), Math.floor(y / 7), seed ^ 811)
  if (region > .91 && tile.elevation > 10) return 'ore'
  if (region > .79 && tile.elevation > 13) return 'rock'
  if (tile.terrain === 'forest') return 'woodland'
  return region < .11 && tile.elevation > 3 ? 'earth' : 'grass'
}

function groundColor(kind: GroundKind, variant: number) {
  const options = arcana[kind]
  return options[variant % options.length]
}

function terrainTint(tile: Tile, x: number, y: number, seed: number) {
  if (tile.terrain !== 'water') return Math.floor(pixelSeed(Math.floor(x / 3), Math.floor(y / 3), seed) * 5)
  const depth = -tile.elevation + pixelSeed(x, y, seed ^ 144) * .36
  return depth < 1.2 ? 3 : depth < 3.4 ? 2 : depth < 7.5 ? 1 : 0
}

function terrainTile(atlas: SpriteAtlas, kind: GroundKind, tint: number, variant: number, shoreline: number) {
  return atlas.get(`ground:${kind}:${tint}:${variant}:${shoreline}`, 32, 16, 16, 0, (p) => {
    p.polygon(corners, groundColor(kind, tint))
    const soil = kind === 'rock' || kind === 'ore' || kind === 'sand' || kind === 'earth'
    const flecks = kind === 'water' ? ['#548483', '#597e79', '#376575'] : soil ? ['#b19a7299', '#5c5e4566', '#d5bc8e88'] : ['#a1aa686e', '#435d3a6e', '#b4ba7766']
    for (let i = 0; i < (kind === 'water' ? 5 : 23); i++) {
      const y = Math.round(1 + 13 * pixelSeed(i, variant, 217))
      const radius = 2 * (8 - Math.abs(8 - y)) - 1
      const x = Math.round(16 + (pixelSeed(i, variant, 51) * 2 - 1) * Math.max(1, radius - 2))
      p.rect(x, y, kind === 'water' ? 2 + i % 3 : 1 + (i % 6 === 0 ? 1 : 0), 1, flecks[i % flecks.length])
      if (kind !== 'water' && !soil && i % 9 === 1) p.rect(x - 1, y - 1, 1, 1, '#ced18b')
    }

    for (let index = 0; index < 4; index++) {
      if (!(shoreline & (1 << index))) continue
      const a = corners[index]
      const b = corners[(index + 1) % 4]
      const inward = (point: Pixel, by: number): Pixel => [point[0] + (16 - point[0]) * by, point[1] + (8 - point[1]) * by]
      p.polygon([a, b, inward(b, .43), inward(a, .43)], kind === 'water' ? arcana.shallow : '#a9996a')
      p.line(inward(a, .12), inward(b, .12), kind === 'water' ? '#7fa497' : '#ddc99c')
      if (kind === 'water') {
        const t = .14 + variant * .04
        const edge = (at: number): Pixel => inward([a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at], .23)
        p.line(edge(t), edge(t + .23), '#a5beaa')
      }
    }
  })
}

function layerFor(area: Bounds, padding: number) {
  const size = area.width + area.height
  const x = (area.x - area.y - area.height) * ART_CELL - padding
  const y = (area.x + area.y) * ART_CELL / 2 - padding
  return { ...pixelCanvas(size * ART_CELL + padding * 2, size * ART_CELL / 2 + padding * 2), x, y }
}

function makeTerrain(state: GameState, area: Bounds, atlas: SpriteAtlas): TerrainLayer {
  const layer = layerFor(area, 0)
  const { ctx } = layer
  const scenery: ScenerySite[] = []
  const water: Point[] = []
  const { map, seed } = state
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const tile = map.tiles[y * map.width + x]
      const kind = groundKind(tile, x, y, seed)
      const tint = terrainTint(tile, x, y, seed)
      const variant = Math.floor(pixelSeed(x, y, seed) * 8)
      const shoreline = edgeDirections.reduce((mask, direction, index) => {
        const neighbor = tileAt(map, { x: x + direction.x, y: y + direction.y })
        return neighbor && (neighbor.terrain === 'water') !== (kind === 'water') ? mask | (1 << index) : mask
      }, 0)
      const frame = terrainTile(atlas, kind, tint, variant, shoreline)
      const px = (x - y) * ART_CELL - layer.x - ART_CELL
      const py = (x + y) * ART_CELL / 2 - layer.y
      ctx.drawImage(frame.image, frame.x, frame.y, 32, 16, px, py, 32, 16)
      const roll = pixelSeed(x, y, seed ^ 192)
      if (kind === 'water') {
        if (roll < .15) water.push({ x, y })
      } else {
        const feature: Scenery | undefined = kind === 'ore' && roll < .12 ? 'ore' : kind === 'rock' && roll < .14 ? 'rock'
          : kind === 'woodland' && roll < .34 ? variant % 3 ? 'pine' : 'oak' : shoreline && roll < .23 ? 'willow'
            : kind === 'grass' && roll < .024 ? 'oak' : undefined
        if (feature) scenery.push({ x, y, kind: feature, variant, sway: roll })
      }
    }
  }
  return { ...layer, scenery, water }
}

function makeRoads(map: CityMap, area: Bounds): ChunkRoadLayer {
  const layer = layerFor(area, 9)
  const { ctx } = layer
  ctx.translate(-layer.x, -layer.y)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const paths = new Map<RoadKind, Path2D>()
  const decorated: { x: number; y: number; road: Road; index: number }[] = []
  const lights: Point[] = []
  const magic: Point[] = []
  for (let y = area.y; y < area.y + area.height; y++) {
    for (let x = area.x; x < area.x + area.width; x++) {
      const tile = map.tiles[y * map.width + x]
      const road = tile.road
      if (!road) continue
      let path = paths.get(road.kind)
      if (!path) {
        path = new Path2D()
        paths.set(road.kind, path)
      }
      const px = (x - y) * ART_CELL
      const py = (x + y + 1) * ART_CELL / 2
      path.moveTo(px - 1, py)
      path.lineTo(px + 1, py)
      ROAD_DIRECTIONS.forEach(({ x: dx, y: dy }, index) => {
        if (!(road.links & (1 << index))) return
        path.moveTo(px, py)
        path.lineTo(px + (dx - dy) * 8, py + (dx + dy) * 4)
      })
      if (road.kind !== 'tunnel') decorated.push({ x: px, y: py, road, index: x * 3 + y * 7 })
      if (road.kind === 'arcane') magic.push({ x: px, y: py })
      else if ((road.kind === 'avenue' || road.kind === 'cobble' || road.kind === 'bridge') && (x * 3 + y * 7) % 5 === 0) {
        lights.push({ x: px + 5, y: py - 1 })
      }
    }
  }

  for (const [kind, path] of paths) {
    if (kind === 'tunnel') continue
    const style = roads[kind]
    ctx.strokeStyle = style.edge
    ctx.lineWidth = style.width + (kind === 'bridge' ? 5 : 3)
    ctx.stroke(path)
    if (kind === 'bridge') {
      ctx.strokeStyle = '#c4b598'
      ctx.lineWidth = style.width + 2
      ctx.stroke(path)
    }
    ctx.strokeStyle = style.fill
    ctx.lineWidth = style.width
    ctx.stroke(path)
    if (kind === 'arcane') {
      ctx.strokeStyle = '#a28dd388'
      ctx.lineWidth = 1
      ctx.stroke(path)
    }
  }
  const p = new Pixels(ctx)
  for (const { x, y, road, index } of decorated) {
    const { kind, signal, links } = road
    const color = roads[kind].detail
    p.rect(x - 2, y - 1, kind === 'street' ? 2 : 3, 1, color)
    if (index % 3 === 0) p.rect(x + 1, y + 2, 2, 1, color)
    if (kind === 'bridge') {
      p.rect(x - 5, y, 2, 3, '#ddd1b5')
      p.rect(x + 4, y - 3, 2, 3, '#b8aa91')
    }
    if (road.direction !== 'both') {
      const heading = ROAD_DIRECTIONS[road.heading]
      const sign = road.direction === 'forward' ? 1 : -1
      const dx = (heading.x - heading.y) * sign
      const dy = (heading.x + heading.y) * .5 * sign
      const tip: Pixel = [x + dx * 1.7, y + dy * 1.7]
      p.line([x - dx, y - dy], tip, '#ead5a8')
      p.line([x + dy, y - dx], tip, '#ead5a8')
      p.line([x - dy, y + dx], tip, '#ead5a8')
    }
    const intersection = ROAD_DIRECTIONS.reduce((count, _, direction) => count + ((links >> direction) & 1), 0) >= 3
    if (signal === 'on' || (signal === 'auto' && intersection)) {
      p.rect(x - 6, y + 2, 1, 5, '#554937')
      p.rect(x - 7, y + 1, 3, 2, '#d1aa62')
    }
  }
  for (const lamp of lights) {
    p.rect(lamp.x, lamp.y - 5, 1, 6, '#624e38')
    p.rect(lamp.x - 1, lamp.y - 6, 3, 2, '#d6a664')
  }
  return { ...layer, lights, magic, tunnels: paths.get('tunnel') ?? new Path2D() }
}

function keepRecent<T>(cache: Map<number, T>, id: number, create: () => T) {
  const previous = cache.get(id)
  if (previous) {
    cache.delete(id)
    cache.set(id, previous)
    return previous
  }
  const item = create()
  cache.set(id, item)
  if (cache.size > 36) cache.delete(cache.keys().next().value!)
  return item
}

export class GroundCache {
  private map?: CityMap
  private terrainRevision = -1
  private roadRevision = -1
  private terrain = new Map<number, TerrainLayer>()
  private roads = new Map<number, ChunkRoadLayer>()
  private tileAtlas = new SpriteAtlas()
  private overview?: ReturnType<typeof pixelCanvas>
  private overviewRevision = -1

  prepare(state: GameState) {
    if (this.map !== state.map || this.terrainRevision !== state.terrainRevision) {
      this.terrain.clear()
      this.overviewRevision = -1
      this.terrainRevision = state.terrainRevision
    }
    if (this.map !== state.map || this.roadRevision !== state.roadRevision) {
      this.roads.clear()
      this.overviewRevision = -1
      this.roadRevision = state.roadRevision
    }
    this.map = state.map
  }

  chunks(state: GameState, visible: Bounds) {
    const { map } = state
    const chunks: { ground: TerrainLayer; road: ChunkRoadLayer }[] = []
    const across = Math.ceil(map.width / CHUNK_SIZE)
    const maxX = Math.min(map.width - 1, visible.x + visible.width - 1)
    const maxY = Math.min(map.height - 1, visible.y + visible.height - 1)
    for (let y = Math.max(0, Math.floor(visible.y / CHUNK_SIZE)) * CHUNK_SIZE; y <= maxY; y += CHUNK_SIZE) {
      for (let x = Math.max(0, Math.floor(visible.x / CHUNK_SIZE)) * CHUNK_SIZE; x <= maxX; x += CHUNK_SIZE) {
        const id = y / CHUNK_SIZE * across + x / CHUNK_SIZE
        const area = { x, y, width: Math.min(CHUNK_SIZE, map.width - x), height: Math.min(CHUNK_SIZE, map.height - y) }
        chunks.push({
          ground: keepRecent(this.terrain, id, () => makeTerrain(state, area, this.tileAtlas)),
          road: keepRecent(this.roads, id, () => makeRoads(map, area)),
        })
      }
    }
    return chunks
  }

  overviewTexture(state: GameState) {
    const { map } = state
    if (!this.overview || this.overview.canvas.width !== map.width || this.overview.canvas.height !== map.height) {
      this.overview = pixelCanvas(map.width, map.height)
      this.overviewRevision = -1
    }
    const { ctx, canvas } = this.overview
    if (this.overviewRevision !== state.revision) {
      const colors = { residential: '#9d764f', commercial: '#b1624c', industrial: '#a2815e' }
      const plots = { residential: '#9dbd70', commercial: '#829e96', industrial: '#bfa75b' }
      for (let index = 0; index < map.tiles.length; index++) {
        const x = index % map.width
        const y = Math.floor(index / map.width)
        const tile = map.tiles[index]
        ctx.fillStyle = tile.road && tile.road.kind !== 'tunnel' ? tile.road.kind === 'bridge' ? '#c3b593' : roads[tile.road.kind].fill
          : tile.building !== undefined ? tile.zone ? colors[tile.zone] : '#e1c393'
            : tile.zone ? plots[tile.zone]
              : groundColor(tile.terrain === 'forest' ? 'woodland' : tile.terrain, terrainTint(tile, x, y, state.seed))
        ctx.fillRect(x, y, 1, 1)
      }
      this.overviewRevision = state.revision
    }
    return canvas
  }
}
