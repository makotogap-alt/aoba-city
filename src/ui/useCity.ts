import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { createExampleCity } from '../sim/ExampleCity'
import { GameSystem } from '../sim/GameSystem'
import { TrafficSystem } from '../sim/TrafficSystem'
import { GAME_CONFIG, ROADS } from '../sim/config'
import { deserializeGame, loadGame, MAX_SAVE_SIZE, saveGame, serializeGame } from '../sim/SaveSystem'
import { DEFAULT_MAP_SIZE, type MapSize } from '../sim/MapSystem'
import { occupiedPoints, planBuilding } from '../sim/BuildingSystem'
import { isGenerator, MAGIC_GENERATORS, type MagicFacilityKind } from '../sim/MagicConfig'
import { extractionSites } from '../sim/ManaResources'
import { PRODUCTION_RECIPES, productionRecipe, type ResourceId } from '../sim/IndustryConfig'
import { resourceSites } from '../sim/ResourceMap'
import type { MaterialLine } from '../sim/IndustryState'
import { RenderSystem } from '../render/RenderSystem'
import type { LightMode } from '../render/RenderSystem'
import type {
  ActionResult, Demolition, Density, Direction, FacilityKind, Overlay, Point,
  RenderPreview, RoadKind, Signal, Speed, Tool, TutorialHint, UtilityKind, ZoneKind,
} from '../sim/types'
import { toolList } from './catalog'

export type Side = 'inspect' | 'city' | 'finances' | 'population' | 'civic' | 'magic' | 'resources' | 'settings' | 'help'
type ZoneMode = 'rectangle' | 'brush' | 'building'
type RoadMode = 'build' | 'upgrade'
type PowerItem = 'power' | 'powerLine' | 'farm' | MagicFacilityKind
type WaterItem = 'water' | 'sewage' | 'waterPipe'
type Message = { text: string; ok: boolean; id: number }
type PointerDrag = { id: number; startClient: Point; moved: boolean }
type BuildDrag = PointerDrag & {
  kind: 'build'; start: Point; last: Point; points: Map<string, Point>;
}
type PanDrag = PointerDrag & { kind: 'pan'; client: Point; inspectOnClick: boolean }
type Gesture = BuildDrag | PanDrag

const pointKey = ({ x, y }: Point) => `${x}:${y}`
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const rectangle = (a: Point, b: Point) => {
  const points: Point[] = []
  for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) points.push({ x, y })
  }
  return points
}
const brushTo = (points: Map<string, Point>, from: Point, to: Point, brush: number) => {
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1)
  const radius = brush - 1
  for (let step = 0; step <= steps; step++) {
    const x = Math.round(from.x + (to.x - from.x) * step / steps)
    const y = Math.round(from.y + (to.y - from.y) * step / steps)
    for (const point of rectangle({ x: x - radius, y: y - radius }, { x: x + radius, y: y + radius })) {
      points.set(pointKey(point), point)
    }
  }
}

