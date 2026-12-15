import type { Building } from '../sim/types'
import { isIndustryFacility, type IndustryFacility } from '../sim/IndustryConfig'
import { arcana } from './ArcanaPalette'
import { Pixels, SpriteAtlas, pixelSeed, type Pixel, type PixelLight, type PixelMotion } from './PixelArt'

export const ART_CELL = 16
type Palette = { front: string; side: string; light: string; seam: string }
type Roof = { front: string; back: string; ridge: string; seam: string }
type Wall = 'timber' | 'stone' | 'plaster'
type Shape = 'gable' | 'hip' | 'spire' | 'flat'
type Lot = { x: number; y: number; width: number; depth: number }
type BuildingArt = Omit<Building, 'id'>
export type Scenery = 'pine' | 'oak' | 'rock' | 'ore' | 'willow'

const stone: Palette = { front: '#a59c83', side: '#77776d', light: '#c7b79a', seam: '#64675e' }
const timber: Palette = { front: '#bc9970', side: '#896b57', light: '#d8b591', seam: '#543b33' }
const lime: Palette = { front: '#dfc8a0', side: '#a99882', light: '#f4ddad', seam: '#6e5041' }
const brick: Palette = { front: '#9c694d', side: '#704f4a', light: '#c1865f', seam: '#57403a' }
const purpleStone: Palette = { front: '#9582a1', side: '#655b7e', light: '#c0a7bc', seam: '#524964' }
const rust: Roof = { front: '#a95539', back: '#75403d', ridge: '#e4935b', seam: '#783c32' }
const slate: Roof = { front: '#4f7475', back: '#374f5d', ridge: '#8aada2', seam: '#3a555e' }
const plum: Roof = { front: '#764f73', back: '#503951', ridge: '#ba8293', seam: '#573853' }
const thatch: Roof = { front: '#b18951', back: '#806646', ridge: '#d7b577', seam: '#967341' }
const moss: Roof = { front: '#64784e', back: '#405e4c', ridge: '#9fa36b', seam: '#415d43' }
const lapis: Roof = { front: '#54648e', back: '#3e466e', ridge: '#8fa8c8', seam: '#404f72' }
const houses: readonly { palette: Palette; wall: Wall; roof: Roof; shape: Shape }[] = [
  { palette: lime, wall: 'timber', roof: rust, shape: 'gable' },
  { palette: stone, wall: 'stone', roof: slate, shape: 'hip' },
  { palette: timber, wall: 'timber', roof: thatch, shape: 'gable' },
  { palette: lime, wall: 'plaster', roof: plum, shape: 'gable' },
  { palette: brick, wall: 'stone', roof: moss, shape: 'hip' },
  { palette: purpleStone, wall: 'stone', roof: lapis, shape: 'gable' },
]

class LotArt {
  constructor(readonly p: Pixels, readonly anchorX: number, readonly anchorY: number,
    readonly lights: PixelLight[], readonly motions: PixelMotion[]) {}

  vertex = (x: number, y: number, h = 0): Pixel => [this.anchorX + (x - y) * ART_CELL, this.anchorY + (x + y) * ART_CELL / 2 - h]

  ground({ x, y, width, depth }: Lot, color: string, height = 0) {
    this.p.polygon([this.vertex(x, y, height), this.vertex(x + width, y, height),
      this.vertex(x + width, y + depth, height), this.vertex(x, y + depth, height)], color)
  }

  box(lot: Lot, height: number, base: number, color: Palette) {
    const { x, y, width, depth } = lot
    const n = (z: number) => this.vertex(x, y + depth, z)
    const e = (z: number) => this.vertex(x + width, y, z)
    const s = (z: number) => this.vertex(x + width, y + depth, z)
    this.p.polygon([n(base), n(height), s(height), s(base)], color.front)
    this.p.polygon([e(base), e(height), s(height), s(base)], color.side)
    this.ground(lot, color.light, height)
  }

  light(point: Pixel, color: string, radius = 1) {
    this.lights.push({ x: point[0], y: point[1], color, radius })
  }

  motion(point: Pixel, kind: PixelMotion['kind']) {
    this.motions.push({ x: point[0], y: point[1], kind })
  }

