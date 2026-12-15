import { useState } from 'react'
import { ArrowDown, ArrowUp, BookOpen, Gem, MapPin } from 'lucide-react'
import { buildingLabel } from '../sim/config'
import { activeAttributes, MAGIC_ATTRIBUTES, MAGIC_FUSIONS, MAGIC_PRIORITIES, MANA_STORAGE_CAPACITY, type MagicAttribute } from '../sim/MagicConfig'
import { magicSnapshot, type MagicBalance, type MagicBuildingReport } from '../sim/MagicSystem'
import { ensureMagic, readDeposit } from '../sim/ManaResources'
import type { Building, GameState, Point } from '../sim/types'
import type { CityController } from './useCity'
import './magic.css'

const decimal = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 })
const amount = (value = 0) => decimal.format(Math.max(0, value))
const percent = (value: number) => `${Math.round(value * 100)}%`
const shortage = ({ demand, consumed }: MagicBalance) => Math.max(0, demand - consumed)

function Attribute({ kind }: { kind: MagicAttribute }) {
  const { label, color } = MAGIC_ATTRIBUTES[kind]
  return <span className="mana-attribute"><i style={{ background: color }} />{label}</span>
}

function Balances({ attributes }: { attributes: ReturnType<typeof magicSnapshot>['attributes'] }) {
  const rows: { label: string; show: (value: MagicBalance) => string; warning?: boolean }[] = [
    { label: '生成', show: balance => amount(balance.generated) },
    { label: '供給可能', show: balance => amount(balance.supply) },
    { label: '需要', show: balance => amount(balance.demand) },
    { label: '消費', show: balance => amount(balance.consumed) },
    { label: '余剰', show: balance => amount(balance.excess) },
    { label: '不足', show: balance => amount(shortage(balance)), warning: true },
    { label: '貯蔵', show: balance => `${amount(balance.stored)} / ${amount(balance.capacity)}` },
    { label: '充足率', show: balance => balance.demand ? percent(balance.consumed / balance.demand) : '—' },
  ]
  return <table className="mana-table" aria-label="属性別の魔力収支">
    <thead><tr><th scope="col">項目</th>{activeAttributes.map(kind => <th scope="col" key={kind}><Attribute kind={kind} /></th>)}</tr></thead>
    <tbody>{rows.map(({ label, show, warning }) => <tr key={label}>
      <th scope="row">{label}</th>{activeAttributes.map(kind => <td key={kind} className={warning && shortage(attributes[kind]) > .01 ? 'mana-deficit' : undefined}>{show(attributes[kind])}</td>)}
    </tr>)}</tbody>
  </table>
}

