import { useState } from 'react'
import { Axe, BookOpen, Box, BrickWall, CircleAlert, CookingPot, Gem, Layers3, Leaf, Mountain, Pickaxe, Settings2, WandSparkles, Wheat } from 'lucide-react'
import { FACILITIES, buildingLabel } from '../sim/config'
import { PRODUCTION_MODES, PRODUCTION_RECIPES, RESOURCES, RESOURCE_GROUPS, WAREHOUSE_CAPACITY,
  industryFusions, isIndustryOverlay, naturalResources, productionModes, productionRecipe, recipeIds, recipesFor, resourceAmount, resourceIds,
  type ProductionMode, type ProductionRecipe, type Quantities, type RecipeId, type ResourceId } from '../sim/IndustryConfig'
import { inventorySnapshot, roadDistrict } from '../sim/IndustryInventory'
import { productionModeForecast } from '../sim/IndustrySystem'
import { readResource } from '../sim/ResourceMap'
import { MAGIC_ATTRIBUTES, MAGIC_FUSIONS } from '../sim/MagicConfig'
import type { Constraint } from '../sim/IndustryState'
import type { Building, GameState, Point } from '../sim/types'
import type { CityController } from './useCity'
import './industry.css'

type OpenBook = (id: string) => void
const decimal = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 })
export const quantity = (value: number) => decimal.format(value)
const percent = (value: number) => Math.round(value * 100) + '%'
const glyphs = { log: Axe, stone: Mountain, ore: Pickaxe, grain: Wheat, leaf: Leaf, board: Layers3, metal: Box,
  brick: BrickWall, food: CookingPot, crystal: Gem, gear: Settings2, wand: WandSparkles }

function ResourceName({ kind }: { kind: ResourceId }) {
  const { icon, label, color } = RESOURCES[kind]
  const Glyph = glyphs[icon]
  return <span className="resource-name"><span style={{ color }} aria-hidden="true"><Glyph size={15} /></span>{label}</span>
}

function amountsText(amounts: Quantities) {
  return resourceIds.flatMap(kind => amounts[kind] ? [RESOURCES[kind].label + ' ' + quantity(amounts[kind])] : []).join('・') || '—'
}

const constraintLabels = {
  stopped: '停止が設定されています', construction: '建設中', road: '道路未接続',
  workers: '労働力不足', condition: '施設の老朽化', terrain: '資源の濃度・土地の適性',
  deposit: '採取できる埋蔵量が不足', input: '原材料不足', storage: '保管容量不足', magic: '魔力不足',
}
function describe({ kind, resource, attribute }: Constraint) {
  return constraintLabels[kind] + (resource ? ' · ' + RESOURCES[resource].label : '')
    + (attribute ? ' · ' + MAGIC_ATTRIBUTES[attribute].label + '属性' : '')
}

function relatedRecipes(resource: ResourceId) {
  const found = new Set<RecipeId>()
  function addSource(kind: ResourceId) {
    for (const id of recipeIds) {
      const recipe: ProductionRecipe = PRODUCTION_RECIPES[id]
      if (!recipe.output[kind] || found.has(id)) continue
      found.add(id)
      for (const input of resourceIds) if (recipe.input[input]) addSource(input)
    }
  }
  addSource(resource)
  for (const id of recipeIds) if ((PRODUCTION_RECIPES[id] as ProductionRecipe).input[resource]) found.add(id)
  return [...found].sort((a, b) => PRODUCTION_RECIPES[a].level - PRODUCTION_RECIPES[b].level)
}

