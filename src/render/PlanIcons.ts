import { pixelCanvas } from './PixelArt'

export type PlanIconDetail = 'tiny' | 'compact' | 'full'
type Ink = 'r' | 'h' | 's' | 'w' | 'p'
type IconDesign = {
  label: string
  color: string
  inks: Record<Ink, string>
  pixels: Record<PlanIconDetail, readonly string[]>
}

// Each glyph has artwork for the three sizes used on the map and in the legend.
export const planIcons = {
  residential: {
    label: '住宅', color: '#e0a082',
    inks: { r: '#bc735a', h: '#ecb79a', s: '#905442', w: '#e1c5a1', p: '#f3dcb3' },
    pixels: {
      tiny: ['.h.', 'rrr', '.w.'],
      compact: [
        '...#...',
        '..#h#..',
        '.#hrr#.',
        '#hrrrs#',
        '.#w#w#.',
        '.#w#w#.',
        '.#####.',
      ],
      full: [
        '.....#.....',
        '....#h#....',
        '...#hhrr#..',
        '..#hhrrrr#.',
        '.#hhrrrsrs#',
        '.#########.',
        '..#wwpww#..',
        '..#pw#pw#..',
        '..#ww#ww#..',
        '..#######..',
        '...........',
      ],
    },
  },
  commercial: {
    label: '商業', color: '#edc47e',
    inks: { r: '#c08b50', h: '#f3d7a1', s: '#926842', w: '#cbb38d', p: '#f0e0bb' },
    pixels: {
      tiny: ['hhh', 'rrr', 'w.w'],
      compact: [
        '.......',
        '.#####.',
        '#hrhrh#',
        '#rsrsr#',
        '#######',
        '.#p#p#.',
        '.#####.',
      ],
      full: [
        '...........',
        '..#######..',
        '..#hhrhh#..',
        '.#rhrhrhr#.',
        '#rhrhrhrhr#',
        '#rsrsrsrsr#',
        '.#########.',
        '..#pr#rp#..',
        '..#ww#ww#..',
        '..#######..',
        '...........',
      ],
    },
  },
  industrial: {
    label: '工業', color: '#a4beb9',
    inks: { r: '#8da8a3', h: '#c6d8cf', s: '#5c7974', w: '#aabbb1', p: '#e8ae71' },
    pixels: {
      tiny: ['..h', 'rrr', 'rrs'],
      compact: [
        '....##.',
        '....#r#',
        '..#.#r#',
        '.#r##s#',
        '#rhrrs#',
        '#w#wps#',
        '#######',
      ],
      full: [
        '.......###.',
        '.......#h#.',
        '.......#r#.',
        '...#...#s#.',
        '..#r#..#s#.',
        '.#hrr###s#.',
        '#hrrhrrrs#.',
        '#rwwrwwrs#.',
        '#rwp#wpws#.',
        '##########.',
        '...........',
      ],
    },
  },
  civic: {
    label: '施設', color: '#c3abd5',
    inks: { r: '#a48bb9', h: '#e1cde8', s: '#75608b', w: '#cbb6d5', p: '#eadbee' },
    pixels: {
      tiny: ['h.h', 'rrr', '.w.'],
      compact: [
        '.##.##.',
        '.#h#h#.',
        '.#rrr#.',
        '..#s#..',
        '..#w#..',
        '.#w#s#.',
        '.#####.',
      ],
      full: [
        '.......#...',
        '.......#hh#',
        '..##...##..',
        '..#h###h#..',
        '..#rrrrr#..',
        '...#w#s#...',
        '...#wps#...',
        '...#wws#...',
        '..#ww#ss#..',
        '..#ww#ss#..',
        '..#######..',
      ],
    },
  },
} satisfies Record<string, IconDesign>

export type PlanIconKind = keyof typeof planIcons
export const planIconKinds: readonly PlanIconKind[] = ['residential', 'commercial', 'industrial', 'civic']
const frames = new Map<string, HTMLCanvasElement>()

export function planIconSprite(kind: PlanIconKind, detail: PlanIconDetail) {
  const key = `${kind}:${detail}`
  const cached = frames.get(key)
  if (cached) return cached

  const { inks, pixels } = planIcons[kind]
  const rows = pixels[detail]
  const { canvas, ctx } = pixelCanvas(rows[0].length, rows.length)
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ink = row[x]
      if (ink === '.') continue
      ctx.fillStyle = ink === '#' ? '#352e2a' : inks[ink as Ink]
      ctx.fillRect(x, y, 1, 1)
    }
  })
  frames.set(key, canvas)
  return canvas
}
