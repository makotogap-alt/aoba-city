import { useState } from 'react'
import { availableParcels, ownedParcels, parcelCount } from '../sim/MapSystem'
import { Brush, Building2, ChevronRight, Construction, Layers3, MapPinned, MousePointer2, Route, SquareDashed, Workflow, X } from 'lucide-react'
import { DENSITIES, FACILITIES, INCIDENT_CONFIG, ROADS, ZONES } from '../sim/config'
import type { Density, FacilityKind, RoadKind } from '../sim/types'
import { ZONE_PALETTE } from '../visual/CityPalette'
import { currency, toolList, zoneIcons, zoneKinds } from './catalog'
import { FacilityBadge } from './FacilityBadge'
import type { CityController } from './useCity'

const roadKinds: RoadKind[] = ['street', 'avenue', 'bridge', 'elevated', 'tunnel']
const densityKeys = Object.keys(DENSITIES) as Density[]
const civicFacilities: FacilityKind[] = ['park', 'school', 'hospital', 'police', 'fire', 'waste']

function RoadPanel({ city }: { city: CityController }) {
  return <>
    <div className="segmented">
      <button aria-pressed={city.roadMode === 'build'} onClick={() => { city.clearGesture(); city.setRoadMode('build') }}><Route size={15} />建設</button>
      <button aria-pressed={city.roadMode === 'upgrade'} onClick={() => { city.clearGesture(); city.setRoadMode('upgrade') }}><Workflow size={15} />既存道路を更新</button>
    </div>
    <div className="road-types">{roadKinds.map(kind => <button aria-pressed={city.roadKind === kind} key={kind} onClick={() => city.setRoadKind(kind)}>
      <span className={`road-swatch ${kind}`} /><strong>{ROADS[kind].label}</strong><small>{currency(ROADS[kind].cost)}／マス</small>
    </button>)}</div>
    <div className="form-row road-options">
      <label>進行方向<select value={city.direction} onChange={event => city.setDirection(event.target.value as typeof city.direction)}>
        <option value="both">双方向</option><option value="forward">一方通行（順方向）</option><option value="reverse">一方通行（逆方向）</option>
      </select></label>
      <label>制限速度<select value={city.roadSpeed} onChange={event => city.setRoadSpeed(Number(event.target.value))}>
        {Array.from(new Set([20, 30, 40, 50, 60, 65, 80, ROADS[city.roadKind].speed])).sort((a, b) => a - b).map(speed => <option key={speed} value={speed}>{speed} km/h</option>)}
      </select></label>
      <label>信号<select value={city.signal} onChange={event => city.setSignal(event.target.value as typeof city.signal)}>
        <option value="auto">自動</option><option value="on">点灯</option><option value="off">なし</option>
      </select></label>
    </div>
    <p className="panel-instruction"><MousePointer2 size={14} />{city.roadMode === 'upgrade' ? '更新する道路をクリック' : city.roadOrigin ? '終点をクリック　Escで取り消し' : 'ドラッグ、または始点と終点を順にクリック'}</p>
  </>
}

function ZonePanel({ city }: { city: CityController }) {
  return <>
    <div className="zone-types">{zoneKinds.map(kind => {
      const Icon = zoneIcons[kind]
      return <button key={kind} aria-pressed={city.zoneKind === kind} onClick={() => city.setZoneKind(kind)}>
        <span style={{ background: ZONE_PALETTE[kind].pale, color: ZONE_PALETTE[kind].ink }}><Icon size={17} /></span>{ZONES[kind].label}
      </button>
    })}</div>
    <div className="segmented zone-mode">
      <button aria-pressed={city.zoneMode === 'rectangle'} onClick={() => { city.clearGesture(); city.setZoneMode('rectangle') }}><SquareDashed size={16} />長方形</button>
      <button aria-pressed={city.zoneMode === 'brush'} onClick={() => { city.clearGesture(); city.setZoneMode('brush') }}><Brush size={16} />ブラシ</button>
      <button aria-pressed={city.zoneMode === 'building'} onClick={() => { city.clearGesture(); city.setZoneMode('building') }}><Building2 size={16} />直接配置</button>
    </div>
    <div className="form-row">
      <label>密度<select value={city.density} onChange={event => city.setDensity(event.target.value as Density)}>
        {densityKeys.map(key => <option key={key} value={key}>{DENSITIES[key]}</option>)}
      </select></label>
      {city.zoneMode === 'brush' && <label>ブラシ幅<select value={city.brush} onChange={event => city.setBrush(Number(event.target.value))}>
        {[1, 2, 3].map(value => <option key={value} value={value}>{value * 2 - 1} マス</option>)}
      </select></label>}
    </div>
    <p className="panel-instruction"><Layers3 size={14} />{city.zoneMode === 'building' ? '道路沿いをクリックして建物を配置' : '道路沿いをドラッグして指定。異なる用途に変更すると建物を撤去します。'}</p>
  </>
}

