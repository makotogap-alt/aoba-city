import { useRef, useState } from 'react'
import { Activity, BookOpen, Box, CarFront, ChartNoAxesColumnIncreasing, CircleHelp, Download, Droplet, FolderOpen, Gem, GraduationCap, HeartPulse, Home, Landmark, MapPin, RotateCcw, Save, Settings, Upload, Users, Wallet, X, Zap } from 'lucide-react'
import { bookIdForBuilding } from '../learning/Compendium'
import { buildingLabel, DENSITIES, FACILITIES, GAME_CONFIG, isFacilityKind, isZoneKind, ROADS, ZONES } from '../sim/config'
import { DEFAULT_MAP_SIZE, MAP_SIZES, watersideTiles, type MapSize } from '../sim/MapSystem'
import { hasSave } from '../sim/SaveSystem'
import { calendarDate } from '../sim/TimeSystem'
import { intakeContamination, utilityNetwork } from '../sim/UtilitySystem'
import type { Building, GameState, Point, Tile } from '../sim/types'
import { currency, number, signedCurrency, zoneKinds } from './catalog'
import { FacilityBadge } from './FacilityBadge'
import { MagicInspection, MagicPanel, ManaGround } from './MagicPanel'
import { isGenerator } from '../sim/MagicConfig'
import { CivicPanel, civicBuildingFacts, openCivicPanel } from './CivicPanel'
import { isIndustryOverlay, productionRecipe } from '../sim/IndustryConfig'
import { IndustryPanel, ProductionInspection, ResourceGround } from './IndustryPanel'
import type { CityController } from './useCity'

function Facts({ facts }: { facts: [string, string | number][] }) {
  return <dl className="facts">{facts.map(([name, value]) => (
    <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
  ))}</dl>
}

const percent = (value: number) => `${number(value * 100)}%`

function buildingServices(state: GameState, building: Building): [string, string | number][] {
  if (state.map.layout !== 'diorama' || building.scenic) return []
  if (productionRecipe(building) || building.kind === 'warehouse') return []
  if (isGenerator(building.kind) || building.kind === 'manaTower' || building.kind === 'manaStorage' || building.kind === 'farm' || building.kind === 'magicFarm') return []
  const network = utilityNetwork(state)
  const { power, water, sewage, garbage, waterContamination } = network.at(building)
  const wire = network.connected('powerLine', building)
  const pipe = network.connected('waterPipe', building)
  const road = Boolean(building.entrance)
  const ready = building.readyAt <= state.day
  if (building.kind === 'power') {
    const status = !ready ? '建設中' : !road ? '道路未接続' : wire ? '送電中' : '魔導管未接続'
    return [['基礎魔力の送電', status]]
  }
  if (building.kind === 'water' || building.kind === 'sewage') {
    const shore = watersideTiles(state.map, building).length > 0
    const status = !ready ? '建設中' : !road ? '道路未接続' : !power ? '魔力なし' : !pipe ? '水道管未接続'
      : building.kind === 'water' && !shore ? '取水できる水辺なし' : building.kind === 'water' ? '配水中' : '下水処理中'
    const rows: [string, string][] = [['稼働状況', status], ['魔力充足', percent(power)]]
    if (building.kind === 'water' && shore) rows.push(['取水地点の汚染', percent(intakeContamination(state.map, building))])
    return rows
  }
  const rows: [string, string][] = [['魔力充足', percent(power)]]
  if (isZoneKind(building.kind) || building.kind === 'hospital') {
    rows.push(['水道充足', percent(water)], ['供給水の汚染', water > 0 ? percent(waterContamination) : '給水なし'])
  }
  if (isZoneKind(building.kind)) rows.push(['下水処理', percent(sewage)], ['ごみ回収', percent(garbage)])
  return rows
}

function groundFacts(state: GameState, point: Point, tile: Tile): [string, string][] {
  if (state.map.layout !== 'diorama') return []
  const network = utilityNetwork(state)
  const rows: [string, string][] = [[tile.terrain === 'water' ? '水質汚染' : '土壌汚染', percent(tile.pollution ?? 0)]]
  if (tile.powerLine) rows.push(['魔導管', network.activeLine('powerLine', point) ? '通電' : '電源なし'])
  if (tile.waterPipe) rows.push(['水道管', network.activeLine('waterPipe', point) ? '通水' : '水源なし'])
  return rows
}

