export type Pixel = readonly [x: number, y: number]
export interface PixelLight { x: number; y: number; color: string; radius?: number }
export interface PixelMotion { x: number; y: number; kind: 'smoke' | 'spark' | 'windmill' | 'waterwheel' | 'fountain' }
export interface SpriteFrame {
  image: CanvasImageSource
  x: number
  y: number
  width: number
  height: number
  anchorX: number
  anchorY: number
  lights: readonly PixelLight[]
  motions: readonly PixelMotion[]
}

export function pixelCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  return { canvas, ctx }
}

export function pixelSeed(x: number, y: number, seed = 0) {
  const value = Math.imul(x ^ seed, 0x45d9f3b) ^ Math.imul(y + seed, 0x119de1f3)
  return (Math.imul(value ^ (value >>> 16), 0x45d9f3b) >>> 0) / 0x100000000
}

export class Pixels {
  constructor(readonly ctx: CanvasRenderingContext2D) {}

  rect(x: number, y: number, width: number, height: number, color: string) {
    this.ctx.fillStyle = color
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height))
  }

  polygon(points: readonly Pixel[], color: string) {
    this.ctx.fillStyle = color
    const rows = points.map(point => point[1])
    for (let y = Math.floor(Math.min(...rows)); y < Math.ceil(Math.max(...rows)); y++) {
      const row = y + .5
      const intersections: number[] = []
      for (let index = 0; index < points.length; index++) {
        const [ax, ay] = points[index]
        const [bx, by] = points[(index + 1) % points.length]
        if ((ay > row) !== (by > row)) intersections.push(ax + (bx - ax) * (row - ay) / (by - ay))
      }
      intersections.sort((a, b) => a - b)
      for (let index = 1; index < intersections.length; index += 2) {
        const start = Math.ceil(intersections[index - 1] - .5)
        const end = Math.ceil(intersections[index] - .5)
        this.ctx.fillRect(start, y, end - start, 1)
      }
    }
  }

  line(start: Pixel, end: Pixel, color: string, width = 1) {
    let x = Math.round(start[0])
    let y = Math.round(start[1])
    const ex = Math.round(end[0])
    const ey = Math.round(end[1])
    const dx = Math.abs(ex - x)
    const dy = -Math.abs(ey - y)
    const sx = x < ex ? 1 : -1
    const sy = y < ey ? 1 : -1
    let error = dx + dy
    this.ctx.fillStyle = color
    while (true) {
      this.ctx.fillRect(x - (width >> 1), y - (width >> 1), width, width)
      if (x === ex && y === ey) break
      const step = error * 2
      if (step >= dy) { error += dy; x += sx }
      if (step <= dx) { error += dx; y += sy }
    }
  }
}

type Page = ReturnType<typeof pixelCanvas> & { x: number; y: number; row: number }

/** Packs generated sprites into reusable canvases. Replacements can be painted from an image here. */
export class SpriteAtlas {
  private pages: Page[] = []
  private frames = new Map<string, SpriteFrame>()

  get(key: string, width: number, height: number, anchorX: number, anchorY: number,
    paint: (pixels: Pixels, lights: PixelLight[], motions: PixelMotion[]) => void): SpriteFrame {
    const previous = this.frames.get(key)
    if (previous) return previous
    let page = this.pages.at(-1)
    const size = Math.max(768, width + 2, height + 2)
    if (page && page.x + width + 2 > page.canvas.width) {
      page.x = 0
      page.y += page.row
      page.row = 0
    }
    if (!page || page.y + height + 2 > page.canvas.height || width + 2 > page.canvas.width) {
      page = { ...pixelCanvas(size, size), x: 0, y: 0, row: 0 }
      this.pages.push(page)
    }
    const x = page.x + 1
    const y = page.y + 1
    page.x += width + 2
    page.row = Math.max(page.row, height + 2)
    const lights: PixelLight[] = []
    const motions: PixelMotion[] = []
    page.ctx.save()
    page.ctx.translate(x, y)
    page.ctx.beginPath()
    page.ctx.rect(0, 0, width, height)
    page.ctx.clip()
    paint(new Pixels(page.ctx), lights, motions)
    page.ctx.restore()
    const sprite = { image: page.canvas, x, y, width, height, anchorX, anchorY, lights, motions }
    this.frames.set(key, sprite)
    return sprite
  }
}
