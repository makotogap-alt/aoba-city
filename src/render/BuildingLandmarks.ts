import type { Building, FacilityKind } from '../sim/types'
import { FACILITY_COLORS } from '../visual/FacilityTheme'
import { drawFacilitySymbol } from './BuildingSymbols'
import {
  cream, driveway, gabled, line, oval, parcel, plant, poly, rect, rooftop, shadow, structure,
  type BuildingView, type Canvas, type Roof, type Structure, type Surface,
} from './BuildingPrimitives'

const stone: Surface = { roof: '#e5dfbc', side: '#a8aa90', front: '#c8c8a8', window: '#588c87', rim: '#f5eed4' }
const clay: Surface = { roof: '#d48863', side: '#a78166', front: '#d0ac8e', window: '#658376', rim: '#efb48c' }
const seaGlass: Surface = { roof: '#7da8a5', side: '#4d7979', front: '#759991', window: '#d3e2c7', rim: '#b4d0bd' }
const teal: Surface = { roof: '#639d90', side: '#487f76', front: '#7caa91', window: '#d1dec8', rim: '#aed2b6' }
const atlas: Surface = { roof: '#849da9', side: '#58768b', front: '#8ca2a9', window: '#d1dfd1', rim: '#c1d7d3' }
const utility: Surface = { roof: '#aab2a1', side: '#7e9086', front: '#a2ad99', window: '#557a79', rim: '#d5d6b9' }
const walkway = '#ded6b8'
const timber = '#ba9365'

function crossing(ctx: Canvas, x: number, y: number, w: number, h: number) {
  line(ctx, '#c2b493', 3.7, x, y + h * 0.5, x + w, y + h * 0.5)
  line(ctx, '#e9dec0', 2.75, x, y + h * 0.5, x + w, y + h * 0.5)
  line(ctx, '#c2b493', 3.7, x + w * 0.5, y, x + w * 0.5, y + h)
  line(ctx, '#e9dec0', 2.75, x + w * 0.5, y, x + w * 0.5, y + h)
}

function basin(ctx: Canvas, x: number, y: number, r: number) {
  oval(ctx, x + 0.54, y + 0.6, r + 1.3, r + 1.16, '#69796240')
  oval(ctx, x, y, r + 1, r + 1.05, '#e7dfc1')
  oval(ctx, x, y, r, r, '#77b4af')
  oval(ctx, x, y, r * 0.71, r * 0.71, '#9acac0')
  oval(ctx, x + 0.26, y + 0.39, r * 0.29, r * 0.29, '#678d8c')
  oval(ctx, x, y, r * 0.25, r * 0.25, '#ecedd0')
}

function plaza(ctx: Canvas, view: BuildingView) {
  parcel(ctx, '#bcc590', '#e4dbb9')
  crossing(ctx, 2.2, 2.2, 43.6, 43.6)
  oval(ctx, 24.4, 24.6, 15.8, 15.8, '#899a7334')
  oval(ctx, 24, 24, 15.8, 15.8, '#d8cb9f')
  oval(ctx, 24, 24, 12.8, 12.8, '#e8deb8')
  basin(ctx, 24, 24, 6.8)
  const corners = [[8.25, 8.6], [39.75, 8.6], [8.25, 39.4], [39.75, 39.4]]
  for (const [index, [x, y]] of corners.entries()) {
    plant(ctx, view, x, y, 2.42, index % 2 ? 2 : 0)
    plant(ctx, view, x + (index % 2 ? -3.1 : 3.1), y + (index < 2 ? 4.1 : -4.1), 1.63, index < 2 ? 3 : 1)
    rect(ctx, x - 2.4, y + (index < 2 ? 5.6 : -5.6), 3.4, 0.72, '#ac906b', 0.32)
  }
}

const hallMain: Structure = { x: 13.7, y: 9.8, w: 20.6, d: 15.18, h: 0.61 }