function Inspect({ city, onBook }: { city: CityController; onBook?: (id: string) => void }) {
  const point = city.selected
  const { map, buildings, day } = city.state
  if (!point) return <p className="panel-copy">地図上の道路や建物をクリックしてください。</p>
  const tile = map.tiles[point.y * map.width + point.x]
  if (!tile) return null
  const ground = groundFacts(city.state, point, tile)
  const building = buildings.find(item => item.id === tile.building)
  if (building) {
    const publicFacility = isFacilityKind(building.kind) ? FACILITIES[building.kind] : undefined
    const privateBuilding = isZoneKind(building.kind)
    const status = day < building.readyAt ? `建設中 · 残り ${building.readyAt - day} 日` : '完成'
    return <>
      <p className="detail-type">{isFacilityKind(building.kind) && <FacilityBadge kind={building.kind} />}{buildingLabel(building)}</p>
      <form className="inline-form" key={building.id} onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        city.toast(city.current.renameBuilding(building.id, String(form.get('name'))))
      }}>
        <input name="name" aria-label="建物名" maxLength={24} defaultValue={building.name ?? buildingLabel(building)} required />
        <button type="submit">変更</button>
      </form>
      <Facts facts={[
        ['状態', status], ['敷地', `${building.width} × ${building.height} マス`],
        ...(privateBuilding ? [
          ['密度', DENSITIES[building.density]], ['発展レベル', building.level],
          [building.kind === 'residential' ? '居住人数' : '就業人数', `${building.occupants} / ${building.capacity} 人`],
          ['建物の状態', `${number(building.condition * 100)}%`],
        ] as [string, string | number][] : []),
        ...(publicFacility ? [
          ...(building.kind === 'hospital' || building.kind === 'police' || !publicFacility.capacity ? [] : [
            ['供給能力', publicFacility.capacity],
            ...(city.modern && (building.kind === 'power' || building.kind === 'water' || building.kind === 'sewage')
              || !publicFacility.range ? [] : [[isGenerator(building.kind) ? '魔素採取範囲' : 'サービス範囲', `${publicFacility.range} マス`]]),
          ]),
          ['月間維持費', currency(publicFacility.upkeep)],
        ] as [string, string | number][] : []),
        ...buildingServices(city.state, building), ...ground,
        ...civicBuildingFacts(city, building),
      ]} />
      {productionRecipe(building) || building.kind === 'warehouse'
        ? <ProductionInspection city={city} building={building} onBook={onBook} />
        : <MagicInspection state={city.state} building={building} />}
      <ResourceGround key={point.x + ':' + point.y} state={city.state} point={point} overlay={city.overlay} onBook={onBook} />
      <ManaGround state={city.state} point={point} />
    </>
  }
  if (tile.road) {
    const road = tile.road
    return <>
      <p className="detail-type">{ROADS[road.kind].label}</p>
      <Facts facts={[
        ['制限速度', `${road.speed} km/h`], ['方向', road.direction === 'both' ? '双方向' : '一方通行'],
        ['容量', ROADS[road.kind].capacity], ['維持費', `${currency(ROADS[road.kind].upkeep)}／月`],
        ['信号', road.signal === 'auto' ? '自動' : road.signal === 'on' ? '点灯' : 'なし'],
        ['混雑', `${Math.round((city.flow.congestion.get(point.y * map.width + point.x) ?? 0) * 100)}%`],
        ...ground,
      ]} />
      <button className="solid wide" onClick={() => { city.chooseTool('road'); city.setRoadMode('upgrade'); city.setRoadKind(road.kind); city.setRoadSpeed(road.speed); city.setDirection(road.direction); city.setSignal(road.signal) }}>道路を更新</button>
      <ResourceGround key={point.x + ':' + point.y} state={city.state} point={point} overlay={city.overlay} onBook={onBook} />
      <ManaGround state={city.state} point={point} />
    </>
  }
  const terrain = { water: '水域', sand: '砂地', grass: '草原', forest: '森林' }[tile.terrain]
  return <><Facts facts={[
    ['地形', terrain], ['座標', `${point.x}, ${point.y}`], ['区域', tile.zone ? ZONES[tile.zone].label : '未指定'],
    ...(tile.zone ? [['指定密度', DENSITIES[tile.density ?? 'auto']] as [string, string]] : []),
    ...ground,
  ]} /><ResourceGround key={point.x + ':' + point.y} state={city.state} point={point} overlay={city.overlay} onBook={onBook} /><ManaGround state={city.state} point={point} /></>
}