export function MagicPanel({ city, onShortageHelp }: { city: CityController; onShortageHelp?: () => void }) {
  const [selected, setSelected] = useState('city')
  const [shortagesOpen, setShortagesOpen] = useState(false)
  const [shortagePage, setShortagePage] = useState(0)
  const snapshot = magicSnapshot(city.state)
  const food = city.state.industry?.history.at(-1)
  const scope = snapshot.networks.find(network => String(network.id) === selected)
  const priority = ensureMagic(city.state).priority
  const move = (index: number, direction: number) => {
    const next = [...priority]
    const other = index + direction
    const moving = next[index]
    next[index] = next[other]
    next[other] = moving
    city.toast(city.current.prioritizeMagic(next))
  }
  const missing = city.state.buildings.filter(building => {
    const report = snapshot.buildings.get(building.id)
    return report?.eligible && report.fulfillment < .999 && (scope === undefined || report.network === scope.id)
      && activeAttributes.some(kind => (report.demand[kind] ?? 0) > 0)
  })
  const pageSize = 12
  const lastPage = Math.max(0, Math.ceil(missing.length / pageSize) - 1)
  const page = Math.min(lastPage, shortagePage)
  return <>
    <div className="mana-meta">
      <label>集計範囲<select aria-label="魔力収支の集計範囲" value={scope ? selected : 'city'} onChange={event => { setSelected(event.target.value); setShortagePage(0) }}>
        <option value="city">都市全体</option>
        {snapshot.networks.map(({ id }) => <option key={id} value={id}>魔導網 {id + 1}</option>)}
      </select></label>
      <span>{snapshot.actual ? '日次実績' : '日次の見込み'}</span>
    </div>
    <Balances attributes={scope?.attributes ?? snapshot.attributes} />
    <p className="panel-copy mana-summary">食料供給 {food ? amount(food.meals) + ' / ' + amount(food.foodDemand) : '日次集計前'} · 生成施設の労働者 {snapshot.workersAssigned} / {snapshot.workersRequired} 人</p>
    <div className="mana-actions">
      <button aria-pressed={city.overlay === 'manaNetwork'} onClick={() => city.setOverlay(city.overlay === 'manaNetwork' ? 'none' : 'manaNetwork')}>魔導網</button>
      <button aria-pressed={city.overlay === 'manaRange'} onClick={() => city.setOverlay(city.overlay === 'manaRange' ? 'none' : 'manaRange')}>供給範囲</button>
      <button aria-pressed={city.overlay === 'manaShortage'} onClick={() => city.setOverlay(city.overlay === 'manaShortage' ? 'none' : 'manaShortage')}>不足施設</button>
    </div>
    <details className="mana-disclosure" onToggle={event => setShortagesOpen(event.currentTarget.open)}>
      <summary>不足施設 {missing.length} 件</summary>
      {!missing.length && <p className="panel-copy">稼働中の施設に不足はありません。</p>}
      {missing.length > 0 && onShortageHelp && <button className="side-footer wide" onClick={onShortageHelp}><BookOpen size={14} />魔力不足を百科事典で調べる</button>}
      {shortagesOpen && missing.length > 0 && <ul className="mana-shortages">{missing.slice(page * pageSize, (page + 1) * pageSize).map(building => {
        const report = snapshot.buildings.get(building.id)!
        const needs = activeAttributes.flatMap(kind => {
          const deficit = (report.demand[kind] ?? 0) - (report.received[kind] ?? 0)
          return deficit > .01 ? [`${MAGIC_ATTRIBUTES[kind].label} ${amount(deficit)}`] : []
        })
        return <li key={building.id}><button onClick={() => { city.chooseTool('select'); city.cameraCenter(building, true); city.inspectAt(building) }}>
          <MapPin size={13} /><span>{building.name ?? buildingLabel(building)}<small>{needs.join(' · ')}</small></span>
        </button></li>
      })}</ul>}
      {shortagesOpen && lastPage > 0 && <div className="mana-actions mana-pages">
        <button disabled={page === 0} onClick={() => setShortagePage(page - 1)}>前へ</button>
        <span>{page + 1} / {lastPage + 1}</span>
        <button disabled={page === lastPage} onClick={() => setShortagePage(page + 1)}>次へ</button>
      </div>}
    </details>
    <details className="mana-disclosure">
      <summary>供給優先順位</summary>
      <ol className="mana-priority">{priority.map((kind, index) => <li key={kind}>
        <span>{MAGIC_PRIORITIES[kind]}</span>
        <button disabled={index === 0} aria-label={`${MAGIC_PRIORITIES[kind]}を上げる`} onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
        <button disabled={index === priority.length - 1} aria-label={`${MAGIC_PRIORITIES[kind]}を下げる`} onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
      </li>)}</ol>
    </details>
    <details className="mana-disclosure">
      <summary>魔力を届けるには</summary>
      <p className="panel-copy">魔素の濃い土地の道路沿いに生成施設を建てます。生成施設と魔導塔を魔導管でつなぐと、塔の半径8マスに供給します。貯蔵庫も管につなぐと、余った魔力を次の日以降に使えます。</p>
      <button className="side-footer wide" onClick={() => { city.chooseTool('power'); city.choosePowerItem('manaFire'); city.setOverlay('essence-FIRE'); city.setSide(null) }}><Gem size={14} />火の炉を建てる</button>
    </details>
  </>
}

