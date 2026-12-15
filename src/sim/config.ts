import { DAYS_PER_MONTH } from './TimeSystem'
import { MAGIC_GENERATORS, MANA_TOWER_RANGE } from './MagicConfig'
import { INDUSTRY_FACILITIES } from './IndustryConfig'
import type { Building, BuildingKind, Density, FacilityKind, IncidentFacilityKind, IncidentKind, RoadKind, ScenicKind, UtilityKind, ZoneKind } from './types'

export const GAME_CONFIG = {
  initialSeed: 7284,
  initialName: 'アルカナ',
  firstYear: 2025,
  initialFunds: 50_000,
  initialTaxRate: 10,
  constructionDays: 2 * DAYS_PER_MONTH,
  millisecondsPerDay: 850,
  expansionCost: 2_400,
  demolitionCost: 30,
  retainedMonths: 36,
  maxNewBuildingsPerDay: 6,
  workforceRatio: 0.56,
  exemptUtilityPopulation: 45,
  minimumDevelopmentDemand: 0.25,
  mediumDensityPopulation: 65,
  highDensityPopulation: 260,
  firstWearDay: 90,
  rapidWearDay: 720,
  maintenanceHappiness: 55,
} as const

export const INCIDENT_CONFIG = {
  local: {
    hospital: { capacity: 8, days: 4, urgentDays: 7 },
    police: { capacity: 4, days: 3, urgentDays: 5 },
  } satisfies Record<IncidentFacilityKind, { capacity: number; days: number; urgentDays: number }>,
  regional: {
    medical: { capacity: 1, delay: 2, days: 10, urgentDays: 13 },
    crime: { capacity: 1, delay: 4, days: 9, urgentDays: 13 },
  } satisfies Record<IncidentKind, { capacity: number; delay: number; days: number; urgentDays: number }>,
  medical: {
    baseRisk: .0031, pollutionRisk: .009, soilRisk: .015, contaminatedWaterRisk: .027,
    waterShortfallRisk: .004, sewageShortfallRisk: .0024, garbageRisk: .003,
    urgentShare: .23, maxWait: 18, urgentMaxWait: 10, unresolvedImpact: .18, urgentImpact: .36,
  },
  crime: {
    homeRisk: .0014, commercialRisk: .0035, industrialRisk: .0018,
    unemploymentRisk: .0036, discontentRisk: .005, urgentShare: .18,
    maxWait: 20, urgentMaxWait: 12, unresolvedImpact: .19, urgentImpact: .38,
  },
  recentDays: 30,
  impactRetention: .971,
  impactCutoff: .008,
  effects: {
    illnessAbsenceRate: .65,
    illnessMigration: .12,
    crimeMigration: .24,
    crimeBusinessActivity: .25,
    illnessHealthIndex: 44,
    illnessHappiness: 10,
    crimeHappiness: 25,
    illnessTaxRevenue: .12,
    crimeTaxRevenue: .30,
    crimeCommercialDemand: .13,
    crimeLandValue: .27,
  },
  maxCasesPerSitePerDay: 3,
  maxActiveCasesPerSite: 12,
  responseTilesPerDay: 11,
} as const

export const TAX_BASE: Record<ZoneKind, number> = { residential: 105, commercial: 186, industrial: 160 }

export const UTILITY_LINES: Record<UtilityKind, { label: string; cost: number; upkeep: number }> = {
  powerLine: { label: '魔導管', cost: 15, upkeep: 1 },
  waterPipe: { label: '水道管', cost: 18, upkeep: 1 },
}

export const UTILITY_CONFIG = {
  privatePowerDemand: { residential: 1, commercial: 1.3, industrial: 2.2 },
  privateWaterDemand: { residential: 1, commercial: 1, industrial: 1.5 },
  facilityPowerDemand: { power: 0, water: 26, sewage: 20, waste: 18, hospital: 15, school: 9, police: 6, fire: 6, park: 0 } as Partial<Record<FacilityKind, number>>,
  facilityWaterDemand: { power: 0, water: 0, sewage: 0, waste: 0, hospital: 12, school: 8, police: 4, fire: 5, park: 0 } as Partial<Record<FacilityKind, number>>,
} as const

export const POLLUTION_CONFIG = {
  soilRetention: 0.992,
  waterRetention: 0.962,
  industrial: { radius: 5, soil: 0.061, runoff: 0.051 },
  waste: { radius: 6, soil: 0.072, runoff: 0.049 },
} as const

export const ZONE_CAPACITY: Record<ZoneKind, Record<Exclude<Density, 'auto'>, number>> = {
  residential: { low: 6, medium: 24, high: 64 },
  commercial: { low: 5, medium: 20, high: 55 },
  industrial: { low: 8, medium: 28, high: 65 },
}