function CityOverview({ city }: { city: CityController }) {
  const { metrics, map, buildings, seed } = city.state
  const privateLots = buildings.filter(building => isZoneKind(building.kind))
  const utilities = utilityNetwork(city.state)
  const sanitation = { sewage: 0, garbage: 0, dirtyWater: 0, supplied: 0 }
  if (city.modern) {
    for (const home of privateLots) {
      if (home.kind !== 'residential' || !home.occupants) continue
      const supply = utilities.at(home)
      sanitation.sewage += home.occupants * supply.sewage
      sanitation.garbage += home.occupants * supply.garbage
      sanitation.supplied += home.occupants * supply.water
      sanitation.dirtyWater += home.occupants * supply.water * supply.waterContamination
    }
  }
  const indicators = [
    { overlay: 'traffic', label: '平均混雑', value: city.flow.averageCongestion, icon: CarFront },
    { overlay: 'power', label: '魔力充足', value: metrics.power, icon: Zap },
    { overlay: 'water', label: '水道充足', value: metrics.water, icon: Droplet },
  ] as const
  return <>
    <div className="dashboard-indicators" aria-label="都市インフラの状態">
      {indicators.map(({ overlay, label, value, icon: Icon }) => {
        const percent = Math.round(value * 100)
        return <button key={overlay} data-indicator={overlay} aria-label={`${label} ${percent}% の地図を表示`}
          onClick={() => { city.setOverlay(overlay); city.setSide(null) }}>
          <Icon size={17} /><span>{label}</span><strong>{percent}<small>%</small></strong>
          <i aria-hidden="true"><i style={{ width: `${percent}%` }} /></i>
        </button>
      })}
    </div>
    <Facts facts={[
      ['建物', `${number(privateLots.length)} 棟`],
      ['建設中', `${number(privateLots.filter(building => building.readyAt > city.state.day).length)} 棟`],
      ['道路', `${number(map.tiles.filter(tile => tile.road).length)} マス`],
      ['求人枠', `${number(metrics.jobs)} 人`], ['シード', seed],
      ...(city.modern ? [
        ['魔導管', `${number(utilities.lines('powerLine').length)} マス`],
        ['水道管', `${number(utilities.lines('waterPipe').length)} マス`],
        ['住宅の下水処理', percent(sanitation.sewage / Math.max(1, metrics.population))],
        ['住宅のごみ回収', percent(sanitation.garbage / Math.max(1, metrics.population))],
        ['供給水の汚染', sanitation.supplied ? percent(sanitation.dirtyWater / sanitation.supplied) : '給水なし'],
      ] as [string, string][] : []),
    ]} />
    <button className="solid wide" onClick={() => city.setSide('finances')}><Wallet size={15} />財政を開く</button>
  </>
}

function Population({ city }: { city: CityController }) {
  const { metrics } = city.state
  const jobSeekers = metrics.employed + metrics.unemployed
  return <Facts facts={[
    ['人口', `${number(metrics.population)} 人`], ['住宅収容数', `${number(metrics.housing)} 人`],
    ['世帯', `${number(metrics.households)} 世帯`], ['求人枠', `${number(metrics.jobs)} 人`],
    ['就業者', `${number(metrics.employed)} 人`], ['失業者', `${number(metrics.unemployed)} 人`],
    ['失業率', `${jobSeekers ? number(metrics.unemployed / jobSeekers * 100) : 0}%`],
    ['所得の目安', currency(metrics.income)], ['幸福度', `${number(metrics.happiness)}%`],
    ['健康', `${number(metrics.health)}%`], ['教育', `${number(metrics.education)}%`],
  ]} />
}

