import { useEffect, useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown, ChevronUp, CircleHelp, Clock3, MapPin, Pause, Play, RotateCcw } from 'lucide-react'
import { Pixels } from '../render/PixelArt'
import { academyDistricts } from '../learning/AcademyCity'
import { academyLessons, lessonById, type LessonGuide } from '../learning/AcademyLessons'
import { lessonStatus } from '../learning/AcademyProgress'
import type { Bounds } from '../sim/types'
import type { CityController } from './useCity'
import type { AcademyController } from './useAcademy'

function Albrecht() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const p = new Pixels(ctx)
    p.rect(0, 0, 24, 24, '#384739')
    p.polygon([[1, 24], [4, 19], [10, 16], [17, 16], [22, 20], [24, 24]], '#746286')
    p.polygon([[10, 17], [15, 17], [16, 22], [12, 24], [8, 21]], '#a4a78d')
    p.rect(7, 10, 11, 8, '#ddae83')
    p.rect(15, 10, 3, 8, '#ae7f63')
    p.rect(8, 13, 2, 1, '#433634')
    p.rect(13, 13, 2, 1, '#433634')
    p.polygon([[7, 15], [9, 17], [12, 16], [15, 16], [16, 18], [12, 22], [9, 20]], '#d8d2b4')
    p.polygon([[2, 11], [7, 8], [10, 3], [16, 2], [14, 5], [17, 8], [22, 10], [19, 12], [6, 13]], '#544461')
    p.polygon([[7, 8], [16, 7], [18, 9], [7, 10]], '#bca06e')
    p.rect(11, 8, 2, 2, '#e7d6a4')
    p.rect(17, 21, 2, 2, '#e3be79')
  }, [])
  return <canvas ref={ref} width={24} height={24} className="albrecht" aria-hidden="true" />
}

export function guideBounds(target: NonNullable<LessonGuide['target']>): Bounds {
  if (target.kind !== 'line') return { ...target.point, width: target.width, height: target.height }
  const xs = target.points.map(point => point.x), ys = target.points.map(point => point.y)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x + 1, height: Math.max(...ys) - y + 1 }
}

function prepare(city: CityController, guide: LessonGuide) {
  if (guide.tool) city.chooseTool(guide.tool)
  if (guide.road) { city.setRoadMode('build'); city.setRoadKind(guide.road); city.setDirection('both') }
  if (guide.zone) { city.setZoneKind(guide.zone); city.setZoneMode('rectangle'); city.setDensity('low') }
  if (guide.facility) {
    if (guide.tool === 'power' && ['manaFire', 'manaWater', 'manaWood', 'manaTower', 'manaStorage', 'magicFarm', 'farm'].includes(guide.facility)) {
      city.choosePowerItem(guide.facility as Parameters<CityController['choosePowerItem']>[0])
    } else if (guide.tool === 'water' && (guide.facility === 'water' || guide.facility === 'sewage')) city.chooseWaterItem(guide.facility)
    else if (guide.tool === 'industry') city.setIndustryFacility(guide.facility)
    else city.setFacility(guide.facility)
  }
  if (guide.utility) {
    if (guide.utility === 'waterPipe') city.chooseWaterItem(guide.utility)
    else city.choosePowerItem(guide.utility)
    city.setRemoveLine(Boolean(guide.remove))
  }
  if (guide.overlay) city.setOverlay(guide.overlay)
  if (guide.side) city.setSide(guide.side)
  if (guide.resource) city.openResource(guide.resource)
}

