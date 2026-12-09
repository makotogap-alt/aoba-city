import type { Building } from '../sim/types'
import {
  artIndex, cream, depth, driveway, gabled, line, oval, parcel, plant, rect, rooftop, shadow, structure,
  type BuildingView, type Canvas, type Roof, type Structure, type Surface,
} from './BuildingPrimitives'

const limestone: Surface = { roof: '#e6d4ad', side: '#9f9a85', front: '#c6b69b', window: '#6c9391', rim: '#f2e5c8' }
const chalkStone: Surface = { roof: '#e4e8ce', side: '#8baba3', front: '#c2d2b8', window: '#528c88', rim: '#f3efdb' }
const coralBrick: Surface = { roof: '#cb866c', side: '#a5675b', front: '#d49c81', window: '#6a8582', rim: '#eab59a' }
const blueGlass: Surface = { roof: '#799ea7', side: '#3c6977', front: '#5e8996', window: '#b4d1cf', rim: '#c0d8d2' }
const jadeGlass: Surface = { roof: '#83a99a', side: '#427e76', front: '#6e9a8b', window: '#c5d9bf', rim: '#d2e0c3' }
const slateGlass: Surface = { roof: '#8f9ca9', side: '#4c627a', front: '#62788a', window: '#acc4c4', rim: '#d9ded3' }
const copperWorks: Surface = { roof: '#b0a381', side: '#9a826c', front: '#bfa37d', window: '#657e77', rim: '#e5cba1' }
const tanWorks: Surface = { roof: '#d8b27d', side: '#977d64', front: '#c8a381', window: '#707e75', rim: '#f0cc94' }
const blueWorks: Surface = { roof: '#8eaaab', side: '#6e8788', front: '#b2bab0', window: '#557984', rim: '#c8d1be' }
const aged: Surface = { roof: '#b99b7e', side: '#888072', front: '#ac9580', window: '#667b71', rim: '#d8b898' }

interface HouseDress {
  surface: Surface
  slope: string
}

const houseDresses: HouseDress[] = [
  { surface: { ...limestone, roof: '#d98b66', rim: '#f1b391' }, slope: '#c37357' },
  { surface: { ...limestone, roof: '#c9775d', rim: '#eeb295' }, slope: '#a8584b' },
  { surface: { ...chalkStone, roof: '#729c95', rim: '#a5c3ac' }, slope: '#547b78' },
  { surface: { ...limestone, roof: '#8c8e99', rim: '#abb4b6' }, slope: '#747583' },
  { surface: { ...chalkStone, roof: '#d7ae73', rim: '#f5d6a0' }, slope: '#bd925e' },
  { surface: { ...chalkStone, roof: '#dedec3', rim: '#f4ebd4' }, slope: '#bfbba4' },
]

interface Unit extends Structure {
  seed: number
}

interface TowerPart extends Structure {
  surface: Surface
  floors: number
  glass?: boolean
}

function seedFor(building: Building) {
  return (building.variant * 4139) ^ (building.x * 5419) ^ (building.y * 12263)
}

function gardenLot(ctx: Canvas, box: Unit, row: number) {
  const margin = 1.45
  rect(ctx, box.x - margin, box.y - 1.25, box.w + margin * 2, box.d + 4.1, row % 2 ? '#a9b886' : '#b4c18a', 1.15)
  rect(ctx, box.x + box.w * 0.59, box.y + box.d * 0.24, box.w * 0.25, box.d * 0.79 + 2.1, '#d9d2ab', 0.44)
}

function home(ctx: Canvas, view: BuildingView, box: Unit, old: boolean, level: number) {
  const selection = artIndex(box.seed, 1, houseDresses.length)
  const style = old ? { surface: { ...aged, roof: selection % 2 ? '#ab7962' : '#8d8a7c' }, slope: selection % 2 ? '#956452' : '#747468' } : houseDresses[selection]
  const modern = selection === 5 || (!old && level >= 3 && selection === 2)
  if (modern) {
    const top = structure(ctx, view, box, style.surface, 1, true, true)
    rooftop(ctx, top, '#b2c2aa', box.w > 9)
  } else {
    gabled(ctx, view, box, style.surface, style.slope, artIndex(box.seed, 8, 2) === 0)
  }
}

