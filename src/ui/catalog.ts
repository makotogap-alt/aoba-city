import {
  Activity, Binoculars, Building2, BusFront, CarFront, ChartNoAxesColumnIncreasing, CircleHelp,
  Construction, Droplets, Flame, Footprints, Gem, Layers3, Map as MapIcon,
  HeartPulse, MapPin, Mountain, MousePointer2, Pickaxe, Route, Shield, Smile, Sprout, Wind, Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Overlay, Tool } from '../sim/types'
import { activeAttributes, MAGIC_ATTRIBUTES } from '../sim/MagicConfig'
import { RESOURCE_LAYERS, type IndustryOverlay } from '../sim/IndustryConfig'

export const toolList: { id: Tool; title: string; icon: LucideIcon; key: string }[] = [
  { id: 'select', title: '選択', icon: MousePointer2, key: 'Q' },
  { id: 'road', title: '道路', icon: Route, key: '1' },
  { id: 'zone', title: '区域', icon: Layers3, key: '2' },
  { id: 'power', title: '魔力', icon: Zap, key: '3' },
  { id: 'water', title: '水道', icon: Droplets, key: '4' },
  { id: 'facility', title: '公共施設', icon: Building2, key: '5' },
  { id: 'industry', title: '産業', icon: Pickaxe, key: '9' },
  { id: 'transit', title: '公共交通', icon: BusFront, key: '6' },
  { id: 'terrain', title: '土地購入', icon: Mountain, key: '7' },
  { id: 'bulldoze', title: '撤去', icon: Construction, key: '8' },
]

export const zoneKinds = ['residential', 'commercial', 'industrial'] as const
const elementIcons: Partial<Record<keyof typeof MAGIC_ATTRIBUTES, LucideIcon>> = { FIRE: Flame, WATER: Droplets, WOOD: Sprout }
export const overlays: { id: Overlay; title: string; icon: LucideIcon; caption?: string }[] = [
  { id: 'none', title: '標準', icon: MapIcon },
  { id: 'traffic', title: '交通量', icon: CarFront, caption: '交通量　少 → 多' },
  { id: 'power', title: '魔力', icon: Zap, caption: '実線は通電、点線は電源なし' },
  { id: 'water', title: '水道', icon: Droplets, caption: '実線は通水、紫は供給水に汚染あり' },
  { id: 'pollution', title: '汚染', icon: Wind, caption: '赤は土壌汚染、紫は水質汚染' },
  { id: 'value', title: '地価', icon: MapPin, caption: '地価　低 → 高' },
  { id: 'happiness', title: '幸福度', icon: Smile, caption: '幸福度　低 → 高' },
  { id: 'density', title: '人口密度', icon: ChartNoAxesColumnIncreasing, caption: '人口密度　低 → 高' },
  { id: 'health', title: '医療', icon: HeartPulse, caption: '診療の必要性が高い地点ほど濃く表示' },
  { id: 'crime', title: '治安', icon: Shield, caption: '事件対応の必要性が高い地点ほど濃く表示' },
  { id: 'services', title: '公共サービス', icon: Activity, caption: 'サービスの充足度　低 → 高' },
  ...activeAttributes.map(kind => ({ id: `essence-${kind}` as const, title: `${MAGIC_ATTRIBUTES[kind].label}魔素分布`, icon: elementIcons[kind] ?? Gem, caption: '明るい地点ほど採取しやすい' })),
  { id: 'manaNetwork', title: '魔導管の接続', icon: Zap, caption: '網ごとに色分け。点線は属性魔力なし' },
  { id: 'manaRange', title: '魔導塔の供給範囲', icon: Gem, caption: '範囲は半径8マス。点線は準備中' },
  ...activeAttributes.map(kind => ({ id: `manaSupply-${kind}` as const, title: `${MAGIC_ATTRIBUTES[kind].label}魔力の供給`, icon: elementIcons[kind] ?? Gem, caption: '橙の点線は不足している施設' })),
  { id: 'manaShortage', title: '魔力不足の施設', icon: Wind, caption: '橙の枠を選ぶと不足の理由を表示' },
  ...Object.entries(RESOURCE_LAYERS).map(([id, title]) => ({ id: id as IndustryOverlay, title, icon: Pickaxe,
    caption: id === 'resource-crystals' ? '赤は火、水色は水、緑は木の晶石' : id === 'industry-operation' ? '緑は生産能力を発揮、赤は停止'
      : id === 'resource-remaining' ? '赤に近づくほど資源が枯渇'
      : id.startsWith('industry-') || id === 'resource-exhausted' ? '色が付いた地点を選んで詳細を確認' : '色が濃いほど量や適性が高い' })),
]
export const panelIcons = { stats: Activity, help: CircleHelp, inspect: Binoculars, walk: Footprints }
export const number = (value: number) => Math.round(value).toLocaleString('ja-JP')
export const currency = (value: number) => `${number(value)} G`
export const signedCurrency = (value: number) => `${value < 0 ? '−' : '+'}${currency(Math.abs(value))}`
