import { useEffect, useId, useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown, ChevronUp, CircleHelp, Clock3, GraduationCap, MapPin, Pause, Play, RotateCcw, Sparkles } from 'lucide-react'
import { Pixels } from '../render/PixelArt'
import { academyDistricts } from '../learning/AcademyCity'
import { academyLessons, lessonById, type LessonGuide } from '../learning/AcademyLessons'
import { lessonStatus } from '../learning/AcademyProgress'
import { FACILITIES, ROADS, UTILITY_LINES, ZONES } from '../sim/config'
import { RESOURCES } from '../sim/IndustryConfig'
import type { Bounds } from '../sim/types'
import { overlays, toolList } from './catalog'
import type { CityController } from './useCity'
import type { AcademyController } from './useAcademy'

function Albrecht({ happy }: { happy: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const p = new Pixels(ctx)
    p.rect(0, 0, 24, 24, happy ? '#e8c576' : '#c7b5e3')
    p.rect(4, 4, 16, 16, happy ? '#f2da9d' : '#dccaf1')
    p.polygon([[1, 24], [4, 19], [10, 16], [17, 16], [22, 20], [24, 24]], '#76609d')
    p.polygon([[10, 17], [15, 17], [16, 22], [12, 24], [8, 21]], '#a4a78d')
    p.rect(7, 10, 11, 8, '#ddae83')
    p.rect(15, 10, 3, 8, '#ae7f63')
    if (happy) {
      p.line([8, 14], [9, 13], '#433634')
      p.line([9, 13], [10, 14], '#433634')
      p.line([13, 14], [14, 13], '#433634')
      p.line([14, 13], [15, 14], '#433634')
    } else {
      p.rect(8, 12, 2, 2, '#433634')
      p.rect(13, 12, 2, 2, '#433634')
    }
    p.polygon([[7, 15], [9, 17], [12, 16], [15, 16], [16, 18], [12, 22], [9, 20]], '#d8d2b4')
    p.polygon([[2, 11], [7, 8], [10, 3], [16, 2], [14, 5], [17, 8], [22, 10], [19, 12], [6, 13]], '#544461')
    p.polygon([[7, 8], [16, 7], [18, 9], [7, 10]], '#bca06e')
    p.rect(11, 8, 2, 2, '#e7d6a4')
    p.rect(17, 21, 2, 2, '#e3be79')
    p.rect(11, 17, happy ? 3 : 2, 1, '#795041')
    p.rect(21, 4, 1, 5, '#fff5d3')
    p.rect(19, 6, 5, 1, '#fff5d3')
  }, [happy])
  return <canvas ref={ref} width={24} height={24} className="albrecht" aria-hidden="true" />
}

function guideBounds(target: NonNullable<LessonGuide['target']>): Bounds {
  if (target.kind !== 'line') return { ...target.point, width: target.width, height: target.height }
  const xs = target.points.map(point => point.x), ys = target.points.map(point => point.y)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x + 1, height: Math.max(...ys) - y + 1 }
}

function guideTip(guide?: LessonGuide) {
  if (!guide) return
  if (guide.side === 'resources') {
    return guide.resource ? `上の箱のアイコンで「資源管理」を開いて、「${RESOURCES[guide.resource].label}」を選んでみよう。`
      : '上の箱のアイコンで「資源管理」を開くと、在庫や生産量が見えるよ。'
  }
  if (guide.side === 'magic') return '上の宝石のアイコンを押すと「魔導管理」が開くよ。'
  if (guide.side === 'finances') return '上の「保有資金」か「月次収支」を押すと、財政の内訳を見られるよ。'
  if (guide.side === 'civic') return '左上の街の名前を押して、ダッシュボードの「医療と治安」を開こう。'
  if (guide.side === 'city') return '左上の街の名前を押して、都市ダッシュボードを開こう。'
  const tool = toolList.find(item => item.id === guide.tool)?.title
  const choice = guide.facility ? FACILITIES[guide.facility].label
    : guide.road ? ROADS[guide.road].label
      : guide.zone ? ZONES[guide.zone].label
        : guide.utility ? UTILITY_LINES[guide.utility].label : undefined
  if (tool && choice) {
    if (guide.remove) return `「${tool}」で「${choice}」を選び、詳細設定で「撤去」に切り替えよう。`
    if (guide.zone) return `「${tool}」で「${choice}」を選ぼう。詳細設定の「長方形」なら、まとめて区画を描けるよ。`
    if (guide.road) return `「道路」で「${choice}」を選ぼう。詳細設定の「建設」で、新しい道を引けるよ。`
    return `建設ツールの「${tool}」を開いて、「${choice}」を選んでみよう。`
  }
  const overlay = overlays.find(item => item.id === guide.overlay)?.title
  if (overlay) return `右下の「情報表示」で「${overlay}」を探そう。情報表示が隠れていたら、道具を「選択」に戻すと出てくるよ。`
  if (tool) return `建設ツールの「${tool}」を選んでみよう。`
}