function hall(ctx: Canvas, view: BuildingView) {
  parcel(ctx, '#c9ca9b', '#e4dabc')
  rect(ctx, 4.65, 5.15, 38.6, 32.2, '#ded5b4', 1.05)
  driveway(ctx, 17.8, 27.7, 12.4, 18.3, '#ece0c2')
  gabled(ctx, view, { x: 5.5, y: 12.15, w: 12.4, d: 13.05, h: 0.41 }, clay, '#b47458')
  gabled(ctx, view, { x: 30.1, y: 12.15, w: 12.4, d: 13.05, h: 0.41 }, clay, '#b47458')
  const main = structure(ctx, view, hallMain, stone, 3, false, true)
  const center = { x: 18.8, y: 10.7, w: 10.4, d: 10.95, z: hallMain.h, h: 0.19 }
  const cupola = structure(ctx, view, center, teal, 1)
  oval(ctx, cupola.x + 5.2, cupola.y + 5.45, 3.45, 3.55, '#afd0ae')
  oval(ctx, cupola.x + 4.6, cupola.y + 4.8, 1.2, 1.2, cream)
  line(ctx, '#dbbf99', 1.2, main.x + 2.65, main.y + main.d - 1.3, main.x + main.w - 2.65, main.y + main.d - 1.3)
  for (let j = 0; j < 3; j += 1) line(ctx, '#bdad8e', 0.56, 16.6 + j * 0.44, 31.3 + j * 1.15, 31.4 - j * 0.44, 31.3 + j * 1.15)
  plant(ctx, view, 10.7, 34.6, 2.72, 0)
  plant(ctx, view, 37.3, 34.6, 2.72, 1)
  plant(ctx, view, 6.8, 40.2, 2.28, 1)
  plant(ctx, view, 41.2, 40.2, 2.25, 4)
}

function boat(ctx: Canvas, x: number, y: number, color: string, heading: number, size = 1, sail = false) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(heading)
  ctx.scale(size, size)
  poly(ctx, '#3d73794d', 0.55, -4.3, 3.05, -0.95, 3.05, 4.45, -1.95, 4.45, -1.95, -0.95)
  poly(ctx, color, 0, -5.65, 2.65, -1.8, 2.65, 3.95, -2.65, 3.95, -2.65, -1.8)
  if (sail) {
    poly(ctx, cream, -1.45, 2.05, 0.62, -3.1, 1.12, 2.35)
    line(ctx, '#8ea89c', 0.48, 0.61, -3.02, 1.11, 2.3)
  } else {
    rect(ctx, -1.5, -0.95, 3, 3.25, cream, 0.55)
    rect(ctx, -1.2, -0.61, 2.4, 1.05, '#729fa5', 0.23)
  }
  ctx.restore()
}

function dock(ctx: Canvas, x: number, y: number, width: number, height: number) {
  rect(ctx, x + 0.5, y + 0.7, width, height, '#487b7666', 0.46)
  rect(ctx, x, y, width, height, timber, 0.46)
  line(ctx, '#e0bf88', 0.48, x + 0.35, y + 0.35, x + width - 0.35, y + 0.35)
  for (let i = 1.7; i < width; i += 2.17) {
    line(ctx, '#8e72524d', 0.38, x + i, y + 0.53, x + i, y + height - 0.4)
  }
}

function harbor(ctx: Canvas, view: BuildingView) {
  rect(ctx, 1.8, 3.2, 42.65, 42.3, '#d2c6a3', 1.25)
  driveway(ctx, 3.2, 23.2, 37.45, 5.5, '#e6d7b8')
  rect(ctx, 39.8, 5.8, 5.75, 35.7, '#c2a477', 1.33)
  for (const [index, y] of [9.2, 22.1, 34.8].entries()) {
    dock(ctx, 41.2, y, 12.5, 3.2)
    boat(ctx, 51.7, y + 5.85, index === 1 ? '#4c8383' : '#c58164', Math.PI / 2, index === 0 ? 0.92 : 0.8, index !== 1)
  }
  gabled(ctx, view, { x: 6.2, y: 6.9, w: 18.55, d: 13.3, h: 0.29 }, seaGlass, '#5e8585', true)
  gabled(ctx, view, { x: 7.95, y: 29.5, w: 13.7, d: 9.75, h: 0.23 }, clay, '#b36655')
  const roof = structure(ctx, view, { x: 27.5, y: 10.7, w: 8.25, d: 8.75, h: 0.2 }, stone, 1, false, true)
  rooftop(ctx, roof, '#a5b6a4')
  for (let i = 0; i < 4; i += 1) rect(ctx, 27 + (i % 2) * 4.9, 32.55 + Math.floor(i / 2) * 4.4, 3.3, 3.05, i % 2 ? '#a88c60' : '#a7a471', 0.24)
  plant(ctx, view, 5.5, 38.95, 1.85, 0)
}