  crystal(x: number, y: number, height: number, size: number, color = '#d6a4ff', facets: readonly string[] = arcana.crystal) {
    const [px, py] = this.vertex(x, y, height)
    this.p.polygon([[px - size, py + 4], [px - size, py - 3], [px, py - size * 1.7],
      [px + size, py - 2], [px + size, py + 4], [px, py + 8]], facets[0])
    this.p.polygon([[px - size + 1, py + 3], [px - size + 1, py - 3], [px, py - size * 1.7],
      [px + 1, py + 2], [px, py + 7]], facets[2])
    this.p.polygon([[px, py - size * 1.7], [px + size, py - 2], [px + size, py + 4], [px, py + 7]], facets[1])
    this.p.line([px - 1, py - size + 1], [px - 2, py + 1], color)
    this.light([px, py - 2], color, 4)
    this.motion([px, py - 4], 'spark')
  }

  face(lot: Lot, side: boolean) {
    return side ? (along: number, height: number) => this.vertex(lot.x + lot.width, lot.y + along, height)
      : (along: number, height: number) => this.vertex(lot.x + along, lot.y + lot.depth, height)
  }
}

function panel(p: Pixels, project: (u: number, z: number) => Pixel,
  from: number, to: number, bottom: number, top: number, color: string) {
  p.polygon([project(from, bottom), project(to, bottom), project(to, top), project(from, top)], color)
}

function wallDetails(art: LotArt, lot: Lot, height: number, palette: Palette, material: Wall, floors: number, variant: number) {
  for (const side of [false, true]) {
    const face = art.face(lot, side)
    const length = side ? lot.depth : lot.width
    const { p } = art
    p.line(face(0, 2), face(length, 2), palette.seam)
    p.line(face(0, height - 1), face(length, height - 1), palette.light)
    if (material === 'stone') {
      for (let row = 3; row < height - 2; row += 4) {
        p.line(face(0, row), face(length, row), side ? '#484940' : '#716c5d')
        for (let u = row % 3 * .08 + .12; u < length; u += .24) {
          p.line(face(u, row), face(u, Math.min(height - 1, row + 4)), palette.seam)
          p.line(face(u + .03, row + 1), face(Math.min(length, u + .17), row + 1), palette.light)
        }
      }
    } else if (material === 'timber') {
      const posts = Math.max(2, Math.round(length * 4))
      for (let post = 0; post <= posts; post++) {
        const u = length * post / posts
        p.line(face(u, 2), face(u, height), palette.seam, 2)
        if (post < posts) p.line(face(u, 3), face(u + length / posts, height - 2), palette.seam)
      }
    } else {
      for (let dot = 0; dot < length * height; dot += 3) {
        const u = pixelSeed(dot, variant, 77) * length
        const z = 3 + pixelSeed(dot, variant, 51) * (height - 5)
        const [x, y] = face(u, z)
        p.rect(x, y, 1, 1, side ? '#b0a28a' : palette.light)
      }
    }

    const bays = Math.max(1, Math.floor(length / .34))
    for (let floor = 0; floor < floors; floor++) {
      const sill = 3 + floor * (height - 3) / floors
      const top = Math.min(height - 2, sill + Math.min(7, (height - 4) / floors - 1))
      p.line(face(0, sill - 1), face(length, sill - 1), palette.seam)
      for (let i = 0; i < bays; i++) {
        const u = length * (i + .5) / bays
        const opening = Math.min(.125, length / (bays * 3))
        const door = !side && floor === 0 && i === Math.floor(bays / 2)
        panel(p, face, u - opening, u + opening, door ? 1 : sill, top, '#453644')
        panel(p, face, u - opening * .73, u + opening * .73, door ? 1 : sill + 1, top - 1, door ? arcana.wood : '#ad9266')
        p.line(face(u - opening, sill), face(u + opening, sill), palette.light)
        if (!door) {
          p.line(face(u, sill + 1), face(u, top - 1), '#61493a')
          if (pixelSeed(i + Number(side) * 13, floor, variant * 19) > .34) {
            art.light(face(u, (sill + top) / 2), floor === 0 ? '#f0ad64' : '#ffd08b')
          }
        } else {
          p.line(face(u - opening, top + 1), face(u + opening, top + 1), '#e1b782')
          const [x, y] = face(u + opening * .44, 3)
          p.rect(x, y, 1, 1, '#edae5f')
        }
      }
    }
  }
}