export function cottage(ctx: Canvas, building: Building, view: BuildingView) {
  parcel(ctx, '#c0c894', '#e8ddbd')
  const columns = Math.min(5, building.width * 2)
  const rows = Math.min(4, Math.max(2, building.height * 2))
  const cellWidth = 42.4 / columns
  const cellHeight = 41.1 / rows
  const seed = seedFor(building)
  const old = building.condition <= 0.62
  const homes: Unit[] = []
  for (let row = 0; row < rows; row += 1) {
    const pathY = 4.7 + row * cellHeight + cellHeight * 0.86
    line(ctx, '#dfd7b7', 1.48, 2.15, pathY, 45.85, pathY)
    for (let column = 0; column < columns; column += 1) {
      const unitSeed = seed ^ ((row * columns + column + 19) * 9281)
      const large = artIndex(unitSeed, 2, 3) === 0
      const x = 3.65 + column * cellWidth
      const y = 4.2 + row * cellHeight
      const w = cellWidth * (large ? 0.69 : 0.59)
      const d = cellHeight * (large ? 0.53 : 0.49)
      const box = { x: x + 1.75, y: y + 1, w, d, h: 0.11 + 0.024 * artIndex(unitSeed, 4, 4), seed: unitSeed }
      gardenLot(ctx, box, row)
      if (artIndex(unitSeed, 7, 6) === 0 && column + row > 0) {
        plant(ctx, view, x + cellWidth * 0.41, y + cellHeight * 0.41, Math.min(2.15, cellWidth * 0.22), artIndex(unitSeed, 3, 5))
        plant(ctx, view, x + cellWidth * 0.62, y + cellHeight * 0.29, Math.min(1.5, cellWidth * 0.16), artIndex(unitSeed, 7, 5))
        continue
      }
      if (artIndex(unitSeed, 5, 3) !== 1) {
        plant(ctx, view, x + cellWidth * 0.83, y + cellHeight * 0.66, Math.min(1.72, cellWidth * 0.17), artIndex(unitSeed, 7, 5))
      }
      homes.push(box)
    }
  }
  homes.sort((a, b) => depth(view, a.x + a.w / 2, a.y + a.d / 2) - depth(view, b.x + b.w / 2, b.y + b.d / 2))
  for (const box of homes) home(ctx, view, box, old, building.level)
}

function courtyard(ctx: Canvas, view: BuildingView, x: number, y: number, size: number) {
  rect(ctx, x, y, size, size * 0.72, '#aabc88', 1.1)
  line(ctx, '#e4debd', 1.35, x + size * 0.08, y + size * 0.54, x + size * 0.91, y + size * 0.16)
  oval(ctx, x + size * 0.59, y + size * 0.44, size * 0.15, size * 0.1, '#78babc')
  plant(ctx, view, x + size * 0.13, y + size * 0.18, 1.38, 2)
  plant(ctx, view, x + size * 0.84, y + size * 0.53, 1.45, 1)
}

function slabLayout(building: Building): TowerPart[] {
  const rose = building.variant % 2 === 0
  const surface = building.condition <= 0.62 ? aged : rose ? coralBrick : chalkStone
  const height = 0.44 + 0.12 * building.level + (rose ? 0 : 0.12)
  const main: TowerPart = rose
    ? { x: 5.4, y: 7.4, w: 30.5, d: 9.5, h: height, surface, floors: 3 }
    : { x: 5.7, y: 7.8, w: 13.8, d: 29.7, h: height, surface, floors: 4 }
  const wing: TowerPart = rose
    ? { x: 6.2, y: 25.3, w: 22, d: 9.6, h: height * 0.71, surface: limestone, floors: 2 }
    : { x: 25.05, y: 9.4, w: 13.65, d: 21.6, h: height * 0.77, surface: chalkStone, floors: 3 }
  return [main, wing]
}