export function IndustryPanel({ city, onBook }: { city: CityController; onBook?: OpenBook }) {
  const [group, setGroup] = useState('all')
  const [scope, setScope] = useState('all')
  const { state, activeResource } = city
  const inventory = inventorySnapshot(state)
  const district = scope !== 'all' && inventory.districts.includes(Number(scope)) ? Number(scope) : undefined
  const { amount, capacity } = inventory.totals(district)
  const reports = state.industry?.reports ?? {}
  const last = state.industry?.history.at(-1)
  const facilities = state.buildings.filter(building => productionRecipe(building) && (district === undefined || roadDistrict(state, building.entrance) === district))
  const concerned = facilities.flatMap(building => reports[building.id] ? [reports[building.id]] : [])
  const balance = (kind: ResourceId) => ({
    made: district === undefined ? resourceAmount(last?.made ?? {}, kind) : concerned.reduce((total, report) => total + resourceAmount(report.output, kind), 0),
    used: district === undefined ? resourceAmount(last?.used ?? {}, kind) : concerned.reduce((total, report) => total + resourceAmount(report.input, kind), 0),
  })
  const chain = relatedRecipes(activeResource)
  const history = state.industry?.history.map(frame => resourceAmount(frame.amount, activeResource)) ?? []
  const historyMax = Math.max(1, ...history)
  const selectSite = (building: Building) => {
    city.chooseTool('select')
    city.cameraCenter(building, true)
    city.inspectAt(building)
  }
  return <section className="industry-dashboard">
    <div className="form-row industry-filters">
      <label>分類<select aria-label="資源の分類" value={group} onChange={event => setGroup(event.target.value)}>
        <option value="all">すべての資源</option>{RESOURCE_GROUPS.map(group => <option key={group}>{group}</option>)}
      </select></label>
      <label>在庫の範囲<select aria-label="資源在庫の範囲" value={district ?? 'all'} onChange={event => setScope(event.target.value)}>
        <option value="all">都市全体</option>
        {inventory.districts.map(district => <option value={district} key={district}>地区 {district % state.map.width}, {Math.floor(district / state.map.width)}</option>)}
      </select></label>
    </div>
    <p className="industry-note">{district === undefined
      ? '直近1日の生産・消費。離れた地区の在庫も集計します。' : '選んだ道路網の在庫と生産施設の直近1日の実績です。'}</p>
    {last && district === undefined && <p className="industry-note">食料供給 {quantity(last.meals)} / {quantity(last.foodDemand)} 単位／日</p>}
    <ul className="resource-cards" aria-label="資源在庫と日次収支">
      {resourceIds.filter(kind => group === 'all' || RESOURCES[kind].group === group).map(kind => {
        const { made, used } = balance(kind)
        const net = made - used
        const stock = resourceAmount(amount, kind), cap = resourceAmount(capacity, kind)
        const limited = concerned.some(report => report.constraints.some(c => c.resource === kind && (c.kind === 'input' || c.kind === 'storage')))
        const label = net < -.01 ? 'あと約' + quantity(stock / -net) + '日' : stock > 0 && stock >= cap - .01 ? '満杯' : net > .01 ? '増加' : '横ばい'
        return <li key={kind}><button aria-pressed={activeResource === kind} onClick={() => city.openResource(kind)}>
          <span><ResourceName kind={kind} /><b>{quantity(stock)} / {quantity(cap)}</b></span>
          <span className="resource-flow"><span>生産 {quantity(made)}・消費 {quantity(used)}</span>
            <span className={limited || net < -.01 ? 'short' : ''}>{net > .01 ? '+' : ''}{quantity(net)}／日 · {label}{limited && ' · 制限あり'}</span></span>
        </button></li>
      })}
    </ul>
    {district === undefined && history.length > 0 && <section className="resource-history" aria-label={RESOURCES[activeResource].label + 'の日次在庫履歴'}>
      <span>{RESOURCES[activeResource].label}の在庫推移</span>
      <div aria-hidden="true">{history.map((value, index) => <i key={index} style={{ height: Math.max(4, value * 100 / historyMax) + '%' }} />)}</div>
      <small>{history.length}日分 · {quantity(history[0])} → {quantity(history.at(-1)!)}</small>
    </section>}
    <section className="production-chain" aria-label="生産チェーン">
      <h3>{RESOURCES[activeResource].label}の生産チェーン</h3>
      {chain.map(id => {
        const recipe = PRODUCTION_RECIPES[id] as ProductionRecipe
        const sites = facilities.filter(site => productionRecipe(site) === id)
        const warning = sites.some(site => reports[site.id]?.constraints.some(c => c.kind === 'input' || c.kind === 'storage'))
        const sum = (key: 'input' | 'output') => {
          const totals: Quantities = {}
          for (const site of sites) for (const res of resourceIds) totals[res] = (totals[res] ?? 0) + resourceAmount(reports[site.id]?.[key] ?? {}, res)
          return amountsText(totals)
        }
        return <details key={id} className={warning ? 'industry-chain-warning' : ''}>
          <summary>{recipe.label} · {sites.length}施設{warning && ' · 在庫に制限'}</summary>
          <p className="industry-note">{recipe.source ? RESOURCES[recipe.source].natural.terrain : amountsText(recipe.input)} → {amountsText(recipe.output)}</p>
          <p className="industry-note">消費 {sum('input')}／日　生産 {sum('output')}／日</p>
          <p className="industry-note">出力在庫 {amountsText(Object.fromEntries(resourceIds.filter(kind => recipe.output[kind]).map(kind => [kind, resourceAmount(amount, kind)])))}</p>
          <div className="industry-links">
            {sites.slice(0, 8).map(site => <button key={site.id} onClick={() => selectSite(site)}>{site.name ?? buildingLabel(site)} · {site.x}, {site.y}</button>)}
            {onBook && <button onClick={() => onBook(recipe.facility)}>施設の項目</button>}
            {resourceIds.filter(kind => recipe.input[kind] || recipe.output[kind]).map(kind =>
              <button key={kind} onClick={() => { setGroup('all'); city.openResource(kind) }}>{RESOURCES[kind].label}</button>)}
          </div>
        </details>
      })}
      {onBook && <button className="side-footer wide" onClick={() => onBook('resource-' + activeResource)}><BookOpen size={15} />資源の項目を百科事典で開く</button>}
    </section>
  </section>
}