function roofFace(p: Pixels, points: readonly [Pixel, Pixel, Pixel, Pixel], colors: Roof) {
  p.polygon(points, colors.front)
  const [a, b, c, d] = points
  const across = (t: number): [Pixel, Pixel] => [
    [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t],
    [b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t],
  ]
  const rows = Math.max(2, Math.floor((Math.abs(d[1] - a[1]) + Math.abs(d[0] - a[0]) * .3) / 3))
  for (let y = 1; y < rows; y++) {
    const [left, right] = across(y / rows)
    const [lowerLeft, lowerRight] = across((y + 1) / rows)
    p.line(left, right, colors.seam)
    const columns = Math.max(2, Math.ceil(Math.hypot(right[0] - left[0], right[1] - left[1]) / 6))
    for (let column = 0; column < columns; column++) {
      const t = (column + (y % 2 ? .6 : .28)) / columns
      const x = left[0] + (right[0] - left[0]) * t
      const row = left[1] + (right[1] - left[1]) * t
      p.line([x, row], [lowerLeft[0] + (lowerRight[0] - lowerLeft[0]) * t, lowerLeft[1] + (lowerRight[1] - lowerLeft[1]) * t], colors.seam)
      if (column % 3 === y % 3) p.rect(x + 1, row + 1, 2, 1, colors.ridge)
    }
  }
  p.line(a, b, colors.ridge)
  p.line(d, c, colors.seam, 2)
}

function roof(art: LotArt, lot: Lot, height: number, rise: number, color: Roof, shape: Shape) {
  const { p, vertex } = art
  const x = lot.x - .09
  const far = lot.y - .09
  const x2 = lot.x + lot.width + .09
  const near = lot.y + lot.depth + .09
  const middle = (far + near) / 2
  if (shape === 'flat') {
    art.box({ x, y: far, width: x2 - x, depth: near - far }, height + 2, height - 1,
      { front: color.front, side: color.back, light: color.seam, seam: color.ridge })
    const rim: Pixel[] = [vertex(x, far, height + 2), vertex(x2, far, height + 2), vertex(x2, near, height + 2), vertex(x, near, height + 2)]
    for (let i = 0; i < rim.length; i++) p.line(rim[i], rim[(i + 1) % rim.length], color.ridge)
    return
  }
  const hip = shape === 'hip' || shape === 'spire' ? (x2 - x) * (shape === 'spire' ? .5 : .21) : 0
  const a = vertex(x + hip, middle, height + rise)
  const b = vertex(x2 - hip, middle, height + rise)
  roofFace(p, [a, b, vertex(x2, far, height), vertex(x, far, height)], { ...color, front: color.back })
  p.polygon([b, vertex(x2, far, height), vertex(x2, near, height)], shape === 'gable' ? '#947963' : color.back)
  if (shape === 'gable') {
    p.line(b, vertex(x2, near, height), color.seam, 2)
    p.line(vertex(x2, far, height), b, color.seam)
    p.line(b, vertex(x2, middle, height), '#694a39')
    const [gx, gy] = vertex(x2, middle, height + rise * .3)
    p.rect(gx - 2, gy - 1, 4, 3, '#573e36')
    p.rect(gx, gy, 1, 1, '#cc9b6e')
  }
  p.line(vertex(x2, far, height), vertex(x2, near, height), color.seam, 2)
  roofFace(p, [a, b, vertex(x2, near, height), vertex(x, near, height)], color)
}

function plant(p: Pixels, [x, y]: Pixel, size: number, variant: number) {
  p.rect(x, y - size * .6, 1, size, '#5a4533')
  for (let i = 0; i < 4; i++) {
    const dx = (pixelSeed(i, variant) - .5) * size * 1.4
    const dy = (pixelSeed(i, variant, 81) - .85) * size
    p.rect(x + dx, y + dy, Math.max(2, size * .45), Math.max(2, size * .4), arcana.pine[i + 1])
  }
}

function detailedHouse(art: LotArt, lot: Lot, height: number, rise: number,
  profile: (typeof houses)[number], floors: number, variant: number, chimney = false) {
  art.box(lot, height, 0, profile.palette)
  wallDetails(art, lot, height, profile.palette, profile.wall, floors, variant)
  roof(art, lot, height, rise, profile.roof, profile.shape)
  if (chimney) {
    const x = lot.x + lot.width * .73
    const y = lot.y + lot.depth * .61
    art.box({ x, y, width: .14, depth: .14 }, height + rise + 4, height + rise * .56, brick)
    art.motion(art.vertex(x + .07, y + .07, height + rise + 5), 'smoke')
  }
}

