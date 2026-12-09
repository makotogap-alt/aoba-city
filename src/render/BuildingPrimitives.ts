import type { Building, Point } from '../sim/types'

export type Canvas = CanvasRenderingContext2D

/** Parcel art spans 48 units on each ground axis. Elevations use world tile heights. */
export interface BuildingView {
  riseX: number
  riseY: number
  shadowX: number
  shadowY: number
  nearX: number
  nearY: number
}

export interface Surface {
  roof: string
  side: string
  front: string
  window: string
  rim: string
}

export interface Structure {
  x: number
  y: number
  w: number
  d: number
  h: number
  z?: number
}

export interface Roof {
  x: number
  y: number
  w: number
  d: number
}

export const cream = '#f6edda'
const shade = '#214d6850'

export function buildingView(building: Building, elevation?: Point): BuildingView {
  return {
    riseX: (elevation?.x ?? 0) * 48 / building.width,
    riseY: (elevation?.y ?? 0) * 48 / building.height,
    shadowX: 49 / building.width,
    shadowY: 52 / building.height,
    nearX: -(elevation?.x ?? 0) * building.width,
    nearY: -(elevation?.y ?? 0) * building.height,
  }
}

export function rect(ctx: Canvas, x: number, y: number, w: number, h: number, color: string, radius = 0) {
  ctx.fillStyle = color
  if (radius === 0) {
    ctx.fillRect(x, y, w, h)
    return
  }
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.fill()
}

export function oval(ctx: Canvas, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()
}

export function poly(ctx: Canvas, color: string, ...points: number[]) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.closePath()
  ctx.fill()
}

export function line(ctx: Canvas, color: string, width: number, ...points: number[]) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.stroke()
}

export function artIndex(seed: number, turn: number, count: number) {
  let folded = Math.imul((seed ^ (turn * 3571)) >>> 0, 0x45d9f3b)
  folded = Math.imul(folded ^ (folded >>> 16), 0x45d9f3b)
  return ((folded ^ (folded >>> 16)) >>> 0) % count
}

export function parcel(ctx: Canvas, base: string, border: string) {
  rect(ctx, 1.35, 1.35, 45.3, 45.3, border, 1.65)
  rect(ctx, 2.6, 2.6, 42.8, 42.8, base, 1.45)
}

export function plant(ctx: Canvas, view: BuildingView, x: number, y: number, radius: number, style = 0) {
  const crowns = ['#73a374', '#8db274', '#579578', '#a5ad68', '#c2a079']
  const highlights = ['#a2bc81', '#aec98a', '#7fb09a', '#bcc381', '#d5b08a']
  const height = radius * 0.017
  const bx = x + view.riseX * height
  const by = y + view.riseY * height
  oval(ctx, x + radius * 0.45, y + radius * 0.51, radius * 1.03, radius * 0.64, '#355d472e')
  if (Math.abs(view.riseX) + Math.abs(view.riseY) > 2) line(ctx, '#796c53', Math.max(0.48, radius * 0.32), x, y, bx, by)
  oval(ctx, bx, by, radius, radius * 0.91, crowns[style % crowns.length])
  oval(ctx, bx - radius * 0.24, by - radius * 0.25, radius * 0.66, radius * 0.58, highlights[style % highlights.length])
}

export function driveway(ctx: Canvas, x: number, y: number, w: number, d: number, color = '#d9d7bc') {
  rect(ctx, x + 0.28, y + 0.32, w, d, '#72796718', 0.42)
  rect(ctx, x, y, w, d, color, 0.44)
}

export function shadow(ctx: Canvas, view: BuildingView, x: number, y: number, w: number, d: number, h: number) {
  const offsetX = Math.min(2.2, h) * view.shadowX + 0.75
  const offsetY = Math.min(2.2, h) * view.shadowY + 0.95
  poly(ctx, shade, x + w, y, x + w + offsetX, y + offsetY, x + w + offsetX, y + d + offsetY, x + offsetX, y + d + offsetY, x, y + d)
}

function depthWall(
  ctx: Canvas, aX: number, aY: number, bX: number, bY: number, riseX: number, riseY: number,
  surface: Surface, color: string, floors: number, glass: boolean,
) {
  poly(ctx, color, aX, aY, bX, bY, bX + riseX, bY + riseY, aX + riseX, aY + riseY)
  if (floors === 0 || Math.hypot(riseX, riseY) < 1.3) return
  const spanX = bX - aX
  const spanY = bY - aY
  const inset = 0.12
  const fromX = aX + spanX * inset
  const fromY = aY + spanY * inset
  const toX = bX - spanX * inset
  const toY = bY - spanY * inset
  for (let i = 0; i < floors; i += 1) {
    const bottom = (i + (glass ? 0.19 : 0.29)) / floors
    const top = (i + (glass ? 0.81 : 0.71)) / floors
    poly(ctx, surface.window,
      fromX + riseX * bottom, fromY + riseY * bottom, toX + riseX * bottom, toY + riseY * bottom,
      toX + riseX * top, toY + riseY * top, fromX + riseX * top, fromY + riseY * top,
    )
  }
  const divisions = Math.min(6, Math.max(1, Math.floor(Math.hypot(spanX, spanY) / 4.6)))
  for (let i = 1; i < divisions; i += 1) {
    const along = i / divisions
    const px = aX + spanX * along
    const py = aY + spanY * along
    line(ctx, color, glass ? 0.45 : 0.75, px, py, px + riseX, py + riseY)
  }
}

