import type { MagicAmounts, MagicAttribute, MagicFusion, MagicPriority } from './MagicConfig'

export const RESOURCE_GROUPS = ['基礎資源', '農業資源', '加工資源', '魔法資源', '高度資源'] as const
type ResourceGroup = typeof RESOURCE_GROUPS[number]

interface ResourceSpec {
  label: string
  group: ResourceGroup
  color: string
  icon: 'log' | 'stone' | 'ore' | 'grain' | 'leaf' | 'board' | 'metal' | 'brick' | 'food' | 'crystal' | 'gear' | 'wand'
  price: number
  storageUnit: string
  description: string
  natural?: { terrain: string; capacity: number; rate: number; recovery: number }
  attribute?: MagicAttribute
  unlock?: string
}

export const RESOURCES = {
  timber: { label: '木材', group: '基礎資源', color: '#b07843', icon: 'log', price: 3, storageUnit: '束',
    description: '森林の周囲で採取し、製材所で板材にします。', natural: { terrain: '森林', capacity: 100, rate: 10, recovery: 1.35 } },
  stone: { label: '石材', group: '基礎資源', color: '#b6b9ae', icon: 'stone', price: 4, storageUnit: '箱',
    description: '起伏のある土地の採石場から得られる有限資源です。', natural: { terrain: '高台・岩場', capacity: 125, rate: 8, recovery: 0 } },
  ore: { label: '鉄鉱石', group: '基礎資源', color: '#b68166', icon: 'ore', price: 7, storageUnit: '箱',
    description: '鉱山で採取し、製鉄所で鉄に変えます。', natural: { terrain: '鉄鉱脈', capacity: 90, rate: 7, recovery: 0 } },
  grain: { label: '穀物', group: '農業資源', color: '#e4bd5e', icon: 'grain', price: 3, storageUnit: '袋',
    description: '平原の農場で育つ作物です。食品加工に使えます。', natural: { terrain: '平原・肥沃地', capacity: 24, rate: 12, recovery: 11 } },
  vegetables: { label: '野菜', group: '農業資源', color: '#8abe68', icon: 'leaf', price: 4, storageUnit: '籠',
    description: '農場の作物です。施設詳細から栽培する作物を選べます。', natural: { terrain: '平原・肥沃地', capacity: 24, rate: 12, recovery: 11 } },
  planks: { label: '板材', group: '加工資源', color: '#d6a775', icon: 'board', price: 6, storageUnit: '束',
    description: '製材所で木材を加工します。建材や魔導具に使えます。' },
  iron: { label: '鉄', group: '加工資源', color: '#b7c7cc', icon: 'metal', price: 17, storageUnit: '本',
    description: '製鉄所で鉄鉱石を加工します。建設や魔導部品に使えます。' },
  materials: { label: '建材', group: '加工資源', color: '#d99071', icon: 'brick', price: 11, storageUnit: '箱',
    description: '板材と石材から製造し、一部の施設の建設に使います。' },
  food: { label: '加工食品', group: '加工資源', color: '#f0bf82', icon: 'food', price: 9, storageUnit: '箱',
    description: '穀物と野菜を食品加工所で加工し、接続した住宅へ供給します。' },
  fireCrystal: { label: '火晶石', group: '魔法資源', color: '#f18964', icon: 'crystal', price: 22, storageUnit: '個', attribute: 'FIRE',
    description: '高台の晶脈に産する鉱石です。魔導部品の材料に使えます。', natural: { terrain: '乾いた高台', capacity: 75, rate: 4, recovery: 0 } },
  waterCrystal: { label: '水晶石', group: '魔法資源', color: '#62c9f1', icon: 'crystal', price: 22, storageUnit: '個', attribute: 'WATER',
    description: '湖や川の近くに分布する晶石です。魔導具の材料に使えます。', natural: { terrain: '河川・湖の陸岸', capacity: 60, rate: 4, recovery: 0 } },
  woodCrystal: { label: '木晶石', group: '魔法資源', color: '#83dca3', icon: 'crystal', price: 22, storageUnit: '個', attribute: 'WOOD',
    description: '森の一部で採れる晶石です。時間をかけて回復します。', natural: { terrain: '晶石が育つ森林', capacity: 55, rate: 4, recovery: .2 } },
  parts: { label: '魔導部品', group: '高度資源', color: '#d0a6e6', icon: 'gear', price: 40, storageUnit: '個',
    description: '鉄と火晶石を加工した部品です。魔導具の中心になります。' },
  devices: { label: '魔導具', group: '高度資源', color: '#e9c980', icon: 'wand', price: 125, storageUnit: '個',
    description: '魔導部品、板材、水晶石、木晶石を使い、三属性の魔力で組み立てます。' },
} satisfies Record<string, ResourceSpec>