export function AcademyPanel({ city, course, exit, openBook }: { city: CityController; course: AcademyController; exit: () => void; openBook: (id?: string) => void }) {
  const [collapsed, setCollapsed] = useState(false)
  const [confirm, setConfirm] = useState<'reset' | 'skip' | null>(null)
  const panel = useRef<HTMLElement>(null)
  const resultPanel = useRef<HTMLDivElement>(null)
  const { lesson, attempt, step, stepIndex, progress } = course
  const result = attempt?.result
  const guide = !result && step?.kind === 'action' ? step.guide : undefined
  const marker = guide?.target
  useEffect(() => {
    city.tutorialHint.current = collapsed ? undefined : marker
    return () => { city.tutorialHint.current = undefined }
  }, [city.tutorialHint, marker, collapsed, city.state])
  useEffect(() => {
    const element = panel.current
    const mapControls = element?.parentElement?.querySelector<HTMLElement>('.map-controls')
    if (!element || !mapControls) return
    const fit = () => {
      const room = mapControls.getBoundingClientRect().top - element.getBoundingClientRect().top - 8
      element.style.setProperty('--academy-panel-space', `${Math.max(165, room)}px`)
    }
    const observer = new ResizeObserver(fit)
    observer.observe(mapControls)
    window.addEventListener('resize', fit)
    fit()
    return () => { observer.disconnect(); window.removeEventListener('resize', fit) }
  }, [])
  useEffect(() => {
    if (result && !collapsed) resultPanel.current?.scrollIntoView({ block: 'nearest' })
  }, [result, collapsed, city.side])

  if (!lesson || !attempt) return null
  const hints = step?.kind === 'action' ? step.hints.slice(0, attempt.hint) : []
  const cleared = attempt.status === 'completed'
  const resultTitle = cleared ? '課題クリア' : 'ステップ達成'
  const total = academyLessons.filter(item => lessonById(item.id)).length
  const completed = academyLessons.filter(item => progress.completed[item.id]).length
  const next = academyLessons.find(item => item.chapter > lesson.chapter && lessonById(item.id))
  const jump = () => {
    if (guide) prepare(city, guide)
    if (marker) city.renderer.current?.focusGuide(guideBounds(marker), panel.current?.getBoundingClientRect().bottom ?? 0)
    else if (!guide?.side && !guide?.overlay) city.cameraCenter(lesson.station, true)
  }
  return <>
  <aside ref={panel} className={`window academy-panel${collapsed ? ' collapsed' : ''}`} aria-label="学園の課題">
    <header>
      <Albrecht /><div><strong>魔導士アルベル</strong><span>第{String(lesson.chapter).padStart(2, '0')}章 · {lesson.title}</span></div>
      {collapsed && result && <strong className="academy-collapsed-result">{resultTitle}</strong>}
      <button aria-label={collapsed ? '課題の説明を開く' : '課題の説明をたたむ'} onClick={() => setCollapsed(!collapsed)}>
        {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
      </button>
    </header>
    {!collapsed && <>
      <div className="academy-travel">
        <select aria-label="学園の章と課題" value={lesson.id} onChange={event => { setConfirm(null); course.start(event.target.value) }}>
          {academyLessons.map(item => <option key={item.id} value={item.id} disabled={!lessonById(item.id)}>{String(item.chapter).padStart(2, '0')} {item.title} · {lessonStatus(item, progress)}</option>)}
        </select>
        <select aria-label="学園の地区へ移動" value="" onChange={event => {
          const district = academyDistricts[Number(event.target.value)]
          if (district) city.cameraCenter(district.center, true)
        }}>
          <option value="" disabled>地区へ移動</option>
          {academyDistricts.map(({ label }, index) => <option key={label} value={index}>{label}</option>)}
        </select>
      </div>
      <div className="academy-meter"><progress aria-label="この課題の進行" max={lesson.steps.length} value={attempt.step} /><span>{attempt.step} / {lesson.steps.length}</span></div>
      <p className="academy-completed">修了 {completed} / {total} 課題</p>
      {step ? <section className="academy-brief" key={`${lesson.id}:${stepIndex}`}>
        <h2>{step.title}</h2><p>{step.text}</p>
        {step.kind === 'reading' ? <button className="solid wide" onClick={course.acknowledge}>説明を確認した</button> : <>
          <div className={result ? 'academy-result' : undefined} ref={resultPanel} role="status">
            {result && <strong>{resultTitle}</strong>}
            <ul className="academy-checks" aria-label={result ? '達成した条件' : '達成条件'}>{step.checks.map(({ label }, i) => {
              const done = Boolean(result) || course.answers[i]
              return <li key={label} className={done ? 'done' : ''}>
                {done ? <Check size={14} aria-label="達成" /> : <span className="check-box" aria-label="未達成" />}{result?.[i] ?? label}
              </li>
            })}</ul>
          </div>
          {result ? <button className="solid wide" onClick={() => {
            if (cleared && next) course.start(next.id)
            else course.acknowledge()
            if (panel.current) panel.current.scrollTop = 0
          }}>{cleared ? next ? '次の課題へ' : '結果を確認した' : '次のステップへ'}</button> : <>
            {hints.map(hint => <p className="academy-hint" key={hint}>{hint}</p>)}
            <div className="academy-actions">
              {guide && <button className="solid" onClick={jump}><MapPin size={14} />{marker ? '目印へ移動' : '操作を開く'}</button>}
              {step.advanceDays && <button onClick={() => city.advanceAcademy(step.advanceDays!)}><Clock3 size={14} />{step.advanceDays}日進める</button>}
              {attempt.hint < step.hints.length && <button onClick={course.reveal}><CircleHelp size={14} />ヒント</button>}
            </div>
          </>}
        </>}
      </section> : <section className="academy-brief" aria-live="polite">
        <h2>{attempt.status === 'completed' ? '課題を修了しました' : '課題をスキップしました'}</h2>
        {next && <button className="solid wide" onClick={() => course.start(next.id)}>次の課題へ</button>}
      </section>}
      {confirm && !cleared && <div className="academy-confirm" role="alert">
        <p>{confirm === 'reset' ? '現在の実習を開始時点に戻します。' : 'この課題をスキップとして記録します。'}</p>
        <div className="academy-actions"><button onClick={() => setConfirm(null)}>キャンセル</button><button className="solid" onClick={() => {
          if (confirm === 'reset') course.reset()
          else course.skip()
          setConfirm(null)
        }}>{confirm === 'reset' ? '開始時点に戻す' : 'スキップする'}</button></div>
      </div>}
      <footer className="academy-actions">
        <button onClick={() => city.setSpeed(city.speed ? 0 : 1)}>{city.speed ? <Pause size={14} /> : <Play size={14} />}{city.speed ? '実習を一時停止' : '時間を再開'}</button>
        <button onClick={() => attempt.status === 'active' ? setConfirm('reset') : course.reset()}><RotateCcw size={14} />{attempt.status === 'active' ? '課題リセット' : '再挑戦'}</button>
        {attempt.status === 'active' && <button onClick={() => setConfirm('skip')}>課題スキップ</button>}
        <button onClick={() => openBook(lesson.book)}><BookOpen size={14} />百科事典</button>
        <button onClick={exit}>学園を終了</button>
      </footer>
    </>}
  </aside>
  {result && city.side && <button className="window academy-result-shortcut" onClick={() => { city.setSide(null); setCollapsed(false) }}><Check size={15} />達成した内容を見る</button>}
  </>
}
