import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check, ChevronDown, ChevronUp, Clock3, Droplet, Eye, HeartPulse, House, Leaf, Route, Save, Shield, Store, Wallet, X, Zap,
} from 'lucide-react'
import { buildingLabel, FACILITIES, GAME_CONFIG, UTILITY_LINES, ZONES } from '../sim/config'
import { tileAt } from '../sim/MapSystem'
import { hasSave } from '../sim/SaveSystem'
import type { Bounds, FacilityKind, GameState, TutorialHint, ZoneKind } from '../sim/types'
import { currency } from './catalog'
import { neededConnection, tutorialNeighborhood, tutorialStage, tutorialStages, tutorialTarget } from './tutorialPlan'
import type { TutorialObservation, TutorialStage } from './tutorialPlan'
import type { CityController } from './useCity'
import './tutorial.css'

const DISMISSED_KEY = 'aoba-bay.tutorial.dismissed'
const emptyProgress = { firstStep: 0, observed: new Set<TutorialObservation>() }
const progressByCity = new WeakMap<GameState, typeof emptyProgress>()
const stageIcons = {
  road: Route, zone: House, jobs: Store, branch: Route, police: Shield, hospital: HeartPulse,
  utilitySites: Droplet, open: Clock3, utilities: Zap, services: HeartPulse,
  inspect: Eye, finance: Wallet, save: Save, done: Check,
}

type Step = { title: string; detail: string; label: string; action: () => void; disabled?: boolean }
type FastForward = { state: GameState; stage: TutorialStage; stopDay: number }

export function tutorialStartsOpen() {
  try { return localStorage.getItem(DISMISSED_KEY) !== '1' } catch { return true }
}

export function rememberTutorial(open: boolean) {
  try {
    if (open) localStorage.removeItem(DISMISSED_KEY)
    else localStorage.setItem(DISMISSED_KEY, '1')
  } catch {
    // The guide is still usable when storage is unavailable.
  }
}

function boundsOf(hint: TutorialHint): Bounds {
  if (hint.kind !== 'line') return { ...hint.point, width: hint.width, height: hint.height }
  const xs = hint.points.map(point => point.x)
  const ys = hint.points.map(point => point.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x + 1, height: Math.max(...ys) - y + 1 }
}