function highTower(building: Building): TowerPart[] {
  const business = building.kind === 'commercial'
  const style = building.variant % 4
  const age = building.condition <= 0.62
  const extra = (building.level - 1) * 0.32
  const surface = age ? slateGlass : business ? [blueGlass, slateGlass, jadeGlass, blueGlass][style] : [chalkStone, jadeGlass, limestone, coralBrick][style]
  const podiumHeight = business ? 0.46 : 0.37
  const middle = business ? (style === 2 ? 1.1 : 0.72) : style === 0 ? 0.78 : 0.65
  const spire = (business ? 1.74 : 1.12) + extra + (style === 3 ? 0.55 : 0)
  const base: TowerPart = { x: 6, y: 7.4, w: 34.6, d: 30.45, h: podiumHeight, surface: limestone, floors: 2 }
  if (style === 1) {
    return [base,
      { x: 18.9, y: 17.5, w: 17.4, d: 14.7, z: podiumHeight, h: spire * 0.91, surface, floors: 7, glass: business },
      { x: 9.1, y: 10.4, w: 15.2, d: 15.55, z: podiumHeight, h: spire + 0.52, surface, floors: 10, glass: business },
    ]
  }
  const center: TowerPart = style === 0
    ? { x: 9.8, y: 10.6, w: 27, d: 22.4, z: podiumHeight, h: middle, surface, floors: 4, glass: business }
    : { x: 11.45, y: 9.9, w: 21.7, d: 23.5, z: podiumHeight, h: middle, surface, floors: 4, glass: business }
  const crown: TowerPart = style === 0
    ? { x: 14.2, y: 14.1, w: 18.1, d: 14, z: podiumHeight + middle, h: spire, surface, floors: business ? 9 : 6, glass: business }
    : { x: 14.4, y: 13.25, w: 15.5, d: 16.1, z: podiumHeight + middle, h: spire, surface, floors: business ? 12 : 8, glass: business }
  if (style !== 3) return [base, center, crown]
  return [base, center, crown,
    { x: 17.1, y: 15.7, w: 9.1, d: 9.6, z: podiumHeight + middle + spire, h: 0.29, surface: chalkStone, floors: 1 },
  ]
}

function terrace(ctx: Canvas, view: BuildingView, roof: Roof, green: string) {
  rect(ctx, roof.x + 1.6, roof.y + roof.d * 0.75, roof.w * 0.78, roof.d * 0.18, green, 0.65)
  for (let j = 0; j < 3; j += 1) plant(ctx, view, roof.x + 4.6 + j * roof.w * 0.22, roof.y + roof.d * 0.84, 0.96, j === 1 ? 2 : 1)
}

function tower(ctx: Canvas, building: Building, view: BuildingView) {
  const parts = highTower(building)
  const business = building.kind === 'commercial'
  const tall = parts.reduce((largest, part) => Math.max(largest, (part.z ?? 0) + part.h), 0)
  parcel(ctx, business ? '#c9c9b7' : '#a9bb87', '#e3d9bb')
  line(ctx, '#e5daba', 2.1, 5.2, 40.6, 43.2, 40.6)
  for (const x of [6.9, 14.6, 32.5, 40.2]) plant(ctx, view, x, 41.3, 1.5, x > 20 ? 2 : 1)
  shadow(ctx, view, 8, 9.2, 32.6, 27.3, tall)
  const base = parts[0]
  const baseRoof = structure(ctx, view, base, base.surface, base.floors)
  terrace(ctx, view, baseRoof, business ? '#a4b39c' : '#82aa79')
  const ordered = parts.slice(1).sort((a, b) => (a.z ?? 0) - (b.z ?? 0)
    || depth(view, a.x + a.w / 2, a.y + a.d / 2) - depth(view, b.x + b.w / 2, b.y + b.d / 2))
  for (const part of ordered) {
    const roof = structure(ctx, view, part, part.surface, part.floors, part.glass)
    if (part.w > 19 && !business) terrace(ctx, view, roof, '#82ab7e')
    rooftop(ctx, roof, business ? '#ced8c8' : '#b8c8a6', part.glass)
  }
  if (building.variant % 4 === 3 && business) {
    const top = parts[parts.length - 1]
    const h = (top.z ?? 0) + top.h
    const x = top.x + top.w * 0.59 + view.riseX * h
    const y = top.y + top.d * 0.45 + view.riseY * h
    line(ctx, '#e1e7d6', 0.95, x, y, x + view.riseX * 0.27, y + view.riseY * 0.27)
    oval(ctx, x + view.riseX * 0.27, y + view.riseY * 0.27, 0.76, 0.76, '#d2846e')
  }
}

export function housing(ctx: Canvas, building: Building, view: BuildingView) {
  if (building.density === 'low') {
    cottage(ctx, building, view)
    return
  }
  if (building.density === 'high') {
    tower(ctx, building, view)
    return
  }
  parcel(ctx, '#b6c38c', '#e8ddbd')
  courtyard(ctx, view, 24.1, 29.25, 17)
  line(ctx, '#ddd9b4', 2.1, 5.5, 39.7, 35.8, 39.7)
  plant(ctx, view, 41.7, 13, 2.05, 0)
  plant(ctx, view, 6.3, 40, 2.15, 2)
  const slabs = slabLayout(building).sort((a, b) => depth(view, a.x, a.y) - depth(view, b.x, b.y))
  for (const part of slabs) {
    const roof = structure(ctx, view, part, part.surface, part.floors, false, true)
    rooftop(ctx, roof, '#bdccb3', !part.glass)
  }
}

