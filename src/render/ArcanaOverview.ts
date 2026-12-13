import { isZoneKind } from '../sim/config'
import type { CityMap, GameState, Point } from '../sim/types'
import { ART_CELL, type ArcanaSprites } from './ArcanaSprites'
import { drawRoadBorders, drawRoadSurfaces, drawTunnels, traceRoad, type RoadPaths } from './ArcanaRoads'
import { footprintDepth, groundProjection, projectPoint, type ViewMode } from './CameraProjection'
import { pixelCanvas } from './PixelArt'
import { planIconKinds, planIconSprite, type PlanIconDetail, type PlanIconKind } from './PlanIcons'

const distantColors: Record<PlanIconKind, string> = {
  residential: '#d1f1ab',
  commercial: '#8bdbf2',
  industrial: '#ffc575',
  civic: '#eed0fc',
}
type BuildingMark = Point & { kind: PlanIconKind; large: boolean }
type DotPaths = { small: Path2D; large: Path2D }
type Dots = Map<PlanIconKind, DotPaths>
type BuildingLayer = { canvas: HTMLCanvasElement; left: number; top: number }
const overviewDensity = .25

function layOutCityDots(marks: readonly BuildingMark[]): Dots {
  const paths: Dots = new Map()
  const projection = groundProjection('city')
  for (const mark of marks) {
    const { kind, large } = mark
    let group = paths.get(kind)
    if (!group) {
      group = { small: new Path2D(), large: new Path2D() }
      paths.set(kind, group)
    }
    const path = large ? group.large : group.small
    const center = projectPoint(projection, mark)
    const x = center.x * ART_CELL
    const y = center.y * ART_CELL
    path.moveTo(x - .04, y)
    path.lineTo(x + .04, y)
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
  private marks?: BuildingMark[]
  private cityDots?: Dots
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
    this.marks = undefined
    this.cityDots = undefined
    this.miniature = undefined
  }

  private buildingMarks(state: GameState) {
    return this.marks ??= state.buildings.map(({ x, y, width, height, kind }) => ({
      x: x + width / 2, y: y + height / 2,
      kind: isZoneKind(kind) ? kind : 'civic',
      large: width > 1 || height > 1,
    }))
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

  drawPlanIcons(ctx: CanvasRenderingContext2D, state: GameState, origin: Point, scale: number, dpr: number) {
    const sizes = [.92, 1.25].map(ratio => {
      const width = Math.min(22, Math.max(3, scale * ratio))
      const detail: PlanIconDetail = width >= 10 ? 'full' : width >= 5.5 ? 'compact' : 'tiny'
      return { width: Math.round(width * dpr), detail }
    })
    const { width, height } = ctx.canvas
    const screenScale = scale * dpr
    const left = origin.x * dpr
    const top = origin.y * dpr
    ctx.save()
    // Align the sprites to whole device pixels at fractional zoom levels.
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.imageSmoothingEnabled = false
    for (const mark of this.buildingMarks(state)) {
      const { width: size, detail } = sizes[mark.large ? 1 : 0]
      const x = Math.round(left + mark.x * screenScale - size / 2)
      const y = Math.round(top + mark.y * screenScale - size / 2)
      if (x + size <= 0 || y + size <= 0 || x >= width || y >= height) continue
      ctx.drawImage(planIconSprite(mark.kind, detail), x, y, size, size)
    }
    ctx.restore()
  }

  drawCityDots(ctx: CanvasRenderingContext2D, state: GameState, unit: number, opacity: number) {
    const paths = this.cityDots ??= layOutCityDots(this.buildingMarks(state))
    const minimum = 2.2 / unit
    ctx.save()
    ctx.globalAlpha = opacity
    for (const kind of planIconKinds) {
      const set = paths.get(kind)
      if (!set) continue
      ctx.lineCap = kind === 'industrial' || kind === 'civic' ? 'square' : 'round'
      for (const [path, size] of [[set.small, 7], [set.large, 11]] as const) {
        const width = Math.max(minimum, size)
        ctx.strokeStyle = '#1e2e2c'
        ctx.lineWidth = width + Math.max(1 / unit, 1.8)
        ctx.stroke(path)
        ctx.strokeStyle = distantColors[kind]
        ctx.lineWidth = width
        ctx.stroke(path)
      }
    }
    ctx.restore()
  }
}