function boathouse(ctx: Canvas, view: BuildingView) {
  parcel(ctx, '#c4c894', '#e3d7b4')
  dock(ctx, 27.6, 27.5, 15.4, 8.9)
  gabled(ctx, view, { x: 6.35, y: 9.85, w: 25.5, d: 17.3, h: 0.27 }, teal, '#4f857e')
  boat(ctx, 34.6, 31.5, '#cc8c70', Math.PI / 2, 0.9)
  boat(ctx, 14.55, 35.8, '#b29a6d', Math.PI / 2, 0.72, true)
  plant(ctx, view, 38.5, 11.65, 2, 1)
  plant(ctx, view, 6.25, 29.6, 2.1, 3)
}

const beacon: Structure = { x: 20.05, y: 15.55, w: 8.1, d: 11.45, h: 0.89, z: 0.17 }

function lighthouse(ctx: Canvas, view: BuildingView) {
  oval(ctx, 24, 24, 20, 19.2, '#ced1a1')
  oval(ctx, 24, 24, 15.5, 14.65, '#e4d6af')
  driveway(ctx, 6.5, 22.25, 16.65, 4.1, walkway)
  structure(ctx, view, { x: 16.5, y: 13.55, w: 15.4, d: 15.45, h: 0.17 }, stone, 0, false, true)
  const white = { ...stone, roof: '#f2e7d2', side: '#b29f8d', front: '#e2d0b9', rim: '#faf1d9' }
  const band = { ...clay, roof: '#bb7868', side: '#a55f57', front: '#c48071' }
  const segment = { ...beacon, h: beacon.h / 3 }
  structure(ctx, view, segment, white)
  structure(ctx, view, { ...segment, z: (beacon.z ?? 0) + segment.h }, band)
  const roof = structure(ctx, view, { ...segment, z: (beacon.z ?? 0) + segment.h * 2 }, white, 1)
  oval(ctx, roof.x + roof.w / 2, roof.y + roof.d / 2, 4.75, 5.3, '#b36e61')
  oval(ctx, roof.x + roof.w / 2 - 0.24, roof.y + roof.d / 2 - 0.37, 2.4, 2.8, '#dda085')
  plant(ctx, view, 13.25, 33.6, 2.45, 1)
  plant(ctx, view, 36, 22.3, 1.84, 2)
}

function farm(ctx: Canvas, view: BuildingView) {
  parcel(ctx, '#bab182', '#e2d7ab')
  const crops = ['#b2be80', '#929f68', '#c0bc79', '#97a571']
  for (let i = 0; i < 12; i += 1) {
    const x = 6.1 + i * 3.18
    line(ctx, crops[i % crops.length], 1.89, x, 6.7, x + 0.1, 25.45)
    if (i < 7) line(ctx, crops[(i + 2) % crops.length], 1.6, x, 31.35, x + 0.16, 41.55)
  }
  line(ctx, '#ded0a3', 1.8, 3.3, 28.4, 44.7, 28.4)
  gabled(ctx, view, { x: 29.5, y: 30.65, w: 11.3, d: 7.8, h: 0.18 }, clay, '#b76e53')
  const silo = { x: 38.1, y: 37.4, w: 3.65, d: 4.4, h: 0.19 }
  const roof = structure(ctx, view, silo, stone, 0, false, true)
  oval(ctx, roof.x + 1.825, roof.y + 2.2, 2.1, 2.02, '#e9d8ae')
  plant(ctx, view, 5.55, 42.85, 2.05, 1)
  plant(ctx, view, 42.9, 26.05, 1.7, 3)
}

function greenhouse(ctx: Canvas, view: BuildingView) {
  parcel(ctx, '#b9c993', '#e0d7b5')
  for (const x of [6.65, 18.8, 30.9]) {
    const roof = structure(ctx, view, { x, y: 7.8, w: 10.1, d: 25.65, h: 0.14 }, { ...teal, roof: '#b1c7a8' }, 1, true, true)
    rect(ctx, roof.x + 1.45, roof.y + 1.55, roof.w - 2.9, roof.d - 3.1, '#9abca9', 0.59)
    line(ctx, '#dfebcb', 0.75, roof.x + 5.07, roof.y + 0.45, roof.x + 5.07, roof.y + 25.15)
    for (let j = 1; j < 5; j += 1) line(ctx, '#d7e3c6', 0.55, roof.x + 0.86, roof.y + 4.85 * j, roof.x + 9.3, roof.y + 4.85 * j)
  }
  rect(ctx, 7.7, 36.65, 31.7, 2.8, '#e3dbb9', 0.65)
  plant(ctx, view, 39, 40.7, 2.1, 1)
  plant(ctx, view, 8.2, 40.65, 1.9, 0)
}

