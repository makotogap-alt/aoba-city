import { BookOpen, Castle, FolderOpen, Gem, GraduationCap, Landmark, Settings } from 'lucide-react'
import { MAP_SIZES, type MapSize } from '../sim/MapSystem'

export interface WorldSettings {
  seed: number
  size: MapSize
}

export function TitleScreen({ settingsOpen, showSettings, settings, changeSettings, canContinue, busy, newCity, continueCity, academy, book, example }: {
  settingsOpen: boolean; showSettings: (open: boolean) => void; settings: WorldSettings; changeSettings: (settings: WorldSettings) => void;
  canContinue: boolean; busy: boolean; newCity: () => void; continueCity: () => void; academy: () => void; book: () => void; example: () => void;
}) {
  return <section className="city-title" aria-label="タイトル画面">
    <div className="city-title-content">
      <Gem className="city-title-gem" size={40} strokeWidth={1.35} aria-hidden="true" />
      <h1>ARCANA CITY</h1>
      <p>魔法都市開発シミュレーション</p>
      {settingsOpen ? <form className="title-settings" onSubmit={event => { event.preventDefault(); showSettings(false) }}>
        <h2>設定</h2>
        <label>新しい都市の広さ<select aria-label="新しい都市の広さ" value={settings.size} onChange={event => changeSettings({ ...settings, size: Number(event.currentTarget.value) as MapSize })}>
          {MAP_SIZES.map(size => <option key={size} value={size}>{size} × {size}</option>)}
        </select></label>
        <label>マップシード<input aria-label="新しい都市のマップシード" type="number" min={0} max={2147483647} step={1} required value={settings.seed} onChange={event => changeSettings({ ...settings, seed: Number(event.currentTarget.value) })} /></label>
        <button type="submit">タイトルへ</button>
      </form> : <nav className="title-actions" aria-label="タイトルメニュー">
        <button onClick={newCity} disabled={busy}><Castle size={19} />新しい都市をつくる</button>
        <button onClick={continueCity} disabled={busy || !canContinue}><FolderOpen size={19} />都市開発を続ける</button>
        <button className="title-academy-button" onClick={academy} disabled={busy}><GraduationCap size={20} />アルカナ学園都市</button>
        <button onClick={book} disabled={busy}><BookOpen size={18} />魔導百科事典</button>
        <button onClick={() => showSettings(true)} disabled={busy}><Settings size={18} />設定</button>
        <button className="title-example" onClick={example} disabled={busy}><Landmark size={17} />見本の街を見学</button>
      </nav>}
    </div>
  </section>
}
