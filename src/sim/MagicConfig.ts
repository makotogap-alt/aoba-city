export const MAGIC_ATTRIBUTES = {
  FIRE: { label: '火', color: '#e28050', enabled: true, capacity: 14, recovery: .005 },
  WATER: { label: '水', color: '#5ebad7', enabled: true, capacity: 16, recovery: .016 },
  WOOD: { label: '木', color: '#82b766', enabled: true, capacity: 18, recovery: .009 },
  EARTH: { label: '土', color: '#b58e69', enabled: false, capacity: 18, recovery: .004 },
  WIND: { label: '風', color: '#99c6b8', enabled: false, capacity: 12, recovery: .012 },
  LIGHT: { label: '光', color: '#e5c77d', enabled: false, capacity: 12, recovery: .012 },
  DARK: { label: '闇', color: '#9e83b8', enabled: false, capacity: 12, recovery: .008 },
} as const

export type MagicAttribute = keyof typeof MAGIC_ATTRIBUTES
export type MagicAmounts = Partial<Record<MagicAttribute, number>>
export const attributeKeys = Object.keys(MAGIC_ATTRIBUTES) as MagicAttribute[]
export const activeAttributes = attributeKeys.filter(kind => MAGIC_ATTRIBUTES[kind].enabled)

export const MAGIC_PRIORITIES = {
  medical: '医療', housing: '住宅', infrastructure: '生活インフラ', food: '食料生産',
  civic: '公共施設', commerce: '商業', industry: '工業',
} as const
export type MagicPriority = keyof typeof MAGIC_PRIORITIES
export const defaultPriority = Object.keys(MAGIC_PRIORITIES) as MagicPriority[]

export const MAGIC_GENERATORS = {
  manaFire: { attribute: 'FIRE', output: 100, workers: 8, range: 5 },
  manaWater: { attribute: 'WATER', output: 100, workers: 5, range: 6 },
  manaWood: { attribute: 'WOOD', output: 80, workers: 4, range: 8 },
} as const
export type GeneratorKind = keyof typeof MAGIC_GENERATORS
export type MagicFacilityKind = GeneratorKind | 'manaTower' | 'manaStorage' | 'magicFarm'
export const MANA_TOWER_RANGE = 8
export const MANA_STORAGE_CAPACITY = 500
export const MAGIC_FUSIONS = {
  steam: { label: '蒸気魔法', attributes: ['FIRE', 'WATER'] },
  growth: { label: '成長魔法', attributes: ['WATER', 'WOOD'] },
  lifeHeat: { label: '生命熱魔法', attributes: ['FIRE', 'WOOD'] },
} as const satisfies Record<string, { label: string; attributes: readonly MagicAttribute[] }>
export type MagicFusion = keyof typeof MAGIC_FUSIONS

export function isGenerator(kind: string): kind is GeneratorKind { return Object.hasOwn(MAGIC_GENERATORS, kind) }

export type MagicOverlay = `${'essence' | 'manaSupply'}-${MagicAttribute}` | 'manaNetwork' | 'manaRange' | 'manaShortage'
export const isMagicOverlay = (mode: string): mode is MagicOverlay => mode.startsWith('essence-') || mode.startsWith('mana')

export interface ManaDeposit { remaining: number; day: number }
export interface MagicState {
  concentrations: Record<MagicAttribute, Uint8Array>
  deposits: Partial<Record<MagicAttribute, Record<number, ManaDeposit>>>
  priority: MagicPriority[]
  lastDay: number
}
