import type { MagicAmounts, MagicFacilityKind, MagicOverlay, MagicState } from './MagicConfig'
import type { IndustryFacility, IndustryOverlay, ProductionMode, Quantities, RecipeId } from './IndustryConfig'
import type { MaterialLine, IndustryState } from './IndustryState'

export interface Point { x: number; y: number }
export type Terrain = 'grass' | 'forest' | 'sand' | 'water'
export type ZoneKind = 'residential' | 'commercial' | 'industrial'
export type Density = 'auto' | 'low' | 'medium' | 'high'
export type RoadKind = 'street' | 'cobble' | 'avenue' | 'arcane' | 'bridge' | 'elevated' | 'tunnel'
export type UtilityKind = 'powerLine' | 'waterPipe'
export type FacilityKind = 'power' | 'water' | 'sewage' | 'waste' | 'school' | 'hospital' | 'police' | 'fire' | 'park' | 'farm' | MagicFacilityKind | IndustryFacility
export type ScenicKind = 'harbor' | 'hall' | 'boathouse' | 'cottage' | 'greenhouse' | 'plaza' | 'lighthouse'
export type BuildingKind = ZoneKind | FacilityKind | ScenicKind
export type Overlay = 'none' | 'traffic' | 'power' | 'water' | 'pollution' | 'value' | 'happiness' | 'density' | 'services' | 'health' | 'crime' | MagicOverlay | IndustryOverlay
export type Direction = 'both' | 'forward' | 'reverse'
export type Signal = 'auto' | 'on' | 'off'
export type Speed = 0 | 1 | 2 | 4
export type Tool = 'select' | 'road' | 'zone' | 'power' | 'water' | 'facility' | 'industry' | 'transit' | 'terrain' | 'bulldoze'
export interface Bounds { x: number; y: number; width: number; height: number }
export interface Tile {
  terrain: Terrain
  /** Signed smooth distance field. Positive values are land. */
  elevation: number
  forest: number
  road?: Road
  zone?: ZoneKind
  density?: Density
  building?: number
  powerLine?: true
  waterPipe?: true
  /** Persistent ground or surface-water contamination, from 0 to 1. */
  pollution?: number
}
export interface Road {
  kind: RoadKind
  speed: number
  direction: Direction
  signal: Signal
  links: number
  /** Forward-facing 8-direction bit index. */
  heading: number
  builtAt: number
}
export interface Building {
  id: number
  kind: BuildingKind
  x: number
  y: number
  width: number
  height: number
  density: Exclude<Density, 'auto'>
  level: number
  variant: number
  builtAt: number
  readyAt: number
  occupants: number
  capacity: number
  condition: number
  name?: string
  entrance?: Point
  scenic?: boolean
  manaStock?: MagicAmounts
  productionMode?: ProductionMode
  recipe?: RecipeId
  reservedMaterials?: Quantities
}
export type MapLayout = 'coastal' | 'diorama'

export interface CityMap {
  width: number
  height: number
  layout?: MapLayout
  tiles: Tile[]
  playable: Bounds
  purchasedParcels?: string[]
  /** Initial map center in cell units. */
  center: Point
  startingConnection?: Point
  /** Terrain landmark labels shared by the map and renderer. */
  landmarks: { name: string; x: number; y: number; kind: 'water' | 'land' }[]
}
export interface FinancialMonth { day: number; income: number; expenses: number; balance: number }
export type IncidentKind = 'medical' | 'crime'
export type IncidentStatus = 'waiting' | 'local' | 'regional'
export type IncidentFacilityKind = 'hospital' | 'police'
export interface Incident {
  id: number
  kind: IncidentKind
  buildingId: number
  origin: Point
  createdAt: number
  urgent: boolean
  status: IncidentStatus
  facilityId?: number
  resolvesAt?: number
}
export interface IncidentOutcome {
  kind: IncidentKind
  buildingId: number
  origin: Point
  day: number
  outcome: 'local' | 'regional' | 'unresolved'
}
export interface IncidentTotals {
  created: number
  resolved: number
  unresolved: number
  regionalResolved: number
}
export interface IncidentImpact { health: number; safety: number }
export interface IncidentState {
  nextId: number
  revision: number
  active: Incident[]
  recent: IncidentOutcome[]
  impacts: Record<number, IncidentImpact>
  totals: Record<IncidentKind, IncidentTotals>
}
export interface Metrics {
  population: number
  jobs: number
  employed: number
  unemployed: number
  households: number
  happiness: number
  health: number
  education: number
  income: number
  housing: number
  monthBalance: number
  taxIncome: number
  maintenance: number
  demand: Record<ZoneKind, number>
  power: number
  water: number
}
export interface GameState {
  seed: number
  name: string
  day: number
  funds: number
  expansionSavings?: number
  taxes: Record<ZoneKind, number>
  map: CityMap
  buildings: Building[]
  nextBuildingId: number
  history: FinancialMonth[]
  metrics: Metrics
  revision: number
  roadRevision: number
  terrainRevision: number
  incidents?: IncidentState
  magic?: MagicState
  industry?: IndustryState
}
export interface ActionResult { ok: boolean; message: string; cost?: number; materials?: MaterialLine[] }
export interface RoadOptions { kind: RoadKind; speed?: number; direction?: Direction; signal?: Signal }
export interface RenderPreview {
  points: Point[]; valid: boolean; tool: Tool; zone?: ZoneKind; facility?: FacilityKind; utility?: UtilityKind; origin?: Point
  building?: Omit<Building, 'id'>
  construction?: boolean
}
export type TutorialHint =
  | { kind: 'line'; tool: 'road' | UtilityKind; points: Point[] }
  | { kind: 'zone'; point: Point; width: number; height: number; zone: ZoneKind }
  | { kind: 'plot'; point: Point; width: number; height: number; tone: FacilityKind | 'inspect' }
export interface Vehicle { x: number; y: number; angle: number; color: string; kind?: 'car' | 'truck' }
export interface Demolition { x: number; y: number; width: number; height: number; time: number }
