import { Pixels, pixelSeed, type Pixel, type PixelLight, type PixelMotion } from './PixelArt'

export const lightModes = [
  ['auto', '自動'], ['day', '昼'], ['dusk', '夕方'], ['night', '夜'], ['dawn', '朝'],
] as const
export type LightMode = typeof lightModes[number][0]
type Ambient = { red: number; green: number; blue: number; glow: number }
const day: Ambient = { red: 255, green: 251, blue: 238, glow: 0 }
const dusk: Ambient = { red: 230, green: 178, blue: 153, glow: .59 }
const night: Ambient = { red: 115, green: 146, blue: 188, glow: 1 }
const dawn: Ambient = { red: 223, green: 200, blue: 179, glow: .43 }
const fixed = { day, dusk, night, dawn }
const cycle = [
  { phase: 0, light: dawn }, { phase: .19, light: day }, { phase: .48, light: day },
  { phase: .64, light: dusk }, { phase: .8, light: night }, { phase: .93, light: night }, { phase: 1, light: dawn },
]

export function ambientAt(mode: LightMode, elapsed: number): Ambient {
  if (mode !== 'auto') return fixed[mode]
  const phase = (elapsed / 115_000 + .23) % 1
  const index = cycle.findIndex(item => item.phase > phase)
  const { light: from, phase: start } = cycle[index - 1]
  const { light: to, phase: end } = cycle[index]
  const factor = (phase - start) / (end - start)
  const ease = factor * factor * (3 - 2 * factor)
  return {
    red: Math.round(from.red + (to.red - from.red) * ease),
    green: Math.round(from.green + (to.green - from.green) * ease),
    blue: Math.round(from.blue + (to.blue - from.blue) * ease),
    glow: from.glow + (to.glow - from.glow) * ease,
  }
}

export function tintScene(ctx: CanvasRenderingContext2D, width: number, height: number, ambient: Ambient) {
  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = `rgb(${ambient.red} ${ambient.green} ${ambient.blue})`
  ctx.fillRect(0, 0, width, height)
  ctx.restore()
}

export function pixelGlow(p: Pixels, light: PixelLight, glow: number) {
  if (glow < .04) return
  const { x, y, color, radius = 2 } = light
  const { ctx } = p
  ctx.globalAlpha = glow * .08
  p.rect(x - radius - 2, y - radius, radius * 2 + 4, radius * 2 + 1, color)
  p.rect(x - radius, y - radius - 2, radius * 2 + 1, radius * 2 + 4, color)
  ctx.globalAlpha = glow * .36
  p.rect(x - radius, y - 1, radius * 2 + 1, 3, color)
  p.rect(x - 1, y - radius, 3, radius * 2 + 1, color)
  ctx.globalAlpha = glow * .78
  p.rect(x - 1, y - 1, 2, 2, color)
  ctx.globalAlpha = 1
}

export function animateDetail(p: Pixels, motion: PixelMotion, x: number, y: number, now: number) {
  if (motion.kind === 'smoke') {
    for (let index = 0; index < 3; index++) {
      const age = (now / 1500 + index / 3 + pixelSeed(x, y)) % 1
      p.ctx.globalAlpha = (1 - age) * .58
      p.rect(x + age * 7 - 1, y - age * 12, 2 + age * 4, 2 + age * 2, '#d4ccc0')
    }
    p.ctx.globalAlpha = 1
  } else if (motion.kind === 'windmill' || motion.kind === 'waterwheel') {
    const water = motion.kind === 'waterwheel'
    const radius = water ? 6 : 9
    const angle = (Math.floor(now / 110) + Math.floor(pixelSeed(x, y) * 12)) * .16
    for (let arm = 0; arm < (water ? 8 : 4); arm++) {
      const theta = angle + arm * Math.PI / (water ? 4 : 2)
      const tip: Pixel = [x + Math.cos(theta) * radius, y + Math.sin(theta) * radius]
      p.line([x, y], tip, water ? '#ad875c' : '#ddc99c', water ? 1 : 2)
      p.rect(tip[0], tip[1], 2, 2, '#765843')
    }
    p.rect(x - 1, y - 1, 3, 3, '#624837')
  } else if (motion.kind === 'fountain') {
    for (let j = 0; j < 5; j++) {
      const age = (now / 610 + j / 5) % 1
      p.rect(x + (j - 2) * .9 * age, y - Math.sin(age * Math.PI) * 5 + age * 3, 1, age < .3 ? 2 : 1, '#9ccac4')
    }
  } else {
    const phase = (now / 980 + pixelSeed(x, y)) % 1
    if (phase < .75) {
      p.rect(x - phase * 5, y - phase * 9, 1, 2, '#c6a7e7')
      p.rect(x + phase * 7, y + 2 - phase * 6, 1, 1, '#e3c9f3')
    }
  }
}
