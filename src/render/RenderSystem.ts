import type { Bounds, Building, CityMap, Demolition, GameState, Overlay, Point, RenderPreview, Tool, TutorialHint, Vehicle } from '../sim/types'
import { utilityNetwork } from '../sim/UtilitySystem'
import { isMagicOverlay } from '../sim/MagicConfig'
import { isIndustryOverlay, naturalResources, productionRecipe } from '../sim/IndustryConfig'
import { resourceLayerColor } from '../sim/ResourceMap'
import { createIncidentCoverageReader } from '../sim/IncidentRouting'
import { tileAt } from '../sim/MapSystem'
import { CHUNK_SIZE, GroundCache } from './ArcanaGround'
import { ambientAt, animateDetail, pixelGlow, tintScene, type LightMode } from './ArcanaLight'
import { ArcanaOverview } from './ArcanaOverview'
import { drawTunnels } from './ArcanaRoads'
import { ArcanaSprites, ART_CELL } from './ArcanaSprites'
import { pixelCanvas, pixelSeed, Pixels, type SpriteFrame } from './PixelArt'
import { fitScale, footprintDepth, groundProjection, projectPoint, TILE_WIDTH, unprojectPoint, viewCorners, type Projection, type ViewMode } from './CameraProjection'
import { drawIncidentMarkers, previewServiceSite } from './IncidentArt'
import { drawTrafficFlow, trafficFlowPaths } from './RoadArt'
import { drawDemolition, drawPlayableBounds, drawPreview, drawRoadOrigin, drawSelection, drawZones, paintCoverageOverlay } from './SceneArt'
import { drawTutorialHint } from './TutorialArt'
import { drawUtilityLines } from './UtilityArt'
import { drawMagicBuildRange, drawMagicNetworks, drawMagicStatus, drawTowerRanges, paintEssence } from './MagicArt'
import { arcana } from './ArcanaPalette'

export type { ViewMode } from './CameraProjection'
export type { LightMode } from './ArcanaLight'

interface DrawOptions {
  overlay?: Overlay
  tool?: Tool
  preview?: RenderPreview
  lineOrigin?: Point
  tutorialHint?: TutorialHint
  selected?: Point
  vehicles?: readonly Vehicle[]
  congestion?: ReadonlyMap<number, number>
  demolitions?: readonly Demolition[]
  light?: LightMode
  roofCutaway?: boolean
  now?: number
}

interface Camera extends Point { zoom: number }
interface SceneItem {
  x: number
  y: number
  depth: number
  sprite?: SpriteFrame
  building?: Building
  vehicle?: Vehicle
  alpha?: number
}

function hasActivity(state: GameState, building?: Building) {
  if (!building || !productionRecipe(building)) return true
  return building.productionMode !== 'stopped' && (state.industry?.reports[building.id]?.rate ?? 0) > 0
}

const BASE_SCALE = TILE_WIDTH / 2
const MAX_ZOOM = 3
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const emptyCongestion: ReadonlyMap<number, number> = new Map()
const alphaMasks = new WeakMap<SpriteFrame, Uint8ClampedArray>()

function contains(sprite: SpriteFrame, localX: number, localY: number) {
  const x = Math.floor(localX + sprite.anchorX)
  const y = Math.floor(localY + sprite.anchorY)
  if (x < 0 || y < 0 || x >= sprite.width || y >= sprite.height) return false
  let mask = alphaMasks.get(sprite)
  if (!mask && sprite.image instanceof HTMLCanvasElement) {
    mask = sprite.image.getContext('2d')!.getImageData(sprite.x, sprite.y, sprite.width, sprite.height).data
    alphaMasks.set(sprite, mask)
  }
  return !mask || mask[(y * sprite.width + x) * 4 + 3] > 170
}

function spriteDraw(ctx: CanvasRenderingContext2D, sprite: SpriteFrame, x: number, y: number) {
  ctx.drawImage(sprite.image, sprite.x, sprite.y, sprite.width, sprite.height,
    Math.round(x) - sprite.anchorX, Math.round(y) - sprite.anchorY, sprite.width, sprite.height)
}