function Finances({ city }: { city: CityController }) {
  const { metrics, funds, taxes, history } = city.state
  const recent = history.slice(-12)
  const peak = Math.max(1, ...recent.map(month => Math.abs(month.balance)))
  return <>
    <div className="cash-total"><span>保有資金</span><strong>{currency(funds)}</strong></div>
    <Facts facts={[
      ['月次の税収見込', currency(metrics.taxIncome)], ['月次の維持費見込', currency(metrics.maintenance)],
      ['月次の収支見込', signedCurrency(metrics.monthBalance)],
    ]} />
    <h3>税率</h3>
    <div className="taxes">{zoneKinds.map(kind => <label key={kind}><span>{ZONES[kind].label}</span>
      <input type="range" aria-label={`${ZONES[kind].label}税率`} min={0} max={30} value={taxes[kind]} onChange={event => city.toast(city.current.setTaxes(kind, Number(event.target.value)))} />
      <output>{taxes[kind]}%</output>
    </label>)}</div>
    <h3>財政履歴</h3>
    {recent.length ? <div className="finance-history">{recent.map(month => {
      const previous = calendarDate(month.day - 1, GAME_CONFIG.firstYear)
      return <div key={month.day} title={`税収 ${currency(month.income)} / 維持費 ${currency(month.expenses)}`}>
        <span>{previous.year}/{previous.month}</span><i className={month.balance < 0 ? 'negative' : ''} style={{ width: `${Math.max(3, Math.abs(month.balance) / peak * 100)}%` }} /><b>{signedCurrency(month.balance)}</b>
      </div>
    })}</div> : <p className="panel-copy">最初の決算は翌月の1日です。</p>}
  </>
}

function SettingsPanel({ city }: { city: CityController }) {
  const file = useRef<HTMLInputElement>(null)
  const [seed, setSeed] = useState(String(city.state.seed))
  const [size, setSize] = useState<MapSize>(DEFAULT_MAP_SIZE)
  const [confirm, setConfirm] = useState<'new' | 'load' | 'import' | null>(null)
  if (city.isExample) return <>
    <p className="panel-copy">見本の街で建設や情報表示を試せます。進行を保存するには元の街に戻ってください。</p>
  </>
  if (city.isAcademy) return <>
    <p className="panel-copy">学園都市と課題の進み具合は実習中に自動で保存されます。</p>
    <button className="solid wide" onClick={city.save}><Save size={16} />学園進捗を保存</button>
  </>
  return <>
    <h3>都市名</h3>
    <form className="inline-form" onSubmit={event => {
      event.preventDefault()
      city.toast(city.current.renameCity(String(new FormData(event.currentTarget).get('cityName'))))
    }}>
      <input name="cityName" aria-label="都市名" defaultValue={city.state.name} maxLength={24} required />
      <button type="submit">変更</button>
    </form>
    <h3>保存データ</h3>
    <div className="settings-actions">
      <button className="solid" onClick={city.save}><Save size={16} />セーブ</button>
      <button onClick={() => setConfirm('load')} disabled={!hasSave()}><FolderOpen size={16} />ロード</button>
      <button onClick={city.exportSave}><Download size={16} />書き出す</button>
      <button onClick={() => setConfirm('import')}><Upload size={16} />読み込む</button>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={event => {
        const picked = event.target.files?.[0]
        if (picked) void city.importSave(picked)
        event.target.value = ''
      }} />
    </div>
    <h3>新しい街</h3>
    <form className="inline-form world-settings" onSubmit={event => { event.preventDefault(); setConfirm('new') }}>
      <input aria-label="マップシード" type="number" min={0} max={2147483647} step={1} value={seed} onChange={event => setSeed(event.target.value)} required />
      <select aria-label="マップの広さ" value={size} onChange={event => setSize(Number(event.target.value) as MapSize)}>
        {MAP_SIZES.map(side => <option value={side} key={side}>{side} × {side}</option>)}
      </select>
      <button type="submit"><RotateCcw size={15} />新規作成</button>
    </form>
    <button className="side-footer example-open" onClick={city.openExample}><Landmark size={16} />発展した街の見本を見る</button>
    {confirm && <div className="settings-confirm" role="alert">
      <p>現在の進行状況を置き換えます。</p>
      <button onClick={() => setConfirm(null)}>キャンセル</button>
      <button className="solid" onClick={() => {
        setConfirm(null)
        if (confirm === 'new') city.newCity(Number(seed), size)
        if (confirm === 'load') city.load()
        if (confirm === 'import') file.current?.click()
      }}>続ける</button>
    </div>}
  </>
}

