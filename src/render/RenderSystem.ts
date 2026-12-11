import type { Bounds, CityMap, Demolition, GameState, Overlay, Point, RenderPreview, Tool, TutorialHint, Vehicle } from '../sim/types'
import { CITY_PALETTE } from '../visual/CityPalette'
import { buildingHitBounds, drawBuilding } from './BuildingArt'
import { fitScale, footprintDepth, groundProjection, hitsRaisedFootprint, projectPoint, unprojectPoint, viewCorners, type ViewMode } from './CameraProjection'
import { drawIncidentMarkers, drawIncidentReach, paintIncidentReach, previewServiceSite, type ServiceSite } from './IncidentArt'
import { drawRoads, drawTrafficFlow, drawTunnels, drawVehicle, trafficFlowPaths } from './RoadArt'
import {
  drawDemolition, drawLandmarkLabels, drawPlayableBounds, drawPreview, drawRoadOrigin, drawSelection, drawZones, paintCoverageOverlay,
} from './SceneArt'
import { drawFlora, drawMapTray, drawTerrain, SEA_COLOR, TABLE_COLOR } from './TerrainArt'
import { drawTutorialHint } from './TutorialArt'
import { drawUtilityLines } from './UtilityArt'

export type { ViewMode } from './CameraProjection'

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
  now?: number
}

interface Camera extends Point { zoom: number }
interface Texture { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }
interface Pulse extends Point { width: number; height: number; time: number; road?: boolean }
interface RaisedBuilding { tile: Point; bounds: NonNullable<ReturnType<typeof buildingHitBounds>> }
interface ServicePreview { site: ServiceSite; map: CityMap; revision: number; day: number; affected: Path2D }

const MIN_ZOOM = 0.55
const MAX_ZOOM = 2.55
const MAX_TEXTURE_EDGE = 2560
const STRUCTURE_PADDING = 5
const TERRAIN_PADDING = 12
const CITY_ELEVATION = unprojectPoint(groundProjection('city'), { x: 0, y: -1 })
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const noCongestion: ReadonlyMap<number, number> = new Map()

function createTexture(): Texture {
  const canvas = document.createElement('canvas')
  return { canvas, ctx: canvas.getContext('2d')! }
}

function resetTexture(texture: Texture, width: number, height: number, resolution: number, padding = 0) {
  const scale = Math.min(resolution, Math.floor(MAX_TEXTURE_EDGE / (Math.max(width, height) + padding * 2)))
  const pixelWidth = (width + padding * 2) * scale
  const pixelHeight = (height + padding * 2) * scale
  if (texture.canvas.width !== pixelWidth || texture.canvas.height !== pixelHeight) {
    texture.canvas.width = pixelWidth
    texture.canvas.height = pixelHeight
  }
  texture.ctx.setTransform(scale, 0, 0, scale, padding * scale, padding * scale)
  texture.ctx.clearRect(-padding, -padding, width + padding * 2, height + padding * 2)
  return texture.ctx
}

function buildStamp(state: GameState) {
  return state.buildings.map(building => {
    const ready = state.day >= building.readyAt
    const constructionStage = ready ? 0 : Math.floor(5 * (state.day - building.builtAt) / Math.max(1, building.readyAt - building.builtAt))
    return [
      building.id, building.level, building.density, building.width, building.height, building.variant,
      ready, constructionStage, building.condition > 0.62, building.entrance?.x, building.entrance?.y,
    ].join(',')
  }).join(';')
}

function paintBuildPulse(ctx: CanvasRenderingContext2D, pulse: Pulse, now: number) {
  const amount = (now - pulse.time) / 820
  if (amount < 0 || amount >= 1) return
  ctx.save()
  ctx.globalAlpha = (1 - amount) * 0.76
  ctx.strokeStyle = pulse.road ? CITY_PALETTE.paper : '#dcad69'
  ctx.lineWidth = pulse.road ? 0.038 : 0.052
  if (pulse.road) {
    ctx.beginPath()
    ctx.arc(pulse.x + 0.5, pulse.y + 0.5, 0.095 + 0.31 * amount, 0, Math.PI * 2)
    ctx.stroke()
  } else {
    ctx.beginPath()
    const grow = amount * 0.27
    ctx.roundRect(pulse.x - grow, pulse.y - grow, pulse.width + 2 * grow, pulse.height + 2 * grow, 0.14 + grow)
    ctx.stroke()
    ctx.globalAlpha *= 0.28
    ctx.fillStyle = CITY_PALETTE.paper
    ctx.fill()
  }
  ctx.restore()
}