export function ProductionInspection({ city, building, onBook }: { city: CityController; building: Building; onBook?: OpenBook }) {
  const { state } = city
  const id = productionRecipe(building)
  if (!id && building.kind !== 'warehouse') return null
  const district = roadDistrict(state, building.entrance)
  const localStock = district === undefined ? {} : inventorySnapshot(state).poolAt(district)?.amount ?? {}
  if (!id) return <section className="production-inspect"><h3>資源倉庫</h3>
    <p>完成すると、接続した地区の保管上限を資源ごとに {WAREHOUSE_CAPACITY} 増やします。</p>
    <p>倉庫内の在庫 {amountsText(state.industry?.stores['b' + building.id]?.stock ?? {})}</p>
    <button className="side-footer wide" onClick={() => city.setSide('resources')}>資源管理を開く</button>
  </section>
  const recipe: ProductionRecipe = PRODUCTION_RECIPES[id]
  const report = state.industry?.reports[building.id]
  const spec = FACILITIES[recipe.facility]
  const mode = building.productionMode ?? 'normal'
  const maxBatch = (items: Quantities) => Object.fromEntries(Object.entries(items)
    .map(([kind, amount]) => [kind, amount * (report?.potential ?? PRODUCTION_MODES[mode].rate / recipe.days)]))
  const status = mode === 'stopped' ? '停止' : !building.entrance ? '道路未接続' : building.readyAt > state.day ? '建設中'
    : !report || report.mode !== mode || report.recipe !== id ? '次の日に集計' : report.rate > 0 ? '稼働中' : '生産停止'
  return <section className="production-inspect" aria-label="施設の生産状況">
    <h3>生産状況</h3>
    <dl className="facts">
      <div><dt>施設レベル・稼働</dt><dd>{building.level} · {status}</dd></div>
      <div><dt>建設費・月間維持費</dt><dd>{spec.cost.toLocaleString('ja-JP')} G／{spec.upkeep} G</dd></div>
      <div><dt>労働者</dt><dd>{quantity(mode === 'stopped' ? 0 : report?.workers ?? 0)} / {recipe.workers} 人</dd></div>
      <div><dt>生産モード</dt><dd>{PRODUCTION_MODES[mode].label}</dd></div>
      <div><dt>レシピ</dt><dd>{recipe.label}</dd></div>
      <div><dt>生産可能量／日</dt><dd>{amountsText(maxBatch(recipe.output))}</dd></div>
      <div><dt>原材料必要量／日</dt><dd>{amountsText(maxBatch(recipe.input))}</dd></div>
      <div><dt>原材料在庫（地区）</dt><dd>{amountsText(Object.fromEntries(resourceIds.filter(kind => recipe.input[kind]).map(kind => [kind, resourceAmount(localStock, kind)])))}</dd></div>
      {report && Object.keys(recipe.input).length > 0 && <div><dt>直近の利用可能な原材料</dt><dd>{amountsText(report.available)}</dd></div>}
      <div><dt>直近の実消費／日</dt><dd>{amountsText(report?.input ?? {})}</dd></div>
      <div><dt>直近の生産／日</dt><dd>{amountsText(report?.output ?? {})}</dd></div>
      <div><dt>生産物在庫（地区）</dt><dd>{amountsText(Object.fromEntries(resourceIds.filter(kind => recipe.output[kind]).map(kind => [kind, resourceAmount(localStock, kind)])))}</dd></div>
      {building.reservedMaterials && <div><dt>工事の予約資材</dt><dd>{amountsText(building.reservedMaterials)}</dd></div>}
      {report?.source && <>
        <div><dt>周辺の資源残量</dt><dd>{quantity(report.source.remaining)} / {quantity(report.source.initial)}</dd></div>
        <div><dt>採取・自然回復（単位／日）</dt><dd>{quantity(resourceAmount(report.output, recipe.source!))}／{quantity(report.source.recovery)}</dd></div>
        {recipe.source && (() => {
          const depletion = resourceAmount(report.output, recipe.source) - report.source.recovery
          return <div><dt>枯渇の目安</dt><dd>{report.source.remaining <= .01 ? '枯渇'
            : depletion > .01 ? '約 ' + quantity(report.source.remaining / depletion) + ' 日' : '現在の速度では枯渇しない'}</dd></div>
        })()}
      </>}
      <div><dt>直近の汚染負荷／日</dt><dd>{report ? (report.pollution * 100).toFixed(2) + '%pt' : '—'}</dd></div>
    </dl>
    {recipe.magic && <details className="industry-detail">
      <summary>属性魔力と生産補正</summary>
      <dl className="facts">
        {Object.entries(recipe.magic.demand).map(([key, base]) => {
          const kind = key as keyof typeof MAGIC_ATTRIBUTES
          const demand = report?.demand[kind] ?? base * PRODUCTION_MODES[mode].mana
          const received = report?.received[kind] ?? 0
          return <div key={key}><dt>{MAGIC_ATTRIBUTES[kind].label}{recipe.magic?.required?.includes(kind) && '（必須）'}</dt>
            <dd>{quantity(received)} / {quantity(demand)} · {demand ? percent(received / demand) : '—'}</dd></div>
        })}
        <div><dt>生産ボーナス</dt><dd>+{percent(report?.bonus ?? 0)}</dd></div>
        {industryFusions(recipe.magic).map(effect => <div key={effect.kind}>
          <dt>{MAGIC_FUSIONS[effect.kind].label}の充足率</dt>
          <dd>{percent(report?.fusionRates?.[effect.kind] ?? (recipe.magic?.fusion?.kind === effect.kind ? report?.fusion ?? 0 : 0))}</dd>
        </div>)}
      </dl>
    </details>}
    {report?.constraints.length ? <ul className="industry-causes" aria-label="生産を制限している要因">
      {report.constraints.map((item, i) => <li key={i} className={i === 0 ? 'main-cause' : undefined}><CircleAlert size={13} />{describe(item)}</li>)}
    </ul> : null}
    <ProductionSettings key={[building.id, mode, id].join(':')} city={city} building={building} id={id} />
    <div className="industry-links">
      {resourceIds.filter(kind => recipe.input[kind] || recipe.output[kind]).map(kind => <button key={kind} onClick={() => city.openResource(kind)}>{RESOURCES[kind].label}の在庫</button>)}
      {onBook && report?.constraints.length ? <button onClick={() => onBook('industry-limits')}>制限の理由を百科事典で調べる</button> : null}
    </div>
  </section>
}