export function structure(
  ctx: Canvas, view: BuildingView, box: Structure, surface: Surface, floors = 0, glass = false, castShadow = false,
): Roof {
  const { x, y, w, d, h, z = 0 } = box
  if (castShadow) shadow(ctx, view, x, y, w, d, h + z)
  const gx = x + view.riseX * z
  const gy = y + view.riseY * z
  const dx = view.riseX * h
  const dy = view.riseY * h
  if (Math.abs(dx) > 0.02) {
    const side = dx > 0 ? gx : gx + w
    depthWall(ctx, side, gy, side, gy + d, dx, dy, surface, surface.side, floors, glass)
  }
  if (Math.abs(dy) > 0.02) {
    const side = dy > 0 ? gy : gy + d
    depthWall(ctx, gx, side, gx + w, side, dx, dy, surface, surface.front, floors, glass)
  }
  const rx = gx + dx
  const ry = gy + dy
  rect(ctx, rx, ry, w, d, surface.roof, Math.min(1.7, w * 0.14, d * 0.14))
  if (w > 4 && d > 4) line(ctx, surface.rim, 0.58, rx + 0.26, ry + d - 0.24, rx + 0.26, ry + 0.26, rx + w - 0.26, ry + 0.26)
  return { x: rx, y: ry, w, d }
}

export function gabled(
  ctx: Canvas, view: BuildingView, box: Structure, surface: Surface, roofDark: string, longitudinal = false,
) {
  const { x, y, w, d } = structure(ctx, view, box, surface, 1, false, true)
  const ridgeHeight = Math.min(0.12, box.h * 0.47)
  const dx = view.riseX * ridgeHeight
  const dy = view.riseY * ridgeHeight
  if (longitudinal) {
    const ridgeX = x + w * 0.5 + dx
    const ridgeY = y + dy
    poly(ctx, surface.roof, x, y, ridgeX, ridgeY, ridgeX, ridgeY + d, x, y + d)
    poly(ctx, roofDark, ridgeX, ridgeY, x + w, y, x + w, y + d, ridgeX, ridgeY + d)
    if (dy < -0.08) poly(ctx, surface.side, x, y + d, x + w, y + d, ridgeX, ridgeY + d)
    else if (dy > 0.08) poly(ctx, surface.side, x, y, x + w, y, ridgeX, ridgeY)
    line(ctx, surface.rim, 0.58, ridgeX, ridgeY + 0.27, ridgeX, ridgeY + d - 0.27)
  } else {
    const ridgeX = x + dx
    const ridgeY = y + d * 0.5 + dy
    poly(ctx, surface.roof, x, y, x + w, y, ridgeX + w, ridgeY, ridgeX, ridgeY)
    poly(ctx, roofDark, ridgeX, ridgeY, ridgeX + w, ridgeY, x + w, y + d, x, y + d)
    if (dx < -0.08) poly(ctx, surface.side, x + w, y, x + w, y + d, ridgeX + w, ridgeY)
    else if (dx > 0.08) poly(ctx, surface.side, x, y, x, y + d, ridgeX, ridgeY)
    line(ctx, surface.rim, 0.58, ridgeX + 0.25, ridgeY, ridgeX + w - 0.25, ridgeY)
  }
}

export function rooftop(ctx: Canvas, roof: Roof, accent: string, glass = false) {
  const size = Math.min(roof.w, roof.d)
  if (size < 4.4) return
  rect(ctx, roof.x + roof.w * 0.53 + 0.45, roof.y + roof.d * 0.22 + 0.51, size * 0.28, size * 0.18, '#304b4a35', 0.35)
  rect(ctx, roof.x + roof.w * 0.53, roof.y + roof.d * 0.22, size * 0.28, size * 0.18, accent, 0.35)
  if (glass) {
    rect(ctx, roof.x + roof.w * 0.15, roof.y + roof.d * 0.36, roof.w * 0.24, roof.d * 0.34, '#668d96', 0.2)
    line(ctx, '#a2c4c1', 0.5, roof.x + roof.w * 0.27, roof.y + roof.d * 0.38, roof.x + roof.w * 0.27, roof.y + roof.d * 0.68)
  }
}

/** Sort short structures by the same near edge as the camera before compositing their faces. */
export function depth(view: BuildingView, x: number, y: number) {
  return x * view.nearX + y * view.nearY
}