function actorDraw(p: Pixels, vehicle: Vehicle, x: number, y: number, now: number) {
  const left = Math.cos(vehicle.angle) - Math.sin(vehicle.angle) > 0 ? -1 : 1
  const phase = Math.floor(now / 160) % 2
  if (vehicle.kind === 'truck') {
    p.rect(x - 4, y - 4, 8, 4, '#503d2e')
    p.rect(x - 3, y - 6, 6, 4, '#a78151')
    p.rect(x - 3, y - 1, 2, 2, '#302c29')
    p.rect(x + 2, y - 1, 2, 2, '#302c29')
    p.rect(x + left * 5, y - 4, 3, 3, '#806045')
  } else {
    p.rect(x - 1, y - 5, 3, 4, vehicle.color)
    p.rect(x, y - 7, 2, 2, '#d8ab7c')
    p.rect(x - 1 + phase, y - 1, 2, 2, '#453b31')
  }
}

export class RenderSystem {
  private readonly ctx: CanvasRenderingContext2D
  private readonly ground = new GroundCache()
  private readonly sprites: ArcanaSprites
  private readonly mapArt: ArcanaOverview
  private readonly heat = pixelCanvas(1, 1)
  private mode: ViewMode = 'city'
  private camera: Camera = { x: 0, y: 0, zoom: 1 }
  private target: Camera = { ...this.camera }
  private cssWidth = 1
  private cssHeight = 1
  private dpr = 1
  private overview = false
  private map?: CityMap
  private lastFrame?: { state: GameState; stamp: string; preview?: RenderPreview; guide?: TutorialHint; selected?: Point; origin?: Point }
  private lastTime = 0
  private startedAt?: number
  private frameOrigin: Point = { x: 0, y: 0 }
  private scene: SceneItem[] = []
  private indexedState?: GameState
  private buildingRevision = -1
  private buildingsByChunk = new Map<number, Building[]>()
  private heatStamp = ''
  private traffic?: ReturnType<typeof trafficFlowPaths>
  private trafficStamp = -1

  constructor(private readonly canvas: HTMLCanvasElement, sprites = new ArcanaSprites()) {
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Canvas 2D を初期化できませんでした。')
    this.ctx = context
    this.sprites = sprites
    this.mapArt = new ArcanaOverview(sprites)
  }

  get zoomPercent() { return Math.max(1, Math.round(this.target.zoom * 100)) }

  getCamera() {
    const scale = BASE_SCALE * this.camera.zoom
    const corners = viewCorners(groundProjection(this.mode), this.camera, this.cssWidth / (2 * scale), this.cssHeight / (2 * scale))
    return { ...this.camera, corners, mode: this.mode }
  }

  setViewMode(mode: ViewMode) {
    if (this.mode === mode) return
    this.mode = mode
    if (this.overview) this.showOverview()
    else this.constrain()
  }

  resetCamera(state?: GameState) {
    this.map = state?.map ?? this.map
    this.resize()
    this.overview = false
    this.target = { ...(this.map?.center ?? { x: 30, y: 50 }), zoom: this.startingZoom() }
    this.constrain()
    this.camera = { ...this.target }
    this.lastFrame = undefined
  }

  private startingZoom() {
    const p = groundProjection(this.mode)
    return clamp(fitScale(p, 19, 19, this.cssWidth * .87, this.cssHeight * .70) / BASE_SCALE, .43, 1.12)
  }

  private overviewZoom() {
    if (!this.map) return .2
    const p = groundProjection(this.mode)
    return fitScale(p, this.map.width + 6, this.map.height + 6, this.cssWidth * .93,
      this.cssHeight * (this.cssWidth <= 680 ? .64 : .82)) / BASE_SCALE
  }

  showOverview() {
    if (!this.map) return
    this.overview = true
    this.target = { x: this.map.width / 2, y: this.map.height / 2, zoom: Math.min(MAX_ZOOM, this.overviewZoom()) }
  }

  focus(point: Point, resetZoom = false) {
    this.setCamera(point, this.overview || resetZoom ? this.startingZoom() : this.target.zoom)
  }

  focusGuide({ x, y, width, height }: Bounds, panelBottom: number) {
    const compact = this.cssWidth <= 680
    const bottom = compact ? this.cssHeight - 136 : this.cssHeight * .80
    const top = compact ? Math.min(panelBottom + 10, bottom - 48) : this.cssHeight * .20
    const projection = groundProjection(this.mode)
    const limit = fitScale(projection, width + 2, height + 2, this.cssWidth * (compact ? .86 : .57), bottom - top) / BASE_SCALE
    const zoom = clamp(Math.min(Math.max(this.startingZoom(), .92), limit), this.minZoom(), MAX_ZOOM)
    const offset = unprojectPoint(projection, { x: 0, y: (top + bottom - this.cssHeight) / (2 * BASE_SCALE * zoom) })
    this.setCamera({ x: x + width / 2 - offset.x, y: y + height / 2 - offset.y }, zoom)
  }

