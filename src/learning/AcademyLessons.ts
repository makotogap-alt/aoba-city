import { FACILITIES, GAME_CONFIG } from '../sim/config'
import { occupiedPoints } from '../sim/BuildingSystem'
import { activeAttributes, defaultPriority, isGenerator, MAGIC_ATTRIBUTES } from '../sim/MagicConfig'
import { magicSnapshot, type MagicSnapshot } from '../sim/MagicSystem'
import { tileAt } from '../sim/MapSystem'
import { readDeposit, ensureMagic } from '../sim/ManaResources'
import { roadNeighbors } from '../sim/RoadSystem'
import { createIncidentCoverageReader } from '../sim/IncidentRouting'
import { calendarDate } from '../sim/TimeSystem'
import { utilityNetwork } from '../sim/UtilitySystem'
import type { ResourceId } from '../sim/IndustryConfig'
import { industryLessons } from './IndustryLessons'
import type { Bounds, FacilityKind, GameState, Overlay, Point, RoadKind, Tool, TutorialHint, UtilityKind, ZoneKind } from '../sim/types'
import type { AcademyScenario } from './AcademyCity'
import { ACADEMY_DAY, academyPlots, academySites as site, row } from './AcademyCity'

export const ACADEMY_CONTENT_VERSION = 2
export const studyFeatures = ['camera', 'roads', 'zones', 'economy', 'scenery', 'essence', 'magic', 'storage', 'priorities', 'fusions', 'pollution', 'utilities', 'civic', 'production'] as const
export type StudyFeature = typeof studyFeatures[number] | 'research' | 'logistics'
export type StudyObservation = {
  actions: readonly string[]; side: string | null; overlay: Overlay; selected: Point | null; light: string;
}
export interface LessonContext { state: GameState; view: StudyObservation; magic: MagicSnapshot; evidence?: Record<string, number> }
export interface LessonGuide {
  target?: TutorialHint; tool?: Tool; road?: RoadKind; facility?: FacilityKind;
  zone?: ZoneKind; utility?: UtilityKind; remove?: boolean; overlay?: Overlay; side?: 'city' | 'finances' | 'magic' | 'civic' | 'resources';
  resource?: ResourceId;
}
export interface LessonCheck {
  label: string; test: (context: LessonContext) => boolean; remember?: boolean;
  outcome?: string | ((context: LessonContext) => string);
}
export type LessonStep = { title: string; text: string } & (
  | { kind: 'reading' }
  | { kind: 'action'; checks: readonly LessonCheck[]; hints: readonly string[]; guide?: LessonGuide; advanceDays?: number;
      capture?: (context: LessonContext) => Record<string, number> }
)
export interface Lesson {
  id: string; chapter: number; title: string; description: string; scenario: AcademyScenario; station: Point;
  requires: readonly StudyFeature[]; version: number; steps: readonly LessonStep[];
  book?: string;
  prerequisites?: readonly string[]; onComplete?: (context: LessonContext) => void; onReset?: (state: GameState) => void;
}

const read = (title: string, text: string): LessonStep => ({ kind: 'reading', title, text })
const check = (label: string, test: LessonCheck['test'], remember = false, outcome?: LessonCheck['outcome']): LessonCheck =>
  ({ label, test, remember, outcome })
const action = (title: string, text: string, checks: LessonCheck | readonly LessonCheck[], hints: string[], guide?: LessonGuide, advanceDays?: number): LessonStep =>
  ({ kind: 'action', title, text, checks: Array.isArray(checks) ? checks : [checks as LessonCheck], hints, guide, advanceDays })
const plot = (point: Point, width = 1, height = 1, tone: FacilityKind | 'inspect' = 'inspect'): TutorialHint => ({ kind: 'plot', point, width, height, tone })
const prepared = (facility: FacilityKind, point: Point): LessonGuide => ({
  facility,
  tool: facility === 'water' || facility === 'sewage' ? 'water'
    : isGenerator(facility) || facility === 'manaStorage' ? 'power' : 'facility',
  target: plot(point, FACILITIES[facility].width, FACILITIES[facility].height, facility),
})
const inArea = (point: Point, area: Bounds) => point.x >= area.x && point.x < area.x + area.width && point.y >= area.y && point.y < area.y + area.height
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const buildingAt = (state: GameState, point: Point) => state.buildings.find(b => b.id === tileAt(state.map, point)?.building)
const reportAt = (ctx: LessonContext, point: Point) => ctx.magic.buildings.get(buildingAt(ctx.state, point)?.id ?? 0)
const selectedBuilding = ({ state, view }: LessonContext) => view.side === 'inspect' && view.selected ? buildingAt(state, view.selected) : undefined
const inspect = (label: string, point: Point) => check(label, ctx => Boolean(ctx.view.side === 'inspect' && ctx.view.selected &&
  (same(ctx.view.selected, point) || (buildingAt(ctx.state, point) && selectedBuilding(ctx)?.id === buildingAt(ctx.state, point)?.id))), true)
