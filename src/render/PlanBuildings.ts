import { isFacilityKind } from '../sim/config'
import type { Building } from '../sim/types'
import { artIndex, line, oval, poly, rect, type Canvas } from './BuildingPrimitives'
import { drawFacilitySymbol } from './BuildingSymbols'

type Paint = readonly [top: string, edge: string, light: string]

const jade: Paint = ['#68c598', '#348878', '#b3ebc7']
const blue: Paint = ['#42b9db', '#2875a1', '#a6edf5']
const coral: Paint = ['#e95272', '#9f2d59', '#ffabc0']
const amber: Paint = ['#edaa4b', '#b16a3b', '#ffe0a0']
const indigo: Paint = ['#798bc2', '#4a5286', '#c5d2fc']

function block(ctx: Canvas, x: number, y: number, w: number, h: number, paint: Paint, depth: number) {
  const [top, edge, light] = paint
  const radius = Math.min(w, h) * 0.13
  const reach = depth * 4
  poly(ctx, '#234a6559', x + w - radius, y, x + w + reach, y + reach,
    x + w + reach, y + h + reach, x + reach, y + h + reach, x, y + h)
  rect(ctx, x + depth * 0.6, y + depth, w, h, edge, radius)
  rect(ctx, x, y, w, h, top, radius)
  line(ctx, light, Math.min(w, h) * 0.065, x + radius, y + radius, x + w * 0.67, y + radius)
}

export function drawPlanBuilding(ctx: Canvas, building: Building) {
  const { kind } = building
  if (kind === 'cottage' || (kind === 'residential' && building.density === 'low')) {
    const columns = Math.min(4, building.width + 1)
    const rows = Math.min(3, building.height + 1)
    const w = 43 / columns
    const h = 43 / rows
    const colors = [jade, blue, coral, amber, indigo]
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < columns; col += 1) {
        const paint = colors[artIndex(building.variant + building.x * 59 + building.y * 101, row * columns + col + 1, colors.length)]
        block(ctx, 3 + col * w, 3 + row * h, w * 0.54, h * 0.57, paint, Math.min(w, h) * 0.12)
      }
    }
    return true
  }
  if (kind === 'park' || kind === 'plaza' || kind === 'farm' || kind === 'boathouse' || kind === 'lighthouse') return false

  const paint = {
    residential: jade, commercial: blue, industrial: amber,
    harbor: blue, hall: coral, greenhouse: jade, power: amber,
    water: blue, sewage: jade, waste: amber, school: indigo,
    hospital: coral, police: indigo, fire: coral,
    manaFire: coral, manaWater: blue, manaWood: jade, manaTower: indigo, manaStorage: amber, magicFarm: jade,
    loggingCamp: amber, quarry: amber, ironMine: coral, crystalMine: indigo, sawmill: amber, smelter: coral,
    materialsWorks: amber, foodWorks: jade, partsWorks: indigo, deviceWorks: indigo, warehouse: amber,
  }[kind]
  rect(ctx, 2, 4, 43, 43, '#527f8c66', 5)
  rect(ctx, 1, 1, 43, 43, '#f4f8eb', 5)
  line(ctx, '#cfddd8', 1, 6, 9, 10, 13)
  line(ctx, '#cfddd8', 1, 6, 14, 9, 17)
  block(ctx, 12, 5, 27, 29, paint, 5)

  if (isFacilityKind(kind)) {
    oval(ctx, 24.5, 18, 8, 8, '#fff8e4')
    drawFacilitySymbol(ctx, kind, 24.5, 18, 5.8)
  } else {
    const count = Math.min(6, Math.max(1, building.level + (building.density === 'high' ? 2 : 0)))
    for (let i = 0; i < count; i += 1) {
      const x = 18 + i % 3 * 7
      const y = 14 + Math.floor(i / 3) * 7
      rect(ctx, x - 2.4, y - 2.4, 4.8, 4.8, '#f4f7e8', 1.2)
      rect(ctx, x - 1.4, y - 1.4, 2.8, 2.8, paint[1], 0.65)
    }
  }
  return true
}