function parked(ctx: Canvas, x: number, y: number, color: string, length = 4.6) {
  rect(ctx, x, y, 2.03, length, color, 0.48)
  rect(ctx, x + 0.2, y + length * 0.3, 1.63, length * 0.2, '#657f7f', 0.15)
}

function parking(ctx: Canvas, x: number, y: number, w: number, cars: number, seed: number) {
  driveway(ctx, x, y, w, 7.15, '#a7ab9b')
  const colors = ['#d4d6c1', '#ba886f', '#7b9f9b', '#d5bb83']
  const stride = w / cars
  for (let k = 1; k < cars; k += 1) {
    line(ctx, '#dfded0', 0.54, x + k * stride, y + 0.85, x + k * stride, y + 6.45)
  }
  for (let k = 0; k < cars; k += 1) {
    if (artIndex(seed, k + 12, 4) === 0) continue
    parked(ctx, x + stride * (k + 0.5) - 1.015, y + 1.2, colors[artIndex(seed, k, colors.length)])
  }
}

function marketplace(building: Building): TowerPart[] {
  const old = building.condition <= 0.62
  const retail = building.variant % 2 === 0
  if (building.density === 'low') {
    return [
      { x: 5.1, y: 7.7, w: 17.8, d: 15.1, h: retail ? 0.21 : 0.28, surface: old ? aged : retail ? blueGlass : coralBrick, floors: 1, glass: retail },
      { x: 25.65, y: 8.6, w: 15.5, d: 13.4, h: retail ? 0.31 : 0.18, surface: old ? aged : retail ? limestone : jadeGlass, floors: 1, glass: !retail },
    ]
  }
  const main: TowerPart = retail
    ? { x: 5.7, y: 6.3, w: 32, d: 19.25, h: 0.35 + 0.09 * building.level, surface: old ? aged : blueGlass, floors: 2, glass: true }
    : { x: 7.05, y: 7.7, w: 20.5, d: 24.3, h: 0.62 + 0.15 * building.level, surface: old ? slateGlass : blueGlass, floors: 4, glass: true }
  return [main, { x: retail ? 30.3 : 30.8, y: retail ? 27.2 : 11.35, w: 11.1, d: 8.75, h: 0.28, surface: limestone, floors: 1 }]
}

export function commerce(ctx: Canvas, building: Building, view: BuildingView) {
  if (building.density === 'high') {
    tower(ctx, building, view)
    return
  }
  const seed = seedFor(building)
  parcel(ctx, '#cccbba', '#ede0bf')
  driveway(ctx, 6.2, 25.4, 34.6, 3.1, '#e9e2c7')
  parking(ctx, 7.3, 33.2, 31.9, Math.min(7, building.width * 4), seed)
  plant(ctx, view, 5.45, 29.25, 1.65, 2)
  plant(ctx, view, 41.65, 28.05, 1.88, 3)
  plant(ctx, view, 41.3, 42.05, 1.6, 0)
  if (building.variant % 2 === 1) {
    oval(ctx, 10.8, 29.95, 1.55, 1.55, '#ce8f67')
    oval(ctx, 15.8, 29.45, 1.4, 1.4, '#729f97')
  }
  for (const part of marketplace(building).sort((a, b) => depth(view, a.x, a.y) - depth(view, b.x, b.y))) {
    const roof = structure(ctx, view, part, part.surface, part.floors, part.glass, true)
    rooftop(ctx, roof, '#d0d1b9', part.glass)
    rect(ctx, roof.x + 1.6, roof.y + roof.d * 0.75, roof.w * 0.8, 1.4, part.glass ? '#9abebb' : '#d49470', 0.55)
  }
}

function factoryCore(building: Building): TowerPart {
  const large = building.density !== 'low'
  const high = building.density === 'high'
  const warehouse = building.variant % 2 === 1
  const surface = building.condition <= 0.62 ? aged : warehouse ? blueWorks : building.variant % 4 ? tanWorks : copperWorks
  return {
    x: 5.75, y: 6.6, w: large ? 31.9 : 29.9, d: high ? 22.8 : 19.8,
    h: (high ? 0.82 : large ? 0.54 : 0.29) + 0.055 * building.level, surface, floors: high ? 3 : 1,
  }
}

