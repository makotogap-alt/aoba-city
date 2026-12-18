import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Check, ChevronDown, CircleAlert, Eye, MapPin, RotateCcw } from 'lucide-react'
import { exampleDistricts } from './sim/ExampleCityPlan'
import { GAME_CONFIG } from './sim/config'
import { DEFAULT_MAP_SIZE } from './sim/MapSystem'
import { hasSave } from './sim/SaveSystem'
import { AcademyPanel } from './ui/AcademyPanel'
import { BuildPanel } from './ui/BuildPanel'
import { Compendium } from './ui/Compendium'
import { BuildToolbar, DemandCard, HintBar, TopBar } from './ui/Hud'
import { MiniMap } from './ui/MiniMap'
import { SidePanel } from './ui/SidePanel'
import { TitleScreen, type WorldSettings } from './ui/TitleScreen'
import { rememberTutorial, Tutorial, tutorialStartsOpen } from './ui/Tutorial'
import { useAcademy } from './ui/useAcademy'
import { useCity } from './ui/useCity'
import type { ViewMode } from './render/CameraProjection'
import './ui/styles.css'
import './ui/city-shell.css'
import './ui/arcana.css'
import './ui/academy.css'

function Game() {
  const startup = useRef(new URLSearchParams(window.location.search))
  const initialView = startup.current.get('view')
  const [menu, setMenu] = useState(initialView !== 'example' && initialView !== 'academy')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [world, setWorld] = useState<WorldSettings>({ seed: GAME_CONFIG.initialSeed, size: DEFAULT_MAP_SIZE })
  const [book, setBook] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const transition = useRef(false)
  const titleExample = useRef(initialView === 'example')
  const city = useCity(menu || initialView === 'academy' ? 0 : 1, menu || book !== null || busy)
  const course = useAcademy(city)
  const [tutorialOpen, setTutorialOpen] = useState(tutorialStartsOpen)
  const [viewMode, setViewMode] = useState<ViewMode>('city')
  useEffect(() => {
    if (initialView === 'example') city.openExample()
    if (initialView === 'academy') course.enter()
  }, [])

  async function runTransition(change: () => void | Promise<void>) {
    if (transition.current) return
    transition.current = true
    setBusy(true)
    city.clearGesture()
    try { await change() }
    finally {
      transition.current = false
      setBusy(false)
    }
  }
  function goAcademy(id?: string) {
    void runTransition(async () => {
      setBook(null)
      if (city.isExample) return
      if (!menu && !city.isAcademy) {
        const previousSpeed = city.speed
        city.setSpeed(0)
        if (!await city.save()) { city.setSpeed(previousSpeed); return }
      }
      if (course.enter(id)) setMenu(false)
    })
  }
  function toTitle() {
    void runTransition(async () => {
      const previousSpeed = city.speed
      city.setSpeed(0)
      if (city.isAcademy) {
        if (!course.flush() && !window.confirm('学園の進捗を保存できませんでした。このままタイトルに戻りますか？')) {
          city.setSpeed(previousSpeed)
          return
        }
        city.leaveAcademy()
      } else if (!await city.save()) {
        city.setSpeed(previousSpeed)
        return
      }
      city.setSide(null)
      setBook(null)
      setSettingsOpen(false)
      setMenu(true)
      const url = new URL(window.location.href)
      if (url.searchParams.get('view') === 'academy' && url.protocol.startsWith('http')) {
        url.searchParams.delete('view')
        window.history.replaceState(null, '', url)
      }
    })
  }
  const returnFromExample = () => {
    city.leaveExample()
    if (titleExample.current) {
      city.setSpeed(0)
      setMenu(true)
      titleExample.current = false
    }
  }
  const toggleTutorial = (open: boolean) => {
    setTutorialOpen(open)
    rememberTutorial(open)
    if (open) city.setSide(null)
  }
  const chooseView = (next: ViewMode) => {
    if (next === viewMode) return
    city.clearGesture()
    city.renderer.current?.setViewMode(next)
    setViewMode(next)
  }
  const cursor = city.grabbing ? 'grabbing' : city.moveMode || !city.canBuild ? 'browse' : 'build'
  return (
    <main className={`game tool-${city.tool}${city.isExample ? ' example-city' : ''}${city.isAcademy ? ' academy-city' : ''}${city.scenic ? ' scenic-mode' : ''}`} aria-label="ARCANA CITY 魔法都市シミュレーション">
      <canvas ref={city.canvas} className={`game-canvas ${cursor}`} tabIndex={0} aria-label="街の地図"
        onContextMenu={event => event.preventDefault()}
        onPointerDown={city.pointerDown} onPointerMove={city.pointerMove} onPointerUp={city.pointerUp}
        onPointerCancel={city.pointerCancel} onLostPointerCapture={city.pointerCancel} onPointerLeave={city.pointerExit} />
      {menu ? <TitleScreen settingsOpen={settingsOpen} showSettings={setSettingsOpen} settings={world} changeSettings={setWorld}
        busy={busy} canContinue={hasSave()}
        newCity={() => { city.newCity(world.seed, world.size); setMenu(false) }}
        continueCity={() => { void runTransition(async () => { if (await city.load()) setMenu(false) }) }}
        academy={() => goAcademy()} book={() => setBook('')}
        example={() => { titleExample.current = true; city.openExample(); setMenu(false) }} />
        : city.scenic ? <button className="window scene-exit" title="景観モードを終了（H）" onClick={city.toggleScenic}><Eye size={16} />景観モードを終了</button> : <>
      <TopBar city={city} />
      {!city.isAcademy && <DemandCard city={city} />}
      <SidePanel city={city} onTutorial={() => toggleTutorial(true)} onBook={id => setBook(id ?? '')} onAcademy={goAcademy} onTitle={toTitle} onLeaveExample={returnFromExample} />
      {city.isAcademy
        ? <AcademyPanel city={city} course={course} exit={toTitle} openBook={id => setBook(id ?? '')} />
        : tutorialOpen && !city.isExample && <Tutorial city={city} onClose={() => toggleTutorial(false)} />}
      {city.isExample && <section className="window example-status" aria-label="見本の街を見学">
        <label className="example-district">
          <MapPin size={15} aria-hidden="true" />
          <select aria-label="見本の地区へ移動" value="" onChange={event => {
            const destination = event.currentTarget.value
            if (destination === 'overview') city.showMapOverview()
            else {
              const district = exampleDistricts.find(place => place.name === destination)
              if (district) city.cameraCenter(district.center, true)
            }
          }}>
            <option value="" disabled>地区へ移動</option>
            <option value="overview">全体図</option>
            {exampleDistricts.map(place => <option key={place.name} value={place.name}>{place.name}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </label>
        <button className="example-return" onClick={returnFromExample}><RotateCcw size={16} />{titleExample.current ? 'タイトルへ戻る' : '元の街に戻る'}</button>
      </section>}
      <BuildPanel city={city} />
      <BuildToolbar city={city} />
      <MiniMap city={city} viewMode={viewMode} onViewMode={chooseView} />
      {!city.isAcademy && <HintBar building={city.canBuild && !city.moveMode} />}
      </>}
      {city.message && <div className={`window toast ${city.message.ok ? 'success' : 'error'}`} key={city.message.id} role="status">
        {city.message.ok ? <Check size={16} /> : <CircleAlert size={16} />}{city.message.text}
      </div>}
      {book !== null && <Compendium key={book} entryId={book} close={() => setBook(null)} onLesson={goAcademy} />}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Game />)