export function Tutorial({ city, onClose }: { city: CityController; onClose: () => void }) {
  const [collapsed, setCollapsed] = useState(false)
  const [, refresh] = useState(0)
  const panel = useRef<HTMLElement>(null)
  const fastForward = useRef<FastForward | null>(null)
  const { state, tutorialHint, speed, setSpeed, overlay, side } = city
  const { day } = state
  const progress = progressByCity.get(state) ?? emptyProgress
  const observed = new Set(progress.observed)
  const selected = city.selected && tileAt(state.map, city.selected)
  const neighborhood = useMemo(() => tutorialNeighborhood(state), [state, state.revision])
  const { home, shop, police, hospital, power, water } = neighborhood
  if (overlay === 'power' && power && power.readyAt <= day) observed.add('power')
  if (overlay === 'water' && water && water.readyAt <= day) observed.add('water')
  if (side === 'civic') observed.add('civic')
  if (overlay === 'traffic') observed.add('traffic')
  if (side === 'inspect' && (selected?.road || selected?.building !== undefined)) observed.add('inspection')
  if (side === 'finances') observed.add('finance')

  const stage = tutorialStage(state, neighborhood, observed, progress.firstStep, city.tutorialSaveCount > 0)
  const index = stage === 'done' ? tutorialStages.length : tutorialStages.indexOf(stage)
  const neededFacility: FacilityKind | undefined = stage === 'utilitySites' ? (power ? 'water' : 'power')
    : stage === 'police' || stage === 'hospital' ? stage : undefined
  const connection = useMemo(() => stage === 'utilities' ? neededConnection(state, neighborhood) : undefined,
    [stage, state, state.day, state.revision, neighborhood])
  const inspected = observed.has('inspection')
  const target = useMemo(() => {
    if (collapsed || (stage === 'inspect' && inspected)) return undefined
    return tutorialTarget(state, neighborhood, stage, neededFacility, connection)
  }, [collapsed, stage, inspected, neededFacility, connection, neighborhood, state, state.revision, state.funds])

  const roadTool = city.tool === 'road' && city.roadMode === 'build' && city.roadKind === 'street' && city.direction === 'both' && !city.moveMode
  const zoneTool = (kind: ZoneKind) => city.tool === 'zone' && city.zoneKind === kind && city.zoneMode === 'rectangle' && city.density === 'low' && !city.moveMode
  const facilityTool = Boolean(neededFacility && city.canBuild && city.selectedFacility === neededFacility && !city.moveMode && !city.utility &&
    (city.tool === 'power' || city.tool === 'water' || city.tool === 'facility'))
  const utilityTool = Boolean(connection && city.utility === connection.kind && !city.removeLine && !city.moveMode)
  const marker = city.tool === 'select' || (target?.kind === 'line' && (target.tool === 'road' ? roadTool : utilityTool)) ||
    (target?.kind === 'zone' && zoneTool(target.zone)) || facilityTool ? target : undefined

  useEffect(() => {
    const saved = progressByCity.get(state) ?? emptyProgress
    if (index > saved.firstStep || observed.size > saved.observed.size) {
      progressByCity.set(state, { firstStep: index, observed })
    }
  }, [state, index, observed.size])

  useEffect(() => {
    tutorialHint.current = marker
    return () => { tutorialHint.current = undefined }
  }, [marker, tutorialHint])

  const stopAcceleration = () => {
    if (fastForward.current?.state === state && speed === 4) setSpeed(1)
    fastForward.current = null
  }

  useEffect(() => {
    const task = fastForward.current
    if (!task) return
    if (task.state !== state || speed !== 4) fastForward.current = null
    else if (day >= task.stopDay || stage !== task.stage) stopAcceleration()
  }, [state, day, stage, speed, setSpeed])

  const close = () => {
    stopAcceleration()
    onClose()
  }
  const skip = () => {
    stopAcceleration()
    progressByCity.set(state, { firstStep: index + 1, observed })
    refresh(value => value + 1)
  }
  const showTarget = () => {
    if (!target) return
    const panelBottom = (panel.current?.getBoundingClientRect().bottom ?? 0) - (city.canvas.current?.getBoundingClientRect().top ?? 0)
    city.renderer.current?.focusGuide(boundsOf(target), panelBottom)
  }
  const waitStep = (title: string, detail: string, daysLeft: number): Step => ({
    title, detail, label: speed === 4 ? '4倍速で進行中' : '4倍速で時間を進める', disabled: speed === 4,
    action: () => {
      fastForward.current = { state, stage, stopDay: day + daysLeft }
      city.chooseTool('select')
      setSpeed(4)
    },
  })
  const zoneStep = (kind: ZoneKind, title: string, why: string): Step => {
    const lot = target?.kind === 'zone' ? target : undefined
    const color = kind === 'residential' ? '緑' : '青'
    const instruction = lot ? lot.width > 1 ? `${color}の枠の端から端までドラッグします。` : `${color}の枠をクリックします。`
      : `道路沿いの空き地を${ZONES[kind].label}区域にします。`
    return {
      title, detail: `${why}${instruction}`,
      label: zoneTool(kind) && target ? `${ZONES[kind].label}の目印へ移動` : `${ZONES[kind].label}ツールを開く`,
      action: () => {
        city.chooseTool('zone')
        city.setZoneKind(kind)
        city.setZoneMode('rectangle')
        city.setDensity('low')
        city.setOverlay('none')
        showTarget()
      },
    }
  }
  const facilityStep = (kind: FacilityKind, title: string, effect: string): Step => {
    const spec = FACILITIES[kind]
    const shore = kind === 'water' && city.modern
    const instructions = target ? '枠の中の丸印をクリックして着工します。'
      : state.funds < spec.cost ? `建設には${currency(spec.cost)}が必要です。`
        : shore ? '水辺まで道路を延ばし、岸に接する陸地に建てます。'
          : `道路沿いに${spec.width} × ${spec.height}マスの空き地を選びます。`
    return {
      title, detail: effect + instructions,
      label: facilityTool && target ? `${spec.label}の目印へ移動` : `${spec.label}ツールを開く`,
      action: () => {
        city.chooseTool(kind === 'power' ? 'power' : kind === 'water' ? 'water' : 'facility')
        if (kind === 'power') city.choosePowerItem('power')
        else if (kind === 'water') city.chooseWaterItem('water')
        else city.setFacility(kind)
        city.setOverlay('none')
        showTarget()
      },
    }
  }

  let step: Step
  switch (stage) {
    case 'road':
    case 'branch': {
      const branch = stage === 'branch'
      const why = branch ? 'ここから衛兵詰所と診療所へ通じる道をつくります。' : '領主さま、住宅と商店が並ぶ最初の通りをつくりましょう。'
      const how = target ? '色付きの丸から白い丸までドラッグします。'
        : branch ? '街の通りの途中から土の道を延ばし、交差点をつくります。'
          : '既存の道から土の道を延ばします。'
      step = {
        title: branch ? '交差点から生活道路を延ばそう' : '最初の通りを開通させよう',
        detail: why + how, label: roadTool && target ? '道路の目印へ移動' : '道路ツールを開く',
        action: () => {
          city.chooseTool('road')
          city.setRoadMode('build')
          city.setRoadKind('street')
          city.setDirection('both')
          city.setSignal('auto')
          city.setOverlay('none')
          showTarget()
        },
      }
      break
    }
    case 'zone':
      step = zoneStep('residential', '通りに最初の家を並べよう', '通りが開通しました。道沿いに住宅地をつくりましょう。')
      break
    case 'jobs':
      step = zoneStep('commercial', '商店に開店準備を頼もう', '家の近くに商店を呼び込み、住民の働き口をつくります。')
      break
    case 'police':
      step = facilityStep('police', '通りを見守る衛兵詰所を建てよう', '衛兵はこの道路を通って住宅や商店へ向かいます。')
      break
    case 'hospital':
      step = facilityStep('hospital', '救護の馬車が走れる街にしよう', '救護の馬車が住宅との間を行き来できるよう、生活道路沿いに診療所を建てます。')
      break
    case 'utilitySites':
      step = power
        ? facilityStep('water', '街で使う水をくみ上げよう', city.modern ? '取水の塔は海・川・湖のそばに建てます。' : '取水の塔から周辺の街に水を送ります。')
        : facilityStep('power', '基礎魔力炉を建てて暮らしを支えよう', '住宅や診療所で使う基礎魔力をつくります。')
      break
    case 'open': {
      const days = Math.max(0, ...[home, shop, police, hospital, power, water].map(building => (building?.readyAt ?? day) - day))
      step = waitStep('最初の街区の完成を見届けよう', days > 0
        ? `工事が進んでいます。すべての完成まであと ${days} 日です。`
        : '時間を進めると、区域に建物が建ち、住民が引っ越してきます。', days + (home && shop ? 2 : GAME_CONFIG.constructionDays + 3))
      break
    }
    case 'utilities': {
      const days = Math.max(0, (power?.readyAt ?? day) - day, (water?.readyAt ?? day) - day)
      if (days > 0) {
        step = waitStep('魔力と水を通す準備をしよう', `設備の完成まであと ${days} 日です。`, days)
      } else if (connection) {
        const { kind, from, to } = connection
        const wire = kind === 'powerLine'
        const name = UTILITY_LINES[kind].label
        const destination = to.kind === 'residential' ? '住宅街' : to.kind === 'commercial' ? '商店街' : buildingLabel(to.kind)
        step = {
          title: `${destination}に${wire ? '魔力' : '水'}を届けよう`,
          detail: `${buildingLabel(from.kind)}から${destination}へ${name}をつなぎます。${target
            ? '色付きの丸から白い丸までドラッグします。' : '既存の設備をたどって、途中で切れないように延ばします。'}`,
          label: utilityTool && target ? `${name}の目印へ移動` : `${name}ツールを開く`,
          action: () => {
            city.chooseTool(wire ? 'power' : 'water')
            if (wire) city.choosePowerItem('powerLine')
            else city.chooseWaterItem('waterPipe')
            city.setOverlay(wire ? 'power' : 'water')
            if (target) showTarget()
            else city.cameraCenter({ x: from.x + from.width / 2, y: from.y + from.height / 2 })
          },
        }
      } else {
        const view = observed.has('power') ? 'water' : 'power'
        const viewName = view === 'power' ? '魔力' : '水道'
        step = {
          title: '街まで供給が届いたか見てみよう', detail: `情報表示の「${viewName}」で、建物への供給を確認します。`,
          label: `${viewName}の供給範囲を見る`, action: () => city.setOverlay(view),
        }
      }
      break
    }
    case 'services':
      step = {
        title: '市内の医療と治安を見てみよう', detail: '診療や事件の対応状況と、診療所・衛兵詰所にどれだけ空きがあるかが分かります。',
        label: '医療と治安を開く', action: () => { city.chooseTool('select'); city.setSide('civic'); city.setOverlay('health') },
      }
      break
    case 'inspect':
      step = inspected
        ? { title: '道路を走る車を見てみよう', detail: '「交通量」を重ねると、車が集中する通りが分かります。', label: '交通量を表示する', action: () => city.setOverlay('traffic') }
        : { title: '地図から建物の様子を見よう', detail: target
          ? '枠の付いた場所を選び、住民の数や建物の状態を確かめます。'
          : '選択ツールで建物や道路をクリックして、地点の詳細を開きます。', label: '選択ツールを開く', action: () => {
          city.chooseTool('select')
          city.setSide(null)
          city.setOverlay('none')
          showTarget()
        } }
      break
    case 'finance':
      step = { title: '街の予算を見てみよう', detail: '商店や住宅からの税収と、道路や公共施設の維持費を見比べます。', label: '財政を開く', action: () => city.setSide('finances') }
      break
    case 'save':
      step = hasSave()
        ? { title: `${state.name}の今日を保存しよう`, detail: '「設定・セーブ」で保存済みの街を更新できます。別のファイルに残すには「書き出す」を使います。', label: '保存メニューを開く', action: () => city.setSide('settings') }
        : { title: `${state.name}の今日を保存しよう`, detail: '街を保存しておくと、「設定・セーブ」のロードから続きが遊べます。', label: '街をセーブする', action: city.save }
      break
    case 'done':
      step = {
        title: '次はどんな街区をつくりますか？', detail: '最初に引いた通りの先が、次の地区への入口です。需要や交通量を見ながら、好きな方向に延ばしてみましょう。',
        label: '街づくりを続ける', action: close,
      }
      break
  }

  const StageIcon = stageIcons[stage]
  return (
    <section ref={panel} className="window tutorial" aria-label="はじめての街づくり">
      <header className="tutorial-header">
        <span className="heading-icon"><Leaf size={16} /></span>
        <h2>はじめての街づくり</h2>
        <button className="close-small" aria-label={collapsed ? 'チュートリアルを展開' : 'チュートリアルを折りたたむ'}
          aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
        <button className="close-small" aria-label="チュートリアルを閉じる" onClick={close}><X size={16} /></button>
      </header>
      {!collapsed && <>
        <div className="tutorial-progress">
          <progress aria-label="完了したステップ" value={index} max={tutorialStages.length} />
          <span>{Math.min(index + 1, tutorialStages.length)} / {tutorialStages.length}</span>
        </div>
        <div className="tutorial-step" key={stage}>
          <h3 aria-live="polite"><StageIcon size={19} aria-hidden="true" />{step.title}</h3>
          <p>{step.detail}</p>
          <button className="solid wide" disabled={step.disabled} onClick={step.action}>{step.label}</button>
        </div>
        {stage !== 'done' && <button className="tutorial-skip" aria-label="このステップをスキップ" onClick={skip}>スキップ</button>}
      </>}
    </section>
  )
}
