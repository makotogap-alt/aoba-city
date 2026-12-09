import type { FacilityKind } from '../sim/types'
import { FACILITY_COLORS } from '../visual/FacilityTheme'
import { line, oval, poly, rect, type Canvas } from './BuildingPrimitives'

function droplet(ctx: Canvas, x: number, y: number, size: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x, y - size)
  ctx.bezierCurveTo(x + size * 0.47, y - size * 0.5, x + size * 0.83, y - size * 0.05, x + size * 0.83, y + size * 0.21)
  ctx.bezierCurveTo(x + size * 0.83, y + size * 0.74, x + size * 0.42, y + size, x, y + size)
  ctx.bezierCurveTo(x - size * 0.47, y + size, x - size * 0.83, y + size * 0.69, x - size * 0.83, y + size * 0.21)
  ctx.bezierCurveTo(x - size * 0.83, y - size * 0.06, x - size * 0.45, y - size * 0.51, x, y - size)
  ctx.fill()
}

function flame(ctx: Canvas, ink: string, fill: string) {
  ctx.fillStyle = ink
  ctx.beginPath()
  ctx.moveTo(1, -11.5)
  ctx.bezierCurveTo(5.6, -5.7, 4.8, -3.4, 5.4, -1.25)
  ctx.bezierCurveTo(6.8, -2.25, 7.25, -4.25, 7.8, -5)
  ctx.bezierCurveTo(11.4, 0.3, 10.2, 5.1, 8.2, 7.6)
  ctx.bezierCurveTo(4.8, 12.1, -4.15, 12.7, -7.85, 8.25)
  ctx.bezierCurveTo(-11.7, 3.4, -8.15, -2.3, -5.1, -4.8)
  ctx.bezierCurveTo(-5.25, -1.1, -3.15, -1.27, -2.5, -2.5)
  ctx.bezierCurveTo(-0.9, -5.1, -1.2, -7.7, 1, -11.5)
  ctx.fill()
  droplet(ctx, 0.48, 5.2, 4.45, fill)
}

/** Draws an original map glyph within radius in the same units as the caller's canvas. */
export function drawFacilitySymbol(ctx: Canvas, kind: FacilityKind, x: number, y: number, radius: number, inverted = false) {
  const colors = FACILITY_COLORS[kind]
  const ink = inverted ? colors.fill : colors.ink
  const fill = inverted ? colors.ink : colors.fill
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(radius / 12, radius / 12)
  switch (kind) {
    case 'hospital':
      rect(ctx, -3.7, -10.55, 7.4, 21.1, ink, 1.85)
      rect(ctx, -10.55, -3.7, 21.1, 7.4, ink, 1.85)
      break
    case 'school':
      poly(ctx, ink, -11.25, -8, -4.2, -7.8, -1.2, -5.45, -1.2, 8.6, -5.6, 6, -11.25, 5.5)
      poly(ctx, ink, 11.25, -8, 4.2, -7.8, 1.2, -5.45, 1.2, 8.6, 5.6, 6, 11.25, 5.5)
      line(ctx, fill, 1.7, -8.25, -3.27, -4.7, -2.8)
      line(ctx, fill, 1.7, 8.25, -3.27, 4.7, -2.8)
      break
    case 'police':
      poly(ctx, ink, 0, -10.75, 9.8, -6.7, 8.9, 1.75, 5.45, 7.3, 0, 10.85, -5.45, 7.3, -8.9, 1.75, -9.8, -6.7)
      line(ctx, fill, 2.15, -4.2, -0.4, -1.05, 3, 4.65, -3.2)
      break
    case 'fire':
      flame(ctx, ink, fill)
      break
    case 'power':
      poly(ctx, ink, 3.65, -11.6, -8.15, 2.2, -0.9, 2.2, -3.1, 11.25, 8.2, -2.55, 0.95, -2.55)
      break
    case 'water':
      droplet(ctx, 0, 0.3, 10.65, ink)
      line(ctx, fill, 1.7, -4.9, 0.95, -4.45, 4.05, -2.15, 6.05)
      break
    case 'sewage':
      droplet(ctx, -4.55, -2.75, 7, ink)
      droplet(ctx, 5.35, 3.55, 6.15, ink)
      line(ctx, fill, 1.45, -7.45, -0.85, -6.65, 0.7)
      break
    case 'waste':
      line(ctx, ink, 2.95, -5.75, -3.8, -2.8, -8.2, 0.15, -9.3, 4.2, -7.25, 6.65, -4.1)
      poly(ctx, ink, 9.4, -2, 3.05, -2.95, 7.6, -7.65)
      line(ctx, ink, 2.95, 8.3, 1.25, 10.05, 4.2, 8.35, 7.8, 4.65, 8.85, 1.55, 8.85)
      poly(ctx, ink, -1.1, 8.85, 3.3, 4.6, 3.3, 12.5)
      line(ctx, ink, 2.95, -5.75, 8.75, -8.7, 7.6, -10.2, 4.2, -8.3, 0.85)
      poly(ctx, ink, -5.85, -2.8, -4.7, 3.65, -10.8, 0.15)
      break
    case 'park':
      rect(ctx, -1.75, 2.35, 3.5, 8.4, ink, 1.35)
      oval(ctx, 0.2, -3.45, 7.15, 7.25, ink)
      oval(ctx, -4.85, 0.1, 4.35, 4.29, ink)
      oval(ctx, 5.85, 0.6, 3.65, 3.85, ink)
      break
  }
  ctx.restore()
}