function ProductionSettings({ city, building, id }: { city: CityController; building: Building; id: RecipeId }) {
  const [mode, setMode] = useState<ProductionMode>(building.productionMode ?? 'normal')
  const [recipe, setRecipe] = useState(id)
  const choices = recipesFor(building.kind)
  const preview = productionModeForecast(PRODUCTION_RECIPES[recipe], mode)
  const before = productionModeForecast(PRODUCTION_RECIPES[id], building.productionMode ?? 'normal')
  const magic = (values: typeof preview.demand) => Object.entries(values).map(([attribute, units]) => MAGIC_ATTRIBUTES[attribute as keyof typeof MAGIC_ATTRIBUTES].label + ' ' + quantity(units)).join('・') || '—'
  return <details className="industry-detail" open>
    <summary>生産設定</summary>
    <div className="form-row">
      <label>生産モード<select aria-label="生産モード" value={mode} onChange={event => setMode(event.target.value as ProductionMode)}>
        {productionModes.map(mode => <option key={mode} value={mode}>{PRODUCTION_MODES[mode].label}</option>)}
      </select></label>
      {choices.length > 1 && <label>生産レシピ<select aria-label="生産レシピ" value={recipe} onChange={event => setRecipe(event.target.value as RecipeId)}>
        {choices.map(id => <option key={id} value={id}>{PRODUCTION_RECIPES[id].label}</option>)}
      </select></label>}
    </div>
    <small className="industry-note">基準値の比較（現在 → 変更後）</small>
    <dl className="facts">
      <div><dt>生産／日</dt><dd>{amountsText(before.output)} → {amountsText(preview.output)}</dd></div>
      <div><dt>原材料／日</dt><dd>{amountsText(before.input)} → {amountsText(preview.input)}</dd></div>
      <div><dt>魔力／日</dt><dd>{magic(before.demand)} → {magic(preview.demand)}</dd></div>
      <div><dt>汚染／日</dt><dd>{quantity(before.pollution * 100)} → {quantity(preview.pollution * 100)} %pt</dd></div>
    </dl>
    <div className="industry-links">
      <button className="solid" onClick={() => city.toast(city.current.configureProduction(building.id, mode, recipe))}>変更を適用</button>
      <button onClick={() => city.toast(city.current.configureProduction(building.id, mode, undefined, true))}>同種施設のモードを変更</button>
    </div>
  </details>
}

export function ResourceGround({ state, point, overlay, onBook }: { state: GameState; point: Point; overlay: string; onBook?: OpenBook }) {
  const index = point.y * state.map.width + point.x
  const deposits = naturalResources.map(kind => readResource(state, kind, index)).filter(site => site.initial > 0)
  if (!deposits.length) return null
  return <details className="industry-detail" open={isIndustryOverlay(overlay)}>
    <summary>土地の資源と残量</summary>
    <dl className="facts">
      {deposits.map(site => <div key={site.kind}>
        <dt>{onBook ? <button onClick={() => onBook('resource-' + site.kind)}><ResourceName kind={site.kind} /></button> : <ResourceName kind={site.kind} />}</dt>
        <dd>{quantity(site.remaining)} / {quantity(site.initial)} · 濃度 {site.quality}%{site.exhausted && ' · 枯渇'}</dd>
      </div>)}
    </dl>
  </details>
}
