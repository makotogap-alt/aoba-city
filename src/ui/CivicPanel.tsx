import { ChevronRight, HeartPulse, MapPin, Shield } from 'lucide-react'
import { FACILITIES } from '../sim/config'
import { getBuildingIncidentSummary, getIncidentFacilityStatus, getIncidentReport } from '../sim/IncidentSystem'
import type { Building, IncidentKind } from '../sim/types'
import { currency, number } from './catalog'
import { FacilityBadge } from './FacilityBadge'
import type { CityController } from './useCity'
import './civic.css'

const kinds = ['medical', 'crime'] as const
const topics = {
  medical: {
    title: '医療', notice: '診療待ちの住民がいます', unit: '人', overlay: 'health', facility: 'hospital', icon: HeartPulse,
    waiting: '診療待ち', local: '市内で対応中', resolved: '診療を終えた住民', regionalNotice: '市外で診療中の住民がいます',
    effect: '診療待ちが長引くと、住民の健康や働ける人数に影響します。',
  },
  crime: {
    title: '治安', notice: '未対応の事件があります', unit: '件', overlay: 'crime', facility: 'police', icon: Shield,
    waiting: '未対応の事件', local: '市内で対応中', resolved: '解決した事件', regionalNotice: '市外で対応中の事件があります',
    effect: '事件対応が遅れると、地区の幸福度や商業需要に影響します。',
  },
} as const

export function openCivicPanel(city: CityController, kind: IncidentKind) {
  city.chooseTool('select')
  city.setOverlay(topics[kind].overlay)
  city.setSide('civic')
}

export function CivicNotices({ city }: { city: CityController }) {
  const report = getIncidentReport(city.state)
  const notices = kinds.filter(kind => report[kind].waiting > 0 || report[kind].regional > 0)
  if (!notices.length) return null
  return <div className="civic-notices" aria-label="市の公共サービス通知">
    {notices.map(kind => {
      const { notice, regionalNotice, unit, icon: Icon } = topics[kind]
      const { waiting, regional } = report[kind]
      return <button key={kind} data-civic={kind} onClick={() => openCivicPanel(city, kind)}>
        <Icon size={16} />
        <span>{waiting ? notice : regionalNotice}<strong>{number(waiting || regional)} {unit}</strong></span>
        <ChevronRight size={14} aria-hidden="true" />
      </button>
    })}
  </div>
}

export function CivicPanel({ city }: { city: CityController }) {
  const kind = city.overlay === 'crime' ? 'crime' : 'medical'
  const topic = topics[kind]
  const totals = getIncidentReport(city.state)[kind]
  const spec = FACILITIES[topic.facility]
  const pending = city.state.buildings.filter(building => building.kind === topic.facility && building.readyAt > city.state.day)
  const counts = [
    [topic.waiting, totals.waiting], [topic.local, totals.inProgress],
    ['市外で対応中', totals.regional], [topic.resolved + '（30日間）', totals.recentResolved],
  ] as const
  return <>
    <div className="segmented civic-tabs" role="group" aria-label="医療と治安の切り替え">
      {kinds.map(option => {
        const { title, overlay, icon: Icon } = topics[option]
        return <button key={option} aria-pressed={kind === option} onClick={() => city.setOverlay(overlay)}>
          <Icon size={15} />{title}
        </button>
      })}
    </div>
    <dl className="civic-totals" data-civic={kind}>
      {counts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{number(value)}<small> {topic.unit}</small></dd></div>)}
    </dl>
    <p className="panel-copy">{topic.effect} 外部道路につながる地区は市外の施設も利用できます。</p>
    {city.modern && kind === 'medical' && <p className="panel-copy">土壌や供給水の汚染が進むと病気が増えます。診療所に魔力と水をつなぐと、より多くの患者に対応できます。</p>}
    {totals.recentUnresolved > 0 && <p className="civic-availability">対応できなかったケース（30日間） <strong>{number(totals.recentUnresolved)} {topic.unit}</strong></p>}
    {totals.localCapacity > 0 && <p className="civic-availability">市内の空き枠 <strong>{number(totals.localAvailable)} / {number(totals.localCapacity)} {topic.unit}</strong></p>}
    <CivicLocations city={city} kind={kind} />
    <div className="civic-build">
      <div className="civic-build-summary">
        <FacilityBadge kind={topic.facility} />
        <div><strong>{spec.label}</strong><small>{currency(spec.cost)} · 維持費 {currency(spec.upkeep)}／月</small></div>
      </div>
      {pending.length > 0 && <p className="civic-build-progress">建設中 {pending.length} 棟 · 最短 {Math.min(...pending.map(building => building.readyAt - city.state.day))} 日で完成</p>}
      <button className="solid wide" onClick={() => {
        city.chooseTool('facility')
        city.setFacility(topic.facility)
        city.setOverlay(topic.overlay)
      }}>{spec.label}の建設候補を見る<ChevronRight size={15} /></button>
    </div>
  </>
}

function CivicLocations({ city, kind }: { city: CityController; kind: IncidentKind }) {
  const cases = city.state.incidents?.active.filter(entry => entry.kind === kind && entry.status !== 'local') ?? []
  const waiting = cases.filter(entry => entry.status === 'waiting')
  const relevant = waiting.length ? waiting : cases
  const grouped = new Map<number, { origin: typeof cases[number]['origin']; count: number; since: number }>()
  for (const { buildingId, origin, createdAt } of relevant) {
    const location = grouped.get(buildingId)
    grouped.set(buildingId, { origin, count: (location?.count ?? 0) + 1, since: Math.min(location?.since ?? createdAt, createdAt) })
  }
  const locations = [...grouped].sort(([, a], [, b]) => b.count - a.count || a.since - b.since).slice(0, 3)
  if (!locations.length) return null
  return <div className="civic-locations">
    <h3>{waiting.length ? '対応を待っている地点' : '市外のサービスを利用している地点'}</h3>
    {locations.map(([id, { origin, count, since }]) => {
      const building = city.state.buildings.find(item => item.id === id)
      const place = building?.name || `地点 ${origin.x}, ${origin.y}`
      return <button key={id} onClick={() => city.cameraCenter({ x: origin.x + .5, y: origin.y + .5 })}>
        <MapPin size={16} /><span>{place}<small>{waiting.length ? '最長' : '発生から'} {city.state.day - since} 日</small></span>
        <strong>{number(count)} {topics[kind].unit}</strong><ChevronRight size={14} aria-hidden="true" />
      </button>
    })}
  </div>
}

export function civicBuildingFacts(city: CityController, building: Building): [string, string | number][] {
  if (building.kind === 'hospital' || building.kind === 'police') {
    const status = getIncidentFacilityStatus(city.state, building.id)
    const topic = topics[building.kind === 'hospital' ? 'medical' : 'crime']
    const planned: [string, string][] = [['対応範囲', `${FACILITIES[building.kind].range} マス（道路沿い）`]]
    return status ? [
      ...planned,
      ['対応中／同時対応枠', `${status.occupied} / ${status.capacity} ${topic.unit}`],
      ['空き枠', `${status.available} ${topic.unit}`],
      ['範囲内の対応待ち', `${status.waiting} ${topic.unit}`],
    ] : planned
  }
  if (building.kind !== 'residential' && building.kind !== 'commercial' && building.kind !== 'industrial') return []
  const summary = getBuildingIncidentSummary(city.state, building.id)
  const facts: [string, string | number][] = []
  if (summary.medical > 0) facts.push(['診療を必要とする住民', `${summary.medical} 人`])
  if (summary.crime > 0) facts.push(['対応を要する事件', `${summary.crime} 件`])
  return facts
}