export const ROADS: Record<RoadKind, { label: string; cost: number; upkeep: number; speed: number; capacity: number }> = {
  street: { label: '土の道', cost: 100, upkeep: 2, speed: 40, capacity: 12 },
  cobble: { label: '石畳の道', cost: 135, upkeep: 3, speed: 45, capacity: 17 },
  arcane: { label: '魔導街道', cost: 220, upkeep: 5, speed: 70, capacity: 30 },
  avenue: { label: '王国街道', cost: 170, upkeep: 4, speed: 60, capacity: 26 },
  bridge: { label: '石橋', cost: 260, upkeep: 5, speed: 50, capacity: 18 },
  elevated: { label: '高架街道', cost: 290, upkeep: 6, speed: 60, capacity: 22 },
  tunnel: { label: '地下街道', cost: 340, upkeep: 7, speed: 65, capacity: 22 },
}

export const ZONES: Record<ZoneKind, { label: string }> = {
  residential: { label: '住宅' },
  commercial: { label: '商業' },
  industrial: { label: '工業' },
}

export const DENSITIES: Record<Density, string> = {
  auto: '自動', low: '低密度', medium: '中密度', high: '高密度',
}

export interface FacilitySpec {
  label: string
  cost: number
  upkeep: number
  range: number
  capacity: number
  width: number
  height: number
}

export const FACILITIES: Record<FacilityKind, FacilitySpec> = {
  ...INDUSTRY_FACILITIES,
  power: { label: '基礎魔力炉', cost: 3_500, upkeep: 135, range: 28, capacity: 650, width: 2, height: 2 },
  water: { label: '取水の塔', cost: 2_700, upkeep: 105, range: 24, capacity: 540, width: 2, height: 2 },
  sewage: { label: '浄化庭園', cost: 2_400, upkeep: 90, range: 23, capacity: 500, width: 2, height: 2 },
  waste: { label: 'ごみ焼却炉', cost: 1_800, upkeep: 85, range: 22, capacity: 440, width: 2, height: 2 },
  school: { label: '魔導学院', cost: 2_200, upkeep: 110, range: 14, capacity: 260, width: 2, height: 2 },
  hospital: { label: '診療所', cost: 3_200, upkeep: 140, range: 17, capacity: 420, width: 2, height: 2 },
  police: { label: '衛兵詰所', cost: 1_400, upkeep: 80, range: 15, capacity: 280, width: 1, height: 1 },
  fire: { label: '消火隊詰所', cost: 1_450, upkeep: 85, range: 15, capacity: 260, width: 1, height: 1 },
  park: { label: '森の庭園', cost: 550, upkeep: 22, range: 9, capacity: 210, width: 2, height: 2 },
  manaFire: { label: '火の炉', cost: 800, upkeep: 80, range: MAGIC_GENERATORS.manaFire.range, capacity: MAGIC_GENERATORS.manaFire.output, width: 3, height: 3 },
  manaWater: { label: '水の塔', cost: 700, upkeep: 70, range: MAGIC_GENERATORS.manaWater.range, capacity: MAGIC_GENERATORS.manaWater.output, width: 3, height: 3 },
  manaWood: { label: '森の祭壇', cost: 750, upkeep: 75, range: MAGIC_GENERATORS.manaWood.range, capacity: MAGIC_GENERATORS.manaWood.output, width: 3, height: 3 },
  manaTower: { label: '魔導塔', cost: 400, upkeep: 40, range: MANA_TOWER_RANGE, capacity: 0, width: 2, height: 2 },
  manaStorage: { label: '魔力貯蔵庫', cost: 600, upkeep: 30, range: 0, capacity: 0, width: 2, height: 2 },
  farm: { label: '農場', cost: 300, upkeep: 30, range: 0, capacity: 18, width: 4, height: 4 },
  magicFarm: { label: '魔法農場', cost: 620, upkeep: 32, range: 0, capacity: 42, width: 3, height: 3 },
}

const SCENERY: Record<ScenicKind, string> = {
  harbor: '波止場', hall: '市庁舎', boathouse: '船小屋',
  cottage: '海辺の別荘', greenhouse: '温室', plaza: '広場', lighthouse: '灯台',
}

const PRIVATE_LABELS: Record<ZoneKind, Record<Exclude<Density, 'auto'>, string[]>> = {
  residential: {
    low: ['一戸建て', '一戸建て'], medium: ['アパート', 'マンション'], high: ['高層住宅', 'タワーマンション'],
  },
  commercial: {
    low: ['小規模店舗', '飲食店'], medium: ['スーパーマーケット', '商業ビル'], high: ['大型商業施設', '商業タワー'],
  },
  industrial: {
    low: ['小規模工場', '倉庫'], medium: ['大規模工場', '物流施設'], high: ['製造工場', '物流センター'],
  },
}

export function isZoneKind(kind: BuildingKind): kind is ZoneKind {
  return Object.hasOwn(ZONES, kind)
}

export function isFacilityKind(kind: BuildingKind): kind is FacilityKind {
  return Object.hasOwn(FACILITIES, kind)
}

export function buildingLabel(building: Building | BuildingKind): string {
  const kind = typeof building === 'string' ? building : building.kind
  if (isZoneKind(kind)) {
    if (typeof building === 'string') return ZONES[kind].label
    const variants = PRIVATE_LABELS[kind][building.density]
    return variants[building.variant % variants.length]
  }
  if (isFacilityKind(kind)) return FACILITIES[kind].label
  return SCENERY[kind]
}