export type ResourceId = keyof typeof RESOURCES
export type Quantities = Partial<Record<ResourceId, number>>
export type NaturalResource = { [K in ResourceId]: typeof RESOURCES[K] extends { natural: unknown } ? K : never }[ResourceId]
export const resourceIds = Object.keys(RESOURCES) as ResourceId[]
export const naturalResources = resourceIds.filter((id): id is NaturalResource => 'natural' in RESOURCES[id])
export const crystalResources = ['fireCrystal', 'waterCrystal', 'woodCrystal'] as const
export const resourceAmount = (stock: Quantities, id: ResourceId) => stock[id] ?? 0
export const isResource = (key: string): key is ResourceId => Object.hasOwn(RESOURCES, key)

const facility = (label: string, cost: number, upkeep: number, width: number, range = 0) =>
  ({ label, cost, upkeep, width, height: width, range, capacity: 0 })

export const INDUSTRY_FACILITIES = {
  loggingCamp: facility('伐採所', 400, 40, 2, 5),
  quarry: facility('採石場', 500, 50, 3, 4),
  ironMine: facility('鉱山', 800, 80, 3, 4),
  crystalMine: facility('魔晶石採取所', 900, 90, 3, 5),
  sawmill: facility('製材所', 500, 50, 2),
  smelter: facility('製鉄所', 1_000, 100, 3),
  materialsWorks: facility('建材工房', 800, 80, 2),
  foodWorks: facility('食品加工所', 600, 60, 2),
  partsWorks: facility('魔導部品工房', 1_200, 120, 2),
  deviceWorks: facility('魔導具工房', 1_600, 160, 3),
  warehouse: facility('資源倉庫', 450, 25, 2),
}
export type IndustryFacility = keyof typeof INDUSTRY_FACILITIES
export type Producer = Exclude<IndustryFacility, 'warehouse'> | 'farm' | 'magicFarm'
export const industryFacilities = Object.keys(INDUSTRY_FACILITIES) as IndustryFacility[]
export const isIndustryFacility = (kind: string): kind is IndustryFacility => Object.hasOwn(INDUSTRY_FACILITIES, kind)
export const WAREHOUSE_CAPACITY = 400
export const WORKSHOP_BUFFER = 150
export const DEPOT_CAPACITY = 240
export const INDUSTRY_BUILD_DAYS = 15
export const RESOURCE_HISTORY_DAYS = 30
export const STARTING_STOCK: Quantities = { timber: 35, stone: 70, planks: 35, iron: 12, materials: 12 }
export const CONSTRUCTION_STOCK: Partial<Record<Producer, Quantities>> = {
  smelter: { stone: 25 }, materialsWorks: { planks: 12, stone: 15 }, foodWorks: { planks: 12 },
  partsWorks: { iron: 8, planks: 10 }, deviceWorks: { materials: 20, iron: 8 },
}

export const PRODUCTION_MODES = {
  stopped: { label: '停止', rate: 0, mana: 0, pollution: 0 },
  economy: { label: '節約', rate: .60, mana: .45, pollution: .70 },
  normal: { label: '通常', rate: 1, mana: 1, pollution: 1 },
  high: { label: '高出力', rate: 1.25, mana: 1.5, pollution: 1.3 },
} as const
export type ProductionMode = keyof typeof PRODUCTION_MODES
export const productionModes = Object.keys(PRODUCTION_MODES) as ProductionMode[]

interface IndustrialMagic {
  demand: MagicAmounts
  required?: readonly MagicAttribute[]
  boost?: MagicAmounts
  fusion?: { kind: MagicFusion; boost: number }
  secondaryFusion?: { kind: MagicFusion; boost: number }
  priority?: MagicPriority
}

export interface ProductionRecipe {
  label: string
  facility: Producer
  level: number
  input: Quantities
  output: Quantities
  workers: number
  days: number
  pollution: number
  source?: NaturalResource
  range?: number
  magic?: IndustrialMagic
  unlock?: string
}

const extract = (label: string, facility: Producer, source: NaturalResource, output: number, workers: number, range: number,
  pollution: number, magic?: IndustrialMagic): ProductionRecipe =>
  ({ label, facility, level: 0, input: {}, output: { [source]: output }, workers, days: 1, pollution, source, range, magic })
const process = (label: string, facility: Producer, level: number, input: Quantities, output: Quantities, workers: number,
  pollution: number, magic: IndustrialMagic): ProductionRecipe =>
  ({ label, facility, level, input, output, workers, days: 1, pollution, magic })

const growth = { kind: 'growth', boost: .30 } as const
const agricultural: IndustrialMagic = {
  demand: { FIRE: 2, WATER: 3, WOOD: 2 }, boost: { WATER: .30, WOOD: .20 },
  fusion: growth, secondaryFusion: { kind: 'lifeHeat', boost: .10 }, priority: 'food',
}
const enchanted: IndustrialMagic = {
  ...agricultural, demand: { FIRE: 2, WATER: 10, WOOD: 12 }, required: ['WATER', 'WOOD'],
}

