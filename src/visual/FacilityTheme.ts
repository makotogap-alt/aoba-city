import type { FacilityKind } from '../sim/types'

export const FACILITY_COLORS: Record<FacilityKind, { ink: string; fill: string }> = {
  power: { ink: '#875c19', fill: '#ffe3a0' },
  water: { ink: '#286e92', fill: '#c9e9f2' },
  sewage: { ink: '#2e716f', fill: '#cce8df' },
  waste: { ink: '#4b6756', fill: '#dce8cf' },
  school: { ink: '#704e8c', fill: '#eddbf2' },
  hospital: { ink: '#c45153', fill: '#f8d9d8' },
  police: { ink: '#3e5f94', fill: '#d7e5ff' },
  fire: { ink: '#a8552c', fill: '#fbdcbc' },
  park: { ink: '#447144', fill: '#d7eac9' },
  manaFire: { ink: '#a55033', fill: '#f6d4b8' },
  manaWater: { ink: '#326e90', fill: '#cde8ef' },
  manaWood: { ink: '#47714b', fill: '#dbeaca' },
  manaTower: { ink: '#715381', fill: '#ebdce9' },
  manaStorage: { ink: '#7d5a3b', fill: '#ecdbbe' },
  farm: { ink: '#827034', fill: '#f1e2b6' },
  magicFarm: { ink: '#4c7443', fill: '#dce7c4' },
}