/** Canvas renderer keeps static terrain and urban scenery in separate raster caches. */
export class RenderSystem {
  private readonly ctx: CanvasRenderingContext2D
  private readonly terrain = createTexture()
  private readonly scene = createTexture()
  private readonly structures = createTexture()
  private readonly tunnels = createTexture()
  private readonly heatmap = createTexture()
  private readonly serviceReach = createTexture()
  private servicePreview?: ServicePreview
  private mode: ViewMode = 'plan'
  private textureMode?: ViewMode
  private raisedBuildings: RaisedBuilding[] = []
  private camera: Camera = { x: 30, y: 25, zoom: 1 }
  private target: Camera = { ...this.camera }
  private overview = false
  private map?: CityMap
  private cleanState?: GameState
  private terrainRevision = -1
  private urbanRevision = -1
  private roadsRevision = -1
  private lastRoadTiles: boolean[] = []
  private lastBuildings = new Map<number, boolean>()
  private constructionStamp = ''
  private examinedDay = -1
  private pulses: Pulse[] = []
  private heatMode: Overlay = 'none'
  private heatRevision = -1
  private heatIncidentRevision = -1
  private heatDay = -1
  private heatStamp = 0
  private trafficLines?: ReturnType<typeof trafficFlowPaths>
  private trafficStamp = 0
  private cssWidth = 1
  private cssHeight = 1
  private baseScale = 27
  private dpr = 1
  private lastTime = 0
  private lastTool?: Tool
  private lastPreview?: RenderPreview
  private lastLineOrigin?: Point
  private lastTutorialHint?: TutorialHint
  private lastSelected?: Point
  private lastOverlay?: Overlay
  private drewEffects = false

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Canvas 2D を初期化できませんでした。')
    this.ctx = ctx
  }

  get zoomPercent() {
    return Math.round(this.target.zoom * 100)
  }

  getCamera() {
    const { x, y, zoom } = this.camera
    const scale = this.baseScale * zoom
    const corners = viewCorners(groundProjection(this.mode), this.camera, this.cssWidth / (2 * scale), this.cssHeight / (2 * scale))
    const xs = corners.map(point => point.x)
    const ys = corners.map(point => point.y)
    return { x, y, zoom, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), corners, mode: this.mode }
  }

  setViewMode(mode: ViewMode) {
    if (mode === this.mode) return
    this.mode = mode
    if (this.overview) this.showOverview()
    else this.constrainCamera()
  }

  resetCamera(state?: GameState) {
    const map = state?.map ?? this.map
    this.map = map
    this.overview = false
    this.resize()
    this.target = { ...(map?.center ?? { x: 30, y: 25 }), zoom: this.startingZoom() }
    this.constrainCamera()
    this.camera = { ...this.target }
    this.lastTool = undefined
  }

  private startingZoom() {
    const map = this.map
    if (map?.layout === 'diorama') {
      const scale = fitScale(groundProjection(this.mode), 20, 20, this.cssWidth * 0.84, this.cssHeight * 0.81)
      return clamp(scale / this.baseScale, 0.55, MAX_ZOOM)
    }
    return map?.purchasedParcels && map.playable.width <= 16 ? 1.8 : 1
  }

  private overviewZoom() {
    const map = this.map
    if (!map) return MIN_ZOOM
    const compact = this.cssWidth <= 680
    const scale = fitScale(groundProjection(this.mode), map.width + 4, map.height + 4,
      this.cssWidth * 0.88, this.cssHeight * (compact ? 0.66 : 0.82))
    return Math.min(scale / this.baseScale, MAX_ZOOM)
  }

  showOverview() {
    if (!this.map) return
    this.overview = true
    this.target = { x: this.map.width / 2, y: this.map.height / 2, zoom: this.overviewZoom() }
  }

  focus(point: Point, resetZoom = false) {
    this.setCamera(point, this.overview || resetZoom ? this.startingZoom() : this.target.zoom)
  }

  focusGuide({ x, y, width, height }: Bounds, panelBottom: number) {
    const compact = this.cssWidth <= 680
    const bottom = compact ? this.cssHeight - 138 : this.cssHeight * .77
    const top = compact ? Math.min(panelBottom + 12, bottom - 48) : this.cssHeight * .23
    const projection = groundProjection(this.mode)
    const scaleLimit = fitScale(projection, width + 1, height + 1, this.cssWidth * (compact ? .88 : .52), bottom - top)
    const zoom = clamp(Math.min(Math.max(this.startingZoom(), 1), scaleLimit / this.baseScale),
      Math.min(MIN_ZOOM, this.overviewZoom()), MAX_ZOOM)
    const offset = unprojectPoint(projection, { x: 0, y: ((top + bottom - this.cssHeight) / 2) / (this.baseScale * zoom) })
    this.setCamera({ x: x + width / 2 - offset.x, y: y + height / 2 - offset.y }, zoom)
  }

  setCamera(point: Point, zoom = this.target.zoom) {
    this.overview = false
    this.target = { ...point, zoom: clamp(zoom, Math.min(MIN_ZOOM, this.overviewZoom()), MAX_ZOOM) }
    this.constrainCamera()
  }

  pan(dx: number, dy: number) {
    this.overview = false
    const scale = this.baseScale * this.camera.zoom
    const offset = unprojectPoint(groundProjection(this.mode), { x: dx / scale, y: dy / scale })
    this.target.x -= offset.x
    this.target.y -= offset.y
    this.constrainCamera()
  }

  zoomBy(factor: number, clientX?: number, clientY?: number) {
    const zoom = clamp(this.target.zoom * factor, Math.min(MIN_ZOOM, this.overviewZoom()), MAX_ZOOM)
    if (clientX === undefined || clientY === undefined) {
      this.setCamera(this.target, zoom)
      return
    }
    const anchor = this.viewportPoint(clientX, clientY)
    const delta = (1 / this.target.zoom - 1 / zoom) / this.baseScale
    const offset = unprojectPoint(groundProjection(this.mode), { x: anchor.x * delta, y: anchor.y * delta })
    this.setCamera({ x: this.target.x + offset.x, y: this.target.y + offset.y }, zoom)
  }

  screenToTile(clientX: number, clientY: number): Point | undefined {
    const point = this.groundPoint(clientX, clientY)
    const x = Math.floor(point.x)
    const y = Math.floor(point.y)
    if (!this.map || x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return
    return { x, y }
  }

  screenToBuilding(clientX: number, clientY: number): Point | undefined {
    if (this.mode !== 'city') return
    const point = this.groundPoint(clientX, clientY)
    for (let i = this.raisedBuildings.length - 1; i >= 0; i -= 1) {
      const { tile, bounds } = this.raisedBuildings[i]
      if (hitsRaisedFootprint(point, CITY_ELEVATION, bounds, bounds.elevation)) return tile
    }
  }

  private viewportPoint(clientX: number, clientY: number): Point {
    const rect = this.canvas.getBoundingClientRect()
    return { x: clientX - rect.left - this.cssWidth / 2, y: clientY - rect.top - this.cssHeight / 2 }
  }

  private groundPoint(clientX: number, clientY: number): Point {
    const point = this.viewportPoint(clientX, clientY)
    const scale = this.baseScale * this.camera.zoom
    const offset = unprojectPoint(groundProjection(this.mode), { x: point.x / scale, y: point.y / scale })
    return { x: this.camera.x + offset.x, y: this.camera.y + offset.y }
  }

  private constrainCamera() {
    if (!this.map) return
    const scale = this.baseScale * this.target.zoom
    const corners = viewCorners(groundProjection(this.mode), { x: 0, y: 0 }, this.cssWidth / (2 * scale), this.cssHeight / (2 * scale))
    const margin = this.mode === 'city' ? 8 : 4
    const limitX = clamp(Math.max(...corners.map(point => point.x)) - margin, 0, this.map.width / 2)
    const limitY = clamp(Math.max(...corners.map(point => point.y)) - margin, 0, this.map.height / 2)
    this.target.x = clamp(this.target.x, limitX, this.map.width - limitX)
    this.target.y = clamp(this.target.y, limitY, this.map.height - limitY)
  }

  private resize() {
    const width = this.canvas.clientWidth
    const height = this.canvas.clientHeight
    const dpr = Math.min(1.85, window.devicePixelRatio || 1)
    if (!width || !height) return false
    if (width === this.cssWidth && height === this.cssHeight && dpr === this.dpr) return false
    this.cssWidth = width
    this.cssHeight = height
    this.dpr = dpr
    this.baseScale = clamp(Math.min(width / 49, height / 31), 18, 30)
    this.canvas.width = Math.round(width * dpr)
    this.canvas.height = Math.round(height * dpr)
    if (this.overview) this.showOverview()
    else this.constrainCamera()
    return true
  }

  private stepCamera(delta: number) {
    let moving = false
    const ease = 1 - Math.exp(-Math.max(0.005, delta) * 19)
    for (const axis of ['x', 'y'] as const) {
      const difference = this.target[axis] - this.camera[axis]
      if (!difference) continue
      moving = true
      this.camera[axis] += Math.abs(difference) < 0.001 ? difference : difference * ease
    }
    const distance = 1 / this.target.zoom - 1 / this.camera.zoom
    if (distance) {
      moving = true
      this.camera.zoom = Math.abs(distance) < 0.00001 ? this.target.zoom : 1 / (1 / this.camera.zoom + distance * ease)
    }
    return moving
  }

  private updateTextures(state: GameState, now: number) {
    const replaced = state !== this.cleanState
    const { map } = state
    let refreshed = false
    if (replaced || state.terrainRevision !== this.terrainRevision) {
      const margin = map.layout === 'diorama' ? 0 : TERRAIN_PADDING
      const ctx = resetTexture(this.terrain, map.width, map.height, 26, margin)
      drawTerrain(ctx, map, state.seed, margin)
      this.terrainRevision = state.terrainRevision
      refreshed = true
    }

    const roadsChanged = replaced || this.roadsRevision !== state.roadRevision
    if (roadsChanged) {
      const currentRoadTiles = map.tiles.map(tile => Boolean(tile.road))
      if (!replaced) {
        for (let index = 0; index < currentRoadTiles.length; index += 1) {
          if (currentRoadTiles[index] && !this.lastRoadTiles[index]) {
            this.pulses.push({ x: index % map.width, y: Math.floor(index / map.width), width: 1, height: 1, time: now, road: true })
          }
        }
      }
      this.lastRoadTiles = currentRoadTiles
      const ctx = resetTexture(this.tunnels, map.width, map.height, 20)
      drawTunnels(ctx, map)
      this.trafficLines = undefined
      this.roadsRevision = state.roadRevision
    }

    const stateChanged = replaced || state.revision !== this.urbanRevision
    const dateChanged = state.day !== this.examinedDay
    const modeChanged = this.textureMode !== this.mode
    if (!stateChanged && !dateChanged && !roadsChanged && !refreshed && !modeChanged) return refreshed

    const stamp = buildStamp(state)
    const sceneChanged = roadsChanged || stateChanged || refreshed || modeChanged
    const elevation = this.mode === 'city' ? CITY_ELEVATION : undefined
    if (sceneChanged) {
      const ctx = resetTexture(this.scene, map.width, map.height, 32)
      drawZones(ctx, map)
      if (!elevation) drawFlora(ctx, map, state.seed)
      drawRoads(ctx, map)
    }
    if (sceneChanged || stamp !== this.constructionStamp) {
      const ctx = resetTexture(this.structures, map.width, map.height, 34, STRUCTURE_PADDING)
      if (elevation) drawFlora(ctx, map, state.seed, elevation)
      const projection = groundProjection(this.mode)
      const buildings = state.buildings.map(building => ({ building, depth: footprintDepth(projection, building) }))
      buildings.sort((a, b) => a.depth - b.depth || a.building.id - b.building.id)
      const previous = this.lastBuildings
      const current = new Map<number, boolean>()
      const raised: RaisedBuilding[] = []
      for (const { building } of buildings) {
        const ready = building.readyAt <= state.day
        current.set(building.id, ready)
        if (!replaced && (!previous.has(building.id) || previous.get(building.id) !== ready)) {
          this.pulses.push({ x: building.x, y: building.y, width: building.width, height: building.height, time: now })
        }
        drawBuilding(ctx, building, { day: state.day, time: now / 1000, elevation })
        const bounds = elevation ? buildingHitBounds(building, state.day) : undefined
        if (bounds) raised.push({ tile: { x: building.x, y: building.y }, bounds })
      }
      this.raisedBuildings = raised
      this.lastBuildings = current
      this.constructionStamp = stamp
      refreshed = true
    }
    if (replaced) {
      this.pulses = []
      this.heatMode = 'none'
      this.heatRevision = -1
    }
    this.examinedDay = state.day
    this.urbanRevision = state.revision
    this.textureMode = this.mode
    this.cleanState = state
    return refreshed
  }

  private updateHeatmap(state: GameState, overlay: Overlay, options: DrawOptions, now: number) {
    if (overlay === 'none' || overlay === 'traffic') return false
    const incident = overlay === 'health' || overlay === 'crime'
    const incidentRevision = incident ? state.incidents?.revision ?? -1 : -1
    const daily = incident || (state.map.layout === 'diorama' && ['water', 'power', 'pollution'].includes(overlay))
    const day = daily ? state.day : Math.floor(state.day / 7)
    if (this.heatMode === overlay && this.heatRevision === state.revision && this.heatDay === day && this.heatIncidentRevision === incidentRevision &&
        (overlay !== 'pollution' || now - this.heatStamp < 1600)) return false
    const { map } = state
    const ctx = resetTexture(this.heatmap, map.width, map.height, 1)
    paintCoverageOverlay(ctx, state, overlay, options.congestion)
    this.heatMode = overlay
    this.heatRevision = state.revision
    this.heatIncidentRevision = incidentRevision
    this.heatDay = day
    this.heatStamp = now
    return true
  }

  private updateServicePreview(state: GameState, preview?: RenderPreview) {
    const site = previewServiceSite(preview)
    const current = this.servicePreview
    if (!site) {
      this.servicePreview = undefined
      return current !== undefined
    }
    const { map, revision, day } = state
    if (current && current.map === map && current.revision === revision && current.day === day
      && current.site.facility === site.facility && current.site.origin.x === site.origin.x && current.site.origin.y === site.origin.y) return false
    const ctx = resetTexture(this.serviceReach, map.width, map.height, 1)
    const affected = paintIncidentReach(ctx, state, site)
    this.servicePreview = { site, map, revision, day, affected }
    return true
  }

  draw(state: GameState, options: DrawOptions = {}) {
    const now = options.now ?? performance.now()
    const delta = clamp((now - this.lastTime) / 1000, 0, 0.09)
    this.lastTime = now
    if (this.map !== state.map) this.resetCamera(state)
    const resized = this.resize()
    const moved = this.stepCamera(delta)
    const texturesUpdated = this.updateTextures(state, now)
    const { ctx } = this
    const { map } = state
    const overlay = options.overlay ?? 'none'
    const tool = options.tool ?? 'select'
    const heatUpdated = this.updateHeatmap(state, overlay, options, now)
    const reachUpdated = this.updateServicePreview(state, options.preview)
    this.pulses = this.pulses.filter(pulse => now - pulse.time < 820)
    const hasEffects = !!(this.pulses.length || options.demolitions?.length || options.vehicles?.length || overlay === 'traffic')
    const changed = this.lastTool !== tool || this.lastPreview !== options.preview || this.lastSelected !== options.selected ||
      this.lastOverlay !== overlay || this.lastTutorialHint !== options.tutorialHint || this.lastLineOrigin !== options.lineOrigin
    if (!resized && !moved && !texturesUpdated && !heatUpdated && !reachUpdated && !changed && !hasEffects && !this.drewEffects) return
    this.lastTool = tool
    this.lastPreview = options.preview
    this.lastLineOrigin = options.lineOrigin
    this.lastTutorialHint = options.tutorialHint
    this.lastSelected = options.selected
    this.lastOverlay = overlay
    this.drewEffects = hasEffects

    const { x, y, zoom } = this.camera
    const projection = groundProjection(this.mode)
    const scale = this.baseScale * zoom
    const center = projectPoint(projection, this.camera)
    const offsetX = this.cssWidth / 2 - center.x * scale
    const offsetY = this.cssHeight / 2 - center.y * scale
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    const diorama = map.layout === 'diorama'
    ctx.fillStyle = diorama ? TABLE_COLOR : SEA_COLOR
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    const pixelsPerTile = scale * this.dpr
    ctx.setTransform(
      projection.a * pixelsPerTile, projection.b * pixelsPerTile,
      projection.c * pixelsPerTile, projection.d * pixelsPerTile,
      offsetX * this.dpr, offsetY * this.dpr,
    )
    ctx.imageSmoothingEnabled = true
    if (diorama) drawMapTray(ctx, map, this.mode === 'city'
      ? { x: -CITY_ELEVATION.x, y: -CITY_ELEVATION.y } : { x: 0.2, y: 0.5 })
    const margin = diorama ? 0 : TERRAIN_PADDING
    ctx.drawImage(this.terrain.canvas, -margin, -margin, map.width + margin * 2, map.height + margin * 2)
    if (overlay !== 'none' && overlay !== 'traffic' && overlay !== 'density') {
      ctx.drawImage(this.heatmap.canvas, 0, 0, map.width, map.height)
    }
    if (this.servicePreview) ctx.drawImage(this.serviceReach.canvas, 0, 0, map.width, map.height)
    ctx.drawImage(this.scene.canvas, 0, 0, map.width, map.height)
    drawPlayableBounds(ctx, map, tool !== 'select' && tool !== 'transit' && tool !== 'terrain', tool === 'terrain', scale)

    if (overlay === 'traffic') {
      ctx.drawImage(this.tunnels.canvas, 0, 0, map.width, map.height)
      if (!this.trafficLines || now - this.trafficStamp > 240) {
        this.trafficLines = trafficFlowPaths(map, options.congestion ?? noCongestion)
        this.trafficStamp = now
      }
      drawTrafficFlow(ctx, this.trafficLines)
    }
    if (tool === 'road' && overlay !== 'traffic') ctx.drawImage(this.tunnels.canvas, 0, 0, map.width, map.height)
    drawLandmarkLabels(ctx, map, zoom, scale)

    const halfWidth = this.cssWidth / (2 * scale) + 1
    const halfHeight = this.cssHeight / (2 * scale) + 1
    for (const vehicle of options.vehicles ?? []) {
      const position = projectPoint(projection, { x: vehicle.x - x, y: vehicle.y - y })
      if (Math.abs(position.x) <= halfWidth && Math.abs(position.y) <= halfHeight) drawVehicle(ctx, vehicle)
    }
    if (this.servicePreview) {
      const { affected, site } = this.servicePreview
      drawIncidentReach(ctx, affected, site.facility)
    }
    ctx.drawImage(this.structures.canvas, -STRUCTURE_PADDING, -STRUCTURE_PADDING,
      map.width + STRUCTURE_PADDING * 2, map.height + STRUCTURE_PADDING * 2)
    if (diorama) {
      drawUtilityLines(ctx, state, 'powerLine', tool === 'power' || overlay === 'power')
      if (tool === 'water' || overlay === 'water') drawUtilityLines(ctx, state, 'waterPipe', true)
    }
    if (overlay === 'density') ctx.drawImage(this.heatmap.canvas, 0, 0, map.width, map.height)
    const incidentOverlay = overlay === 'health' ? 'hospital' : overlay === 'crime' ? 'police' : undefined
    if (incidentOverlay) drawIncidentMarkers(ctx, state, projection, incidentOverlay)
    for (const pulse of this.pulses) paintBuildPulse(ctx, pulse, now)
    for (const demolition of options.demolitions ?? []) drawDemolition(ctx, demolition, now)
    if (options.selected) drawSelection(ctx, state, options.selected)
    if (options.tutorialHint) drawTutorialHint(ctx, options.tutorialHint)
    if (options.preview) drawPreview(ctx, options.preview)
    else if (options.lineOrigin) drawRoadOrigin(ctx, options.lineOrigin)
  }
}