  private minZoom() { return Math.max(.006, Math.min(.24, this.overviewZoom())) }

  setCamera(point: Point, zoom = this.target.zoom) {
    this.overview = false
    this.target = { ...point, zoom: clamp(zoom, this.minZoom(), MAX_ZOOM) }
    this.constrain()
  }

  private constrain() {
    if (!this.map) return
    const pad = this.mode === 'city' ? 3 : 1
    this.target.x = clamp(this.target.x, -pad, this.map.width + pad)
    this.target.y = clamp(this.target.y, -pad, this.map.height + pad)
  }

  pan(dx: number, dy: number) {
    this.overview = false
    const scale = BASE_SCALE * this.camera.zoom
    const offset = unprojectPoint(groundProjection(this.mode), { x: dx / scale, y: dy / scale })
    this.target.x = this.camera.x - offset.x
    this.target.y = this.camera.y - offset.y
    this.constrain()
    this.camera.x = this.target.x
    this.camera.y = this.target.y
  }

  zoomBy(factor: number, clientX?: number, clientY?: number) {
    const zoom = clamp(this.target.zoom * factor, this.minZoom(), MAX_ZOOM)
    if (clientX === undefined || clientY === undefined) return this.setCamera(this.target, zoom)
    const rect = this.canvas.getBoundingClientRect()
    const offset = unprojectPoint(groundProjection(this.mode), {
      x: clientX - rect.left - this.cssWidth / 2, y: clientY - rect.top - this.cssHeight / 2,
    })
    const delta = (1 / this.camera.zoom - 1 / zoom) / BASE_SCALE
    this.setCamera({ x: this.camera.x + offset.x * delta, y: this.camera.y + offset.y * delta }, zoom)
  }