export function scenic(ctx: Canvas, building: Building, view: BuildingView) {
  switch (building.kind) {
    case 'plaza':
      plaza(ctx, view)
      break
    case 'hall':
      hall(ctx, view)
      break
    case 'farm':
      farm(ctx, view)
      break
    case 'greenhouse':
      greenhouse(ctx, view)
      break
    case 'boathouse':
      boathouse(ctx, view)
      break
    case 'lighthouse':
      lighthouse(ctx, view)
      break
    case 'harbor':
      harbor(ctx, view)
      break
  }
}

function facilityBox(kind: FacilityKind): Structure {
  switch (kind) {
    case 'hospital': return { x: 7.3, y: 8.9, w: 26.5, d: 24.2, h: 0.68 }
    case 'school': return { x: 6.75, y: 7.95, w: 29.35, d: 15.35, h: 0.42 }
    case 'water':
    case 'sewage': return { x: 6.8, y: 7.55, w: 25.35, d: 14.3, h: 0.37 }
    case 'power': return { x: 6.8, y: 7.55, w: 23.5, d: 18.15, h: 0.39 }
    case 'waste': return { x: 7.35, y: 9.65, w: 31.2, d: 21.25, h: 0.44 }
    case 'park': return { x: 30, y: 9, w: 9.1, d: 8.7, h: 0.19 }
    case 'police':
    case 'fire': return { x: 6.8, y: 7.35, w: 29.35, d: 21, h: 0.31 }
    default: return { x: 7, y: 8, w: 25, d: 20, h: 0.35 }
  }
}

function serviceBadge(ctx: Canvas, kind: FacilityKind, x: number, y: number, iconRadius: number) {
  const { ink, fill } = FACILITY_COLORS[kind]
  rect(ctx, x - iconRadius * 1.25, y - iconRadius * 1.24, iconRadius * 2.5, iconRadius * 2.48, kind === 'hospital' ? '#fff0e1' : fill, iconRadius * 0.31)
  drawFacilitySymbol(ctx, kind, x, y, iconRadius * 0.9)
  if (kind === 'hospital') line(ctx, ink, 0.65, x - iconRadius * 0.77, y + iconRadius * 1.18, x + iconRadius * 0.77, y + iconRadius * 1.18)
}

function tank(ctx: Canvas, view: BuildingView, x: number, y: number, r: number, water: string) {
  shadow(ctx, view, x - r, y - r, r * 2, r * 2, 0.12)
  const tx = view.riseX * 0.10
  const ty = view.riseY * 0.1
  oval(ctx, x, y, r, r, '#899b89')
  oval(ctx, x + tx, y + ty, r, r, '#cad0af')
  oval(ctx, x + tx, y + ty, r * 0.8, r * 0.8, water)
  line(ctx, '#dae0c5', 0.65, x + tx - r * 0.74, y + ty, x + tx, y + ty)
  oval(ctx, x + tx, y + ty, r * 0.2, r * 0.2, '#d3d8bb')
}

function emergencyCourt(ctx: Canvas, kind: FacilityKind) {
  driveway(ctx, 7.8, 27.15, 31.05, 14.5, '#aeb1a0')
  for (let i = 0; i < 3; i += 1) {
    const x = 12.45 + i * 8.65
    line(ctx, '#e4dfc6', 0.58, x - 2.35, 31.05, x - 2.35, 39.6)
    rect(ctx, x, 32.85, 3.5, 6.75, kind === 'fire' ? '#c37d62' : '#e2dbc1', 0.67)
    rect(ctx, x + 0.25, 34.5, 3, 1.85, '#72918b', 0.22)
  }
}

function solar(ctx: Canvas, x: number, y: number, width: number, height: number) {
  poly(ctx, '#77949a', x + 0.78, y + 0.52, x + width + 0.78, y + 0.52, x + width - 0.7, y + height + 0.52, x - 0.58, y + height + 0.52)
  poly(ctx, '#557a91', x, y, x + width, y, x + width - 1.25, y + height, x - 1.25, y + height)
  line(ctx, '#a7c1bc', 0.49, x - 0.56, y + height / 2, x + width - 0.56, y + height / 2)
  for (let i = 1; i < 3; i += 1) line(ctx, '#a7c1bc', 0.4, x + width * i / 3, y, x + width * i / 3 - 1.25, y + height)
}