export const industryFusions = (magic?: IndustrialMagic) => [magic?.fusion, magic?.secondaryFusion].flatMap(effect => effect ? [effect] : [])

export const PRODUCTION_RECIPES = {
  timber: extract('森林の伐採', 'loggingCamp', 'timber', 60, 6, 5, .002,
    { demand: { WOOD: 5, WATER: 2 }, boost: { WOOD: .25 }, fusion: { kind: 'growth', boost: 0 } }),
  stone: extract('岩場から採石', 'quarry', 'stone', 50, 8, 4, .010),
  ore: extract('鉄鉱脈の採掘', 'ironMine', 'ore', 40, 12, 4, .013),
  grain: extract('穀物栽培', 'farm', 'grain', 100, 8, 0, 0, agricultural),
  vegetables: extract('野菜栽培', 'farm', 'vegetables', 100, 8, 0, 0, agricultural),
  magicGrain: extract('魔法で穀物を栽培', 'magicFarm', 'grain', 115, 8, 0, 0, enchanted),
  magicVegetables: extract('魔法で野菜を栽培', 'magicFarm', 'vegetables', 115, 8, 0, 0, enchanted),
  fireCrystal: extract('火晶石の採掘', 'crystalMine', 'fireCrystal', 20, 10, 5, .007),
  waterCrystal: extract('水晶石の採掘', 'crystalMine', 'waterCrystal', 20, 10, 5, .007),
  woodCrystal: extract('木晶石の採取', 'crystalMine', 'woodCrystal', 20, 10, 5, .004),
  planks: process('製材', 'sawmill', 1, { timber: 40 }, { planks: 30 }, 8, .006,
    { demand: { FIRE: 8, WATER: 3, WOOD: 4 }, boost: { FIRE: .40, WOOD: .20 }, fusion: { kind: 'steam', boost: .15 } }),
  iron: process('製鉄', 'smelter', 1, { ore: 40 }, { iron: 20 }, 12, .025,
    { demand: { FIRE: 15, WATER: 6 }, boost: { FIRE: .50 }, fusion: { kind: 'steam', boost: .30 } }),
  materials: process('建材製造', 'materialsWorks', 2, { planks: 20, stone: 30 }, { materials: 30 }, 10, .009,
    { demand: { FIRE: 6, WATER: 4 }, fusion: { kind: 'steam', boost: .25 } }),
  food: process('食品加工', 'foodWorks', 1, { grain: 30, vegetables: 20 }, { food: 40 }, 8, .004,
    { demand: { FIRE: 6, WATER: 5 }, fusion: { kind: 'steam', boost: .30 }, priority: 'food' }),
  parts: process('魔導部品製造', 'partsWorks', 2, { iron: 15, fireCrystal: 5 }, { parts: 10 }, 12, .010,
    { demand: { FIRE: 12, WOOD: 4 }, required: ['FIRE'], fusion: { kind: 'lifeHeat', boost: .20 } }),
  devices: process('魔導具組立', 'deviceWorks', 3, { parts: 10, planks: 10, waterCrystal: 5, woodCrystal: 5 }, { devices: 5 }, 15, .007,
    { demand: { FIRE: 10, WATER: 8, WOOD: 8 }, required: ['FIRE', 'WATER', 'WOOD'], fusion: { kind: 'lifeHeat', boost: .20 } }),
} satisfies Record<string, ProductionRecipe>
export type RecipeId = keyof typeof PRODUCTION_RECIPES
export const recipeIds = Object.keys(PRODUCTION_RECIPES) as RecipeId[]
const options = new Map<string, RecipeId[]>()
for (const id of recipeIds) {
  const kind = PRODUCTION_RECIPES[id].facility
  const list = options.get(kind)
  if (list) list.push(id)
  else options.set(kind, [id])
}
export const recipesFor = (kind: string): readonly RecipeId[] => options.get(kind) ?? []
export function productionRecipe(building: { kind: string; recipe?: RecipeId; scenic?: boolean }): RecipeId | undefined {
  if (building.scenic) return
  const choices = recipesFor(building.kind)
  return building.recipe && choices.includes(building.recipe) ? building.recipe : choices[0]
}

export const RESOURCE_LAYERS = {
  'resource-timber': '木材資源', 'resource-stone': '石材資源', 'resource-ore': '鉄鉱石',
  'resource-crystals': '魔晶石', 'resource-fertility': '農業適性',
  'resource-remaining': '資源残存量', 'resource-exhausted': '資源枯渇',
  'industry-operation': '生産施設の稼働', 'industry-input': '原材料不足', 'industry-storage': '保管容量不足',
} as const
export type IndustryOverlay = keyof typeof RESOURCE_LAYERS
export const isIndustryOverlay = (layer: string): layer is IndustryOverlay => Object.hasOwn(RESOURCE_LAYERS, layer)