export function useCity(initialSpeed: Speed = 1, inputBlocked = false) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const model = useRef<GameSystem | null>(null)
  const renderer = useRef<RenderSystem | null>(null)
  const traffic = useRef<TrafficSystem | null>(null)
  const tutorialHint = useRef<TutorialHint | undefined>(undefined)
  const tutorialSaves = useRef(new WeakMap<GameSystem, number>())
  const inAcademy = useRef(false)
  const beforeAcademy = useRef<GameSystem | null>(null)
  const academySaver = useRef<(() => boolean) | undefined>(undefined)
  const learningActions = useRef(new Set<string>())
  const blocked = useRef(inputBlocked)
  blocked.current = inputBlocked
  const savePending = useRef(false)
  const exampleReturn = useRef<{
    city: GameSystem; speed: Speed; saved: boolean; camera?: { x: number; y: number; zoom: number };
  } | null>(null)
  if (!model.current) model.current = new GameSystem()
  if (!traffic.current) traffic.current = new TrafficSystem()

  const [, setRevision] = useState(0)
  const refresh = () => setRevision(revision => revision + 1)
  const [speed, setSpeed] = useState<Speed>(initialSpeed)
  const [tool, setTool] = useState<Tool>('select')
  const [side, setSide] = useState<Side | null>(null)
  const [selected, setSelected] = useState<Point | null>(null)
  const [overlay, setOverlay] = useState<Overlay>('none')
  const [zoneKind, setZoneKind] = useState<ZoneKind>('residential')
  const [density, setDensity] = useState<Density>('auto')
  const [zoneMode, setZoneMode] = useState<ZoneMode>('rectangle')
  const [brush, setBrush] = useState(1)
  const [roadKind, selectRoadKind] = useState<RoadKind>('street')
  const [roadMode, setRoadMode] = useState<RoadMode>('build')
  const [roadSpeed, setRoadSpeed] = useState(ROADS.street.speed)
  const [direction, setDirection] = useState<Direction>('both')
  const [signal, setSignal] = useState<Signal>('auto')
  const [facility, setFacility] = useState<FacilityKind>('park')
  const [industryFacility, setIndustryFacility] = useState<FacilityKind>('loggingCamp')
  const [activeResource, setActiveResource] = useState<ResourceId>('timber')
  const [powerItem, setPowerChoice] = useState<PowerItem>('manaFire')
  const [waterItem, setWaterChoice] = useState<WaterItem>('water')
  const [removeLine, setRemoveLine] = useState(false)
  const [lineOrigin, setLineOrigin] = useState<Point | null>(null)
  const [estimate, setEstimate] = useState<{ cost?: number; valid: boolean; manaQuality?: number; resourceQuality?: number; materials?: MaterialLine[]; detail?: string } | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  const [zoom, setZoom] = useState(100)
  const [grabbing, setGrabbing] = useState(false)
  const [moveMode, setMoveMode] = useState(false)
  const [light, setLight] = useState<LightMode>('auto')
  const [roofCutaway, setRoofCutaway] = useState(false)
  const [scenic, setScenic] = useState(false)
  const [isExample, setIsExample] = useState(false)
  const [isAcademy, setIsAcademy] = useState(false)
  const [savedWithResidents, setSavedWithResidents] = useState(false)
  const canBuild = tool !== 'select' && tool !== 'terrain' && tool !== 'transit'

  const gesture = useRef<Gesture | null>(null)
  const lineAnchor = useRef<Point | null>(null)
  const preview = useRef<RenderPreview | undefined>(undefined)
  const effects = useRef<Demolition[]>([])
  const keys = useRef(new Set<string>())
  const spaceDragged = useRef(false)
  const view = useRef({ speed, tool, selected, overlay, light, roofCutaway, scenic })
  view.current = { speed, tool, selected, overlay, light, roofCutaway, scenic }

  const setRoadKind = (kind: RoadKind) => {
    selectRoadKind(kind)
    setRoadSpeed(ROADS[kind].speed)
    clearPreview()
  }
  function clearPreview() {
    preview.current = undefined
    setEstimate(null)
  }
  function endDrag() {
    const id = gesture.current?.id
    gesture.current = null
    setGrabbing(false)
    if (id !== undefined && canvas.current?.hasPointerCapture(id)) canvas.current.releasePointerCapture(id)
  }
  function clearGesture() {
    endDrag()
    lineAnchor.current = null
    setLineOrigin(null)
    clearPreview()
  }
  function toggleMoveMode() {
    endDrag()
    clearPreview()
    setMoveMode(previous => !previous)
  }
  function chooseTool(next: Tool) {
    if (next === 'terrain' && model.current!.state.map.layout === 'diorama') return
    clearGesture()
    setMoveMode(false)
    setRemoveLine(false)
    setTool(next)
    setSelected(null)
    if (side === 'inspect') setSide(null)
  }
  function openResource(resource: ResourceId) {
    setActiveResource(resource)
    if (inAcademy.current && !learningActions.current.has('resource:' + resource)) {
      learningActions.current.add('resource:' + resource)
      refresh()
    }
    setSide('resources')
  }
  function choosePowerItem(item: PowerItem) {
    clearGesture()
    setRemoveLine(false)
    setPowerChoice(item)
  }
  function chooseWaterItem(item: WaterItem) {
    clearGesture()
    setRemoveLine(false)
    setWaterChoice(item)
  }
  function toggleSide(next: Side) {
    setSide(current => current === next ? null : next)
  }
  function toggleScenic() {
    chooseTool('select')
    setSide(null)
    setRoofCutaway(false)
    setOverlay('none')
    setScenic(value => !value)
  }
  function toast(result: ActionResult) {
    setMessage({ text: result.message, ok: result.ok, id: performance.now() })
    if (result.ok) refresh()
  }
  function replaceCity(next: GameSystem, savedLocally = false) {
    model.current = next
    setSavedWithResidents(savedLocally && next.state.metrics.population > 0)
    traffic.current?.reset()
    renderer.current?.resetCamera(next.state)
    setZoom(renderer.current?.zoomPercent ?? 100)
    setSelected(null)
    setSide(null)
    setSpeed(1)
    setTool('select')
    setMoveMode(false)
    setRoofCutaway(false)
    setOverlay('none')
    effects.current = []
    learningActions.current.clear()
    tutorialHint.current = undefined
    clearGesture()
    refresh()
  }
  function openExample() {
    if (exampleReturn.current || inAcademy.current) return
    exampleReturn.current = {
      city: model.current!, speed, saved: savedWithResidents, camera: renderer.current?.getCamera(),
    }
    replaceCity(createExampleCity())
    setIsExample(true)
  }
  function openAcademy(next: GameSystem) {
    if (!inAcademy.current) {
      beforeAcademy.current = exampleReturn.current?.city ?? model.current
      exampleReturn.current = null
      setIsExample(false)
    }
    inAcademy.current = true
    setIsAcademy(true)
    replaceCity(next)
    setSpeed(0)
    setLight('day')
    setScenic(false)
  }
  function leaveAcademy() {
    if (!inAcademy.current) return
    const previous = beforeAcademy.current
    beforeAcademy.current = null
    inAcademy.current = false
    setIsAcademy(false)
    if (previous) replaceCity(previous)
    setSpeed(0)
    setScenic(false)
    setLight('auto')
  }
  function advanceAcademy(days: number) {
    if (!inAcademy.current) return
    setSpeed(0)
    model.current!.advance(days, traffic.current?.averageCongestion)
    refresh()
  }
  function leaveExample() {
    const previous = exampleReturn.current
    if (!previous) return
    exampleReturn.current = null
    replaceCity(previous.city, previous.saved)
    if (previous.camera) renderer.current?.setCamera(previous.camera, previous.camera.zoom)
    setSpeed(previous.speed)
    setIsExample(false)
    const url = new URL(window.location.href)
    if (url.searchParams.get('view') === 'example' && url.protocol.startsWith('http')) {
      url.searchParams.delete('view')
      window.history.replaceState(null, '', url)
    }
  }
  const save = async () => {
    if (inAcademy.current) {
      const ok = academySaver.current?.() ?? false
      toast({ ok, message: ok ? '学園の進捗を保存しました。' : '学園の進捗を保存できませんでした。' })
      return ok
    }
    if (exampleReturn.current) { toast({ ok: false, message: '保存するには元の街に戻ってください。' }); return false }
    if (savePending.current) return false
    savePending.current = true
    const current = model.current!
    const result = await saveGame(current.state)
    savePending.current = false
    if (result.ok) tutorialSaves.current.set(current, (tutorialSaves.current.get(current) ?? 0) + 1)
    if (model.current !== current) return false
    if (result.ok && current.state.metrics.population > 0) setSavedWithResidents(true)
    toast(result)
    return result.ok
  }
  const load = async () => {
    if (inAcademy.current) return false
    const current = model.current
    const state = await loadGame()
    if (current !== model.current) return false
    if (!state) { toast({ ok: false, message: '保存データを読み込めませんでした。' }); return false }
    replaceCity(new GameSystem(state), true)
    toast({ ok: true, message: `${state.name}を読み込みました。` })
    return true
  }
  const exportSave = () => {
    if (inAcademy.current) return
    const data = new Blob([serializeGame(model.current!.state)], { type: 'application/json' })
    const url = URL.createObjectURL(data)
    const link = document.createElement('a')
    link.href = url
    link.download = `${model.current!.state.name}-${model.current!.state.day}.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const importSave = async (file: File) => {
    if (inAcademy.current) return
    try {
      if (file.size > MAX_SAVE_SIZE) throw new Error('size')
      const state = deserializeGame(await file.text())
      if (!state) throw new Error('data')
      if (inAcademy.current) return
      replaceCity(new GameSystem(state))
      toast({ ok: true, message: `${state.name}を読み込みました。` })
    } catch {
      toast({ ok: false, message: '有効なセーブデータを選択してください。' })
    }
  }
  const newCity = (seed: number, size: MapSize = DEFAULT_MAP_SIZE) => {
    if (!inAcademy.current) replaceCity(new GameSystem(seed, 'diorama', size))
  }
  const cameraCenter = (point: Point, resetZoom = false) => renderer.current?.focus(point, resetZoom)
  function recordMotion(action: 'pan' | 'zoom') {
    if (!inAcademy.current || learningActions.current.has(action)) return
    learningActions.current.add(action)
    refresh()
  }
  const zoomBy = (factor: number, x?: number, y?: number) => {
    const before = renderer.current?.zoomPercent
    renderer.current?.zoomBy(factor, x, y)
    if (before !== renderer.current?.zoomPercent) recordMotion('zoom')
    setZoom(renderer.current?.zoomPercent ?? 100)
  }
  const resetCamera = () => {
    renderer.current?.resetCamera(model.current!.state)
    setZoom(renderer.current?.zoomPercent ?? 100)
  }
  const showMapOverview = () => {
    renderer.current?.showOverview()
    setZoom(renderer.current?.zoomPercent ?? 100)
  }

  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(null), 3000)
    return () => clearTimeout(timer)
  }, [message])

  useEffect(() => {
    if (!canvas.current) return
    const surface = canvas.current
    const render = new RenderSystem(surface)
    renderer.current = render
    render.resetCamera(model.current!.state)
    let frame = 0
    let last = performance.now()
    let elapsed = 0
    let daySince = 0
    let shownZoom = render.zoomPercent
    setZoom(shownZoom)
    const draw = (time: number) => {
      const seconds = Math.min(.075, Math.max(0, (time - last) / 1000))
      last = time
      const state = view.current
      const city = model.current!
      const flow = traffic.current!
      const panX = Number(keys.current.has('a') || keys.current.has('ArrowLeft')) -
        Number(keys.current.has('d') || keys.current.has('ArrowRight'))
      const panY = Number(keys.current.has('w') || keys.current.has('ArrowUp')) -
        Number(keys.current.has('s') || keys.current.has('ArrowDown'))
      if (!blocked.current && (panX || panY)) {
        render.pan(panX * seconds * 460, panY * seconds * 460)
        if (seconds > 0) recordMotion('pan')
      }
      flow.advance(city.state, seconds, state.speed)
      if (state.speed) {
        elapsed += seconds * 1000 * state.speed
        const days = Math.floor(elapsed / GAME_CONFIG.millisecondsPerDay)
        if (days) {
          elapsed -= days * GAME_CONFIG.millisecondsPerDay
          city.advance(days, flow.averageCongestion)
          daySince += days
          if (daySince >= (state.speed === 4 ? 2 : 1)) {
            daySince = 0
            refresh()
          }
        }
      }
      if (effects.current.length) effects.current = effects.current.filter(effect => time - effect.time < 850)
      render.draw(city.state, {
        overlay: state.overlay, tool: state.tool, preview: preview.current, selected: state.scenic ? undefined : state.selected ?? undefined,
        tutorialHint: state.scenic ? undefined : tutorialHint.current, lineOrigin: lineAnchor.current ?? undefined,
        vehicles: flow.cars, congestion: flow.congestion, demolitions: effects.current, now: time,
        light: state.light, roofCutaway: state.roofCutaway,
      })
      if (shownZoom !== render.zoomPercent) {
        shownZoom = render.zoomPercent
        setZoom(shownZoom)
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    const wheel = (event: WheelEvent) => {
      if (blocked.current) return
      event.preventDefault()
      const before = render.zoomPercent
      render.zoomBy(Math.exp(-Math.max(-250, Math.min(250, event.deltaY)) * .0016), event.clientX, event.clientY)
      if (before !== render.zoomPercent) recordMotion('zoom')
    }
    surface.addEventListener('wheel', wheel, { passive: false })
    return () => {
      cancelAnimationFrame(frame)
      surface.removeEventListener('wheel', wheel)
      renderer.current = null
    }
  }, [])

  const keyboard = useRef({ save, chooseTool, clearGesture, zoomBy, resetCamera, toggleScenic })
  keyboard.current = { save, chooseTool, clearGesture, zoomBy, resetCamera, toggleScenic }
  useEffect(() => {
    const pressed = (event: KeyboardEvent) => {
      if (blocked.current) return
      if (event.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return
      if (event.target instanceof HTMLButtonElement && (event.key === ' ' || event.key === 'Enter')) return
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      if ((event.metaKey || event.ctrlKey) && key === 's') {
        event.preventDefault()
        keyboard.current.save()
        return
      }
      if (event.metaKey || event.altKey || event.ctrlKey) return
      if (['w', 'a', 's', 'd', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(key)) {
        event.preventDefault()
        keys.current.add(key)
        return
      }
      if (event.repeat) return
      if (key === ' ') {
        event.preventDefault()
        keys.current.add(' ')
        spaceDragged.current = false
      }
      if (key === 'Escape') {
        if (view.current.scenic) keyboard.current.toggleScenic()
        else keyboard.current.chooseTool('select')
        setSide(null)
      }
      if (key === 'h') keyboard.current.toggleScenic()
      if (key === '+' || key === '=') keyboard.current.zoomBy(1.2)
      if (key === '-') keyboard.current.zoomBy(1 / 1.2)
      if (key === '0') keyboard.current.resetCamera()
      const matched = toolList.find(item => item.key.toLowerCase() === key)
      if (matched && !view.current.scenic) keyboard.current.chooseTool(matched.id)
    }
    const released = (event: KeyboardEvent) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      if (keys.current.delete(key) && key === ' ' && !spaceDragged.current) setSpeed(previous => previous ? 0 : 1)
    }
    const blur = () => keys.current.clear()
    window.addEventListener('keydown', pressed)
    window.addEventListener('keyup', released)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', pressed)
      window.removeEventListener('keyup', released)
      window.removeEventListener('blur', blur)
    }
  }, [])

  const tileAt = (x: number, y: number) => renderer.current?.screenToTile(x, y)
  const options = { kind: roadKind, speed: roadSpeed, direction, signal }
  const current = model.current
  const modern = current.state.map.layout === 'diorama'
  const utility: UtilityKind | undefined = tool === 'power' && powerItem === 'powerLine' ? 'powerLine'
    : modern && tool === 'water' && waterItem === 'waterPipe' ? 'waterPipe' : undefined
  const selectedFacility: FacilityKind = tool === 'power' && powerItem !== 'powerLine' ? powerItem
    : tool === 'water' ? waterItem === 'sewage' ? 'sewage' : 'water' : tool === 'industry' ? industryFacility : facility
  const plotPoints = (point: Point, drag: BuildDrag | null) => {
    if (tool === 'zone' && zoneMode === 'brush') {
      if (drag) return Array.from(drag.points.values())
      const points = new Map<string, Point>()
      brushTo(points, point, point, brush)
      return Array.from(points.values())
    }
    return rectangle(drag?.start ?? point, point)
  }

  function updatePreview(point: Point, drag: BuildDrag | null) {
    if (utility) {
      const origin = lineAnchor.current ?? drag?.start ?? point
      const plan = current.utilityLine(origin, point, utility, removeLine, false)
      preview.current = { points: plan.points, valid: plan.ok, tool, origin, utility }
      setEstimate({ cost: plan.cost, valid: plan.ok })
    } else if (tool === 'road') {
      const origin = lineAnchor.current ?? drag?.start ?? point
      const plan = current.roadLine(origin, point, options, false)
      const tile = current.state.map.tiles[point.y * current.state.map.width + point.x]
      const upgrade = roadMode === 'upgrade'
      const valid = upgrade ? Boolean(tile?.road) : plan.ok
      preview.current = { points: upgrade ? [point] : plan.points, valid, tool, origin }
      const road = tile?.road
      const cost = upgrade && road ? Math.max(0, ROADS[options.kind].cost - ROADS[road.kind].cost) : plan.cost
      setEstimate({ cost, valid })
    } else if (tool === 'zone' && zoneMode !== 'building') {
      const points = plotPoints(point, drag)
      const plan = current.zone(points, zoneKind, density, false)
      preview.current = { points, valid: plan.ok, tool, zone: zoneKind }
      setEstimate({ cost: plan.cost, valid: plan.ok })
    } else if (tool === 'zone' || tool === 'power' || tool === 'water' || tool === 'facility' || tool === 'industry') {
      const kind = tool === 'zone' ? zoneKind : selectedFacility
      const plan = planBuilding(current.state, point, kind, density)
      preview.current = {
        points: plan.points ?? [point], valid: plan.ok, tool,
        zone: tool === 'zone' ? zoneKind : undefined,
        facility: tool === 'zone' ? undefined : selectedFacility,
        construction: true,
        building: plan.building,
      }
      const generator = isGenerator(kind) ? MAGIC_GENERATORS[kind] : undefined
      const sites = generator && plan.building ? extractionSites(current.state, plan.building, generator.attribute, generator.range) : undefined
      const manaQuality = sites?.length ? sites.reduce((sum, site) => sum + site.quality, 0) / sites.length : undefined
      const recipe = productionRecipe({ kind })
      const rule = recipe && PRODUCTION_RECIPES[recipe]
      const deposits = rule && rule.source && plan.building ? resourceSites(current.state, plan.building, rule.source, rule.range ?? 0) : undefined
      const resourceQuality = deposits ? deposits.reduce((sum, site) => sum + site.quality, 0) / Math.max(1, deposits.length) : undefined
      setEstimate({ cost: plan.cost, valid: plan.ok, manaQuality, resourceQuality, materials: plan.materials, detail: plan.message })
    } else if (tool === 'bulldoze') {
      const points = plotPoints(point, drag)
      const plan = current.demolish(points, false)
      const { map, buildings } = current.state
      const targets = new Map(points.map(site => [pointKey(site), site]))
      const ids = new Set(points.map(site => site.x < 0 || site.x >= map.width ? undefined : map.tiles[site.y * map.width + site.x]?.building))
      for (const building of buildings) {
        if (!ids.has(building.id)) continue
        for (const site of occupiedPoints(building)) targets.set(pointKey(site), site)
      }
      preview.current = { points: [...targets.values()], valid: plan.ok, tool }
      setEstimate({ cost: plan.cost, valid: plan.ok })
    } else {
      clearPreview()
    }
  }

  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (blocked.current || event.button < 0 || event.button > 2 || gesture.current) return
    event.currentTarget.focus({ preventScroll: true })
    const client = { x: event.clientX, y: event.clientY }
    const drag = { id: event.pointerId, startClient: client, moved: false }
    const space = keys.current.has(' ')
    if (space) spaceDragged.current = true
    const forcePan = event.button !== 0 || event.altKey || event.shiftKey || moveMode || space || scenic
    if (forcePan || !canBuild) {
      // Browsing also starts on the table around the map. Only a regular click inspects a tile.
      gesture.current = { ...drag, kind: 'pan', client, inspectOnClick: !forcePan && tool === 'select' }
      clearPreview()
      if (forcePan) setGrabbing(true)
    } else {
      const point = tileAt(event.clientX, event.clientY)
      if (!point) return
      const build: BuildDrag = { ...drag, kind: 'build', start: point, last: point, points: new Map() }
      if (tool === 'zone' && zoneMode === 'brush') brushTo(build.points, point, point, brush)
      gesture.current = build
      updatePreview(point, build)
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const drag = gesture.current
    if (drag) {
      if (drag.id !== event.pointerId) return
      if (Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y) > 3) drag.moved = true
      if (drag.kind === 'pan') {
        if (drag.moved) {
          renderer.current?.pan(event.clientX - drag.client.x, event.clientY - drag.client.y)
          recordMotion('pan')
          drag.client = { x: event.clientX, y: event.clientY }
          setGrabbing(true)
        }
        return
      }
      const point = tileAt(event.clientX, event.clientY)
      if (point && !same(drag.last, point)) {
        if (tool === 'zone' && zoneMode === 'brush') brushTo(drag.points, drag.last, point, brush)
        drag.last = point
        updatePreview(point, drag)
      }
      return
    }
    if (!canBuild || moveMode || event.altKey || event.shiftKey || keys.current.has(' ') || scenic) {
      if (preview.current) clearPreview()
      return
    }
    const point = tileAt(event.clientX, event.clientY)
    if (!point) {
      if (preview.current) clearPreview()
      return
    }
    if (preview.current?.points.length === 1 && same(preview.current.points[0], point)) return
    updatePreview(point, null)
  }

  function pointerUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    const drag = gesture.current
    if (!drag || drag.id !== event.pointerId) return
    endDrag()
    if (drag.kind === 'pan') {
      if (drag.inspectOnClick && !drag.moved) {
        const point = renderer.current?.screenToBuilding(event.clientX, event.clientY) ?? tileAt(event.clientX, event.clientY)
        if (point) {
          inspectAt(point)
        }
      }
      return
    }
    const point = tileAt(event.clientX, event.clientY) ?? drag.last
    if (utility && removeLine) {
      toast(current.utilityLine(drag.start, point, utility, true))
    } else if (tool === 'road' && roadMode === 'upgrade') {
      toast(current.editRoad(point, options))
    } else if (utility || tool === 'road') {
      if (lineAnchor.current || (drag.moved && !same(drag.start, point))) {
        const from = lineAnchor.current ?? drag.start
        const result = utility ? current.utilityLine(from, point, utility) : current.roadLine(from, point, options)
        if (result.ok) {
          lineAnchor.current = null
          setLineOrigin(null)
        }
        toast(result)
      } else {
        lineAnchor.current = point
        setLineOrigin(point)
      }
    } else if (tool === 'zone') {
      if (zoneMode === 'brush') brushTo(drag.points, drag.last, point, brush)
      if (zoneMode === 'building') {
        toast(current.place(point, zoneKind, density))
      } else {
        const result = current.zone(plotPoints(point, drag), zoneKind, density)
        if (result.removed?.length) {
          const time = performance.now()
          const removed = result.removed.slice(0, 80).map(({ x, y, width, height }) => ({ x, y, width, height, time }))
          effects.current.push(...removed)
        }
        toast(result)
      }
    } else if (tool === 'power' || tool === 'water' || tool === 'facility' || tool === 'industry') {
      toast(current.place(point, selectedFacility, density))
    } else if (tool === 'bulldoze') {
      const points = plotPoints(point, drag)
      const map = current.state.map
      const removed = new Map<number, Demolition>()
      const time = performance.now()
      points.forEach(({ x, y }) => {
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) return
        const tile = map.tiles[y * map.width + x]
        if (tile.building != null) {
          const building = current.state.buildings.find(item => item.id === tile.building)
          if (building) removed.set(building.id, { x: building.x, y: building.y, width: building.width, height: building.height, time })
        } else if (tile.road) {
          removed.set(-1 - y * map.width - x, { x, y, width: 1, height: 1, time })
        }
      })
      const result = current.demolish(points)
      if (result.ok) effects.current.push(...Array.from(removed.values()).slice(0, 80))
      toast(result)
    }
    updatePreview(point, null)
  }

  function pointerCancel(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (gesture.current?.id !== event.pointerId) return
    endDrag()
    clearPreview()
  }

  function inspectAt(point: Point) {
    setSelected(point)
    setSide('inspect')
  }

  return {
    canvas, renderer, current, flow: traffic.current, state: current.state, speed, setSpeed, tool, chooseTool, side, setSide, toggleSide,
    tutorialHint, savedWithResidents, tutorialSaveCount: tutorialSaves.current.get(current) ?? 0,
    isExample, openExample, leaveExample, isAcademy, openAcademy, leaveAcademy, academySaver, learningActions, advanceAcademy,
    selected, inspectAt, overlay, setOverlay, zoneKind, setZoneKind, density, setDensity, zoneMode, setZoneMode, brush, setBrush,
    roadKind, setRoadKind, roadMode, setRoadMode, roadSpeed, setRoadSpeed, direction, setDirection, signal, setSignal,
    facility, setFacility, industryFacility, setIndustryFacility, selectedFacility, activeResource, openResource, modern, powerItem, choosePowerItem, waterItem, chooseWaterItem,
    utility, removeLine, setRemoveLine, lineOrigin, estimate, message, zoom, grabbing,
    canBuild, moveMode, toggleMoveMode, light, setLight, roofCutaway, setRoofCutaway, scenic, toggleScenic,
    toast, save, load, exportSave, importSave, newCity, cameraCenter, zoomBy, resetCamera, showMapOverview, clearGesture,
    pointerDown, pointerMove, pointerUp, pointerCancel, pointerExit: () => { if (!gesture.current) clearPreview() },
  }
}

export type CityController = ReturnType<typeof useCity>