export function facility(ctx: Canvas, kind: FacilityKind, building: Building, view: BuildingView, day: number) {
  const progress = Math.max(0, Math.min(1, (day - building.builtAt) / Math.max(1, building.readyAt - building.builtAt)))
  const finished = day >= building.readyAt
  const model = facilityBox(kind)
  const scaled = finished ? model : { ...model, h: model.h * (0.22 + progress * 0.63) }
  parcel(ctx, kind === 'park' || kind === 'school' ? '#aebf8e' : finished ? '#d8d2b6' : '#ceba98', '#e8dcba')
  const { ink } = FACILITY_COLORS[kind]
  const exterior = kind === 'fire' ? clay : kind === 'police' || kind === 'school' ? atlas : kind === 'park' ? teal : kind === 'hospital' ? stone : utility
  if (kind === 'park') {
    crossing(ctx, 3, 3, 42, 42)
    basin(ctx, 20.6, 22.25, 5.05)
    const stands = [[8.4, 10.2], [36.35, 12.3], [12.15, 37.65], [37.3, 34.2], [31.05, 39.35]]
    for (const [index, [x, y]] of stands.entries()) plant(ctx, view, x, y, index % 2 ? 2.75 : 3.45, index % 4)
  } else if (kind === 'school') {
    rect(ctx, 21.5, 26.4, 21.25, 15.2, '#83a87e', 0.73)
    line(ctx, '#d9dfbb', 0.64, 31.8, 27.4, 31.8, 40.6)
    oval(ctx, 31.8, 33.95, 2.68, 2.78, '#c5d1a6')
    oval(ctx, 31.8, 33.95, 2.11, 2.18, '#83a87e')
    plant(ctx, view, 8.2, 37.8, 2.6, 1)
    plant(ctx, view, 14.1, 38.9, 1.9, 0)
  } else if (kind === 'water' || kind === 'sewage') {
    const water = kind === 'water' ? '#8ab9b4' : '#a3ac80'
    tank(ctx, view, 13.7, 33.25, 6.25, water)
    tank(ctx, view, 32.35, 33.6, 7.35, water)
    plant(ctx, view, 39.2, 11.5, 1.95, 3)
  } else if (kind === 'power') {
    for (const [x, y] of [[31.8, 10.2], [31.8, 18.5], [10.2, 30.8], [10.2, 38.8], [24.4, 30.8]]) solar(ctx, x, y, 10.2, 5.35)
  } else if (kind === 'waste') {
    for (const [index, x] of [9, 19.7, 30.5].entries()) {
      rect(ctx, x, 34.1, 7.9, 6.2, ['#809f8b', '#bb9968', '#b98b70'][index], 0.55)
      line(ctx, '#e1d1a8', 0.8, x + 1.3, 35, x + 6.65, 35)
    }
  } else {
    emergencyCourt(ctx, kind)
  }
  const roof: Roof = structure(ctx, view, scaled, exterior, kind === 'hospital' ? 4 : 2, kind === 'hospital', true)
  if (kind === 'hospital') {
    const ward = { x: 31.2, y: 7.1, w: 10.4, d: 18.65, h: finished ? 0.4 : 0.13 }
    const annex = structure(ctx, view, ward, atlas, 2, true, true)
    rooftop(ctx, annex, '#c1d4c6')
  } else if (kind !== 'park') {
    rooftop(ctx, roof, '#c6d2b8', false)
  }
  const centerX = roof.x + roof.w * (kind === 'park' ? 0.5 : 0.45)
  const centerY = roof.y + roof.d * 0.5
  serviceBadge(ctx, kind, centerX, centerY, kind === 'hospital' ? 8.9 : model.w > 21 ? 6.3 : 3.35)
  if (!finished) {
    rect(ctx, 11.45, 43.1, 25.1, 2.08, '#ad9c7c', 0.78)
    if (progress > 0) rect(ctx, 11.45, 43.1, 25.1 * progress, 2.08, ink, 0.78)
  }
}

export function landmarkPrimaryStructure(building: Building, day: number): Structure | undefined {
  if (building.kind === 'hall') return hallMain
  if (building.kind === 'lighthouse') return beacon
  if (Object.hasOwn(FACILITY_COLORS, building.kind)) {
    const model = facilityBox(building.kind as FacilityKind)
    if (day >= building.readyAt) return model
    const progress = Math.max(0, Math.min(1, (day - building.builtAt) / Math.max(1, building.readyAt - building.builtAt)))
    return { ...model, h: model.h * (0.22 + progress * 0.63) }
  }
  return undefined
}