function FacilityPanel({ city }: { city: CityController }) {
  const choices = city.tool === 'power' ? ['power' as const] : city.tool === 'water' ? ['water', 'sewage'] as const : civicFacilities
  const active = city.tool === 'power' ? 'power' : city.tool === 'water' ? city.waterFacility : city.facility
  const spec = FACILITIES[active]
  const incidentService = active === 'hospital' || active === 'police' ? INCIDENT_CONFIG.local[active] : undefined
  return <>
    <div className="facility-types">{choices.map(kind => (
      <button aria-pressed={active === kind} key={kind} onClick={() => city.tool === 'water' ? city.setWaterFacility(kind) : city.setFacility(kind)}>
        <FacilityBadge kind={kind} /><span>{FACILITIES[kind].label}</span>
      </button>
    ))}</div>
    <dl className="facility-details">
      <div><dt>建設費</dt><dd>{currency(spec.cost)}</dd></div>
      <div><dt>月間維持費</dt><dd>{currency(spec.upkeep)}</dd></div>
      <div><dt>範囲</dt><dd>{spec.range} マス{incidentService && '（道路沿い）'}</dd></div>
      <div><dt>{incidentService ? '同時対応枠' : '供給能力'}</dt><dd>{incidentService ? `${incidentService.capacity} ${active === 'hospital' ? '人' : '件'}` : spec.capacity}</dd></div>
    </dl>
    {incidentService && <p className="panel-copy">空き地にカーソルを合わせると、道路を通って対応できる範囲を確認できます。</p>}
    <p className="panel-instruction"><MousePointer2 size={14} />道路沿いをクリックして配置（{spec.width} × {spec.height} マス）</p>
  </>
}

function LandPanel({ city }: { city: CityController }) {
  const [selected, setSelected] = useState('')
  const { map, funds, expansionSavings = 0 } = city.state
  const parcels = availableParcels(map)
  const parcel = parcels.find(candidate => candidate.id === selected)
  const cost = city.current.expansionPrice()
  const canBuy = Boolean(parcel) && expansionSavings >= cost && funds >= cost

  return <>
    <p className="panel-copy">月の黒字を積み立て、街に隣接する区画を一つずつ購入できます。</p>
    <dl className="facility-details">
      <div><dt>所有区画</dt><dd>{ownedParcels(map).length} / {parcelCount(map)} 区画</dd></div>
      <div><dt>黒字の積み立て</dt><dd>{currency(expansionSavings)}</dd></div>
    </dl>
    <div className="land-parcel-list" aria-label="購入できる区画">
      {parcels.map(item => <button key={item.id} type="button" aria-pressed={item.id === selected} onClick={() => {
        setSelected(item.id)
        city.cameraCenter({ x: item.x + item.width / 2, y: item.y + item.height / 2 })
      }}>
        <strong>{item.id}</strong><span>陸地 {item.land} マス</span>
      </button>)}
    </div>
    {parcels.length ? <>
      <button className="solid wide" disabled={!canBuy} onClick={() => {
        if (parcel) city.toast(city.current.expand(parcel.id))
      }}><MapPinned size={17} />{parcel ? `区画 ${parcel.id} を購入` : '区画を選択'} <span>{currency(cost)}</span></button>
      {parcel && !canBuy && <p className="panel-copy">{expansionSavings < cost
        ? `積み立てがあと ${currency(cost - expansionSavings)} 必要です。`
        : '市の資金が不足しています。'}</p>}
    </> : <p className="panel-copy">すべての区画を所有しています。</p>}
  </>
}

export function BuildPanel({ city }: { city: CityController }) {
  if (city.tool === 'select') return null
  const item = toolList.find(tool => tool.id === city.tool)!
  const Icon = item.icon
  return <section className="window build-panel" aria-label={`${item.title}の設定`}>
    <header className="panel-header">
      <span className="heading-icon"><Icon size={17} /></span><h2>{item.title}</h2>
      {city.estimate?.valid && city.estimate.cost !== undefined && <span className="cost-chip">{city.estimate.cost ? currency(city.estimate.cost) : '無料'}</span>}
      <button className="close-small" aria-label="建設パネルを閉じる" onClick={() => city.chooseTool('select')}><X size={18} /></button>
    </header>
    {city.tool === 'road' && <RoadPanel city={city} />}
    {city.tool === 'zone' && <ZonePanel city={city} />}
    {(city.tool === 'power' || city.tool === 'water' || city.tool === 'facility') && <FacilityPanel city={city} />}
    {city.tool === 'terrain' && <LandPanel city={city} />}
    {city.tool === 'transit' && <div className="transit-rows">
      {['バス', '鉄道', '地下鉄'].map(label => <div key={label}><ChevronRight size={14} />{label}<span>未実装</span></div>)}
    </div>}
    {city.tool === 'bulldoze' && <p className="panel-instruction"><Construction size={16} />クリックまたは範囲をドラッグして撤去。</p>}
  </section>
}