  screenToTile(clientX: number, clientY: number): Point | undefined {
    const rect = this.canvas.getBoundingClientRect()
    const scale = BASE_SCALE * this.camera.zoom
    const point = unprojectPoint(groundProjection(this.mode), {
      x: (clientX - rect.left - this.frameOrigin.x) / scale, y: (clientY - rect.top - this.frameOrigin.y) / scale,
    })
    const x = Math.floor(point.x)
    const y = Math.floor(point.y)
    if (!this.map || x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return
    return { x, y }
  }

  screenToBuilding(clientX: number, clientY: number): Point | undefined {
    if (this.mode !== 'city') return
    const rect = this.canvas.getBoundingClientRect()
    const artScale = BASE_SCALE * this.camera.zoom / ART_CELL
    const x = (clientX - rect.left - this.frameOrigin.x) / artScale
    const y = (clientY - rect.top - this.frameOrigin.y) / artScale
    for (let index = this.scene.length - 1; index >= 0; index--) {
      const item = this.scene[index]
      if (item.building && item.sprite && contains(item.sprite, x - item.x, y - item.y)) {
        return { x: item.building.x, y: item.building.y }
      }
    }
  }

  private resize() {
    const width = this.canvas.clientWidth
    const height = this.canvas.clientHeight
    const dpr = Math.min(1.8, window.devicePixelRatio || 1)
    if (!width || !height || (width === this.cssWidth && height === this.cssHeight && dpr === this.dpr)) return false
    this.cssWidth = width
    this.cssHeight = height
    this.dpr = dpr
    this.canvas.width = Math.round(width * dpr)
    this.canvas.height = Math.round(height * dpr)
    if (this.overview) this.showOverview()
    return true
  }

  private easeCamera(time: number) {
    const ease = 1 - Math.exp(-Math.min(70, Math.max(1, time - this.lastTime)) * .018)
    this.lastTime = time
    let moving = false
    for (const axis of ['x', 'y'] as const) {
      const delta = this.target[axis] - this.camera[axis]
      if (delta) moving = true
      this.camera[axis] += Math.abs(delta) < .0005 ? delta : delta * ease
    }
    const inverse = 1 / this.camera.zoom
    const difference = 1 / this.target.zoom - inverse
    if (Math.abs(difference) > .000001) moving = true
    this.camera.zoom = Math.abs(difference) < .00001 ? this.target.zoom : 1 / (inverse + difference * ease)
    return moving
  }

  private visibleBounds(map: CityMap, margin: number): Bounds {
    const scale = BASE_SCALE * this.camera.zoom
    const corners = viewCorners(groundProjection(this.mode), this.camera, this.cssWidth / (2 * scale), this.cssHeight / (2 * scale))
    const xs = corners.map(p => p.x)
    const ys = corners.map(p => p.y)
    const x = clamp(Math.floor(Math.min(...xs) - margin), 0, map.width - 1)
    const y = clamp(Math.floor(Math.min(...ys) - margin), 0, map.height - 1)
    return {
      x, y, width: clamp(Math.ceil(Math.max(...xs) + margin), x + 1, map.width) - x,
      height: clamp(Math.ceil(Math.max(...ys) + margin), y + 1, map.height) - y,
    }
  }

  private indexBuildings(state: GameState) {
    if (this.indexedState === state && this.buildingRevision === state.revision) return
    this.indexedState = state
    this.buildingRevision = state.revision
    this.buildingsByChunk.clear()
    const across = Math.ceil(state.map.width / CHUNK_SIZE)
    for (const building of state.buildings) {
      const id = Math.floor(building.y / CHUNK_SIZE) * across + Math.floor(building.x / CHUNK_SIZE)
      const items = this.buildingsByChunk.get(id)
      if (items) items.push(building)
      else this.buildingsByChunk.set(id, [building])
    }
  }

  private artPoint(point: Point) {
    return { x: (point.x - point.y) * ART_CELL, y: (point.x + point.y) * ART_CELL / 2 }
  }

  private structureItems(state: GameState, view: Bounds, cutaway: boolean): SceneItem[] {
    this.indexBuildings(state)
    const across = Math.ceil(state.map.width / CHUNK_SIZE)
    const entries: SceneItem[] = []
    const projection = groundProjection('city')
    for (let y = Math.floor(view.y / CHUNK_SIZE); y * CHUNK_SIZE < view.y + view.height; y++) {
      for (let x = Math.floor(view.x / CHUNK_SIZE); x * CHUNK_SIZE < view.x + view.width; x++) {
        for (const building of this.buildingsByChunk.get(y * across + x) ?? []) {
          if (building.x + building.width < view.x || building.y + building.height < view.y ||
            building.x > view.x + view.width || building.y > view.y + view.height) continue
          const point = this.artPoint(building)
          entries.push({ ...point, building, sprite: this.sprites.building(building, state.day),
            alpha: cutaway ? .22 : 1, depth: footprintDepth(projection, building) })
        }
      }
    }
    return entries
  }

  private worldTransform(p: Projection, scale: number) {
    const { dpr, frameOrigin: origin } = this
    this.ctx.setTransform(p.a * scale * dpr, p.b * scale * dpr, p.c * scale * dpr, p.d * scale * dpr, origin.x * dpr, origin.y * dpr)
  }

  private screenTransform() { this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0) }

  private artTransform(scale: number) {
    const { dpr, frameOrigin: origin } = this
    const factor = scale * dpr / ART_CELL
    this.ctx.setTransform(factor, 0, 0, factor, origin.x * dpr, origin.y * dpr)
  }

  private inFrame(x: number, y: number, artScale: number, pad = 0) {
    const sx = this.frameOrigin.x + x * artScale
    const sy = this.frameOrigin.y + y * artScale
    return sx >= -pad && sy >= -pad && sx <= this.cssWidth + pad && sy <= this.cssHeight + pad
  }

