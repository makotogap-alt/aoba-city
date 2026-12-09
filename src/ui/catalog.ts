import {
  Activity, Binoculars, Building2, BusFront, CarFront, ChartNoAxesColumnIncreasing, CircleHelp,
  Construction, Droplets, Factory, Footprints, House, Layers3, Map as MapIcon,
  HeartPulse, MapPin, Mountain, MousePointer2, Route, Shield, Smile, Store, Wind, Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Overlay, Tool, ZoneKind } from '../sim/types'

export const toolList: { id: Tool; title: string; icon: LucideIcon; key: string }[] = [
  { id: 'select', title: '選択', icon: MousePointer2, key: 'Q' },
  { id: 'road', title: '道路', icon: Route, key: '1' },
  { id: 'zone', title: '区域', icon: Layers3, key: '2' },
  { id: 'power', title: '電力', icon: Zap, key: '3' },
  { id: 'water', title: '水道', icon: Droplets, key: '4' },
  { id: 'facility', title: '公共施設', icon: Building2, key: '5' },
  { id: 'transit', title: '公共交通', icon: BusFront, key: '6' },
  { id: 'terrain', title: '土地購入', icon: Mountain, key: '7' },
  { id: 'bulldoze', title: '撤去', icon: Construction, key: '8' },
]

export const zoneKinds = ['residential', 'commercial', 'industrial'] as const
export const zoneIcons: Record<ZoneKind, LucideIcon> = { residential: House, commercial: Store, industrial: Factory }
export const overlays: { id: Overlay; title: string; icon: LucideIcon; caption?: string }[] = [
  { id: 'none', title: '標準', icon: MapIcon },
  { id: 'traffic', title: '交通量', icon: CarFront, caption: '交通量　少 → 多' },
  { id: 'power', title: '電力', icon: Zap, caption: '電力の供給　低 → 高' },
  { id: 'water', title: '水道', icon: Droplets, caption: '水の供給　低 → 高' },
  { id: 'pollution', title: '汚染', icon: Wind, caption: '汚染濃度　低 → 高' },
  { id: 'value', title: '地価', icon: MapPin, caption: '地価　低 → 高' },
  { id: 'happiness', title: '幸福度', icon: Smile, caption: '幸福度　低 → 高' },
  { id: 'density', title: '人口密度', icon: ChartNoAxesColumnIncreasing, caption: '人口密度　低 → 高' },
  { id: 'health', title: '医療', icon: HeartPulse, caption: '診療の必要性が高い地点ほど濃く表示' },
  { id: 'crime', title: '治安', icon: Shield, caption: '事件対応の必要性が高い地点ほど濃く表示' },
  { id: 'services', title: '公共サービス', icon: Activity, caption: 'サービスの充足度　低 → 高' },
]
export const panelIcons = { stats: Activity, help: CircleHelp, inspect: Binoculars, walk: Footprints }
export const number = (value: number) => Math.round(value).toLocaleString('ja-JP')
export const currency = (value: number) => `¥${number(value)}`
export const signedCurrency = (value: number) => `${value < 0 ? '−' : '+'}¥${number(Math.abs(value))}`
