import { useId, useState } from 'react'
import { availableParcels, ownedParcels, parcelCount } from '../sim/MapSystem'
import { Brush, Building2, ChevronRight, Gem, Hand, MapPinned, Route, SlidersHorizontal, SquareDashed, Workflow, X } from 'lucide-react'
import { DENSITIES, FACILITIES, INCIDENT_CONFIG, ROADS, UTILITY_LINES, ZONES } from '../sim/config'
import type { Density, FacilityKind, RoadKind, ZoneKind } from '../sim/types'
import { isGenerator, MAGIC_ATTRIBUTES, MAGIC_GENERATORS, MANA_STORAGE_CAPACITY } from '../sim/MagicConfig'
import { ZONE_PALETTE } from '../visual/CityPalette'
import { CONSTRUCTION_STOCK, RESOURCES, industryFacilities, isResource, productionRecipe, PRODUCTION_RECIPES } from '../sim/IndustryConfig'
import { currency, number, toolList, zoneKinds } from './catalog'
import type { CityController } from './useCity'

const roadKinds: RoadKind[] = ['street', 'cobble', 'avenue', 'arcane', 'bridge', 'elevated', 'tunnel']
const densityKeys = Object.keys(DENSITIES) as Density[]
const civicFacilities: FacilityKind[] = ['park', 'school', 'hospital', 'police', 'fire', 'waste']
const industryGroups: { label: string; keys: FacilityKind[] }[] = [
  { label: '採取・農業', keys: ['loggingCamp', 'quarry', 'ironMine', 'crystalMine', 'farm', 'magicFarm'] },
  { label: '加工', keys: industryFacilities.slice(4).filter(kind => kind !== 'warehouse') },
  { label: '保管', keys: ['warehouse'] },
]

function RoadSettings({ city }: { city: CityController }) {
  return <>
    <div className="segmented">
      <button aria-pressed={city.roadMode === 'build'} onClick={() => { city.clearGesture(); city.setRoadMode('build') }}><Route size={15} />建設</button>
      <button aria-pressed={city.roadMode === 'upgrade'} onClick={() => { city.clearGesture(); city.setRoadMode('upgrade') }}><Workflow size={15} />既存道路を更新</button>
    </div>
    <div className="form-row">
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
  </>
}

function ZoneSettings({ city }: { city: CityController }) {
  return <>
    <div className="segmented">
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
    <p className="panel-copy">建物がある土地の用途を変えると、その建物を撤去します。</p>
  </>
}

function FacilitySettings({ city }: { city: CityController }) {
  const active = city.selectedFacility
  const spec = FACILITIES[active]
  const generator = isGenerator(active) ? MAGIC_GENERATORS[active] : undefined
  const recipe = productionRecipe({ kind: active })
  const production = recipe ? PRODUCTION_RECIPES[recipe] : undefined
  const incidentService = active === 'hospital' || active === 'police' ? INCIDENT_CONFIG.local[active] : undefined
  const networked = city.modern && (active === 'power' || active === 'water' || active === 'sewage')
  return <>
    <dl className="facility-details">
      <div><dt>建設費</dt><dd>{currency(spec.cost)}</dd></div>
      <div><dt>月間維持費</dt><dd>{currency(spec.upkeep)}</dd></div>
      {!networked && spec.range > 0 && <div><dt>{generator ? '採取半径' : '範囲'}</dt><dd>{spec.range} マス{incidentService && '（道路沿い）'}</dd></div>}
      {spec.capacity > 0 && !production && <div><dt>{generator ? '基礎生成／日' : incidentService ? '同時対応枠' : '供給能力'}</dt><dd>{incidentService ? `${incidentService.capacity} ${active === 'hospital' ? '人' : '件'}` : spec.capacity}</dd></div>}
      {production && <div><dt>必要労働者</dt><dd>{production.workers} 人</dd></div>}
      {generator && <div><dt>必要労働者</dt><dd>{generator.workers} 人</dd></div>}
      {active === 'manaStorage' && <div><dt>貯蔵容量</dt><dd>各属性 {MANA_STORAGE_CAPACITY}</dd></div>}
    </dl>
    {incidentService && <p className="panel-copy">空き地にカーソルを合わせると、道路を通って対応できる範囲を確認できます。</p>}
    {networked && <p className="panel-copy">{active === 'power' ? '基礎魔力炉に魔導管をつなぎ、建物のそばまで延ばします。' : active === 'water'
      ? '海・川・湖に面した陸地に建てます。魔力を届け、水道管で配水します。'
      : '魔力を届けて水道管につなぐと、同じ配管の建物から出る下水を処理します。'}</p>}
    {generator && <button className="solid wide" onClick={() => city.setOverlay(`essence-${generator.attribute}`)}>{MAGIC_ATTRIBUTES[generator.attribute].label}魔素の分布を表示</button>}
    {active === 'manaTower' && <p className="panel-copy">生成施設と魔導管でつなぐと、半径8マスの建物に供給します。</p>}
    {active === 'manaStorage' && <p className="panel-copy">同じ魔導網の余剰を蓄え、不足時に放出します。</p>}
    {active === 'magicFarm' && <p className="panel-copy">水と木の魔力を使う成長魔法で食料を生産します。</p>}
    {city.modern && active === 'waste' && <p className="panel-copy">ごみを回収します。処理場の周りは汚染が進むため、住宅や取水場所から離して置きます。</p>}
  </>
}