  private stampHeat(state: GameState, overlay: Exclude<Overlay, 'none' | 'traffic'>, area: Bounds, congestion?: ReadonlyMap<number, number>) {
    const resourceOverview = isIndustryOverlay(overlay) && overlay.startsWith('resource-') && overlay !== 'resource-exhausted'
    const stride = resourceOverview ? Math.max(1, Math.ceil(Math.sqrt(area.width * area.height / 45_000))) : 1
    const width = Math.ceil(area.width / stride), height = Math.ceil(area.height / stride)
    const key = [overlay, state.revision, state.day, area.x, area.y, area.width, area.height].join(':')
    if (this.heatStamp !== key) {
      this.heatStamp = key
      this.heat.canvas.width = width
      this.heat.canvas.height = height
      if (isMagicOverlay(overlay)) paintEssence(this.heat.ctx, state, overlay, area)
      else if (overlay === 'resource-exhausted') {
        const seen = new Set<number>()
        this.heat.ctx.fillStyle = '#ed795cd9'
        for (const kind of naturalResources) for (const key of Object.keys(state.industry?.deposits[kind] ?? {})) {
          const index = Number(key)
          const x = index % state.map.width - area.x, y = Math.floor(index / state.map.width) - area.y
          if (x < 0 || x >= width || y < 0 || y >= height || seen.has(index)) continue
          seen.add(index)
          if (resourceLayerColor(state, index, overlay)) this.heat.ctx.fillRect(x, y, 1, 1)
        }
      } else if (isIndustryOverlay(overlay) && overlay.startsWith('industry-')) {
        for (const building of state.buildings) {
          const x = building.x - area.x, y = building.y - area.y
          if (x + building.width <= 0 || x >= width || y + building.height <= 0 || y >= height) continue
          const color = resourceLayerColor(state, building.y * state.map.width + building.x, overlay)
          if (!color) continue
          this.heat.ctx.fillStyle = color
          this.heat.ctx.fillRect(x, y, building.width, building.height)
        }
      }
      else if (isIndustryOverlay(overlay)) {
        for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
          const x = area.x + Math.min(area.width - 1, col * stride + Math.floor(stride / 2))
          const y = area.y + Math.min(area.height - 1, row * stride + Math.floor(stride / 2))
          const color = resourceLayerColor(state, y * state.map.width + x, overlay)
          if (!color) continue
          this.heat.ctx.fillStyle = color
          this.heat.ctx.fillRect(col, row, 1, 1)
        }
      }
      else paintCoverageOverlay(this.heat.ctx, state, overlay, congestion, area)
    }
    this.ctx.imageSmoothingEnabled = false
    this.ctx.drawImage(this.heat.canvas, 0, 0, area.width / stride, area.height / stride, area.x, area.y, area.width, area.height)
  }

  private drawGrid(map: CityMap, area: Bounds, near: boolean) {
    if (!near) return
    const { ctx } = this
    const x = area.x
    const y = area.y
    const right = Math.min(map.width, x + area.width)
    const bottom = Math.min(map.height, y + area.height)
    ctx.beginPath()
    for (let col = x; col <= right; col++) { ctx.moveTo(col, y); ctx.lineTo(col, bottom) }
    for (let row = y; row <= bottom; row++) { ctx.moveTo(x, row); ctx.lineTo(right, row) }
    ctx.strokeStyle = '#eee3ae60'
    ctx.lineWidth = .022
    ctx.stroke()
  }

  private servicePreview(state: GameState, preview?: RenderPreview) {
    const site = previewServiceSite(preview)
    if (!site) return
    const read = createIncidentCoverageReader(state, site.facility, site.origin)
    this.ctx.fillStyle = site.facility === 'hospital' ? '#e38d7470' : '#987eac70'
    const range = site.facility === 'hospital' ? 18 : 16
    for (let y = Math.max(0, site.origin.y - range); y < Math.min(state.map.height, site.origin.y + range + 1); y++) {
      for (let x = Math.max(0, site.origin.x - range); x < Math.min(state.map.width, site.origin.x + range + 1); x++) {
        if (read({ x, y }) > 0) this.ctx.fillRect(x + .08, y + .08, .84, .84)
      }
    }
  }

  private ghost(state: GameState, preview: RenderPreview) {
    if (!preview.points.length || !preview.construction) return
    const origin = preview.points[0]
    const kind = preview.building?.kind ?? preview.facility ?? preview.zone
    if (!kind) return
    const building = preview.building ?? {
      ...origin, kind, density: 'low', level: 1, variant: (origin.x + origin.y) % 6,
      width: Math.max(...preview.points.map(p => p.x)) - origin.x + 1,
      height: Math.max(...preview.points.map(p => p.y)) - origin.y + 1,
      occupants: 0, capacity: 0, condition: 1, builtAt: state.day, readyAt: state.day,
    }
    const position = this.artPoint(building)
    this.ctx.globalAlpha = .58
    this.ctx.filter = preview.valid ? 'sepia(.28) hue-rotate(68deg)' : 'sepia(.7) saturate(2) hue-rotate(324deg)'
    spriteDraw(this.ctx, this.sprites.building(building, Math.max(state.day, building.readyAt)), position.x, position.y)
    this.ctx.filter = 'none'
    this.ctx.globalAlpha = 1
  }

  draw(state: GameState, options: DrawOptions = {}) {
    const now = options.now ?? performance.now()
    this.startedAt ??= now
    const resized = this.resize()
    if (state.map !== this.map) this.resetCamera(state)
    const moving = this.easeCamera(now)
    const overlay = options.overlay ?? 'none'
    const tool = options.tool ?? 'select'
    const scale = BASE_SCALE * this.camera.zoom
    const view = this.visibleBounds(state.map, 6)
    const chunksNeeded = Math.ceil((view.width + CHUNK_SIZE - 1) / CHUNK_SIZE) * Math.ceil((view.height + CHUNK_SIZE - 1) / CHUNK_SIZE)
    const detailed = this.mode === 'city' && scale >= 9 && chunksNeeded <= 32
    const timeSlice = Math.floor(now / (detailed ? 87 : 300))
    const stamp = [state.revision, state.day, state.roadRevision, state.incidents?.revision, this.camera.x, this.camera.y, this.camera.zoom,
      this.mode, overlay, tool, timeSlice, options.light, options.roofCutaway, detailed].join(':')
    const previous = this.lastFrame
    if (!resized && !moving && previous?.state === state && previous.stamp === stamp && previous.preview === options.preview &&
      previous.guide === options.tutorialHint && previous.origin === options.lineOrigin && previous.selected === options.selected) return
    if (previous?.state !== state) {
      this.heatStamp = ''
      this.traffic = undefined
    }
    this.lastFrame = { state, stamp, preview: options.preview, guide: options.tutorialHint, origin: options.lineOrigin, selected: options.selected }
    this.ground.prepare(state)
    this.mapArt.prepare(state)

    const { ctx } = this
    const p = groundProjection(this.mode)
    const center = projectPoint(p, this.camera)
    this.frameOrigin = {
      x: Math.round((this.cssWidth / 2 - center.x * scale) * this.dpr) / this.dpr,
      y: Math.round((this.cssHeight / 2 - center.y * scale) * this.dpr) / this.dpr,
    }
    const unit = scale / ART_CELL
    const ambient = ambientAt(options.light ?? 'auto', now - this.startedAt)
    this.screenTransform()
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#2b3c3a'
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight)
    this.worldTransform(p, scale)
    ctx.fillStyle = '#172a2b'
    ctx.fillRect(.65, .85, state.map.width, state.map.height)
    ctx.strokeStyle = '#9c8866'
    ctx.lineWidth = .18
    ctx.strokeRect(0, 0, state.map.width, state.map.height)
    this.scene = []

    const chunks = detailed ? this.ground.chunks(state, view) : []
    if (detailed) {
      this.artTransform(scale)
      const pixel = new Pixels(ctx)
      for (const { ground } of chunks) ctx.drawImage(ground.canvas, ground.x, ground.y)
      const tick = Math.floor(now / 170)
      for (const { ground } of chunks) {
        for (const water of ground.water) {
          const point = this.artPoint({ x: water.x + .5, y: water.y + .5 })
          if (!this.inFrame(point.x, point.y, unit, 12)) continue
          const slide = (tick + water.x * 5 + water.y * 3) % 13
          if (slide < 9) pixel.rect(point.x - 5 + slide, point.y + slide * .32, 3 + slide % 3, 1, '#8ec1b86e')
        }
      }
    } else {
      ctx.drawImage(this.ground.overviewTexture(state), 0, 0)
    }

    this.worldTransform(p, scale)
    if (detailed) drawZones(ctx, state.map, view)
    if (overlay !== 'none' && overlay !== 'traffic' && (!isMagicOverlay(overlay) || overlay.startsWith('essence-'))) {
      const x = Math.floor(view.x / 12) * 12
      const y = Math.floor(view.y / 12) * 12
      const bounds = detailed ? {
        x, y, width: Math.min(state.map.width, Math.ceil((view.x + view.width) / 12) * 12) - x,
        height: Math.min(state.map.height, Math.ceil((view.y + view.height) / 12) * 12) - y,
      } : { x: 0, y: 0, width: state.map.width, height: state.map.height }
      this.stampHeat(state, overlay, bounds, options.congestion)
    }
    if (overlay === 'manaRange') drawTowerRanges(ctx, state)
    if (options.preview?.construction) drawMagicBuildRange(ctx, options.preview)
    const tunnels = tool === 'road' || overlay === 'traffic'
    if (detailed) this.servicePreview(state, options.preview)
    this.artTransform(scale)
    if (detailed) {
      // Lay down every border before any surface so adjoining chunks share the road.
      for (const { road: { art } } of chunks) {
        if (art) ctx.drawImage(art.border, art.x, art.y)
      }
      for (const { road: { art } } of chunks) {
        if (art) ctx.drawImage(art.surface, art.x, art.y)
      }
      if (tunnels) drawTunnels(ctx, chunks.map(({ road }) => road.tunnel))
    } else {
      this.mapArt.drawRoads(ctx, state, this.mode, unit, tunnels)
    }
    this.worldTransform(p, scale)
    if (overlay === 'traffic') {
      if (!this.traffic || now - this.trafficStamp > 350) {
        this.trafficStamp = now
        this.traffic = trafficFlowPaths(state.map, options.congestion ?? emptyCongestion, state.roadRevision)
      }
      drawTrafficFlow(ctx, this.traffic)
    }
    if (tool === 'zone' || tool === 'bulldoze') this.drawGrid(state.map, view, detailed || scale > 12)

    if (detailed) {
      this.artTransform(scale)
      this.scene = this.structureItems(state, view, !!options.roofCutaway)
      for (const { ground } of chunks) {
        for (const site of ground.scenery) {
          const tile = tileAt(state.map, site)
          if (tile?.road || tile?.building !== undefined || tile?.zone) continue
          if (tile?.terrain === 'forest' && tile.forest < .18 && (site.kind === 'pine' || site.kind === 'oak' || site.kind === 'willow')) continue
          const pos = this.artPoint({ x: site.x + .5, y: site.y + .5 })
          if (!this.inFrame(pos.x, pos.y, unit, 48)) continue
          const sway = site.kind === 'rock' || site.kind === 'ore' ? 0 : Math.round(Math.sin(now / 750 + site.sway * 72))
          this.scene.push({ x: pos.x + sway, y: pos.y, depth: (site.x + site.y + 1) / 2,
            sprite: this.sprites.scenery(site.kind, site.variant) })
        }
      }
      for (const vehicle of options.vehicles ?? []) {
        const pos = this.artPoint(vehicle)
        if (this.inFrame(pos.x, pos.y, unit, 14)) this.scene.push({ ...pos, depth: (vehicle.x + vehicle.y) / 2, vehicle })
      }
      this.scene.sort((a, b) => a.depth - b.depth || b.x - a.x)
      const pixel = new Pixels(ctx)
      for (const item of this.scene) {
        const { x, y, sprite } = item
        ctx.globalAlpha = item.alpha ?? 1
        if (sprite) {
          spriteDraw(ctx, sprite, x, y)
          if (unit >= .65 && sprite.motions.length && hasActivity(state, item.building)) {
            for (const motion of sprite.motions) animateDetail(pixel, motion, x + motion.x - sprite.anchorX, y + motion.y - sprite.anchorY, now)
          }
        } else if (item.vehicle) actorDraw(pixel, item.vehicle, x, y, now)
      }
      ctx.globalAlpha = 1
    } else if (this.mode === 'city') {
      this.artTransform(scale)
      this.mapArt.drawMiniatures(ctx, state, !!options.roofCutaway)
    }

    this.screenTransform()
    tintScene(ctx, this.cssWidth, this.cssHeight, ambient)
    if (this.mode === 'plan') {
      this.mapArt.drawPlanIcons(ctx, state, this.frameOrigin, scale, this.dpr)
    } else if (!detailed) {
      const fadeStart = 5 + ambient.glow
      const dotOpacity = options.roofCutaway ? .75 : clamp((fadeStart - scale) / (fadeStart - 2.4), 0, 1)
      if (dotOpacity > 0) {
        this.artTransform(scale)
        this.mapArt.drawCityDots(ctx, state, unit, dotOpacity)
      }
    }
    if (detailed && ambient.glow > .04) {
      this.artTransform(scale)
      const pixel = new Pixels(ctx)
      const covered = (item: SceneItem, index: number, x: number, y: number) => {
        for (let other = index + 1; other < this.scene.length; other++) {
          const above = this.scene[other]
          if (above.depth - item.depth > 7) break
          if (above.sprite && (above.alpha ?? 1) > .5 && Math.abs(above.x - x) < 100 && contains(above.sprite, x - above.x, y - above.y)) return true
        }
        return false
      }
      for (const { road } of chunks) {
        for (const lamp of road.lights) {
          if (this.inFrame(lamp.x, lamp.y, unit, 8)) pixelGlow(pixel, { x: lamp.x, y: lamp.y - 5, color: '#f6c275' }, ambient.glow * .9)
        }
        for (const node of road.magic) {
          if (this.inFrame(node.x, node.y, unit, 8)) pixelGlow(pixel, { ...node, color: '#c392f8', radius: 1 }, ambient.glow * .74)
        }
      }
      this.scene.forEach((item, index) => {
        const { sprite } = item
        if (!sprite || (item.alpha ?? 1) < .5) return
        const glow = ambient.glow * (sprite.lights.length && hasActivity(state, item.building) ? 1 : .30)
        for (const light of sprite.lights) {
          const x = item.x + light.x - sprite.anchorX
          const y = item.y + light.y - sprite.anchorY
          if (this.inFrame(x, y, unit, 8) && !covered(item, index, x, y)) pixelGlow(pixel, { ...light, x, y }, glow)
        }
      })
      if (state.map.layout === 'diorama') {
        const network = utilityNetwork(state)
        for (const point of network.lines('powerLine')) {
          const pos = this.artPoint({ x: point.x + .5 + (timeSlice % 5) / 9, y: point.y + .5 })
          if (this.inFrame(pos.x, pos.y, unit) && (point.x + point.y + timeSlice) % 5 === 0 && network.activeLine('powerLine', point)) {
            pixelGlow(pixel, { ...pos, color: '#c6a0ee', radius: 1 }, ambient.glow * .72)
          }
        }
      }
    }

    this.worldTransform(p, scale)
    drawPlayableBounds(ctx, state.map, false, tool === 'terrain', scale)
    if (overlay === 'manaNetwork') drawMagicNetworks(ctx, state)
    else if (tool === 'power' || overlay === 'power') drawUtilityLines(ctx, state, 'powerLine', true)
    if (state.map.layout === 'diorama' && (tool === 'water' || overlay === 'water')) drawUtilityLines(ctx, state, 'waterPipe', true)
    if (isMagicOverlay(overlay) && (overlay === 'manaShortage' || overlay.startsWith('manaSupply-'))) drawMagicStatus(ctx, state, overlay, view)
    if (isIndustryOverlay(overlay) && overlay.startsWith('industry-')) {
      ctx.lineWidth = Math.max(.06, 1.3 / scale)
      for (const building of state.buildings) {
        if (building.x + building.width < view.x || building.y + building.height < view.y || building.x > view.x + view.width || building.y > view.y + view.height) continue
        const color = resourceLayerColor(state, building.y * state.map.width + building.x, overlay)
        if (!color) continue
        ctx.strokeStyle = color
        ctx.strokeRect(building.x + .06, building.y + .06, building.width - .12, building.height - .12)
      }
    }
    const incident = overlay === 'health' ? 'hospital' : overlay === 'crime' ? 'police' : undefined
    if (incident) drawIncidentMarkers(ctx, state, p, incident)
    for (const effect of options.demolitions ?? []) drawDemolition(ctx, effect, now)
    if (options.selected) drawSelection(ctx, state, options.selected)
    if (options.tutorialHint) drawTutorialHint(ctx, options.tutorialHint)
    if (options.preview) drawPreview(ctx, options.preview)
    else if (options.lineOrigin) drawRoadOrigin(ctx, options.lineOrigin)
    if (detailed && options.preview) {
      this.artTransform(scale)
      this.ghost(state, options.preview)
    }

    if (overlay === 'none' && tool === 'select') {
      this.screenTransform()
      ctx.font = '600 12px system-ui, sans-serif'
      ctx.textAlign = 'center'
      for (const landmark of state.map.landmarks) {
        if (landmark.kind === 'land' && scale > 20) continue
        const point = projectPoint(p, landmark)
        const x = this.frameOrigin.x + point.x * scale
        const y = this.frameOrigin.y + point.y * scale
        if (x < 30 || x > this.cssWidth - 30 || y < 20 || y > this.cssHeight - 20) continue
        ctx.fillStyle = ambient.glow > .45 ? '#f1dbab' : arcana.ink
        ctx.strokeStyle = ambient.glow > .45 ? '#212e36b0' : '#d7d6adad'
        ctx.lineWidth = 3
        ctx.strokeText(landmark.name, x, y)
        ctx.fillText(landmark.name, x, y)
      }
    }
  }
}
