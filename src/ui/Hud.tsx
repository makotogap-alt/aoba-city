import { useState } from 'react'
import {
  ArrowDownRight, ArrowUpRight, ChevronDown, ChevronUp, CircleHelp, Compass,
  Box, EyeOff, Feather, Gauge, Gem, Landmark, Map, Menu, Pause, Play, Plus, Minus, ScanLine, Smile, Sun, Users, Wallet, X,
} from 'lucide-react'
import { GAME_CONFIG, ZONES } from '../sim/config'
import { ZONE_PALETTE } from '../visual/CityPalette'
import { calendarDate } from '../sim/TimeSystem'
import type { Speed } from '../sim/types'
import { currency, number, overlays, signedCurrency, toolList, zoneKinds } from './catalog'
import { CivicNotices } from './CivicPanel'
import type { CityController } from './useCity'
import type { ViewMode } from '../render/CameraProjection'
import { lightModes, type LightMode } from '../render/ArcanaLight'

export function TopBar({ city }: { city: CityController }) {
  const { name, metrics, funds, day } = city.state
  const date = calendarDate(day, GAME_CONFIG.firstYear)
  const controls: { value: Speed; label: string }[] = [
    { value: 0, label: '一時停止' }, { value: 1, label: '通常速度' },
    { value: 2, label: '2倍速' }, { value: 4, label: '4倍速' },
  ]
  const positive = metrics.monthBalance >= 0
  return (
    <header className="top-hud">
      <button className="window city-brand" onClick={() => city.toggleSide('city')} aria-label="都市統計" title="都市ダッシュボード">
        <span className="brand-mark" aria-hidden="true"><Gem size={25} strokeWidth={1.55} /></span>
        <span className="brand-copy"><span className="brand-name">ARCANA CITY</span><span className="brand-caption">{name}</span></span>
        <ChevronDown size={14} className="brand-chevron" />
      </button>
      <section className="window metrics" aria-label="都市の指標">
        <button className="city-metric" onClick={() => city.toggleSide('population')}>
          <span className="metric-label"><Users size={14} /> 人口</span>
          <strong>{number(metrics.population)}<small>人</small></strong>
        </button>
        <button className="city-metric" onClick={() => city.toggleSide('finances')}>
          <span className="metric-label"><Wallet size={14} /> 保有資金</span>
          <strong>{currency(funds)}</strong>
        </button>
        <button className="city-metric" onClick={() => city.toggleSide('finances')}>
          <span className="metric-label">月次収支</span>
          <strong className={positive ? 'positive' : 'negative'}>{signedCurrency(metrics.monthBalance)}{positive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}</strong>
        </button>
        <button className="city-metric" onClick={() => city.toggleSide('population')}>
          <span className="metric-label"><Smile size={14} /> 幸福度</span>
          <strong>{number(metrics.happiness)}<small>%</small></strong>
        </button>
      </section>
      <div className="clock-group">
        <section className="window clock" aria-label="ゲーム内日時">
          <span className="calendar-year">{date.year} 年</span>
          <strong>{date.month}<small>月</small>{date.day}<small>日</small></strong>
        </section>
        <section className="window speed-control" aria-label="時間操作">
          {controls.map(({ value, label }) => (
            <button key={value} aria-pressed={city.speed === value} aria-label={label} title={label}
              className={city.speed === value ? 'active' : ''} onClick={() => city.setSpeed(value)}>
              {value === 0 ? <Pause size={15} fill="currentColor" /> : value === 1 ? <Play size={15} fill="currentColor" /> : `${value}×`}
            </button>
          ))}
        </section>
        <button className="window square-button menu-button magic-shortcut" onClick={() => city.toggleSide('magic')} title="魔導管理" aria-label="魔導管理"><Gem size={20} /></button>
        <button className="window square-button menu-button resource-shortcut" onClick={() => city.toggleSide('resources')} title="資源管理" aria-label="資源管理"><Box size={19} /></button>
        <button className="window square-button menu-button" onClick={() => city.toggleSide('settings')} title="設定・セーブ" aria-label="設定・セーブ"><Menu size={21} /></button>
      </div>
    </header>
  )
}