function LineSettings({ city }: { city: CityController }) {
  return <>
    <div className="segmented" aria-label="設備の操作">
      <button aria-pressed={!city.removeLine} onClick={() => { city.clearGesture(); city.setRemoveLine(false) }}>敷設</button>
      <button aria-pressed={city.removeLine} onClick={() => { city.clearGesture(); city.setRemoveLine(true) }}>撤去</button>
    </div>
    <p className="panel-copy">{city.utility === 'powerLine'
      ? '生成施設・魔導塔・貯蔵庫を魔導管でつなぎます。斜めに敷設でき、水面は橋や高架道路に沿って渡れます。'
      : '取水の塔や浄化庭園から建物のそばまでつなぎます。道路と重ねたり、水面の下を通したりできます。'}</p>
    <button className="solid wide" onClick={() => city.setOverlay(city.utility === 'powerLine' ? 'manaNetwork' : 'water')}>接続を表示</button>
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

function BuildChoice({ city }: { city: CityController }) {
  switch (city.tool) {
    case 'road':
      return <select className="build-choice" aria-label="道路の種類" value={city.roadKind} onChange={event => city.setRoadKind(event.target.value as RoadKind)}>
        {roadKinds.map(kind => <option value={kind} key={kind}>{ROADS[kind].label}</option>)}
      </select>
    case 'zone':
      return <select className="build-choice" aria-label="区域の種類" value={city.zoneKind}
        style={{ backgroundColor: ZONE_PALETTE[city.zoneKind].pale }}
        onChange={event => city.setZoneKind(event.target.value as ZoneKind)}>
        {zoneKinds.map(kind => <option value={kind} key={kind}>{ZONES[kind].label}</option>)}
      </select>
    case 'power':
      return <select className="build-choice" aria-label="魔力設備の種類" value={city.powerItem}
        onChange={event => city.choosePowerItem(event.target.value as typeof city.powerItem)}>
        <optgroup label="属性魔力の生成">{(['manaFire', 'manaWater', 'manaWood'] as const).map(kind => <option key={kind} value={kind}>{FACILITIES[kind].label}</option>)}</optgroup>
        <optgroup label="供給と貯蔵">
          <option value="powerLine">{UTILITY_LINES.powerLine.label}</option>
          {(['manaTower', 'manaStorage'] as const).map(kind => <option key={kind} value={kind}>{FACILITIES[kind].label}</option>)}
        </optgroup>
        <optgroup label="農業と基礎設備">{(['farm', 'magicFarm', 'power'] as const).map(kind => <option key={kind} value={kind}>{FACILITIES[kind].label}</option>)}</optgroup>
      </select>
    case 'water':
      return <select className="build-choice" aria-label="水道設備の種類" value={city.modern ? city.waterItem : city.selectedFacility}
        onChange={event => city.chooseWaterItem(event.target.value as typeof city.waterItem)}>
        {(['water', 'sewage'] as const).map(kind => <option value={kind} key={kind}>{FACILITIES[kind].label}</option>)}
        {city.modern && <option value="waterPipe">{UTILITY_LINES.waterPipe.label}</option>}
      </select>
    case 'facility':
      return <select className="build-choice" aria-label="公共施設の種類" value={city.facility} onChange={event => city.setFacility(event.target.value as FacilityKind)}>
        {civicFacilities.map(kind => <option value={kind} key={kind}>{FACILITIES[kind].label}</option>)}
      </select>
    case 'industry':
      return <select className="build-choice" aria-label="産業施設の種類" value={city.industryFacility} onChange={event => { city.clearGesture(); city.setIndustryFacility(event.target.value as FacilityKind) }}>
        {industryGroups.map(group => <optgroup key={group.label} label={group.label}>{group.keys.map(kind => <option key={kind} value={kind}>{FACILITIES[kind].label}</option>)}</optgroup>)}
      </select>
  }
  return null
}

function buildInstruction(city: CityController) {
  if (city.moveMode) return 'ドラッグで地図を移動'
  if (city.utility) {
    if (city.removeLine) return 'クリック、またはドラッグで撤去'
    return city.lineOrigin ? '終点をクリック · Escで取り消し' : 'ドラッグ、または始点と終点をクリック'
  }
  switch (city.tool) {
    case 'road':
      if (city.roadMode === 'upgrade') return '更新する道路をクリック'
      return city.lineOrigin ? '終点をクリック · Escで取り消し' : 'ドラッグ、または始点と終点をクリック'
    case 'zone':
      return city.zoneMode === 'building' ? '道路沿いをクリックして配置' : '道路沿いをドラッグして指定'
    case 'bulldoze':
      return 'クリック、またはドラッグで撤去'
    case 'power':
    case 'water':
    case 'industry':
    case 'facility': {
      if (city.modern && city.selectedFacility === 'water') return '水辺と道路に面した陸地に配置'
      const { width, height } = FACILITIES[city.selectedFacility]
      return `道路沿いに配置（${width} × ${height} マス）`
    }
    default:
      return ''
  }
}

function ToolDock({ city, title }: { city: CityController; title: string }) {
  const [expanded, setExpanded] = useState(city.tool === 'terrain')
  const detailsId = useId()
  const invalid = city.estimate?.valid === false && !city.moveMode
  const instruction = invalid ? city.estimate?.detail ?? 'この場所には配置できません' : buildInstruction(city)
  const facilityTool = !city.utility && (city.tool === 'power' || city.tool === 'water' || city.tool === 'facility' || city.tool === 'industry')
  const recipe = city.tool === 'industry' ? productionRecipe({ kind: city.selectedFacility }) : undefined
  const required = recipe ? CONSTRUCTION_STOCK[PRODUCTION_RECIPES[recipe].facility] : undefined
  const estimate = city.estimate?.valid ? city.estimate.cost : undefined
  let cost = ''
  if (!city.moveMode) {
    if (estimate !== undefined) cost = estimate ? currency(estimate) : '無料'
    else if (city.utility && !city.removeLine) cost = `${currency(UTILITY_LINES[city.utility].cost)}／マス`
    else if (city.tool === 'road' && city.roadMode === 'build') cost = `${currency(ROADS[city.roadKind].cost)}／マス`
    else if (facilityTool) cost = currency(FACILITIES[city.selectedFacility].cost)
  }

  return <section className="window build-panel" aria-label={`${title}の設定`}>
    <header className="build-strip">
      <h2>{title}</h2>
      <div className="build-choice-slot"><BuildChoice city={city} /></div>
      {city.canBuild && <button className="build-pill" type="button" aria-label="地図移動" aria-pressed={city.moveMode}
        title={city.moveMode ? '地図移動を終える' : '地図移動（Shift＋ドラッグでも移動）'} onClick={city.toggleMoveMode}>
        <Hand size={16} aria-hidden="true" />移動
      </button>}
      {city.tool !== 'bulldoze' && <button className="build-pill build-settings-toggle" type="button" aria-label={`${title}の詳細設定`}
        title={expanded ? '設定をたたむ' : '設定を開く'} aria-expanded={expanded} aria-controls={detailsId}
        onClick={() => setExpanded(previous => !previous)}><SlidersHorizontal size={15} aria-hidden="true" />設定</button>}
      <button className="close-small" type="button" title="建設ツールを終了" aria-label="建設ツールを終了" onClick={() => city.chooseTool('select')}><X size={17} /></button>
    </header>
    {(instruction || cost) && <div className={`build-status${invalid ? ' invalid' : ''}`}>
      <span>{instruction}{city.estimate?.manaQuality !== undefined && ` · 周辺魔素 ${Math.round(city.estimate.manaQuality)}%`}{city.estimate?.resourceQuality !== undefined && ` · 資源濃度 ${Math.round(city.estimate.resourceQuality)}%`}</span>{cost && <output className="cost-chip" aria-label="建設費" aria-live="off">{cost}</output>}
    </div>}
    {required && <div className="build-materials" aria-label="建設に必要な資材">
      {Object.entries(required).flatMap(([key, amount]) => {
        if (!isResource(key)) return []
        const current = city.estimate?.materials?.find(item => item.kind === key)
        return <span key={key} className={current && current.available < amount ? 'short' : undefined}>{RESOURCES[key].label} {amount}
          {current ? `／沿道の在庫 ${number(current.available)}` : ' 必要'}</span>
      })}
    </div>}
    {city.tool !== 'bulldoze' && <div className="build-details" id={detailsId} hidden={!expanded}>
      {city.tool === 'road' && <RoadSettings city={city} />}
      {city.tool === 'zone' && <ZoneSettings city={city} />}
      {city.utility && <LineSettings city={city} />}
      {facilityTool && <FacilitySettings city={city} />}
      {city.tool === 'power' && <button className="side-footer wide" onClick={() => city.setSide('magic')}><Gem size={15} />魔導管理を開く</button>}
      {city.tool === 'industry' && <button className="side-footer wide" onClick={() => city.setSide('resources')}>資源管理を開く</button>}
      {city.tool === 'terrain' && <LandPanel city={city} />}
      {city.tool === 'transit' && <div className="transit-rows">
        {['バス', '鉄道', '地下鉄'].map(label => <div key={label}><ChevronRight size={14} />{label}<span>未実装</span></div>)}
      </div>}
    </div>}
  </section>
}

export function BuildPanel({ city }: { city: CityController }) {
  if (city.tool === 'select') return null
  const item = toolList.find(tool => tool.id === city.tool)!
  return <ToolDock key={item.id} city={city} title={item.title} />
}