function BuildingBalance({ report }: { report: MagicBuildingReport }) {
  const required = activeAttributes.filter(kind => (report.demand[kind] ?? 0) > 0)
  if (!required.length) return null
  return <table className="mana-table" aria-label="建物の属性別需要と供給">
    <thead><tr><th scope="col">属性</th><th scope="col">需要</th><th scope="col">供給</th><th scope="col">不足</th></tr></thead>
    <tbody>{required.map(kind => {
      const demand = report.demand[kind]!
      const delivered = report.received[kind] ?? 0
      const deficit = demand - delivered
      return <tr key={kind}><th scope="row"><Attribute kind={kind} /></th><td>{amount(demand)}</td><td>{amount(delivered)}</td><td className={deficit > .01 ? 'mana-deficit' : undefined}>{amount(deficit)}</td></tr>
    })}</tbody>
  </table>
}

export function MagicInspection({ state, building }: { state: GameState; building: Building }) {
  const report = magicSnapshot(state).buildings.get(building.id)
  if (!report) return null
  const demand = activeAttributes.some(kind => (report.demand[kind] ?? 0) > 0)
  const generation = report.generation
  return <section className="mana-inspection" aria-label="この建物の属性魔力">
    <h3>属性魔力</h3>
    <dl className="facts">
      <div><dt>接続</dt><dd>{report.network === undefined ? '未接続' : `魔導網 ${report.network + 1}`}</dd></div>
      <div><dt>稼働率</dt><dd>{percent(report.operation)}</dd></div>
      {demand && <div><dt>必要な属性の充足率</dt><dd>{percent(report.fulfillment)}</dd></div>}
      {report.reason && <div><dt>状況</dt><dd className="mana-deficit">{report.reason}</dd></div>}
      {report.concentration !== undefined && <div><dt>周辺の有効魔素濃度</dt><dd>{amount(report.concentration)} / 100</dd></div>}
      {report.workers && <div><dt>労働力</dt><dd>{amount(report.workers.needed * report.workers.rate)} / {report.workers.needed} 人</dd></div>}
      {generation && activeAttributes.filter(kind => generation[kind] !== undefined).map(kind => <div key={kind}><dt>{MAGIC_ATTRIBUTES[kind].label}の生成／日</dt><dd>{amount(generation[kind])}</dd></div>)}
      {report.stored && activeAttributes.map(kind => <div key={kind}><dt>{MAGIC_ATTRIBUTES[kind].label}の貯蔵</dt><dd>{amount(report.stored?.[kind])} / {MANA_STORAGE_CAPACITY}</dd></div>)}
      {report.fusion && <div><dt>{MAGIC_FUSIONS[report.fusion.kind].label}</dt><dd>{percent(report.fusion.fulfillment)}</dd></div>}
      {report.food !== undefined && <div><dt>食料／日</dt><dd>{amount(report.food)}</dd></div>}
    </dl>
    <BuildingBalance report={report} />
  </section>
}

export function ManaGround({ state, point }: { state: GameState; point: Point }) {
  const index = point.y * state.map.width + point.x
  const magic = ensureMagic(state)
  return <details className="mana-disclosure">
    <summary>このマスの魔素</summary>
    <table className="mana-table" aria-label="魔素の濃度と残量">
      <thead><tr><th scope="col">属性</th><th scope="col">濃度</th><th scope="col">残量</th></tr></thead>
      <tbody>{activeAttributes.map(kind => {
        const { concentration, remaining, recovery } = readDeposit(magic, kind, index, state.day)
        return <tr key={kind}><th scope="row"><Attribute kind={kind} /></th><td>{concentration}</td><td>{amount(remaining)}{recovery ? '' : ' · 有限'}</td></tr>
      })}</tbody>
    </table>
  </details>
}