const layer = (label: string, overlay: Overlay) => check(label, ({ view }) => view.overlay === overlay, true)
const panel = (label: string, side: string) => check(label, ({ view }) => view.side === side, true)
const placed = (kind: FacilityKind, point: Point) => check(`${FACILITIES[kind].label}を配置`, ({ state }) =>
  buildingAt(state, point)?.kind === kind, false, `${FACILITIES[kind].label}の工事が指定の場所で始まりました。`)
const connectedRoad = (state: GameState, points: Point[]) => points.slice(1).every((point, index) =>
  roadNeighbors(state.map, points[index]).some(neighbor => same(neighbor, point)))
const supplied = (ctx: LessonContext, point: Point, attribute: 'FIRE' | 'WATER' | 'WOOD') => {
  const report = reportAt(ctx, point)
  const demand = report?.demand[attribute] ?? 0
  return demand > 0 && (report?.received[attribute] ?? 0) >= demand * .95
}

function zoneSteps(zone: ZoneKind, name: string): LessonStep[] {
  const area = academyPlots[zone]
  const size = (state: GameState) => occupiedPoints(area).filter(point => tileAt(state.map, point)?.zone === zone).length
  const occupied = (state: GameState) => state.buildings.find(b => b.kind === zone && inArea(b, area) && b.readyAt <= state.day && b.occupants > 0)
  return [
    action(`${name}の区画を指定`, '道沿いの色枠をドラッグして、ここに何を建てていいか決めよう。区域を描くと、住民やお店が使える土地になるよ。',
      check('指定の範囲を区画にした', ({ state }) => size(state) >= 3, false, ({ state }) => `指定範囲の${size(state)}マスが${name}区域になりました。`),
      ['左の「区域」から用途を選べます。', '色枠の端から、少なくとも3マスまでドラッグします。'],
      { tool: 'zone', zone, target: { kind: 'zone', point: area, width: area.width, height: area.height, zone } }),
    action(`${name}の建物が使われるまで進める`, 'さあ、日付を進めてみよう。空き地に建物ができたら、誰が使い始めるか見届けてね。',
      check('完成した建物に住民または働き手がいる', ({ state }) => Boolean(occupied(state)), false, ({ state }) => zone === 'residential'
        ? `完成した住宅に${occupied(state)!.occupants}人が入居しました。`
        : `完成した建物で${occupied(state)!.occupants}人が働き始めました。`),
      ['工事にはおよそ2か月かかります。', '実習の「15日進める」を押し、完成後も数日待ちます。'], { target: plot(area, area.width, area.height) }, 15),
  ]
}

const connectGuide: LessonGuide = { tool: 'power', utility: 'powerLine',
  target: { kind: 'line', tool: 'powerLine', points: row(62, 32, 39) } }
const reserveGuide: LessonGuide = { tool: 'power', utility: 'powerLine',
  target: { kind: 'line', tool: 'powerLine', points: row(62, 42, 44) } }
const needWater = check('実習住宅の水魔力が95%以上', ctx => supplied(ctx, site.home, 'WATER'),
  false, '実習住宅に水魔力が届き、必要量の95%以上をまかなえました。')
const startMagic = check('生成した魔力を実習住宅に供給', ctx => supplied(ctx, site.home, 'FIRE') && supplied(ctx, site.home, 'WATER'),
  false, '実習住宅に火と水の魔力が届き、どちらも必要量の95%以上をまかなえました。')
const generationStep = (kind: FacilityKind, point: Point, text: string) => action(`${FACILITIES[kind].label}を着工`, text,
  placed(kind, point), ['魔力ツールから施設を選びます。', '色の付いた丸をクリックすると、そのマスを起点に着工します。'], prepared(kind, point))

