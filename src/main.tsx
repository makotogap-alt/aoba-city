import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Check, ChevronDown, CircleAlert, Eye, MapPin, RotateCcw } from 'lucide-react'
import { exampleDistricts } from './sim/ExampleCityPlan'
import { BuildPanel } from './ui/BuildPanel'
import { BuildToolbar, DemandCard, HintBar, TopBar } from './ui/Hud'
import { MiniMap } from './ui/MiniMap'
import { SidePanel } from './ui/SidePanel'
import { rememberTutorial, Tutorial, tutorialStartsOpen } from './ui/Tutorial'
import { useCity } from './ui/useCity'
import type { ViewMode } from './render/CameraProjection'
import './ui/styles.css'
import './ui/city-shell.css'
import './ui/arcana.css'

function Game() {
  const city = useCity()
  const [tutorialOpen, setTutorialOpen] = useState(tutorialStartsOpen)
  const [viewMode, setViewMode] = useState<ViewMode>('city')
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'example') city.openExample()
  }, [])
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
    <main className={`game tool-${city.tool}${city.isExample ? ' example-city' : ''}${city.scenic ? ' scenic-mode' : ''}`} aria-label="ARCANA CITY 魔法都市シミュレーション">
      <canvas ref={city.canvas} className={`game-canvas ${cursor}`} tabIndex={0} aria-label="街の地図"
        onContextMenu={event => event.preventDefault()}
        onPointerDown={city.pointerDown} onPointerMove={city.pointerMove} onPointerUp={city.pointerUp}
        onPointerCancel={city.pointerCancel} onLostPointerCapture={city.pointerCancel} onPointerLeave={city.pointerExit} />
      {city.scenic ? <button className="window scene-exit" title="景観モードを終了（H）" onClick={city.toggleScenic}><Eye size={16} />景観モードを終了</button> : <>
      <TopBar city={city} />
      <DemandCard city={city} />
      <SidePanel city={city} onTutorial={() => toggleTutorial(true)} />
      {tutorialOpen && !city.isExample && <Tutorial city={city} onClose={() => toggleTutorial(false)} />}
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
        <button className="example-return" onClick={city.leaveExample}><RotateCcw size={16} />元の街に戻る</button>
      </section>}
      <BuildPanel city={city} />
      <BuildToolbar city={city} />
      <MiniMap city={city} viewMode={viewMode} onViewMode={chooseView} />
      <HintBar building={city.canBuild && !city.moveMode} />
      {city.message && <div className={`window toast ${city.message.ok ? 'success' : 'error'}`} key={city.message.id} role="status">
        {city.message.ok ? <Check size={16} /> : <CircleAlert size={16} />}{city.message.text}
      </div>}
      </>}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Game />)
