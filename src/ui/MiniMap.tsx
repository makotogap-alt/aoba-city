import { useEffect, useRef } from 'react'
import { Maximize2 } from 'lucide-react'
import { ownedParcels } from '../sim/MapSystem'
import { ROAD_DIRECTIONS } from '../sim/RoadSystem'
import { CameraView, MapButtons, MapCompass, SceneControls, ViewControls } from './Hud'
import type { CityController } from './useCity'
import type { CityMap } from '../sim/types'
import type { ViewMode } from '../render/CameraProjection'
import { planIcons, planIconKinds, planIconSprite, type PlanIconKind } from '../render/PlanIcons'
import { PLAN_ROAD_INK } from '../render/ArcanaRoads'

const terrainColors = { water: '#365e74', sand: '#a78e66', grass: '#718456', forest: '#506747' }
const W = 174
const H = 114

function mapFrame({ width, height }: CityMap) {
  const scale = Math.min(W / width, H / height)
  return { x: (W - width * scale) / 2, y: (H - height * scale) / 2, scale }
}

function paintMap(ctx: CanvasRenderingContext2D, map: CityMap) {
  const frame = mapFrame(map)
  const { scale } = frame
  ctx.fillStyle = '#d9e5da'
  ctx.fillRect(0, 0, W, H)
  map.tiles.forEach((tile, index) => {
    const x = index % map.width
    const y = Math.floor(index / map.width)
    const left = Math.round(frame.x + x * scale)
    const top = Math.round(frame.y + y * scale)
    ctx.fillStyle = tile.building !== undefined
      ? planIcons[tile.zone ?? 'civic'].color
      : terrainColors[tile.terrain]
    ctx.fillRect(left, top, Math.round(frame.x + (x + 1) * scale) - left, Math.round(frame.y + (y + 1) * scale) - top)
  })
  ctx.beginPath()
  map.tiles.forEach(({ road }, index) => {
    if (!road || road.kind === 'tunnel') return
    const x = index % map.width
    const y = Math.floor(index / map.width)
    const centerX = frame.x + (x + .5) * scale
    const centerY = frame.y + (y + .5) * scale
    if (!road.links) {
      ctx.moveTo(centerX - .12, centerY)
      ctx.lineTo(centerX + .12, centerY)
    }
    ROAD_DIRECTIONS.forEach(({ x: dx, y: dy }, direction) => {
      if (!(road.links & (1 << direction))) return
      ctx.moveTo(centerX, centerY)
      ctx.lineTo(centerX + dx * scale / 2, centerY + dy * scale / 2)
    })
  })
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.25
  ctx.strokeStyle = PLAN_ROAD_INK
  ctx.stroke()

  const owned = ownedParcels(map)
  ctx.beginPath()
  ctx.rect(frame.x, frame.y, map.width * scale, map.height * scale)
  for (const { x, y, width, height } of owned) ctx.rect(frame.x + x * scale, frame.y + y * scale, width * scale, height * scale)
  ctx.fillStyle = '#30445134'
  ctx.fill('evenodd')
  ctx.strokeStyle = '#fffde4'
  ctx.lineWidth = 1
  for (const { x, y, width, height } of owned) ctx.strokeRect(frame.x + x * scale, frame.y + y * scale, width * scale, height * scale)
}

function LegendIcon({ kind }: { kind: PlanIconKind }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.drawImage(planIconSprite(kind, 'full'), 0, 0)
  }, [kind])
  return <canvas className="plan-symbol" width={11} height={11} ref={canvas} aria-hidden="true" />
}

export function MiniMap({ city, viewMode, onViewMode }: { city: CityController; viewMode: ViewMode; onViewMode: (mode: ViewMode) => void }) {
  const displayed = useRef<HTMLCanvasElement>(null)
  const live = useRef(city)
  live.current = city
  useEffect(() => {
    const canvas = displayed.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const base = document.createElement('canvas')
    base.width = W
    base.height = H
    const baseCtx = base.getContext('2d')!
    let lastMap: CityMap | undefined
    let lastRevision = -1
    let lastTerrain = -1
    let lastCity = -1
    let lastView = ''
    const paint = () => {
      const { state, renderer } = live.current
      const needsBase = state.map !== lastMap || state.roadRevision !== lastRevision ||
        state.terrainRevision !== lastTerrain || state.revision !== lastCity
      if (needsBase) {
        lastMap = state.map
        lastRevision = state.roadRevision
        lastTerrain = state.terrainRevision
        lastCity = state.revision
        paintMap(baseCtx, state.map)
      }
      const camera = renderer.current?.getCamera()
      const marker = camera?.corners.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join('|') ?? ''
      if (!needsBase && marker === lastView) return
      lastView = marker
      ctx.drawImage(base, 0, 0)
      if (!camera) return
      const { map } = state
      const frame = mapFrame(map)
      ctx.save()
      ctx.beginPath()
      ctx.rect(frame.x, frame.y, map.width * frame.scale, map.height * frame.scale)
      ctx.clip()
      ctx.fillStyle = '#fffaf833'
      ctx.strokeStyle = '#304451d9'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      camera.corners.forEach((point, index) => {
        const x = frame.x + point.x * frame.scale
        const y = frame.y + point.y * frame.scale
        if (index === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
    paint()
    const timer = window.setInterval(paint, 95)
    return () => clearInterval(timer)
  }, [])

  const { map } = city.state
  return (
    <aside className="map-controls" aria-label="ミニマップと表示">
      <ViewControls city={city} />
      <CameraView mode={viewMode} onChange={onViewMode} />
      <SceneControls city={city} />
      {viewMode === 'plan' && <ul className="window plan-legend" aria-label="平面図の凡例">
        {planIconKinds.map(kind => (
          <li key={kind}><LegendIcon kind={kind} />{planIcons[kind].label}</li>
        ))}
        <li><i className="road" aria-hidden="true" style={{ backgroundColor: PLAN_ROAD_INK }} />道路</li>
      </ul>}
      <div className="window minimap">
        <button className="map-overview" aria-label="マップ全体を表示" onClick={city.showMapOverview}>
          <Maximize2 size={14} aria-hidden="true" />全体図 <span>{map.width} × {map.height}</span>
        </button>
        <button className="minimap-area" title="ミニマップをクリックして移動" aria-label="ミニマップ。クリックで移動、Enterで初期位置"
          onClick={event => {
            if (event.detail === 0) return city.resetCamera()
            const bounds = event.currentTarget.getBoundingClientRect()
            const frame = mapFrame(map)
            const x = ((event.clientX - bounds.left) / bounds.width * W - frame.x) / frame.scale
            const y = ((event.clientY - bounds.top) / bounds.height * H - frame.y) / frame.scale
            if (x >= 0 && x < map.width && y >= 0 && y < map.height) city.cameraCenter({ x, y })
          }}>
          <canvas ref={displayed} width={W} height={H} />
          <MapCompass />
        </button>
        <MapButtons city={city} />
      </div>
    </aside>
  )
}
