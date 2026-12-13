import { isZoneKind } from '../sim/config'
import type { CityMap, GameState } from '../sim/types'
import { ART_CELL, type ArcanaSprites } from './ArcanaSprites'
import { drawRoadBorders, drawRoadSurfaces, drawTunnels, traceRoad, type RoadPaths } from './ArcanaRoads'
import { footprintDepth, groundProjection, projectPoint, type ViewMode } from './CameraProjection'
import { pixelCanvas } from './PixelArt'

export const planMarkers = {
  residential: { label: '住宅', color: '#d1f1ab' },
  commercial: { label: '商業', color: '#8bdbf2' },
  industrial: { label: '工業', color: '#ffc575' },
  civic: { label: '施設', color: '#eed0fc' },
} as const

type MarkerKind = keyof typeof planMarkers
type DotPaths = { small: Path2D; large: Path2D }
type Dots = Map<MarkerKind, DotPaths>
type BuildingLayer = { canvas: HTMLCanvasElement; left: number; top: number }
const overviewDensity = .25
const markers = Object.keys(planMarkers) as MarkerKind[]

function layOutDots(state: GameState, mode: ViewMode): Dots {
  const paths: Dots = new Map()
  const projection = groundProjection(mode)
  for (const building of state.buildings) {
    const kind = isZoneKind(building.kind) ? building.kind : 'civic'
    let group = paths.get(kind)
    if (!group) {
      group = { small: new Path2D(), large: new Path2D() }
      paths.set(kind, group)
    }
    const path = building.width > 1 || building.height > 1 ? group.large : group.small
    const center = projectPoint(projection, { x: building.x + building.width / 2, y: building.y + building.height / 2 })
    const x = center.x * ART_CELL
    const y = center.y * ART_CELL
    // Short capped strokes keep a screen-pixel minimum at any zoom.
    const halfLength = kind === 'industrial' && mode === 'plan' ? 3 : .04
    path.moveTo(x - halfLength, y)
    path.lineTo(x + halfLength, y)
  }
  return paths
}

/** Downsample the existing artwork once, using the same order as the close-up renderer. */
function miniatureCity(state: GameState, sprites: ArcanaSprites): BuildingLayer | undefined {
  if (!state.buildings.length) return
  const projection = groundProjection('city')
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  const buildings = state.buildings.map(building => {
    const position = projectPoint(projection, building)
    const frame = sprites.building(building, state.day)
    const x = position.x * ART_CELL
    const sx = x - frame.anchorX
    const sy = position.y * ART_CELL - frame.anchorY
    left = Math.min(left, sx)
    top = Math.min(top, sy)
    right = Math.max(right, sx + frame.width)
    bottom = Math.max(bottom, sy + frame.height)
    return { frame, x, sx, sy, depth: footprintDepth(projection, building) }
  })
  const { ctx, canvas } = pixelCanvas(Math.ceil((right - left) * overviewDensity), Math.ceil((bottom - top) * overviewDensity))
  ctx.setTransform(overviewDensity, 0, 0, overviewDensity, -left * overviewDensity, -top * overviewDensity)
  buildings.sort((a, b) => a.depth - b.depth || b.x - a.x)
  for (const { frame, sx, sy } of buildings) {
    ctx.drawImage(frame.image, frame.x, frame.y, frame.width, frame.height, sx, sy, frame.width, frame.height)
  }
  return { canvas, left, top }
}

export class ArcanaOverview {
  private state?: GameState
  private buildingRevision = -1
  private roadRevision = -1
  private roadMap?: CityMap
  private roads: Partial<Record<ViewMode, RoadPaths>> = {}
  private dots: Partial<Record<ViewMode, Dots>> = {}
  private miniature?: BuildingLayer

  constructor(private readonly sprites: ArcanaSprites) {}

  prepare(state: GameState) {
    if (this.roadMap && this.roadMap !== state.map) {
      this.roadMap = undefined
      this.roads = {}
    }
    if (this.state === state && this.buildingRevision === state.revision) return
    this.state = state
    this.buildingRevision = state.revision
    this.dots = {}
    this.miniature = undefined
  }

  private roadPaths(state: GameState, mode: ViewMode) {
    const { map, roadRevision } = state
    if (map !== this.roadMap || roadRevision !== this.roadRevision) {
      this.roadMap = map
      this.roadRevision = roadRevision
      this.roads = {}
    }
    const previous = this.roads[mode]
    if (previous) return previous
    const paths: RoadPaths = new Map()
    map.tiles.forEach(({ road }, index) => {
      if (!road) return
      const point = { x: index % map.width, y: Math.floor(index / map.width) }
      traceRoad(paths, map, point, road.kind, mode)
    })
    this.roads[mode] = paths
    return paths
  }

  drawRoads(ctx: CanvasRenderingContext2D, state: GameState, mode: ViewMode, unit: number, tunnels: boolean) {
    const paths = this.roadPaths(state, mode)
    const minWidth = Math.min(ART_CELL * 2, (mode === 'plan' ? 1.25 : .9) / unit)
    drawRoadBorders(ctx, paths, minWidth)
    drawRoadSurfaces(ctx, paths, minWidth, mode)
    if (tunnels) drawTunnels(ctx, [paths.get('tunnel')])
  }

  drawMiniatures(ctx: CanvasRenderingContext2D, state: GameState, cutaway: boolean) {
    const layer = this.miniature ??= miniatureCity(state, this.sprites)
    if (!layer) return
    ctx.save()
    if (cutaway) ctx.globalAlpha = .22
    const { canvas, left, top } = layer
    ctx.drawImage(canvas, left, top, canvas.width / overviewDensity, canvas.height / overviewDensity)
    ctx.restore()
  }

  drawDots(ctx: CanvasRenderingContext2D, state: GameState, mode: ViewMode, unit: number, opacity: number) {
    const paths = this.dots[mode] ??= layOutDots(state, mode)
    const minimum = (mode === 'plan' ? 2.6 : 2.2) / unit
    ctx.save()
    ctx.globalAlpha = opacity
    for (const kind of markers) {
      const set = paths.get(kind)
      if (!set) continue
      ctx.lineCap = kind === 'industrial' || kind === 'civic' ? 'square' : 'round'
      for (const [path, size] of [[set.small, 7], [set.large, 11]] as const) {
        const width = Math.max(minimum, size)
        ctx.strokeStyle = '#1e2e2c'
        ctx.lineWidth = width + Math.max(1 / unit, 1.8)
        ctx.stroke(path)
        ctx.strokeStyle = planMarkers[kind].color
        ctx.lineWidth = width
        ctx.stroke(path)
      }
    }
    ctx.restore()
  }
}