export function industry(ctx: Canvas, building: Building, view: BuildingView) {
  const large = building.density !== 'low'
  const warehouse = building.variant % 2 === 1
  const main = factoryCore(building)
  const seed = seedFor(building)
  parcel(ctx, '#c6bc9e', '#e5d8b8')
  driveway(ctx, 4.2, 29.5, 39.25, 10.85, '#a5a59a')
  for (let i = 0; i < 5; i += 1) {
    if (artIndex(seed, 3 + i, 4) === 0) continue
    const x = 6.65 + 6.85 * i
    rect(ctx, x, 34.7, 4.9, 3.05, ['#a98261', '#b29766', '#789c91'][i % 3], 0.2)
    line(ctx, '#e0d5b9', 0.44, x + 0.4, 35.04, x + 4.48, 35.04)
  }
  rect(ctx, 35.1, 32.25, 6.65, 2.2, '#687d76', 0.35)
  rect(ctx, 40.9, 32.1, 2.3, 2.5, cream, 0.36)
  for (const x of [7.5, 15.8, 24.1, 32.4]) line(ctx, '#dad3b9', 0.43, x, 30.1, x, 33)
  if (warehouse) {
    gabled(ctx, view, main, main.surface, '#758e90')
  } else {
    const body = structure(ctx, view, main, main.surface, main.floors, false, true)
    for (let i = 0; i < (large ? 4 : 3); i += 1) {
      const x = body.x + 2.4 + i * (body.w - 2.4) / (large ? 4 : 3)
      rect(ctx, x, body.y + 1.7, 2.55, body.d - 4.25, '#606d644c', 0.27)
      rect(ctx, x - 0.43, body.y + 1.55, 1.8, body.d - 4.55, '#e1c5a2', 0.25)
    }
  }
  const chimney: Surface = { roof: '#aa7761', side: '#846d58', front: '#bc9273', window: '#dabb8d', rim: '#dab79a' }
  const num = warehouse ? 0 : large ? 2 : 1
  for (let i = 0; i < num; i += 1) {
    const stack = { x: 39.3, y: 8.5 + i * 7.3, w: 3.5, d: 4.25, h: main.h * (1.25 + i * 0.22) }
    const top = structure(ctx, view, stack, chimney, 0, false, true)
    oval(ctx, top.x + 1.75, top.y + 2.12, 1.05, 1.45, '#635854')
  }
  if (warehouse) {
    const shed = { x: 37.8, y: 16.6, w: 5.45, d: 10.2, h: 0.22 }
    structure(ctx, view, shed, limestone, 1)
  }
  plant(ctx, view, 41.75, 43, 1.68, 1)
}

export function lotPrimaryStructure(building: Building): Structure | undefined {
  if ((building.kind === 'commercial' || building.kind === 'residential') && building.density === 'high') {
    return highTower(building).reduce((a, b) => (a.z ?? 0) + a.h > (b.z ?? 0) + b.h ? a : b)
  }
  if (building.kind === 'industrial' && building.density !== 'low') return factoryCore(building)
  if (building.kind === 'residential' && building.density === 'medium') return slabLayout(building)[0]
  if (building.kind === 'commercial' && building.density === 'medium') return marketplace(building)[0]
  return undefined
}

export function unfinished(ctx: Canvas, building: Building, view: BuildingView, day: number) {
  const progress = Math.max(0, Math.min(1, (day - building.builtAt) / Math.max(1, building.readyAt - building.builtAt)))
  parcel(ctx, '#c7b38d', '#dec9a0')
  rect(ctx, 7.2, 8.25, 28.15, 23.5, '#d6c4a2', 1.3)
  const structureHeight = progress < 0.38 ? 0 : (progress - 0.38) * 0.58
  if (progress > 0) structure(ctx, view, { x: 10.8, y: 11.8, w: 20.4, d: 15.35, h: structureHeight }, aged, 0, false, true)
  for (let i = 0; i < 3; i += 1) {
    const x = 9.8 + i * 4.15
    line(ctx, '#aa9877', 0.68, x, 34.6, x + 2.15, 32.9)
  }
  const x = 39.15
  const y = 20.6
  const crane = 0.38
  const rx = x + view.riseX * crane
  const ry = y + view.riseY * crane
  line(ctx, '#ad7b45', 1.53, x, y, rx, ry)
  line(ctx, '#e1ac5e', 1.65, rx, ry, rx - 16.7, ry - 6.4)
  oval(ctx, rx, ry, 1.15, 1.15, '#997142')
  rect(ctx, 11.6, 39.4, 24.8, 2.2, '#b09b78', 0.85)
  if (progress > 0) rect(ctx, 11.6, 39.4, progress * 24.8, 2.2, '#f1db99', 0.85)
}
