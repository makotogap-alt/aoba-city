import { ownedParcels } from '../sim/MapSystem'
import { useEffect, useRef } from 'react'
import { ROAD_DIRECTIONS } from '../sim/RoadSystem'
import { CITY_PALETTE, ZONE_PALETTE } from '../visual/CityPalette'
import { CameraView, MapButtons, MapCompass, ViewControls } from './Hud'
import type { CityController } from './useCity'
import type { CityMap } from '../sim/types'
import type { ViewMode } from '../render/CameraProjection'

const terrainColors = { water: '#57a9ac', sand: '#e5d4a0', grass: '#d5d992', forest: '#8eb077' }
const W = 174
const H = 106

function paintMap(ctx: CanvasRenderingContext2D, map: CityMap) {
  const w = W / map.width
  const h = H / map.height
  map.tiles.forEach((tile, index) => {
    const x = index % map.width
    const y = Math.floor(index / map.width)
    const left = Math.round(x * w)
    const top = Math.round(y * h)
    ctx.fillStyle = tile.building !== undefined
      ? tile.zone ? ZONE_PALETTE[tile.zone].ink : '#44616b'
      : terrainColors[tile.terrain]
    ctx.fillRect(left, top, Math.round((x + 1) * w) - left, Math.round((y + 1) * h) - top)
  })
  ctx.beginPath()
  map.tiles.forEach(({ road }, index) => {
    if (!road || road.kind === 'tunnel') return
    const x = index % map.width
    const y = Math.floor(index / map.width)
    const centerX = (x + .5) * w
    const centerY = (y + .5) * h
    if (!road.links) {
      ctx.moveTo(centerX - .12, centerY)
      ctx.lineTo(centerX + .12, centerY)
    }
    ROAD_DIRECTIONS.forEach(({ x: dx, y: dy }, direction) => {
      if (!(road.links & (1 << direction))) return
      ctx.moveTo(centerX, centerY)
      ctx.lineTo(centerX + dx * w / 2, centerY + dy * h / 2)
    })
  })
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.25
  ctx.strokeStyle = CITY_PALETTE.road
  ctx.stroke()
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
      const scaleX = W / state.map.width
      const scaleY = H / state.map.height
      ctx.strokeStyle = '#446e7970'
      ctx.setLineDash([3, 3])
      ctx.lineWidth = 1
      for (const { x, y, width, height } of ownedParcels(state.map)) {
        ctx.strokeRect(x * scaleX, y * scaleY, width * scaleX, height * scaleY)
      }
      ctx.setLineDash([])
      if (!camera) return
      ctx.fillStyle = '#fffaf833'
      ctx.strokeStyle = '#304451d9'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      camera.corners.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x * scaleX, point.y * scaleY)
        else ctx.lineTo(point.x * scaleX, point.y * scaleY)
      })
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
    paint()
    const timer = window.setInterval(paint, 95)
    return () => clearInterval(timer)
  }, [])

  return (
    <aside className="map-controls" aria-label="ミニマップと表示">
      <ViewControls city={city} />
      <CameraView mode={viewMode} onChange={onViewMode} />
      <div className="window minimap">
        <button className="minimap-area" title="ミニマップをクリックして移動" aria-label="ミニマップ。クリックで移動、Enterで初期位置"
          onClick={event => {
            if (event.detail === 0) return city.resetCamera()
            const bounds = event.currentTarget.getBoundingClientRect()
            city.cameraCenter({
              x: (event.clientX - bounds.left) / bounds.width * city.state.map.width,
              y: (event.clientY - bounds.top) / bounds.height * city.state.map.height,
            })
          }}>
          <canvas ref={displayed} width={W} height={H} />
          <MapCompass />
        </button>
        <MapButtons city={city} />
      </div>
    </aside>
  )
}
