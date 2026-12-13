import { tileAt } from '../sim/MapSystem'
import { utilityNetwork } from '../sim/UtilitySystem'
import { utilityDirections } from '../sim/UtilityTopology'
import type { GameState, UtilityKind } from '../sim/types'

export const utilityColor: Record<UtilityKind, string> = { powerLine: '#9770c9', waterPipe: '#147394' }

type Lines = { live: Path2D; idle: Path2D; nodes: Path2D }
const geometry = new WeakMap<ReturnType<typeof utilityNetwork>, Partial<Record<UtilityKind, Lines>>>()

function networkPaths(state: GameState, kind: UtilityKind) {
  const utility = utilityNetwork(state)
  let paths = geometry.get(utility)
  if (!paths) {
    paths = {}
    geometry.set(utility, paths)
  }
  const existing = paths[kind]
  if (existing) return existing
  const live = new Path2D()
  const idle = new Path2D()
  const nodes = new Path2D()
  const directions = utilityDirections(kind).filter(step => step.y > 0 || (step.y === 0 && step.x > 0))
  for (const point of utility.lines(kind)) {
    const { x, y } = point
    const line = utility.activeLine(kind, point) ? live : idle
    for (const step of directions) {
      if (!tileAt(state.map, { x: x + step.x, y: y + step.y })?.[kind]) continue
      line.moveTo(x + .5, y + .5)
      line.lineTo(x + .5 + step.x, y + .5 + step.y)
    }
    nodes.moveTo(x + .59, y + .5)
    nodes.arc(x + .5, y + .5, .09, 0, Math.PI * 2)
  }
  return paths[kind] = { live, idle, nodes }
}

export function drawUtilityLines(ctx: CanvasRenderingContext2D, state: GameState, kind: UtilityKind, highlight: boolean) {
  const { live, idle, nodes } = networkPaths(state, kind)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (highlight) {
    ctx.lineWidth = .24
    ctx.strokeStyle = '#fffaf2c9'
    ctx.stroke(live)
    ctx.stroke(idle)
  }
  ctx.lineWidth = highlight ? .125 : .055
  ctx.strokeStyle = highlight ? utilityColor[kind] : '#3a4648a8'
  ctx.stroke(live)
  ctx.setLineDash([.17, .13])
  ctx.strokeStyle = highlight ? '#655e6c' : '#3a46487d'
  ctx.stroke(idle)
  ctx.fillStyle = highlight ? utilityColor[kind] : '#4e5d59b0'
  ctx.fill(nodes)
  ctx.restore()
}
