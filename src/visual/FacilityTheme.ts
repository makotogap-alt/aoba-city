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
}
