import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronUp, Leaf, X } from 'lucide-react'
import { FACILITIES, GAME_CONFIG, ZONES } from '../sim/config'
import { tileAt } from '../sim/MapSystem'
import { hasSave } from '../sim/SaveSystem'
import { utilityNetwork } from '../sim/UtilitySystem'
import type { Building, FacilityKind, GameState, TutorialHint, ZoneKind } from '../sim/types'
import { currency } from './catalog'
import { firstBuilding, firstService, hasDevelopableZone, tutorialStage, tutorialStages, tutorialTarget } from './tutorialPlan'
import type { TutorialObservation } from './tutorialPlan'
import type { CityController } from './useCity'
import './tutorial.css'

const DISMISSED_KEY = 'aoba-bay.tutorial.dismissed'
const emptyProgress = { firstStep: 0, observed: new Set<TutorialObservation>() }
const progressByCity = new WeakMap<GameState, typeof emptyProgress>()

type Step = { title: string; detail: string; label: string; action: () => void; disabled?: boolean }
type FastForward = { state: GameState; stopDay: number; untilResidents: boolean }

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

function remainingDays(building: Building | undefined, day: number) {
  return building ? Math.max(0, building.readyAt - day) : undefined
}

function centerOf(target: TutorialHint) {
  if (target.kind === 'road') {
    const [first] = target.points
    const last = target.points[target.points.length - 1]
    return { x: (first.x + last.x + 1) / 2, y: (first.y + last.y + 1) / 2 }
  }
  const width = target.kind === 'plot' ? target.width : 1
  const height = target.kind === 'plot' ? target.height : 1
  return { x: target.point.x + width / 2, y: target.point.y + height / 2 }
}

