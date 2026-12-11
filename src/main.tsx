import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Check, CircleAlert, Landmark, RotateCcw } from 'lucide-react'
import { BuildPanel } from './ui/BuildPanel'
import { BuildToolbar, DemandCard, HintBar, TopBar } from './ui/Hud'
import { MiniMap } from './ui/MiniMap'
import { SidePanel } from './ui/SidePanel'
import { rememberTutorial, Tutorial, tutorialStartsOpen } from './ui/Tutorial'
import { useCity } from './ui/useCity'
import type { ViewMode } from './render/CameraProjection'
import './ui/styles.css'
import './ui/city-shell.css'

function Game() {
  const city = useCity()
  const [tutorialOpen, setTutorialOpen] = useState(tutorialStartsOpen)
  const [viewMode, setViewMode] = useState<ViewMode>('plan')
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
    <main className={`game tool-${city.tool}${city.isExample ? ' example-city' : ''}`} aria-label="青羽市 街づくりシミュレーション">
      <canvas ref={city.canvas} className={`game-canvas ${cursor}`} tabIndex={0} aria-label="街の地図"
        onContextMenu={event => event.preventDefault()}
        onPointerDown={city.pointerDown} onPointerMove={city.pointerMove} onPointerUp={city.pointerUp}
        onPointerCancel={city.pointerCancel} onLostPointerCapture={city.pointerCancel} onPointerLeave={city.pointerExit} />
      <TopBar city={city} />
      <DemandCard city={city} />
      <SidePanel city={city} onTutorial={() => toggleTutorial(true)} />
      {tutorialOpen && !city.isExample && <Tutorial city={city} onClose={() => toggleTutorial(false)} />}
      {city.isExample && <div className="window example-status">
        <Landmark size={18} aria-hidden="true" /><strong>湾岸市街地の見本</strong>
        <button className="example-return" onClick={city.leaveExample}><RotateCcw size={16} />元の街に戻る</button>
      </div>}
      <BuildPanel city={city} />
      <BuildToolbar city={city} />
      <MiniMap city={city} viewMode={viewMode} onViewMode={chooseView} />
      <HintBar building={city.canBuild && !city.moveMode} />
      {city.message && <div className={`window toast ${city.message.ok ? 'success' : 'error'}`} key={city.message.id} role="status">
        {city.message.ok ? <Check size={16} /> : <CircleAlert size={16} />}{city.message.text}
      </div>}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Game />)