function paintIndustry(art: LotArt, b: BuildingArt, kind: IndustryFacility) {
  const { width, height: depth, variant } = b
  const { p, vertex } = art
  const lot = { x: .13, y: .13, width: width - .26, depth: depth - .26 }
  art.ground(lot, kind === 'loggingCamp' ? '#8c754d' : '#aa9474')
  if (kind === 'quarry' || kind === 'ironMine' || kind === 'crystalMine') {
    art.box({ x: .26, y: .39, width: width * .59, depth: depth * .55 }, 5, 0, stone)
    const pit = { x: .48, y: .60, width: width * .43, depth: depth * .40 }
    art.ground(pit, '#594e47', 6)
    for (let i = 0; i < 4; i++) {
      const [x, y] = vertex(.60 + i * .26, depth * .63, 7)
      p.polygon([[x - 4, y], [x - 1, y - 6], [x + 3, y - 4], [x + 6, y], [x + 2, y + 2]], i % 2 ? '#817e70' : '#c2b39a')
    }
    if (kind === 'crystalMine') {
      const color = b.recipe === 'waterCrystal' ? '#8bd6ef' : b.recipe === 'woodCrystal' ? '#a5dc92' : '#ed9382'
      const facets = b.recipe === 'waterCrystal' ? ['#426f8b', '#6599ad', '#a7e1e2']
        : b.recipe === 'woodCrystal' ? ['#4a6d53', '#6e9f61', '#add68d'] : ['#854658', '#ad5467', '#e88c77']
      for (let i = 0; i < 3; i++) art.crystal(.68 + i * .37, .82 + i * .30, 6, 3 + i % 2, color, facets)
    } else {
      const rail = .68
      p.line(vertex(.52, rail, 7), vertex(width - .25, rail, 1), '#3c423e', 2)
      p.line(vertex(.52, rail + .23, 7), vertex(width - .25, rail + .23, 1), '#d1b68a')
      art.box({ x: width - .78, y: rail, width: .36, depth: .29 }, 8, 4, kind === 'ironMine' ? brick : timber)
      p.line(vertex(.63, .78, 6), vertex(.63, .78, 27), '#4e3833', 3)
      p.line(vertex(.63, .78, 26), vertex(1.6, .78, 26), '#a88054', 3)
      p.line(vertex(1.55, .78, 26), vertex(1.55, .78, 10), '#d5c199')
    }
    detailedHouse(art, { x: width * .65, y: depth * .60, width: .7, depth: .70 }, 13, 6, houses[kind === 'crystalMine' ? 5 : 2], 1, variant)
    return
  }
  const palette = kind === 'smelter' ? brick : kind === 'partsWorks' || kind === 'deviceWorks' ? purpleStone
    : kind === 'materialsWorks' ? stone : kind === 'foodWorks' ? lime : timber
  const roofColor = kind === 'smelter' ? rust : kind === 'partsWorks' || kind === 'deviceWorks' ? plum
    : kind === 'foodWorks' ? moss : kind === 'materialsWorks' || kind === 'warehouse' ? slate : thatch
  const shed = { x: .2, y: .20, width: width - (kind === 'warehouse' ? .4 : .65), depth: depth * (kind === 'warehouse' ? .72 : .54) }
  const walls = kind === 'smelter' || kind === 'deviceWorks' ? 24 : kind === 'loggingCamp' ? 13 : 17
  detailedHouse(art, shed, walls, 8, { palette, wall: palette === timber ? 'timber' : 'stone', roof: roofColor, shape: kind === 'warehouse' ? 'hip' : 'gable' }, 1, variant)
  if (kind === 'loggingCamp' || kind === 'sawmill') {
    for (let i = 0; i < 4; i++) {
      const x = .34 + i * .28, y = depth * .75
      art.box({ x, y, width: .18, depth: .35 }, 4 + i % 2, 1, timber)
      const [endX, endY] = vertex(x + .08, y + .36, 3)
      p.rect(endX - 1, endY - 1, 3, 2, '#e3b576')
    }
    if (kind === 'sawmill') art.motion(vertex(width - .28, depth * .51, 11), 'windmill')
  } else if (kind === 'smelter' || kind === 'foodWorks') {
    const chimney = { x: width * .65, y: .32, width: .33, depth: .31 }
    art.box(chimney, kind === 'smelter' ? 43 : 32, 10, brick)
    art.motion(vertex(chimney.x + .16, chimney.y + .15, kind === 'smelter' ? 44 : 33), 'smoke')
    art.light(vertex(width * .61, depth * .67, 7), '#f6a563', 4)
    if (kind === 'foodWorks') art.box({ x: .38, y: depth - .34, width: .32, depth: .19 }, 5, 0, timber)
  } else if (kind === 'partsWorks' || kind === 'deviceWorks') {
    art.crystal(.55, depth * .78, 5, 4, '#daacee')
    if (kind === 'deviceWorks') {
      art.crystal(width - .66, depth * .73, 7, 4, '#b3eddd', ['#557e85', '#71acaa', '#9ad5ca'])
      art.crystal(width * .47, depth * .50, 34, 5, '#f5ca94')
    }
  } else {
    for (let i = 0; i < 3; i++) {
      art.box({ x: .32 + i * .44, y: depth - .40, width: .26, depth: .23 }, 5 + i % 2, 0, kind === 'warehouse' ? timber : brick)
    }
  }
}