function Help({ city }: { city: CityController }) {
  return <>
    <p className="panel-copy">道路を伸ばし、沿道に住宅・商業・工業を指定すると、需要に応じて建物が建ち始めます。民間建物の建設には通常2か月かかります。</p>
    <Facts facts={[
      ['カメラ移動', 'ドラッグ・矢印キー・WASD'], ['建設中に移動', '右・中ドラッグ、Space＋ドラッグ'],
      ['拡大・縮小', 'スクロール・＋／−'], ['初期位置に戻る', '0'],
      ['一時停止／再開', 'Spaceを短く押す'], ['選択・建設ツール', city.modern ? 'Q・1〜6・8' : 'Q・1〜8'], ['建設の中断', 'Esc'],
      ['景観モード', 'Hで切り替え'],
      ['セーブ', '⌘／Ctrl ＋ S'],
    ]} />
  </>
}

const headings = {
  inspect: { label: '地点の詳細', icon: MapPin, body: Inspect },
  city: { label: '都市ダッシュボード', icon: Activity, body: CityOverview },
  finances: { label: '財政', icon: Wallet, body: Finances },
  population: { label: '人口と暮らし', icon: Users, body: Population },
  civic: { label: '医療と治安', icon: HeartPulse, body: CivicPanel },
  magic: { label: '魔導管理', icon: Gem, body: MagicPanel },
  resources: { label: '資源管理', icon: Box, body: IndustryPanel },
  settings: { label: '設定・セーブ', icon: Settings, body: SettingsPanel },
  help: { label: '操作ガイド', icon: CircleHelp, body: Help },
}

export function SidePanel({ city, onTutorial, onBook, onAcademy, onTitle, onLeaveExample }: {
  city: CityController; onTutorial: () => void; onBook: (id?: string) => void; onAcademy: (id?: string) => void;
  onTitle: () => void; onLeaveExample: () => void;
}) {
  if (!city.side) return null
  const { label, icon: Icon, body: Body } = headings[city.side]
  const tile = city.side === 'inspect' && city.selected ? city.state.map.tiles[city.selected.y * city.state.map.width + city.selected.x] : undefined
  const building = tile?.building ? city.state.buildings.find(item => item.id === tile.building) : undefined
  const bookId = building ? bookIdForBuilding(building.kind, building.density, building.variant)
    : tile?.road ? `road-${tile.road.kind}` : tile?.powerLine ? 'powerLine' : tile?.waterPipe ? 'waterPipe' : isIndustryOverlay(city.overlay) ? 'industry-basics' : 'essence'
  const settings = city.side === 'help' || city.side === 'settings'
  return <aside className={'window side-panel' + (city.side === 'resources' ? ' industry-panel' : '')} aria-label={label}>
    <header className="panel-header"><span className="heading-icon"><Icon size={18} /></span><h2>{label}</h2>
      <button className="close-small" aria-label="パネルを閉じる" onClick={() => city.setSide(null)}><X size={19} /></button>
    </header>
    <div className="side-content">{city.side === 'magic' && !city.isExample
      ? <MagicPanel city={city} onShortageHelp={() => onBook('shortages')} />
      : <Body city={city} onBook={onBook} />}</div>
    {city.side === 'city' && <button className="side-footer" onClick={() => openCivicPanel(city, 'medical')}><HeartPulse size={15} />医療と治安</button>}
    {city.side === 'city' && <button className="side-footer" onClick={() => city.setSide('population')}><ChartNoAxesColumnIncreasing size={15} />人口と暮らし</button>}
    {city.side === 'city' && <button className="side-footer" onClick={() => city.setSide('magic')}><Gem size={15} />魔導管理を開く</button>}
    {city.side === 'city' && <button className="side-footer" onClick={() => city.setSide('resources')}><Box size={15} />資源管理を開く</button>}
    {city.side === 'inspect' && tile && !city.isExample && <button className="side-footer" onClick={() => onBook(bookId)}><BookOpen size={15} />この地点を百科事典で調べる</button>}
    {city.side === 'help' && !city.isExample && !city.isAcademy && <button className="side-footer" onClick={onTutorial}><CircleHelp size={15} />はじめての街づくりガイド</button>}
    {settings && city.isExample && <button className="side-footer" onClick={onLeaveExample}><RotateCcw size={15} />見学を終了</button>}
    {settings && !city.isExample && <>
      {!city.isAcademy && <button className="side-footer" onClick={() => onAcademy()}><GraduationCap size={16} />アルカナ学園都市</button>}
      <button className="side-footer" onClick={() => onBook()}><BookOpen size={15} />魔導百科事典</button>
      <button className="side-footer" onClick={onTitle}><Home size={15} />タイトルに戻る</button>
    </>}
  </aside>
}