export const academyLessons: readonly Lesson[] = [
  { id: 'first', chapter: 1, version: 1, title: '新米領主の第一歩', description: '盤面と都市の指標を確認する', scenario: 'campus', station: site.hall, requires: ['camera'], steps: [
    read('王立アルカナ学園へようこそ', 'みんな、ようこそ！ 私はアルベル。今日から一緒に街を育てよう。まずは画面の上で、人口・資金・月次収支を見てみてね。'),
    action('都市ダッシュボードを開く', 'まずは街の健康診断だ。左上の街の名前を押して、何人暮らしているか、道がどれだけあるか見てみよう。', panel('都市ダッシュボードを表示', 'city'),
      ['画面左上の「ARCANA CITY」をクリックします。'], { side: 'city' }),
    action('時間を進める', '今度は街の時計を動かしてみよう。「1日進める」を押すと、建設や街の収支に一日分の変化が出るよ。',
      check('日付が一日以上進んだ', ({ state }) => state.day > ACADEMY_DAY, false, ({ state }) => {
        const date = calendarDate(state.day, GAME_CONFIG.firstYear)
        return `${date.month}月${date.day}日になり、建設や街の収支が更新されました。`
      }), ['「1日進める」で一日だけ確認できるよ。続けて進めたいときは右上の再生ボタンを使ってね。'], undefined, 1),
  ] },
  { id: 'camera', chapter: 2, version: 1, title: '街を歩く', description: '移動・ズーム・施設の選択', scenario: 'campus', station: site.hall, requires: ['camera'], steps: [
    action('街を見回す', '私と校舎の周りを見て回ろう。地図をドラッグするかWASDで移動。近づきたいときはスクロールか「＋」を使ってね。', [
      check('地図を移動', ({ view }) => view.actions.includes('pan'), true), check('ズーム倍率を変更', ({ view }) => view.actions.includes('zoom'), true),
    ], ['「選択」の状態で、地図を押しながら引っぱってみて。', '右下の＋／−でも拡大と縮小ができます。']),
    action('建物の情報を読む', '気になる建物は見つかった？ 「選択」にして校舎か近くの建物をクリック。どんな施設かのぞいてみよう。',
      check('地図上の建物を選んだ', ctx => Boolean(selectedBuilding(ctx)), true), ['地図の建物を短くクリックします。'], { tool: 'select', target: plot(site.hall, 4, 4) }),
  ] },
  { id: 'roads', chapter: 3, version: 1, title: '道をつなぐ', description: '道路・撤去・橋を使う', scenario: 'roads', station: { x: 26, y: 46 }, requires: ['roads'], steps: [
    action('途切れた道路をつなぐ', 'みんな、道が途中で切れているよ。「道路」から土の道を選び、二つの丸印をつないでみよう。',
      check('区切れた区間に連続した接続がある', ({ state }) => connectedRoad(state, row(46, 25, 29)),
        false, '途切れていた道路の両端がつながり、この区間を通れるようになりました。'),
      ['色付きの丸を押したまま、白い丸まで引っぱると道ができるよ。'], { tool: 'road', road: 'street', target: { kind: 'line', tool: 'road', points: row(46, 25, 29) } }),
    action('練習用の行き止まりを片づける', '今度は行き止まりを一マスだけ片づけよう。入口まで消さないよう、地図の枠をよく見てね。',
      check('指定した先端の道路を撤去', ({ state }) => !tileAt(state.map, site.remove)?.road,
        false, '脇道の先端の1マスが空き地に戻りました。'), ['左の「撤去」で枠内をクリックします。'], { tool: 'bulldoze', target: plot(site.remove) }),
    action('水路に橋を架ける', 'おっと、今度は水路だ。道路の種類を石橋に替えて、こちらの岸から向こう岸へ渡そう。', check('両岸をつなぐ橋がある', ({ state }) =>
      connectedRoad(state, row(46, 53, 56)) && row(46, 54, 55).every(point => tileAt(state.map, point)?.road?.kind === 'bridge'),
      false, '石橋が両岸の道路につながり、水路を渡れるようになりました。'),
      ['道路の種類を「石橋」に替え、丸印のある岸同士をドラッグします。'], { tool: 'road', road: 'bridge', target: { kind: 'line', tool: 'road', points: row(46, 53, 56) } }),
  ] },
  { id: 'housing', chapter: 4, version: 1, title: '人々の暮らし', description: '住宅地をつくって入居まで見る', scenario: 'campus', station: academyPlots.residential, requires: ['zones'], steps: zoneSteps('residential', '住宅') },
  { id: 'market', chapter: 5, version: 1, title: '繁栄する市場', description: '商業需要を見ながら出店させる', scenario: 'campus', station: academyPlots.commercial, requires: ['zones'], steps: [
    read('商店は需要がある場所に育つ', '商人たちは、この街に店を出したいかな？ 下の商業需要を見てみよう。人通りがある道沿いには、店を開く理由が生まれるよ。'),
    ...zoneSteps('commercial', '商業'),
  ] },
  { id: 'industry', chapter: 6, version: 1, title: '職人たちの街', description: '工房の雇用と周囲への影響', scenario: 'campus', station: academyPlots.industrial, requires: ['zones', 'pollution'], steps: [
    ...zoneSteps('industrial', '工業'),
    action('工房周辺の汚染を見る', '職人たちの仕事は街を支える。さて、工房の煙はどこまで届くかな？ 「汚染」を表示して、住まいや取水場との距離を見てみよう。',
      layer('汚染レイヤーを表示', 'pollution'), ['右下の「情報表示モード」で「汚染」を選びます。'], { overlay: 'pollution' }),
  ] },
  { id: 'finances', chapter: 7, version: 1, title: '領主の財政', description: '税率を調整し維持費をまかなう', scenario: 'finances', station: site.hall, requires: ['economy'], steps: [
    action('赤字の原因を探す', '今日は私と帳簿を開こう。上の「保有資金」を押して、税収と維持費を比べてごらん。', panel('財政を表示', 'finances'), ['画面上部の保有資金か月次収支をクリックします。'], { side: 'finances' }),
    action('月次収支を改善', '赤字を黒字にしてみよう。税率を少しずつ動かしてね。上げすぎると、住む人や店を出す人が減ることもあるよ。',
      check('月次見込が黒字に変わった', ({ state }) => state.metrics.monthBalance > 0, false,
        ({ state }) => `月の税収が維持費を上回り、収支見込みが ＋${state.metrics.monthBalance.toLocaleString('ja-JP')} G になりました。`),
      ['住宅と商業の税率を数ポイントずつ上げ、収支を見比べます。'], { side: 'finances' }),
    action('月をまたいで実績を確認', '見込みが黒字になったら、月が変わるまで進めよう。帳簿にいくら記録されるか見てみてね。',
      check('黒字の月が記録された', ({ state }) => state.history.some(month => month.day > ACADEMY_DAY && month.balance > 0)), ['一か月は30日。「15日進める」を2回使うと、月初をまたげるよ。'], undefined, 15),
  ] },
  { id: 'scenery', chapter: 8, version: 1, title: '都市を彩る', description: '庭園と昼夜の景観を試す', scenario: 'campus', station: site.park, requires: ['scenery'], steps: [
    action('練習地区に庭園をつくる', 'みんなが一息つける場所をつくろう。「公共施設」の森の庭園を、色枠の道沿いに建ててみて。',
      placed('park', site.park), ['公共施設の種類から「森の庭園」を選び、色付きの点をクリックします。'], prepared('park', site.park)),
    action('夜の景観を見る', 'ちょっと日が暮れたところを見てみよう。「昼夜の表示」を夜にすると、窓と魔晶石の灯りが浮かぶよ。', check('夜の表示に切り替えた', ({ view }) => view.light === 'night', true),
      ['右下の「昼夜の表示」から「夜」を選びます。']),
  ] },
  { id: 'essence', chapter: 9, version: 1, title: '魔法との出会い', description: '地形の魔素と加工後の魔力を区別する', scenario: 'campus', station: { x: 27, y: 66 }, requires: ['essence'], steps: [
    read('土地から、使える魔力へ', 'みんな、土地には魔素が眠っているよ。採り出して加工すると、街に届けられる魔力になるんだ。'),
    action('三つの魔素分布を見比べる', '晶脈、池、森。それぞれ何の魔素が多いかな？ 情報表示を一つずつ替えて、自分で答えを探してみよう。',
      activeAttributes.map(kind => layer(`${MAGIC_ATTRIBUTES[kind].label}魔素分布を表示`, `essence-${kind}`)),
      ['右下の「情報表示モード」を開き、下のほうにある分布を順番に選びます。', '火は西側の高台、水は南の池、木は池の東の森を見てください。'], { overlay: 'essence-FIRE', target: plot({ x: 27, y: 66 }, 8, 5) }),
  ] },
  { id: 'attributes', chapter: 10, version: 1, title: '三つの属性', description: '建物によって必要な魔力が異なることを調べる', scenario: 'attributes', station: { x: 50, y: 62 }, requires: ['magic'], steps: [
    read('属性ごとに用途がある', '火は暖房や炉、水は冷却、木は作物を育てるのに使うよ。火がいくら余っていても、水が必要なときは水を届けてね。'),
    action('施設ごとの必要属性を調べる', 'さて、この地区で一番木の魔力が欲しいのはどこだろう？ 実習住宅、鍛冶屋、成長菜園を選んで比べてみよう。',
      [inspect('実習住宅を確認', site.home), inspect('実習鍛冶屋を確認', site.workshop), inspect('成長菜園を確認', site.farm)],
      ['選択ツールで3棟を順にクリックし、詳細の「属性魔力」を読みます。', '住宅は道路の南、鍛冶屋と成長菜園は道路の北にあります。'], { tool: 'select', target: plot({ x: 46, y: 59 }, 7, 6) }),
  ] },
  { id: 'generation', chapter: 11, version: 1, title: '魔力を生み出す', description: '3種類を建てて立地による生成差を体験する', scenario: 'generation', station: site.fire, requires: ['essence', 'magic'], steps: [
    generationStep('manaFire', site.fire, '高台の晶脈に注目して。ここで『火の炉』を建てると、濃い火魔素をたくさん使えるよ。'),
    generationStep('manaFire', site.lowFire, '比べる相手も用意しよう。さっきと同じ火の炉を、今度は平地に一つ建ててね。'),
    generationStep('manaWater', site.water, '次は池だ。水魔素の豊かな岸に水の塔を置いてみよう。'),
    generationStep('manaWood', site.wood, '三つ目は森の祭壇。採取範囲に森が入るように置いてごらん。'),
    action('日次生成量を比べる', '管と働き手は用意してあるよ。日付を進めて施設が動き出したら、二つの炉で何が違うか調べよう。',
      [check('火・水・木の生成を確認', ({ magic }) => activeAttributes.every(kind => magic.attributes[kind].generated > 0)),
        check('晶脈側の炉が平地側より多く生成', ctx => (reportAt(ctx, site.fire)?.generation?.FIRE ?? 0) > (reportAt(ctx, site.lowFire)?.generation?.FIRE ?? 0) + 10)],
      ['工期を進めます。周辺濃度・人手・状態で生成量が変わります。'], { tool: 'select', target: plot(site.fire, 3, 3) }, 15),
  ] },
  { id: 'delivery', chapter: 12, version: 1, title: '魔力を届ける', description: '切れた管をつなぎ、塔の供給圏を読む', scenario: 'brokenGrid', station: { x: 36, y: 62 }, requires: ['magic'], steps: [
    action('分かれた魔導網を見つける', 'みんな、魔導管をたどってみて。管は魔力を運び、塔は周りの建物へ配る。情報表示を使うと、どこで管が切れたか見えるよ。', layer('魔導管の接続を表示', 'manaNetwork'),
      ['情報表示で「魔導管の接続」を選びます。別の色は別の網です。'], { overlay: 'manaNetwork', target: connectGuide.target }),
    action('管を補って住宅に届ける', '線が途切れた場所が見えたかな？ 建設ツールの「魔力」から魔導管を選び、二つの丸を結んで住宅まで火と水を届けよう。', startMagic,
      ['間違って別の設備を選んだら、種類を「魔導管」に戻してね。', '既設の管がある両端の丸印をドラッグしてつなぎます。'], connectGuide),
    action('塔の供給範囲を確認', '塔の魔力が届くのは半径8マス。範囲の円を表示して、この住宅が内側にあるか確かめてね。', layer('魔導塔の供給範囲を表示', 'manaRange'),
      ['情報表示の「魔導塔の供給範囲」で円と住宅の位置を比較します。'], { tool: 'select', overlay: 'manaRange', target: plot(site.tower, 2, 2) }),
  ] },
  { id: 'shortages', chapter: 13, version: 1, title: '足りない魔力', description: '不足の属性を見つけて復旧する', scenario: 'shortage', station: site.home, requires: ['magic'], steps: [
    action('魔導管理で不足を調べる', '住民が魔力不足で困っているそうだ。火と木は動いているよ。「魔導管理」を開いて、どの属性が足りないか探してみよう。', panel('魔導管理を表示', 'magic'), ['上部の宝石ボタンで開きます。'], { side: 'magic' }),
    action('実習住宅で不足属性を特定', '今度は実習住宅の側から見てみよう。必要な量と、実際に届いた量を比べてね。', inspect('実習住宅の詳細を表示', site.home), ['選択ツールで住宅をクリックします。'], { tool: 'select', target: plot(site.home) }),
    action('水魔力を補う', '足りなかったのは水だね。水の塔を増やすなど、実習住宅に水魔力を届ける方法を考えてみよう。', needWater,
      ['池の北岸の色枠に水の塔を建てられます。', '既設管が道路に通っています。着工後は15日送りで操業まで進めます。'], prepared('manaWater', site.water), 15),
  ] },
  { id: 'storage', chapter: 14, version: 1, title: '魔力を蓄える', description: '調達した魔力を次の日に回す', scenario: 'storage', station: site.store, requires: ['magic', 'storage'], steps: [
    action('貯蔵庫を網につなぐ', '魔力にも貯金ができるよ。余った魔力を取っておいて、足りない日に使えるよう貯蔵庫をつなごう。', check('貯蔵庫を魔導網に設置', ctx => ctx.state.buildings.some(b => b.kind === 'manaStorage' && ctx.magic.buildings.get(b.id)?.network !== undefined)),
      ['色枠は既設管に接しています。離して建てた場合は管を延ばしましょう。'], prepared('manaStorage', site.store)),
    action('余剰を蓄積する', '貯蔵庫が完成するまで進めてみよう。余った火魔力が、ちゃんと蓄えに回るかな？', check('火の貯蔵が5以上', ({ magic }) => magic.attributes.FIRE.stored >= 5),
      ['貯蔵庫は接続と竣工がそろうと余剰を受け取ります。'], undefined, 15),
    action('貯蔵から供給を補う', '本当に蓄えが使えるか試そう。目印の管だけを外して、火の炉が止まった翌日も住宅に火が届くか見てね。',
      check('日次実績で火を放出し住宅が受け取った', ctx => ctx.magic.actual && ctx.magic.attributes.FIRE.released > .1 && supplied(ctx, site.home, 'FIRE')),
      ['魔導管の設定を「撤去」に切り替え、印の1マスだけを切ります。', '貯蔵庫と住宅をつなぐ側の管は残し、一日進めます。'],
      { tool: 'power', utility: 'powerLine', remove: true, target: plot(site.pipeCut) }, 1),
  ] },
  { id: 'priority', chapter: 15, version: 1, title: '領主の選択', description: '供給の優先順位を変えて配分を比較する', scenario: 'priorities', station: site.home, requires: ['magic', 'priorities'], steps: [
    read('足りない日の限られた供給', '水が足りない日に、みんななら住宅・農場・工房のどこへ先に届ける？ 今日はその決め方を試してみよう。'),
    action('優先順位を変更して配分に反映', '魔導管理で優先順位を動かしてみて。農場や工業を上げたら、住宅と工房のどちらに変化が出るかな？',
      check('三部門の順序が変わり、住宅か工房の水供給も変化', ctx => {
        const group = ['housing', 'food', 'industry']
        const priority = ensureMagic(ctx.state).priority.filter(kind => group.includes(kind))
        const original = defaultPriority.filter(kind => group.includes(kind))
        const housing = reportAt(ctx, site.home)?.received.WATER ?? 0
        const industry = reportAt(ctx, site.workshop)?.received.WATER ?? 0
        return priority.join() !== original.join() && (Math.abs(housing - 2) > .05 || industry > .05)
      }), ['たとえば「工業を上げる」を繰り返して食料生産・住宅より上に置きます。農場を最優先にしても構いません。'], { side: 'magic' }),
  ] },
  { id: 'fusion', chapter: 16, version: 1, title: '魔法を組み合わせる', description: '蒸気・成長・生命熱の供給を確認する', scenario: 'fusion', station: site.farm, requires: ['magic', 'fusions'], steps: [
    read('複合魔法は材料をそろえる', '火と水なら蒸気、水と木なら成長、火と木なら生命熱。二つそろっても、少ない方が足を引っ張るところを見ていこう。'),
    action('二つの供給状態を確認', '鍛冶屋では蒸気が動いているよ。成長菜園には水だけ。二つの施設を選んで、必要な魔力がどう違うか調べよう。',
      [inspect('鍛冶屋で蒸気魔法を確認', site.workshop), inspect('水だけの成長菜園を確認', site.farm)],
      ['選択ツールで実習鍛冶屋と成長菜園を順に選び、属性魔力を読んでください。'], { tool: 'select', target: plot({ x: 48, y: 59 }, 5, 3) }),
    action('木を供給して成長魔法を稼働', '木魔力を届けて答え合わせだ。森の祭壇をつないだら、菜園の収穫と製材所の生命熱がどう変わるか見てね。',
      [check('成長魔法が95%以上で食料を生産', ctx => (reportAt(ctx, site.farm)?.fusion?.fulfillment ?? 0) >= .95 && (reportAt(ctx, site.farm)?.food ?? 0) > 0),
        check('製材所の生命熱魔法が95%以上', ctx => (reportAt(ctx, site.mill)?.fusion?.fulfillment ?? 0) >= .95)],
      ['森の祭壇を着工し、完成後の稼働率を確認します。'], prepared('manaWood', site.wood), 15),
  ] },
  { id: 'environment', chapter: 17, version: 1, title: '魔法の代償', description: '採取・操業の環境負荷を調べて和らげる', scenario: 'pollution', station: site.workshop, requires: ['essence', 'magic', 'pollution'], steps: [
    action('晶脈と汚染を確認する', '力を使いすぎると土地も疲れる。まず火の晶脈の残りを見て、次に工房の周りの熱汚染を調べよう。',
      [layer('魔素分布で晶脈の残りを確認', 'essence-FIRE'), layer('汚染レイヤーで工房の周辺を確認', 'pollution')],
      ['採取で減った濃度と、工房の周りの赤い地点を見比べます。'], { overlay: 'pollution', target: plot(site.workshop) }),
    action('測定マスの汚染を30%以下にする', 'この土地を休ませる方法を考えてみよう。工房を移して時間を置く手もあるし、木魔法が周りの回復を助けることもあるよ。',
      check('日付を進めて測定マスの汚染が30%以下', ({ state }) => state.day > ACADEMY_DAY && (tileAt(state.map, site.workshop)?.pollution ?? 0) <= .30),
      ['印の鍛冶屋を撤去して、15日ずつ時間を送る方法があります。', '工房を残す場合は、操業による排出と土壌の回復の差を見てください。'],
      { tool: 'bulldoze', target: plot(site.workshop) }, 15),
  ] },
  { id: 'practice-budget', chapter: 18, version: 1, title: '応用・1,200Gの暖房計画', description: '少ない資金で住宅の火魔力をまかなう', scenario: 'budget', station: site.fire, requires: ['magic', 'economy'], steps: [
    action('火の不足を予算内で解決', 'みんなに1,200Gを預けるよ。住宅を残して火を95%以上届けてほしい。日をまたぐなら、街の収支も見てね。',
      check('支出1,200G以内で火を95%以上供給', ctx => {
        const room = ctx.state.history.filter(m => m.day > ACADEMY_DAY).reduce((s, m) => s + m.balance, 0)
        const spent = 1_200 + room - ctx.state.funds
        return spent <= 1_200 && supplied(ctx, site.home, 'FIRE')
      }),
      ['既設管を使うと新しい管の出費を抑えられます。'], { overlay: 'essence-FIRE' }, 15),
  ] },
  { id: 'practice-balance', chapter: 19, version: 1, title: '応用・暮らしと仕事を両立', description: '住宅と鍛冶屋を同時に支える', scenario: 'balance', station: site.home, requires: ['magic', 'priorities'], steps: [
    action('住宅も工房も95%以上にする', '住民も職人も同じ日に魔力を使いたいんだ。住宅と工房の両方に、必要な属性を届けられるかな？',
      check('実習住宅と実習鍛冶屋の充足率が95%以上', ctx => [site.home, site.workshop].every(point => (reportAt(ctx, point)?.fulfillment ?? 0) >= .95)),
      ['火と水の不足量を魔導管理で確かめましょう。'], { side: 'magic' }, 15),
  ] },
  { id: 'practice-reserve', chapter: 20, version: 1, title: '応用・四日分の蓄え', description: 'つながっていない予備魔力を使う', scenario: 'reserve', station: site.store, requires: ['magic', 'storage'], steps: [
    action('貯蔵で四日分をまかなう', '生成設備を止めたまま、蓄えで四日しのいでみよう。小住宅なら、四日で火4と水8が目安だよ。',
      check('備蓄から火4・水8以上を使い、4日目以降も住宅を供給', ctx => ctx.state.day >= ACADEMY_DAY + 4 && Boolean(ctx.magic.actual) &&
        ctx.magic.attributes.FIRE.generated === 0 && ctx.magic.attributes.WATER.generated === 0 &&
        (reportAt(ctx, site.store)?.stored?.FIRE ?? 100) <= 8 && (reportAt(ctx, site.store)?.stored?.WATER ?? 100) <= 16 && startMagic.test(ctx)),
      ['貯蔵庫と塔の間の管が切れています。', '線をつないだら、一日ずつ進めて貯蔵の数字を見ます。'], reserveGuide, 1),
  ] },
  { id: 'practice-sustain', chapter: 21, version: 1, title: '応用・晶脈を残す', description: '良質な鉱脈を温存して暖房を届ける', scenario: 'sustainable', station: site.lowFire, requires: ['essence', 'magic', 'pollution'], steps: [
    action('晶脈を温存しながら火を届ける', '西の晶脈は未来の領主たちに残したい。平地のわずかな魔素を頼りに、住宅の暖房をまかなえるかな？',
      check('指定晶脈の残量99.5%以上で住宅へ火を供給', ctx => ctx.magic.actual && supplied(ctx, site.home, 'FIRE') &&
        occupiedPoints({ x: 15, y: 65, width: 5, height: 4 }).every(p => {
          const { remaining, capacity } = readDeposit(ensureMagic(ctx.state), 'FIRE', p.y * ctx.state.map.width + p.x, ctx.state.day)
          return remaining >= capacity * .995
        })), ['濃い色の区画から離して炉を建てられます。既設の魔導網に接続してください。'], { overlay: 'essence-FIRE' }, 15),
  ] },
  { id: 'practice-compact', chapter: 22, version: 1, title: '応用・小さな魔導網', description: '最小構成で成長魔法を稼働する', scenario: 'compact', station: site.farm, requires: ['magic', 'fusions'], steps: [
    action('三つ以内の主要設備で成長魔法を稼働', '菜園を育てつつ、設備も少なくしよう。水と木を届けるため、生成設備と魔導塔を合わせて3棟までだよ。',
      check('食料を生産し、生成設備・魔導塔の合計が3棟以内', ctx => (reportAt(ctx, site.farm)?.food ?? 0) >= 30 &&
        ctx.state.buildings.filter(b => ['manaFire', 'manaWater', 'manaWood', 'manaTower'].includes(b.kind)).length <= 3),
      ['必要な属性の施設だけを用意します。広い管と、すでにある魔導塔を使えます。'], { side: 'magic' }, 15),
  ] },
  { id: 'waterworks', chapter: 23, version: 1, title: '補習・水辺から暮らしへ', description: '取水・配水・下水処理とごみ回収を学ぶ', scenario: 'waterworks', station: site.intake, requires: ['utilities', 'pollution'], steps: [
    action('池のそばに取水の塔を建てる', 'ここで街の水をまかなってみよう。池のそばに取水の塔を建ててね。基礎魔力は敷いてある管から届くよ。', placed('water', site.intake),
      ['「水道」から「取水の塔」を選び、池と石畳の間の印に建てます。'], prepared('water', site.intake)),
    action('水道管をつなぎ住宅へ配水', '道の下を見てみよう。切れているのは水道管だ。つないで塔の工事が終われば、住宅に水を送れるよ。',
      check('実習住宅に生活用水が到達', ({ state }) => utilityNetwork(state).at(site.campusHome).water >= .95,
        false, ({ state }) => `水道管を通って実習住宅に水が届き、給水率が${Math.round(utilityNetwork(state).at(site.campusHome).water * 100)}%になりました。`),
      ['水道管の両端をつなぎます。生活用水の管は、魔力を運ぶ魔導管と別です。'],
      { tool: 'water', utility: 'waterPipe', overlay: 'water', target: { kind: 'line', tool: 'waterPipe', points: row(34, 39, 41) } }, 15),
    action('生活排水を処理する', '使った水はどこへ行くのかな？ 同じ水道網に浄化庭園をつないで、住宅から出る排水をきれいにしよう。',
      check('実習住宅の下水処理が95%以上', ({ state }) => utilityNetwork(state).at(site.campusHome).sewage >= .95),
      ['石畳の目印に着工すれば既設の管に接します。完成まで時間を進めます。'], prepared('sewage', site.treatment), 15),
    action('離れた場所でごみを回収する', 'ごみは集めたいけど、窓のすぐそばに焼却炉があったら困るね。住宅から少し離れた道沿いに建てよう。',
      check('実習住宅でごみ回収が始まった', ({ state }) => utilityNetwork(state).at(site.campusHome).garbage > 0),
      ['建設練習地区の西側なら、住宅への距離を取りつつ回収できます。'], prepared('waste', site.waste), 15),
  ] },
  { id: 'civic', chapter: 24, version: 1, title: '補習・診療と治安', description: '診療所と衛兵詰所から住宅へ道路を通す', scenario: 'civic', station: site.campusHome, requires: ['civic', 'roads'], steps: [
    action('診療所を建てる', '街に具合の悪い人がいたら、この診療所から馬車が向かうよ。道沿いに建てよう。水と魔力があると診られる人が増えるんだ。', placed('hospital', site.clinic),
      ['「公共施設」から診療所を選び、印の区画に着工します。'], prepared('hospital', site.clinic)),
    action('衛兵詰所を建てる', '次は衛兵の詰所だ。住宅や店へ向かいやすい道沿いに建てて、毎月の維持費も見ておこう。', placed('police', site.patrol),
      ['「公共施設」から衛兵詰所を選びます。'], prepared('police', site.patrol)),
    action('道をつないで住宅へ届ける', '馬車も衛兵も、この途切れた道では住民の家に行けないね。石畳をつないで通れるようにしよう。',
      [check('診療所から実習住宅に到達できる', ({ state }) => createIncidentCoverageReader(state, 'hospital')(site.campusHome) > 0),
        check('衛兵詰所から実習住宅に到達できる', ({ state }) => createIncidentCoverageReader(state, 'police')(site.campusHome) > 0)],
      ['色付きの丸から白い丸まで道路を敷きます。開設までは日付も進めてください。'],
      { tool: 'road', road: 'cobble', target: { kind: 'line', tool: 'road', points: row(34, 19, 23) } }, 15),
    action('対応範囲を読み取る', '最後に「医療と治安」を開こう。道の向きや行き止まりがあると、診療所や衛兵が向かえる範囲も変わるよ。',
      panel('医療と治安を表示', 'civic'), ['診療所と衛兵詰所の対応枠を並べて見比べよう。'], { tool: 'select', side: 'civic' }),
  ] },
  ...industryLessons,
]

export function lessonById(id: string, features: readonly StudyFeature[] = studyFeatures) {
  return academyLessons.find(lesson => lesson.id === id && lesson.requires.every(feature => features.includes(feature)))
}

export function lessonContext(state: GameState, view: StudyObservation): LessonContext {
  return { state, view, magic: magicSnapshot(state) }
}
