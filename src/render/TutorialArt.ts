import type { TutorialHint } from '../sim/types'
import { CITY_PALETTE, ZONE_PALETTE } from '../visual/CityPalette'
import { FACILITY_COLORS } from '../visual/FacilityTheme'

export function drawTutorialHint(ctx: CanvasRenderingContext2D, hint: TutorialHint) {
  ctx.save()
  if (hint.kind === 'zone') {
    const { point: { x, y }, width, height, zone } = hint
    ctx.fillStyle = ZONE_PALETTE[zone].pale + 'd9'
    ctx.strokeStyle = ZONE_PALETTE[zone].ink
    ctx.lineWidth = .085
    ctx.beginPath()
    ctx.roundRect(x + .08, y + .08, width - .16, height - .16, .15)
    ctx.fill()
    ctx.stroke()
  } else if (hint.kind === 'plot') {
    const { point: { x, y }, width, height, tone } = hint
    const paint = tone === 'inspect' ? { fill: '#ffe6ab', ink: CITY_PALETTE.ink } : FACILITY_COLORS[tone]
    ctx.fillStyle = `${paint.fill}60`
    ctx.strokeStyle = paint.ink
    ctx.lineWidth = .085
    ctx.beginPath()
    ctx.roundRect(x + .07, y + .07, width - .14, height - .14, .15)
    if (tone !== 'inspect') ctx.fill()
    ctx.stroke()
    if (tone !== 'inspect') {
      ctx.fillStyle = paint.ink
      ctx.strokeStyle = CITY_PALETTE.paper
      ctx.lineWidth = .06
      ctx.beginPath()
      ctx.arc(x + .5, y + .5, .22, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  } else if (hint.points.length > 1) {
    const [first, ...rest] = hint.points
    const last = rest[rest.length - 1]
    const color = hint.tool === 'waterPipe' ? '#48c6cc' : '#efb756'
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(first.x + .5, first.y + .5)
    for (const point of rest) ctx.lineTo(point.x + .5, point.y + .5)
    ctx.strokeStyle = '#30445199'
    ctx.lineWidth = .2
    ctx.setLineDash([.23, .16])
    ctx.stroke()
    ctx.strokeStyle = color
    ctx.lineWidth = .12
    ctx.stroke()
    ctx.setLineDash([])
    ctx.strokeStyle = CITY_PALETTE.ink
    ctx.lineWidth = .055
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(first.x + .5, first.y + .5, .26, 0, 2 * Math.PI)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = CITY_PALETTE.paper
    ctx.beginPath()
    ctx.arc(last.x + .5, last.y + .5, .21, 0, 2 * Math.PI)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}