export function Tutorial({ city, onClose }: { city: CityController; onClose: () => void }) {
  const [collapsed, setCollapsed] = useState(false)
  const [, refresh] = useState(0)
  const fastForward = useRef<FastForward | null>(null)
  const { state, tutorialHint, speed, setSpeed, overlay, side } = city
  const { day } = state
  const progress = progressByCity.get(state) ?? emptyProgress
  const observed = new Set(progress.observed)
  const selected = city.selected && tileAt(state.map, city.selected)
  const residence = firstBuilding(state, 'residential')
  const commercial = firstBuilding(state, 'commercial')
  const power = firstBuilding(state, 'power')
  const water = firstBuilding(state, 'water')
  const service = firstService(state)
  if (overlay === 'power' && remainingDays(power, day) === 0) observed.add('power')
  if (overlay === 'water' && remainingDays(water, day) === 0) observed.add('water')
  if (overlay === 'services' && remainingDays(service, day) === 0) observed.add('services')
  if (overlay === 'traffic') observed.add('traffic')
  if (side === 'inspect' && (selected?.road || selected?.building !== undefined)) observed.add('inspection')
  if (side === 'finances') observed.add('finance')

  const stage = tutorialStage(state, observed, progress.firstStep, city.tutorialSaveCount > 0)
  const index = stage === 'done' ? tutorialStages.length : tutorialStages.indexOf(stage)
  const neededFacility: FacilityKind | undefined = stage === 'utilities' ? (!power ? 'power' : !water ? 'water' : undefined)
    : stage === 'services' && !service ? 'park' : undefined
  const waitingForCommercial = stage === 'jobs' && (Boolean(commercial) || hasDevelopableZone(state, 'commercial'))
  const inspected = observed.has('inspection')
  const target = useMemo(() => {
    if (collapsed || waitingForCommercial || (stage === 'inspect' && inspected)) return undefined
    return tutorialTarget(state, stage, neededFacility)
  }, [collapsed, waitingForCommercial, stage, inspected, neededFacility, state, state.revision, state.funds])
  const roadTool = city.tool === 'road' && city.roadMode === 'build' && city.roadKind === 'street'
  const zoneTool = (kind: ZoneKind) => city.tool === 'zone' && city.zoneKind === kind && city.zoneMode !== 'building' &&
    (city.density === 'auto' || city.density === 'low')
  const facilityTool = neededFacility === 'power' ? city.tool === 'power' && (!city.modern || city.powerItem === 'power')
    : neededFacility === 'water' ? city.tool === 'water' && city.waterItem === 'water'
    : neededFacility === 'park' && city.tool === 'facility' && city.facility === 'park'
  const marker = city.tool === 'select' || (stage === 'road' && roadTool) ||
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
    else if (day >= task.stopDay || (task.untilResidents && state.metrics.population > 0)) stopAcceleration()
  }, [state, day, speed, state.metrics.population, setSpeed])

  const close = () => {
    stopAcceleration()
    onClose()
  }
  const skip = () => {
    stopAcceleration()
    progressByCity.set(state, { firstStep: index + 1, observed })
    refresh(value => value + 1)
  }
  const showTarget = () => { if (target) city.cameraCenter(centerOf(target)) }
  const accelerate = (days?: number, untilResidents = false) => {
    fastForward.current = { state, stopDay: day + (days ?? GAME_CONFIG.constructionDays + 25), untilResidents }
    city.chooseTool('select')
    setSpeed(4)
  }
  const waitStep = (title: string, detail: string, daysLeft?: number, residents = false): Step => ({
    title, detail, label: speed === 4 ? '4倍速で進行中' : '4倍速で時間を進める',
    disabled: speed === 4, action: () => accelerate(daysLeft, residents),
  })
  const zoneStep = (kind: ZoneKind, title: string, detail: string): Step => ({
    title, detail, label: zoneTool(kind) && target ? `${ZONES[kind].label}の目印へ移動` : `${ZONES[kind].label}ツールを開く`,
    action: () => {
      if (!zoneTool(kind)) {
        city.chooseTool('zone')
        city.setZoneKind(kind)
        city.setZoneMode('rectangle')
        city.setDensity('low')
      }
      showTarget()
    },
  })
  const facilityStep = (kind: FacilityKind, title: string, effect: string): Step => {
    const spec = FACILITIES[kind]
    const instructions = target
      ? `枠の中の丸印をクリックして${spec.label}を配置します。${effect}`
      : state.funds < spec.cost
        ? `${spec.label}の建設には${currency(spec.cost)}が必要です。資金を確保してから進めるか、このステップをスキップできます。`
        : `道路に接する${spec.width} × ${spec.height}マスの空き地に${spec.label}を配置します。${effect}`
    return {
      title, detail: instructions, label: facilityTool && target ? `${spec.label}の目印へ移動` : `${spec.label}ツールを開く`,
      action: () => {
        city.chooseTool(kind === 'power' ? 'power' : kind === 'water' ? 'water' : 'facility')
        if (kind === 'power') city.choosePowerItem('power')
        if (kind === 'water') city.chooseWaterItem('water')
        if (kind === 'park') city.setFacility('park')
        city.setOverlay('none')
        showTarget()
      },
    }
  }

  let step: Step
  switch (stage) {
    case 'road': {
      const first = target?.kind === 'road' ? target.points[0] : undefined
      step = {
        title: '最初の道路を敷く',
        detail: first ? '地図上の黄色い丸印から、点線の先までドラッグします。'
          : '一般道路を選び、空いている陸地に道路を敷きます。既存の道があれば、そこから延ばしましょう。',
        label: roadTool && target ? '道路の目印へ移動' : '道路ツールを開く',
        action: () => {
          if (!roadTool) {
            city.chooseTool('road')
            city.setRoadMode('build')
            city.setRoadKind('street')
            city.setDirection('both')
            city.setSignal('auto')
          }
          showTarget()
        },
      }
      break
    }
    case 'zone':
      step = zoneStep('residential', '道路沿いを住宅地にする', target
        ? '区域ツールで「住宅」を選び、緑色で示した空き地をクリックします。'
        : '区域ツールで「住宅」を選び、道路に接する空き地を指定します。')
      break
    case 'grow': {
      const days = remainingDays(residence, day)
      step = waitStep('最初の住民を迎える', days === undefined
        ? '時間を進めると住宅の建設が始まります。完成まで通常はゲーム内で2か月です。'
        : days > 0 ? `住宅が建設中です。完成まであと ${days} 日です。`
          : '住宅が完成しました。時間を進めると住民が転入します。', days === undefined ? undefined : days + 2, true)
      break
    }
    case 'jobs': {
      const days = remainingDays(commercial, day)
      step = waitingForCommercial
        ? waitStep('商業地に仕事をつくる', days === undefined
          ? '商業区域を指定しました。時間を進めて、店舗が建ち始めるのを待ちます。'
          : `店舗が建設中です。完成まであと ${days} 日。開店すると雇用が生まれます。`, days)
        : zoneStep('commercial', '商業地に仕事をつくる', target
          ? '区域ツールで「商業」を選び、青い目印をクリックします。店舗が建つと、住民が働けるようになります。'
          : '区域ツールで「商業」を選び、道路に接する空き地を指定します。店舗が建つと雇用が生まれます。')
      break
    }
    case 'utilities': {
      const title = '電気と水道を整える'
      const days = Math.max(remainingDays(power, day) ?? 0, remainingDays(water, day) ?? 0)
      const view = observed.has('power') ? 'water' : 'power'
      const viewName = view === 'power' ? '電力' : '水道'
      const { at } = utilityNetwork(state)
      if (neededFacility) {
        step = facilityStep(neededFacility, title, neededFacility === 'power' ? '発電所の次に、水辺に取水・浄水場を置きます。'
          : city.modern ? '海・川・湖に面した陸地と道路が必要です。' : '完成すると、周辺の街に水を供給します。')
      } else if (days > 0) {
        step = waitStep(title, `発電所と取水・浄水場の完成まであと ${days} 日です。`, days)
      } else if (city.modern && power && water && (!state.metrics.power || !at(water).power)) {
        step = {
          title, detail: '「電線」を選び、発電所から住宅のそばと取水・浄水場の両方へつなぎます。',
          label: '電線を引く', action: () => {
            city.chooseTool('power')
            city.choosePowerItem('powerLine')
            city.setOverlay('power')
            city.cameraCenter({ x: power.x + power.width / 2, y: power.y + power.height / 2 })
          },
        }
      } else if (city.modern && water && !state.metrics.water) {
        step = {
          title, detail: '「水道管」を選び、取水・浄水場から住宅のそばまでつなぎます。道路の下にも敷設できます。',
          label: '水道管を敷く', action: () => {
            city.chooseTool('water')
            city.chooseWaterItem('waterPipe')
            city.setOverlay('water')
            city.cameraCenter({ x: water.x + water.width / 2, y: water.y + water.height / 2 })
          },
        }
      } else {
        step = { title, detail: `情報表示の「${viewName}」で、建物に供給が届く場所を確認します。`, label: `${viewName}の供給範囲を見る`, action: () => city.setOverlay(view) }
      }
      break
    }
    case 'services': {
      const title = '公共施設で暮らしを支える'
      const days = remainingDays(service, day) ?? 0
      step = neededFacility
        ? facilityStep(neededFacility, title, '公園は、周辺の幸福度と地価を高めます。')
        : days > 0 ? waitStep(title, `公共施設が建設中です。完成まであと ${days} 日です。`, days)
          : { title, detail: '情報表示で「公共サービス」を選び、施設の効果が届く範囲を確認します。', label: '公共サービスの範囲を見る', action: () => city.setOverlay('services') }
      break
    }
    case 'inspect':
      step = observed.has('inspection')
        ? { title: '街と交通の様子を見る', detail: '「交通量」を重ねると、車が集中する道路が分かります。', label: '交通量を表示する', action: () => city.setOverlay('traffic') }
        : { title: '街と交通の様子を見る', detail: target
          ? '選択ツールで枠の付いた場所をクリックし、建物や道路の詳細を開きます。'
          : '選択ツールで建物や道路をクリックして、地点の詳細を開きます。', label: '選択ツールを開く', action: () => { city.chooseTool('select'); showTarget() } }
      break
    case 'finance':
      step = { title: '収支と税率を確認する', detail: '「財政」で月ごとの税収と維持費を確認できます。住宅・商業・工業の税率もここで調整します。', label: '財政を開く', action: () => city.setSide('finances') }
      break
    case 'save':
      step = hasSave()
        ? { title: '街を保存する', detail: '「設定・セーブ」のセーブで保存済みの街を更新できます。別のファイルに残すには「書き出す」を使います。', label: '保存メニューを開く', action: () => city.setSide('settings') }
        : { title: '街を保存する', detail: '街を保存すると、あとで「設定・セーブ」のロードから再開できます。', label: '街をセーブする', action: city.save }
      break
    case 'done':
      step = { title: 'チュートリアル完了', detail: '需要や交通量を見ながら、次の地区に街を広げてみましょう。', label: '街づくりを続ける', action: close }
      break
  }

  return (
    <section className="window tutorial" aria-label="はじめての街づくり">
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
        <h3 aria-live="polite">{stage === 'done' && <Check size={17} />}{step.title}</h3>
        <p>{step.detail}</p>
        <button className="solid wide" disabled={step.disabled} onClick={step.action}>{step.label}</button>
        {stage !== 'done' && <button className="tutorial-skip" aria-label="このステップをスキップ" onClick={skip}>スキップ</button>}
      </>}
    </section>
  )
}