function paintBuilding(art: LotArt, b: BuildingArt, construction: number) {
  const { width, height: depth, kind, density, variant, level } = b
  const { p, vertex } = art
  const lot = { x: .16, y: .16, width: width - .32, depth: depth - .32 }
  art.ground({ x: .08, y: .1, width: width - .16, depth: depth - .16 }, '#b29a655c')
  art.ground({ x: .24, y: .26, width: width - .1, depth: depth - .11 }, arcana.shade)

  if (construction >= 0) {
    art.box(lot, 2 + construction * 2, 0, stone)
    for (const [x, y] of [[lot.x, lot.y + lot.depth], [lot.x + lot.width, lot.y], [lot.x + lot.width, lot.y + lot.depth]]) {
      p.line(vertex(x, y), vertex(x, y, 13), '#67483b', 2)
      p.line(vertex(x, y, 11), vertex(Math.max(lot.x, x - .22), y, 3), '#b19158')
    }
    p.line(vertex(lot.x, depth - .12, 5), vertex(width - .12, depth - .12, 5), '#be9b61', 2)
    p.line(vertex(width - .12, lot.y, 8), vertex(width - .12, depth - .12, 8), '#9b784a', 2)
    return
  }
  if (isIndustryFacility(kind)) { paintIndustry(art, b, kind); return }

  if (kind === 'manaFire' || kind === 'manaStorage') {
    const furnace = kind === 'manaFire'
    const wall = furnace ? brick : purpleStone
    art.box(lot, 3, 0, stone)
    const body = { x: width * .2, y: depth * .19, width: width * .61, depth: depth * .6 }
    detailedHouse(art, body, furnace ? 22 : 17, 10, { palette: wall, wall: 'stone', roof: furnace ? rust : plum, shape: 'hip' }, 1, variant)
    if (furnace) {
      const chimney = { x: width * .63, y: depth * .29, width: .31, depth: .32 }
      art.box(chimney, 41, 17, brick)
      art.ground({ ...chimney, width: .23, depth: .22 }, '#522d31', 42)
      art.motion(vertex(chimney.x + .15, chimney.y + .16, 43), 'smoke')
      art.crystal(width * .27, depth * .88, 10, 5, '#ffc781', ['#9a4f39', '#c0624f', '#ee9762'])
    } else {
      for (const [x, tint] of [[.38, '#f1b287'], [.88, '#96d3e1'], [1.38, '#abd28e']] as const) art.crystal(x, depth - .26, 7, 3, tint)
    }
    return
  }

  if (kind === 'park' || kind === 'plaza' || kind === 'greenhouse' || kind === 'farm' || kind === 'sewage' || kind === 'manaWood' || kind === 'magicFarm') {
    const base = { x: .12, y: .12, width: width - .24, depth: depth - .24 }
    art.ground(base, kind === 'farm' ? '#98754a' : kind === 'plaza' ? '#b4a48a' : '#778653')
    const rim = [vertex(base.x, base.y), vertex(width - .12, base.y), vertex(width - .12, depth - .12), vertex(base.x, depth - .12)]
    for (let i = 0; i < 4; i++) p.line(rim[i], rim[(i + 1) % 4], '#cabb92')
    const isField = kind === 'farm' || kind === 'greenhouse' || kind === 'magicFarm'
    for (let i = 1; i < width * 5; i++) {
      const x = i * .2
      if (isField) {
        p.line(vertex(x, .23), vertex(x, depth - .25), i % 2 ? '#677144' : '#b49b58', 2)
        if (i % 2) for (let y = .55; y < depth - .32; y += .34) {
          const [cx, cy] = vertex(x, y)
          p.rect(cx, cy - 2, 2, 2, b.recipe === 'vegetables' || b.recipe === 'magicVegetables' ? '#acbf6c' : '#dfba6b')
        }
      }
      else if (i % 2 === 0) {
        plant(p, vertex(x, .25), 6, variant + i)
        plant(p, vertex(x, depth - .2), 4, variant + 2 * i)
        for (const y of [.28, depth - .25]) {
          const [fx, fy] = vertex(x + .11, y)
          p.rect(fx, fy - 1, 1, 1, i % 4 === 0 ? '#ffc69d' : '#d4a3ba')
        }
      }
    }
    if (kind === 'farm') {
      const mill = { x: .26, y: .34, width: .64, depth: .65 }
      detailedHouse(art, mill, 14, 8, houses[2], 1, variant)
      art.motion(vertex(.58, .99, 16), 'windmill')
    } else if (kind === 'greenhouse' || kind === 'magicFarm') {
      roof(art, { x: .33, y: .34, width: width - .7, depth: .9 }, 3, 6, slate, 'gable')
      if (kind === 'magicFarm') {
        for (const x of [.46, width - .46]) art.crystal(x, depth - .32, 7, 4, '#c2ed9b', ['#526c54', '#718d5f', '#abc680'])
      }
    } else {
      const center = { x: width / 2, y: depth / 2 }
      art.box({ x: center.x - .37, y: center.y - .37, width: .74, depth: .74 }, 4, 0, stone)
      art.ground({ x: center.x - .28, y: center.y - .28, width: .56, depth: .56 }, '#5c938a', 5)
      if (kind === 'park') art.crystal(center.x, center.y, 10, 4)
      else if (kind === 'manaWood') art.crystal(center.x, center.y, 16, 7, '#c2ed9b', ['#526c54', '#718d5f', '#abc680'])
      else {
        art.box({ x: center.x - .1, y: center.y - .1, width: .2, depth: .2 }, 11, 4, stone)
        art.motion(vertex(center.x, center.y, 12), 'fountain')
      }
    }
    return
  }

  if (kind === 'water' && variant % 4 === 0) {
    art.box(lot, 2, 0, stone)
    const well = { x: width * .25, y: depth * .25, width: width * .5, depth: depth * .52 }
    art.box(well, 9, 2, stone)
    art.ground({ x: well.x + .13, y: well.y + .13, width: well.width - .26, depth: well.depth - .26 }, '#437477', 10)
    for (const x of [well.x + .06, well.x + well.width - .06]) {
      p.line(vertex(x, well.y + well.depth * .58, 9), vertex(x, well.y + well.depth * .58, 23), '#634a39', 2)
    }
    const rope = vertex(width * .5, depth * .51, 15)
    p.line(rope, vertex(width * .5, depth * .51, 23), '#d4b488')
    p.rect(rope[0] - 1, rope[1], 3, 3, '#7e624b')
    roof(art, well, 24, 6, slate, 'gable')
    art.light(vertex(width * .48, depth * .67, 11), '#b7e4dc', 2)
    return
  }

  if (kind === 'power' || kind === 'water' || kind === 'lighthouse' || kind === 'manaTower' || kind === 'manaWater') {
    const tower = { x: width * .24, y: depth * .23, width: width * .51, depth: depth * .52 }
    const profile = kind === 'power' || kind === 'manaTower' ? houses[5] : houses[1]
    const towerHeight = kind === 'manaTower' ? 31 : kind === 'power' ? 39 : kind === 'water' ? 28 : 43
    art.box(lot, 3, 0, stone)
    detailedHouse(art, tower, towerHeight, 12, { ...profile, shape: 'spire' }, 3, variant)
    const top = towerHeight + 13
    if (kind === 'manaWater') art.crystal(width * .5, depth * .49, top, 7, '#bae8f3', ['#467488', '#6098a9', '#92c6c9'])
    else art.crystal(width * .5, depth * .49, top, kind === 'power' ? 7 : 5, kind === 'water' ? '#bdebf0' : '#e4acff')
    for (const [x, y] of [[.25, .29], [width - .23, depth - .23]]) {
      art.box({ x, y, width: .13, depth: .13 }, 4, 0, stone)
      art.light(vertex(x, y, 5), '#bb96ef')
    }
    return
  }

  if (kind === 'hall' || kind === 'school') {
    detailedHouse(art, { ...lot, y: lot.y + .22, depth: lot.depth - .53 }, 26, 11, houses[kind === 'hall' ? 4 : 5], 2, variant)
    for (const offset of [.23, width - .79]) {
      const tower = { x: offset, y: depth - .83, width: .57, depth: .57 }
      detailedHouse(art, tower, 37, 14, { palette: stone, wall: 'stone', roof: kind === 'hall' ? rust : plum, shape: 'spire' }, 3, variant)
    }
    const flag = vertex(width * .57, depth - .29, 22)
    p.polygon([flag, [flag[0], flag[1] + 11], [flag[0] + 5, flag[1] + 7], [flag[0] + 9, flag[1] + 8], [flag[0] + 9, flag[1] - 3]], '#a8504e')
    return
  }

  if (kind === 'commercial' && variant % 4 === 0 && density !== 'high') {
    art.ground(lot, '#a78f69')
    for (let x = .22; x < width - .22; x += .37) {
      const stall = { x, y: .25, width: .26, depth: Math.min(.55, depth - .32) }
      art.box(stall, 4, 0, timber)
      for (const px of [stall.x, stall.x + stall.width]) p.line(vertex(px, stall.depth + .25, 4), vertex(px, stall.depth + .25, 13), '#5a4234')
      roof(art, stall, 13, 3, x > .4 ? plum : rust, 'gable')
      art.light(vertex(x + .12, .67, 6), '#ffce87')
    }
    return
  }

  const residential = kind === 'residential' || kind === 'cottage'
  const workshop = kind === 'industrial' || kind === 'waste'
  const floorCount = (density === 'high' ? 3 : density === 'medium' ? 2 : 1) + (level >= 3 ? 1 : 0)
  const wallHeight = 8 + floorCount * 7 + (level - 1) * 2
  const profile = residential ? houses[variant % houses.length]
    : workshop ? { palette: variant % 2 ? brick : timber, wall: variant % 2 ? 'stone' : 'timber', roof: variant % 2 ? slate : thatch, shape: variant % 3 ? 'gable' : 'flat' } as const
      : kind === 'hospital' ? houses[0] : kind === 'police' ? houses[1] : kind === 'fire' ? houses[4]
        : kind === 'harbor' || kind === 'boathouse' ? houses[2]
          : { ...houses[(variant + 3) % houses.length], roof: [plum, slate, rust][variant % 3] }
  if (residential && density === 'low' && variant % 3 === 2) {
    lot.x += .08
    lot.width -= .13
    lot.depth -= .13
  }
  detailedHouse(art, lot, wallHeight, 6 + Math.min(9, lot.depth * 4) + variant % 3, profile, floorCount, variant, workshop || variant % 3 !== 1)
  if (level > 1 && width >= 2 && !workshop) {
    const bay = { x: .16, y: depth - .56, width: .38, depth: .41 }
    detailedHouse(art, bay, 9 + level * 2, 6, profile, 1, variant)
  }

  if (kind === 'commercial' || kind === 'hospital' || kind === 'police' || kind === 'fire') {
    const [x, y] = vertex(width * .19, depth - .12, 9)
    const color = kind === 'hospital' || kind === 'fire' ? '#b85d56' : '#608399'
    p.polygon([[x, y - 4], [x + 7, y - 1], [x + 7, y + 5], [x, y + 2]], color)
    p.rect(x + 2, y - 1, 3, 2, '#e9ce9b')
    if (kind === 'hospital') p.rect(x + 3, y - 2, 1, 4, '#e9ce9b')
    art.light([x + 3, y + 2], '#efb46a')
  }
  if (kind === 'boathouse') art.motion(vertex(width - .02, depth * .57, 7), 'waterwheel')
  if (kind === 'harbor') {
    art.ground({ x: .18, y: depth - .6, width: width - .35, depth: .53 }, '#a28159')
    for (let i = .26; i < width - .15; i += .21) p.line(vertex(i, depth - .59), vertex(i, depth - .06), '#634b36')
  }
  if (workshop) {
    if (variant % 3 === 0 && kind !== 'waste') {
      for (let i = 0; i < 4; i++) art.box({ x: .21 + i * .13, y: depth - .22, width: .1, depth: .17 }, 4 + i % 2, 0, timber)
      const wheel = vertex(width - .06, depth * .63, 7)
      art.motion(wheel, 'waterwheel')
    } else if (variant % 3 === 1 || kind === 'waste') {
      art.box({ x: width * .75, y: depth - .38, width: .19, depth: .26 }, 10, 0, brick)
      art.light(vertex(width * .81, depth - .11, 5), '#ff9d5a', 3)
    } else {
      for (let i = 0; i < 3; i++) art.box({ x: .17 + i * .18, y: depth - .2, width: .16, depth: .15 }, 3 + i % 2, 0, timber)
    }
  } else {
    plant(p, vertex(width - .13, depth - .18), 5, variant)
    plant(p, vertex(.14, depth - .14), 4, variant + 5)
  }
  if (kind === 'commercial' && variant % 4 === 3 && floorCount > 1) {
    const balcony = { x: lot.x + .14, y: lot.y + lot.depth, width: lot.width * .63, depth: .16 }
    art.box(balcony, 13, 11, timber)
    p.line(vertex(balcony.x, depth + .03, 18), vertex(balcony.x + balcony.width, depth + .03, 18), '#745744', 2)
    for (let t = .04; t < balcony.width; t += .12) {
      p.line(vertex(balcony.x + t, depth + .03, 13), vertex(balcony.x + t, depth + .03, 18), '#a68158')
    }
  }
  if (level >= 3 && density !== 'low') art.crystal(width * .82, depth * .71, wallHeight + 8, 3)
}

