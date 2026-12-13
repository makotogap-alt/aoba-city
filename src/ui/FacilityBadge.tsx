import { BookOpen, Box, Droplet, Droplets, Flame, Gem, Plus, Recycle, Shield, Sprout, TreeDeciduous, Wheat, Zap } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { FacilityKind } from '../sim/types'
import { FACILITY_COLORS } from '../visual/FacilityTheme'

const glyphs: Record<FacilityKind, LucideIcon> = {
  power: Zap, water: Droplet, sewage: Droplets, waste: Recycle, school: BookOpen,
  hospital: Plus, police: Shield, fire: Flame, park: TreeDeciduous,
  manaFire: Flame, manaWater: Droplet, manaWood: Sprout, manaTower: Gem, manaStorage: Box,
  farm: Wheat, magicFarm: Sprout,
}

export function FacilityBadge({ kind }: { kind: FacilityKind }) {
  const Glyph = glyphs[kind]
  const { ink, fill } = FACILITY_COLORS[kind]
  return <span className="facility-badge" aria-hidden="true" style={{ color: ink, backgroundColor: fill }}>
    <Glyph size={16} strokeWidth={kind === 'hospital' ? 4.5 : 2.15} />
  </span>
}