export function AcademyPanel({ city, course, exit, openBook }: { city: CityController; course: AcademyController; exit: () => void; openBook: (id?: string) => void }) {
  const [collapsed, setCollapsed] = useState(false)
  const [confirm, setConfirm] = useState<'reset' | 'skip' | null>(null)
  const panel = useRef<HTMLElement>(null)
  const resultPanel = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDetailsElement>(null)
  const bodyId = useId()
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
      const controls = mapControls.getBoundingClientRect()
      if (!controls.height) {
        element.style.removeProperty('--academy-panel-space')
        return
      }
      const room = controls.top - element.getBoundingClientRect().top - 8
      element.style.setProperty('--academy-panel-space', `${Math.max(170, room)}px`)
    }
    const observer = new ResizeObserver(fit)
    observer.observe(mapControls)
    window.addEventListener('resize', fit)
    fit()
    return () => { observer.disconnect(); window.removeEventListener('resize', fit) }
  }, [])
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0
  }, [lesson?.id, stepIndex])
  useEffect(() => {
    if (result && !collapsed) resultPanel.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [result, collapsed])

  if (!lesson || !attempt) return null
  const tip = guideTip(guide)
  const hints = step?.kind === 'action' ? [...step.hints, ...(tip ? [tip] : [])] : []
  const cleared = attempt.status === 'completed'
  const resultTitle = cleared ? '課題クリア！' : 'できたね！'
  const total = academyLessons.filter(item => lessonById(item.id)).length
  const completed = academyLessons.filter(item => progress.completed[item.id]).length
  const next = academyLessons.find(item => item.chapter > lesson.chapter && lessonById(item.id))

  function focusMarker() {
    if (!marker) return
    city.renderer.current?.focusGuide(guideBounds(marker), panel.current?.getBoundingClientRect().bottom ?? 0)
  }
  function closeMenu() {
    setConfirm(null)
    if (menu.current) menu.current.open = false
  }

  return <>
    <aside ref={panel} className={`window academy-panel${collapsed ? ' collapsed' : ''}`} aria-label="学園の課題">
      <header className="academy-chapter">
        <span className="academy-emblem" aria-hidden="true"><GraduationCap size={20} /></span>
        <div className="academy-chapter-name"><span>第{String(lesson.chapter).padStart(2, '0')}章</span><strong>{lesson.title}</strong></div>
        {collapsed && result && <span className="academy-collapsed-result"><Check size={13} /> 達成</span>}
        <button type="button" aria-label={collapsed ? '課題の説明を開く' : '課題の説明をたたむ'}
          aria-expanded={!collapsed} aria-controls={bodyId} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <ChevronDown size={17} /> : <ChevronUp size={17} />}
        </button>
      </header>
      {!collapsed && <div id={bodyId} className="academy-body">
        <div className="academy-meter">
          <progress aria-label="この課題の進行" max={lesson.steps.length} value={attempt.step} />
          <span>{attempt.step} / {lesson.steps.length}</span>
        </div>
        {step ? <section className="academy-brief" key={`${lesson.id}:${stepIndex}`}>
          <div className="academy-dialog">
            <Albrecht happy={Boolean(result)} />
            <div className="academy-speech">
              <span>アルベル先生</span>
              <p>{step.text}</p>
            </div>
          </div>
          <h2>{step.title}</h2>
          {step.kind === 'reading' ? <>
            {lesson.id === 'market' && <p className="academy-observation">いまの商業需要 <strong>{Math.round(city.state.metrics.demand.commercial * 100)}%</strong></p>}
            <button className="academy-primary wide" onClick={course.acknowledge}>わかった！</button>
          </> : <>
            <div ref={resultPanel}>
              <div className={result ? 'academy-result' : undefined} role={result ? 'status' : undefined}>
                {result && <strong><Sparkles size={16} aria-hidden="true" />{resultTitle}</strong>}
                <ul className="academy-checks" aria-label={result ? '達成した条件' : '達成条件'}>{step.checks.map(({ label }, i) => {
                  const done = Boolean(result) || course.answers[i]
                  return <li key={label} className={done ? 'done' : ''}>
                    <span className="academy-checkmark" role="img" aria-label={done ? '達成' : '未達成'}>{done && <Check size={13} />}</span>
                    <div>{label}{result?.[i] && result[i] !== label && <p>{result[i]}</p>}</div>
                  </li>
                })}</ul>
              </div>
              {result && <button className="academy-primary wide" onClick={() => cleared && next ? course.start(next.id) : course.acknowledge()}>
                {cleared ? next ? '次の課題へ' : '結果を確認した' : '次のステップへ'}
              </button>}
            </div>
            {!result && <>
              {attempt.hint > 0 && hints.length > 0 && <div className="academy-hints" aria-label="アルベル先生のヒント" aria-live="polite">
                <CircleHelp size={15} aria-hidden="true" />
                <div>{hints.slice(0, attempt.hint).map(hint => <p key={hint}>{hint}</p>)}</div>
              </div>}
              <div className="academy-actions">
                {marker && <button className="academy-primary" onClick={focusMarker}><MapPin size={16} />目印へ移動</button>}
                {step.advanceDays && <button onClick={() => city.advanceAcademy(step.advanceDays!)}><Clock3 size={15} />{step.advanceDays}日進める</button>}
                {attempt.hint < hints.length && <button onClick={course.reveal}><CircleHelp size={15} />{attempt.hint ? '次のヒント' : 'ヒント'}</button>}
              </div>
            </>}
          </>}
        </section> : <section className="academy-brief" aria-live="polite">
          <div className="academy-dialog">
            <Albrecht happy={cleared} />
            <div className="academy-speech"><span>アルベル先生</span><p>{cleared
              ? 'おつかれさま！ 次の授業で、今日覚えたことも使ってみよう。'
              : 'この授業はいつでも戻ってこられるよ。さあ、次は何を学ぼうか？'}</p></div>
          </div>
          {next && <button className="academy-primary wide" onClick={() => course.start(next.id)}>次の課題へ</button>}
        </section>}
        <footer>
          <details ref={menu} className="academy-menu" onToggle={event => {
            if (event.currentTarget.open) event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }}>
            <summary><BookOpen size={15} />課題一覧・設定<ChevronDown size={15} className="academy-menu-chevron" /></summary>
            <div className="academy-menu-content">
              <p className="academy-completed">修了 {completed} / {total} 課題</p>
              <div className="academy-travel">
                <select aria-label="学園の章と課題" value={lesson.id} onChange={event => { course.start(event.target.value); closeMenu() }}>
                  {academyLessons.map(item => <option key={item.id} value={item.id} disabled={!lessonById(item.id)}>{String(item.chapter).padStart(2, '0')} {item.title} · {lessonStatus(item, progress)}</option>)}
                </select>
                <select aria-label="学園の地区へ移動" value="" onChange={event => {
                  const district = academyDistricts[Number(event.target.value)]
                  if (district) { city.cameraCenter(district.center, true); closeMenu() }
                }}>
                  <option value="" disabled>地区へ移動</option>
                  {academyDistricts.map(({ label }, index) => <option key={label} value={index}>{label}</option>)}
                </select>
              </div>
              <div className="academy-actions">
                <button onClick={() => city.setSpeed(city.speed ? 0 : 1)}>{city.speed ? <Pause size={14} /> : <Play size={14} />}{city.speed ? '実習を一時停止' : '時間を再開'}</button>
                <button onClick={() => {
                  if (attempt.status === 'active') setConfirm('reset')
                  else { course.reset(); closeMenu() }
                }}><RotateCcw size={14} />{attempt.status === 'active' ? '課題リセット' : '再挑戦'}</button>
                {attempt.status === 'active' && <button onClick={() => setConfirm('skip')}>課題スキップ</button>}
                <button onClick={() => openBook(lesson.book)}><BookOpen size={14} />百科事典</button>
                <button onClick={exit}>学園を終了</button>
              </div>
              {confirm && !cleared && <div className="academy-confirm" role="alert">
                <p>{confirm === 'reset' ? '現在の実習を開始時点に戻します。' : 'この課題をスキップとして記録します。'}</p>
                <div className="academy-actions">
                  <button onClick={() => setConfirm(null)}>キャンセル</button>
                  <button className="academy-primary" onClick={() => {
                    if (confirm === 'reset') course.reset()
                    else course.skip()
                    closeMenu()
                  }}>{confirm === 'reset' ? '開始時点に戻す' : 'スキップする'}</button>
                </div>
              </div>}
            </div>
          </details>
        </footer>
      </div>}
    </aside>
    {city.side && <button className="window academy-return" onClick={() => { city.setSide(null); setCollapsed(false) }}>
      {result ? <Check size={16} /> : <GraduationCap size={16} />}{result ? '達成した内容を見る' : '授業に戻る'}
    </button>}
  </>
}