export class ArcanaSprites {
  constructor(private readonly atlas = new SpriteAtlas()) {}

  building(building: BuildingArt, day: number) {
    const width = Math.min(8, building.width)
    const height = Math.min(8, building.height)
    const variant = building.variant % 12
    const stage = day >= building.readyAt ? -1 : Math.min(5, Math.max(0, Math.floor(6 * (day - building.builtAt) / Math.max(1, building.readyAt - building.builtAt))))
    const key = [building.kind, width, height, building.density, building.level, variant, stage, building.recipe].join(':')
    const anchorX = height * ART_CELL + 10
    const anchorY = 78
    return this.atlas.get(key, (width + height) * ART_CELL + 20, anchorY + (width + height) * 8 + 16, anchorX, anchorY,
      (p, lights, motions) => paintBuilding(new LotArt(p, anchorX, anchorY, lights, motions), { ...building, width, height, variant }, stage))
  }

  scenery(kind: Scenery, variant: number) {
    return this.atlas.get(`scenery:${kind}:${variant}`, 32, 38, 16, 31, (p, lights, motions) => {
      p.polygon([[6, 32], [16, 28], [28, 33], [18, 36]], arcana.shade)
      if (kind === 'ore') {
        const art = new LotArt(p, 16, 31, lights, motions)
        art.box({ x: -.24, y: -.24, width: .48, depth: .53 }, 3, 0, stone)
        art.crystal(0, 0, 7, 4 + variant % 2)
        art.crystal(.25, -.1, 3, 2)
      } else if (kind === 'rock') {
        p.polygon([[8, 30], [10, 24], [17, 21], [22, 24], [26, 30], [19, 34]], '#535c55')
        p.polygon([[8, 30], [10, 24], [17, 21], [21, 24], [18, 29]], '#a7a18c')
        p.polygon([[18, 29], [21, 24], [26, 30], [19, 34]], '#737c70')
        p.rect(12, 28, 3, 1, '#6e8053')
      } else if (kind === 'pine') {
        p.rect(15, 18, 3, 14, '#604936')
        for (let branch = 0; branch < 3; branch++) {
          const level = 16 - branch * 5
          const tip: Pixel = [16 + variant % 2, level - 8]
          const spread = 9 - branch * 2
          p.polygon([tip, [16 + spread, level + 10], [16, level + 12], [16 - spread, level + 8]], arcana.pine[1])
          p.polygon([tip, [16, level + 10], [16 - spread, level + 8]], arcana.pine[3])
          p.line([tip[0] - 1, tip[1] + 5], [16 - spread + 2, level + 5], arcana.pine[4])
        }
      } else {
        p.line([16, 31], [16, 13], '#6d533d', 3)
        p.line([16, 27], [22, 14], '#5b453b', 2)
        for (let branch = 0; branch < 13; branch++) {
          const x = 15 + (pixelSeed(branch, variant, 88) - .5) * 16
          const y = 10 + pixelSeed(branch, variant, 29) * 14
          const tint = kind === 'willow' ? ['#45584b', '#718457', '#8a955a', '#9fa166'] : arcana.pine.slice(1)
          p.polygon([[x - 6, y], [x - 2, y - 5], [x + 3, y - 6], [x + 6, y - 3], [x + 7, y + 2], [x + 4, y + 5], [x - 3, y + 5]], tint[branch % tint.length])
          if (branch % 4 === 0) p.rect(x, y - 2, 3, 1, '#9ba35d')
        }
      }
    })
  }
}