export function DemandCard({ city }: { city: CityController }) {
  const [collapsed, setCollapsed] = useState(false)
  return (
    <section className={`window demand ${collapsed ? 'collapsed' : ''}`} aria-label="都市の需要">
      <button className="card-heading" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}>
        <span className="heading-icon"><Gauge size={16} /></span><strong>都市の需要</strong>
        {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
      </button>
      {!collapsed && <div className="demand-body">
        {zoneKinds.map(kind => {
          const percent = Math.round(city.state.metrics.demand[kind] * 100)
          return <div key={kind} className="demand-row">
            <span>{ZONES[kind].label}</span>
            <span className="demand-track" role="meter" aria-label={`${ZONES[kind].label}需要`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${percent}%`, background: ZONE_PALETTE[kind].fill }} />
            </span>
            <b>{percent}<small>%</small></b>
          </div>
        })}
      </div>}
      <CivicNotices city={city} />
      {!city.isExample && !city.isAcademy && <button className="demand-example" onClick={city.openExample}><Landmark size={16} />発展した街の見本を見る</button>}
    </section>
  )
}

export function BuildToolbar({ city }: { city: CityController }) {
  return (
    <nav className="window build-toolbar" aria-label="建設ツール">
      {toolList.filter(({ id }) => id !== 'terrain' || !city.modern).map(({ id, title, icon: Icon, key }) => (
        <button key={id} data-tool={id} className={city.tool === id ? 'active' : ''} aria-pressed={city.tool === id}
          onClick={() => city.chooseTool(city.tool === id && id !== 'select' ? 'select' : id)} title={`${title}（${key}）`}>
          <span className="tool-glyph" aria-hidden="true"><Icon size={20} strokeWidth={2} /></span>
          <span>{title}</span>
        </button>
      ))}
    </nav>
  )
}

export function ViewControls({ city }: { city: CityController }) {
  const [expanded, setExpanded] = useState(false)
  const active = overlays.find(mode => mode.id === city.overlay)!
  const caption = city.modern ? active.caption
    : city.overlay === 'power' || city.overlay === 'water' ? '色が濃い場所ほど供給が充足'
    : city.overlay === 'pollution' ? '色が濃い場所ほど汚染が進行' : active.caption
  const Icon = active.icon
  return (
    <section className="view-ui" aria-label="地図表示">
      {expanded && <div className="window overlay-picker">
        <div className="overlay-title">情報表示<button className="close-small" aria-label="情報表示を閉じる" onClick={() => setExpanded(false)}><X size={16} /></button></div>
        {overlays.map(({ id, title, icon: ItemIcon }) => <button key={id} type="button"
          className={city.overlay === id ? 'selected' : ''} aria-pressed={city.overlay === id}
          onClick={() => { city.setOverlay(id); setExpanded(false) }}><ItemIcon size={15} />{title}</button>)}
      </div>}
      <div className="view-row">
        <button className={`window view-button ${city.overlay !== 'none' ? 'on' : ''}`}
          onClick={() => setExpanded(!expanded)} aria-expanded={expanded} aria-label="情報表示モード"><Icon size={15} /> {city.overlay === 'none' ? '情報表示' : active.title}<ChevronDown size={13} /></button>
        <button className="window square-button help-button" title="操作ガイド" aria-label="操作ガイド" onClick={() => city.toggleSide('help')}><CircleHelp size={18} /></button>
      </div>
      {caption && <div className={`window overlay-legend ${active.id}`}><i />{caption}</div>}
    </section>
  )
}

export function CameraView({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  return <div className="window camera-view" role="group" aria-label="視点の切り替え">
    <button aria-pressed={mode === 'city'} onClick={() => onChange('city')}><Box size={16} />立体</button>
    <button aria-pressed={mode === 'plan'} onClick={() => onChange('plan')}><Map size={16} />平面図</button>
  </div>
}

export function SceneControls({ city }: { city: CityController }) {
  return (
    <div className="window scene-controls" aria-label="景観の設定">
      <label className="light-choice">
        <Sun size={16} aria-hidden="true" />
        <select aria-label="昼夜の表示" value={city.light} onChange={event => city.setLight(event.target.value as LightMode)}>
          {lightModes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <ChevronDown size={12} aria-hidden="true" />
      </label>
      <button aria-label="建物を透過" title="建物を透過" aria-pressed={city.roofCutaway}
        onClick={() => city.setRoofCutaway(!city.roofCutaway)}><Box size={16} /></button>
      <button aria-label="景観モード" title="景観モード（H）" onClick={city.toggleScenic}><EyeOff size={16} /></button>
    </div>
  )
}

export function MapButtons({ city }: { city: CityController }) {
  return <div className="window zoom-buttons" aria-label="カメラ操作">
    <button aria-label="ズームアウト" onClick={() => city.zoomBy(1 / 1.22)}><Minus size={16} /></button>
    <output aria-label="ズーム倍率">{city.zoom}%</output>
    <button aria-label="ズームイン" onClick={() => city.zoomBy(1.22)}><Plus size={16} /></button>
    <button className="camera-reset" title="初期位置" aria-label="カメラを初期位置に戻す" onClick={city.resetCamera}><ScanLine size={16} /></button>
  </div>
}

export function MapCompass() {
  return <div className="compass-mark" aria-hidden="true"><span>N</span><Compass size={21} strokeWidth={1.5} /></div>
}

export function HintBar({ building }: { building: boolean }) {
  return <div className="interaction-hints" aria-label="地図の基本操作"><Feather size={14} /><span>{building ? 'Space＋ドラッグで移動' : 'ドラッグで移動'}</span><i /><span>スクロールで拡大・縮小</span></div>
}
