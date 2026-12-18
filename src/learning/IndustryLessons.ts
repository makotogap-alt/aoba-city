import { FACILITIES } from '../sim/config'
import { activeAttributes } from '../sim/MagicConfig'
import { RESOURCE_LAYERS, RESOURCES, crystalResources, resourceAmount, type IndustryOverlay, type ResourceId } from '../sim/IndustryConfig'
import { inventorySnapshot } from '../sim/IndustryInventory'
import { readResource } from '../sim/ResourceMap'
import { tileAt } from '../sim/MapSystem'
import type { BuildingKind, FacilityKind, Point } from '../sim/types'
import { industrySites as site, type IndustryScenario } from './AcademyCity'
import type { Lesson, LessonCheck, LessonContext, LessonGuide, LessonStep } from './AcademyLessons'

type Activity = Extract<LessonStep, { kind: 'action' }>
const output = (value: number) => new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 1 }).format(value)
const check = (label: string, test: LessonCheck['test'], outcome?: LessonCheck['outcome'], remember = false): LessonCheck =>
  ({ label, test, outcome, remember })
const act = (title: string, text: string, checks: LessonCheck[], options: Partial<Pick<Activity, 'guide' | 'hints' | 'advanceDays' | 'capture'>> = {}): Activity =>
  ({ kind: 'action', title, text, checks, hints: [], ...options })
const lesson = (chapter: number, scenario: IndustryScenario, title: string, description: string, station: Point, book: string, steps: LessonStep[]): Lesson =>
  ({ id: scenario, chapter, version: 1, title, description, station, scenario, requires: ['production'], book, steps })

function building(ctx: LessonContext, point: Point) {
  const id = tileAt(ctx.state.map, point)?.building
  return ctx.state.buildings.find(item => item.id === id)
}
const production = (ctx: LessonContext, point: Point) => ctx.state.industry?.reports[building(ctx, point)?.id ?? -1]
const latest = (ctx: LessonContext) => ctx.state.industry?.history.at(-1)
const produced = (ctx: LessonContext, point: Point, resource: ResourceId) => resourceAmount(production(ctx, point)?.output ?? {}, resource)
const consumed = (ctx: LessonContext, point: Point, resource: ResourceId) => resourceAmount(production(ctx, point)?.input ?? {}, resource)
const combined = (ctx: LessonContext, resource: ResourceId) => resourceAmount(latest(ctx)?.made ?? {}, resource)
const plot = (point: Point, width = 1, height = 1): LessonGuide['target'] => ({ kind: 'plot', point, width, height, tone: 'inspect' })
const inspectGuide = (point: Point): LessonGuide => ({ target: plot(point), tool: 'select' })
const inspect = (ctx: LessonContext, point: Point) => ctx.view.side === 'inspect' && ctx.view.selected &&
  (ctx.view.selected.x === point.x && ctx.view.selected.y === point.y || Boolean(building(ctx, point) && building(ctx, ctx.view.selected)?.id === building(ctx, point)?.id))
const layer = (overlay: IndustryOverlay) =>
  check(RESOURCE_LAYERS[overlay] + 'の情報表示を開く', ({ view }) => view.overlay === overlay, RESOURCE_LAYERS[overlay] + 'の分布を表示しました。', true)
const wire = (x: number, y: number, end: Point): LessonGuide => ({
  tool: 'power', utility: 'powerLine', overlay: 'manaNetwork',
  target: { kind: 'line', tool: 'powerLine', points: [{ x, y }, end] },
})
function build(kind: FacilityKind, point: Point, text: string) {
  const { label, width, height } = FACILITIES[kind]
  return act(label + 'を着工する', text, [check(label + 'の建設が始まる',
    ({ state }) => state.buildings.some(item => item.kind === kind && !item.scenic),
    label + 'の工事が始まりました。開設後は日ごとに生産を集計します。')], {
    guide: { tool: 'industry', facility: kind, target: { kind: 'plot', point, width, height, tone: kind } },
    hints: ['目印は建設候補だよ。同じ条件を満たす、道に面した別の空き地でも挑戦できるよ。'],
  })
}
function productionOf(ctx: LessonContext, kind: BuildingKind, resource: ResourceId) {
  return ctx.state.buildings.filter(item => item.kind === kind).reduce((sum, item) =>
    sum + resourceAmount(ctx.state.industry?.reports[item.id]?.output ?? {}, resource), 0)
}
const comparison = (before: number, after: number, label: string) => label + ' ' + output(before) + ' → ' + output(after) + '／日'

export const industryLessons: readonly Lesson[] = [
  lesson(25, 'geology', '大地に眠る資源', '資源の分布と残量を読む', site.forest, 'industry-basics', [
    act('三つの資源分布を比べる', '今日は地図を宝探しに使おう。情報表示を替えて、木材の森、鉄鉱脈、魔晶石がどこにあるか探してみてね。',
      [layer('resource-timber'), layer('resource-ore'), layer('resource-crystals')], {
        guide: { overlay: 'resource-timber', target: plot(site.forest, 4, 3) },
        hints: ['情報表示モードから木材資源、鉄鉱石、魔晶石を順に選びます。赤の晶石は火、水色は水、緑は木です。'],
      }),
    act('土地の残量を確認する', 'お宝は見つかったかな？ 「資源残存量」を出して、一マス選ぼう。掘ったり採ったりできる残りの量が分かるよ。',
      [layer('resource-remaining'), check('資源のある地点の詳細を表示', ({ state, view }) => {
        const p = view.selected
        return view.side === 'inspect' && Boolean(p && (['timber', 'ore', ...crystalResources] as const).some(kind =>
          readResource(state, kind, p.y * state.map.width + p.x).remaining > 0))
      }, '土地の詳細で、濃度と採取できる残りの量を確認しました。', true)], {
        guide: { ...inspectGuide(site.forest), overlay: 'resource-remaining' }, hints: ['森の印をクリックし、「土地の資源と残量」を読みます。'],
      }),
  ]),
  lesson(26, 'logging', '森から始まる産業', '木材を採取して在庫を確認する', site.timber, 'loggingCamp', [
    build('loggingCamp', site.timber, 'この森から街へ木を運ぼう。「産業」で伐採所を選び、道に面した場所に建ててみて。'),
    act('木材を生産して在庫を見る', '工事が終わったら、木材が取れたか見てみよう。日を進めてから、資源管理で木材を選んでね。', [
      check('道路に接した伐採所で木材を生産', ctx => productionOf(ctx, 'loggingCamp', 'timber') > 0,
        ctx => '伐採所から木材が ' + output(productionOf(ctx, 'loggingCamp', 'timber')) + '／日 入りました。'),
      check('木材の在庫を表示', ({ view, state }) => view.side === 'resources' && view.actions.includes('resource:timber')
        && resourceAmount(inventorySnapshot(state).totals().amount, 'timber') > 0, '接続地区で木材を加工に使えるようになりました。', true),
    ], { guide: { side: 'resources', resource: 'timber' }, advanceDays: 15, hints: ['伐採所は森のない地点や道路から離れた地点では稼働しません。'] }),
  ]),
  lesson(27, 'sawmilling', '職人の仕事', '原材料を板材へ加工する', site.saw, 'sawmill', [
    build('sawmill', site.saw, '丸太を板にしてみよう。伐採所と道がつながる場所に、製材所を一つ建ててね。'),
    act('木材が板材に変わるまで進める', '製材所が完成したら、街の木材が減って板材が増えるよ。資源管理で板材を選んで答え合わせしよう。', [
      check('木材を消費し、板材を生産', ctx => combined(ctx, 'planks') > 0 && resourceAmount(latest(ctx)?.used ?? {}, 'timber') > 0,
        ctx => '木材 ' + output(resourceAmount(latest(ctx)?.used ?? {}, 'timber')) + ' を使って、板材 ' + output(combined(ctx, 'planks')) + ' をつくりました。'),
      check('板材の収支を表示', ({ view }) => view.side === 'resources' && view.actions.includes('resource:planks'), '板材の在庫と、木材からの生産チェーンを確認しました。', true),
    ], { guide: { side: 'resources', resource: 'planks' }, advanceDays: 15 }),
  ]),
  lesson(28, 'broken-chain', '途切れた生産チェーン', '止まった製材所を復旧する', site.saw, 'industry-limits', [
    act('停止の原因を調べる', 'あれ、製材所が止まっている。建物を選んで、何が足りないか現場の記録を見てみよう。', [
      check('製材所の原材料不足を確認', ctx => Boolean(inspect(ctx, site.saw) && production(ctx, site.saw)?.constraints.some(c => c.kind === 'input')),
        '木材が製材所まで届いていません。南側の伐採所とは道路網が分かれています。'),
    ], { guide: inspectGuide(site.saw) }),
    act('板材の生産を再開する', 'どうすれば木材が届くかな？ 道をつなぎ直す方法も、近くに新しい伐採所を建てる方法も試せるよ。', [
      check('実習製材所で板材の生産が再開', ctx => produced(ctx, site.saw, 'planks') > 0,
        ctx => '木材が届き、板材の生産が 0 → ' + output(produced(ctx, site.saw, 'planks')) + '／日 に回復しました。'),
    ], { advanceDays: 1, hints: ['西の石畳で離れている道路をつないでください。', '北側の森に伐採所を建てて供給する方法もあります。'] }),
  ]),
  lesson(29, 'powered-sawmill', '魔法による産業革命', '火魔力と材料消費の変化を比べる', site.saw, 'sawmill', [
    act('魔力が届く前の製材量を記録する', 'みんな、今日は魔力で製材所がどう変わるか実験だ。まず製材所を選んで、普段どれだけ木材を使い、板材をつくるか見てみよう。', [
      check('魔力供給前の製材所を確認', ctx => Boolean(inspect(ctx, site.saw) && produced(ctx, site.saw, 'planks') > 0 && !production(ctx, site.saw)?.received.FIRE),
        ctx => '供給前は板材 ' + output(produced(ctx, site.saw, 'planks')) + '／日、木材消費 ' + output(consumed(ctx, site.saw, 'timber')) + '／日です。'),
    ], { guide: inspectGuide(site.saw), capture: ctx => ({ planks: produced(ctx, site.saw, 'planks'), timber: consumed(ctx, site.saw, 'timber') }) }),
    act('火魔力を届けて生産を向上させる', '火の出番だ！ 魔導管をつないで一日進めよう。板材と使う木材の量はどう変わるかな？', [
      check('火魔力が施設に届き製材量が増えた', ctx => Boolean(production(ctx, site.saw)?.received.FIRE)
        && produced(ctx, site.saw, 'planks') > (ctx.evidence?.planks ?? Infinity) + .01,
      ctx => '火魔力が届きました。' + comparison(ctx.evidence!.planks, produced(ctx, site.saw, 'planks'), '板材生産') + '。'),
      check('木材の消費が増えた', ctx => consumed(ctx, site.saw, 'timber') > (ctx.evidence?.timber ?? Infinity) + .01,
        ctx => comparison(ctx.evidence!.timber, consumed(ctx, site.saw, 'timber'), '木材消費') + '。原材料の供給も増やすと、強化を続けられます。'),
    ], { guide: wire(18, 81, { x: 21, y: 81 }), advanceDays: 1, hints: ['補修したら一日進めて、製材所の詳細で火魔力が届いたか見てみよう。'] }),
  ]),
  lesson(30, 'growth-fields', '二つの魔法を組み合わせる', '水だけと成長魔法の違いを確認する', site.farm, 'growth', [
    act('先に水魔力を農場へ送る', '畑で二つの魔法を試すよ。まず西の魔導管だけをつないで、水だけを届けよう。一日進めたら収穫を見てね。', [
      check('水だけで育てた穀物の量を記録', ctx => Boolean(production(ctx, site.farm)?.received.WATER) &&
        !production(ctx, site.farm)?.received.WOOD && produced(ctx, site.farm, 'grain') > 0,
      ctx => '水の魔力で、穀物が ' + output(produced(ctx, site.farm, 'grain')) + '／日 育ちました。'),
    ], { guide: wire(48, 83, { x: 48, y: 86 }), advanceDays: 1,
      capture: ctx => ({ grain: produced(ctx, site.farm, 'grain') }), hints: ['木の管を先につないだ場合は、東側の縦の管を一度外します。'] }),
    act('木魔力も届けて成長魔法を発動する', '今度は東の管だ。木の魔力も足して日を進めよう。さっきの収穫とどれだけ変わるかな？', [
      check('成長魔法が発動し穀物が増えた', ctx => (production(ctx, site.farm)?.fusion ?? 0) > .1
        && produced(ctx, site.farm, 'grain') > (ctx.evidence?.grain ?? Infinity) + .01,
      ctx => '成長魔法が発動しました。' + comparison(ctx.evidence!.grain, produced(ctx, site.farm, 'grain'), '穀物生産') + '。'),
    ], { guide: wire(57, 83, { x: 57, y: 86 }), advanceDays: 1 }),
  ]),
  lesson(31, 'limited-reserves', '限りある資源', '鉱石の枯渇と森林の回復に対処する', site.iron, 'resource-ore', [
    act('鉱山の残量と採取量を確認する', 'この鉱山、そろそろ底が見えてきたみたい。選択して、鉄鉱石の残りと一日に掘れた量を比べてみよう。', [
      check('実習鉱山で採取が制限されている', ctx => Boolean(inspect(ctx, site.iron) && production(ctx, site.iron)?.constraints.some(c => c.kind === 'deposit')),
        ctx => '鉱山の周囲には鉄鉱石が ' + output(production(ctx, site.iron)?.source?.remaining ?? 0) + ' 残っています。鉄鉱石は自然回復しません。'),
    ], { guide: inspectGuide(site.iron), capture: ctx => ({ forest: production(ctx, site.timber)?.source?.remaining ?? 0 }) }),
    act('採り方を変えるか、別の鉱脈を使う', '場所を替える手と、採るペースを落として森を休ませる手があるよ。どちらかを試して、資源の数字を変えてみよう。', [
      check('新しい採掘または森林回復を確認', ctx => productionOf(ctx, 'ironMine', 'ore') >= 10 ||
        (production(ctx, site.timber)?.source?.remaining ?? 0) > (ctx.evidence?.forest ?? Infinity) + 10,
      ctx => productionOf(ctx, 'ironMine', 'ore') >= 10
        ? '別の鉱脈から鉄鉱石 ' + output(productionOf(ctx, 'ironMine', 'ore')) + '／日 を得ました。'
        : '森林の残量が ' + output(ctx.evidence!.forest) + ' → ' + output(production(ctx, site.timber)?.source?.remaining ?? 0) + ' に回復しました。'),
    ], { advanceDays: 5, hints: ['鉱山を南側へ増設するか、伐採所を停止・節約に設定して何日か待ちます。'] }),
  ]),
  lesson(32, 'full-storage', '満杯の倉庫', '容量不足による停止を解消する', site.timber, 'warehouse', [
    act('伐採所が止まった理由を読む', '森はあるし、道もある。それなのに伐採所が動かない。どこに原因があるか、施設詳細をひらいてみよう。', [
      check('保管容量不足を確認', ctx => Boolean(inspect(ctx, site.timber) && production(ctx, site.timber)?.constraints.some(c => c.kind === 'storage')),
        '地区の木材の保管枠が埋まり、新しく採った木材を置けません。'),
    ], { guide: inspectGuide(site.timber) }),
    act('保管先か使い道を用意する', '倉庫が満杯だね。新しい倉庫を建てても、製材所で木材を使ってもいい。空きをつくって採取を再開しよう。', [
      check('伐採所で採取が再開', ctx => produced(ctx, site.timber, 'timber') > 0,
        ctx => '保管できるようになり、木材の生産が 0 → ' + output(produced(ctx, site.timber, 'timber')) + '／日 に回復しました。'),
    ], { advanceDays: 15, hints: ['空き地に資源倉庫を建てると、同じ道路網のどの資源にも空きが増えます。'] }),
  ]),
  lesson(33, 'artifice', '魔導具を生み出す', '素材と三属性を使う高度な生産を学ぶ', site.device, 'deviceWorks', [
    act('魔導部品の供給を確認する', '今日は魔導具づくりだ！ まず資源管理の「魔導部品」を選ぼう。何を使って部品をつくるか見えるよ。', [
      check('魔導部品の生産と在庫を確認', ctx => ctx.view.side === 'resources' && ctx.view.actions.includes('resource:parts') && combined(ctx, 'parts') > 0,
        ctx => '鉄と火晶石を使い、魔導部品が ' + output(combined(ctx, 'parts')) + '／日 できています。', true),
    ], { guide: { side: 'resources', resource: 'parts' }, advanceDays: 1 }),
    build('deviceWorks', site.device, '建材と鉄は備蓄してあるよ。材料が来る道と、魔導塔の魔力が届く場所を選んで工房を建てよう。'),
    act('四つの材料を合わせて魔導具をつくる', '工房ができるまで日を進めよう。四つの材料と火・水・木がそろったら、いよいよ最初の魔導具ができるよ。', [
      check('材料を実際に消費し、魔導具を生産', ({ state }) => state.buildings.some(b => b.kind === 'deviceWorks'
        && resourceAmount(state.industry?.reports[b.id]?.output ?? {}, 'devices') > 0
        && (['parts', 'planks', 'waterCrystal', 'woodCrystal'] as const).every(kind => resourceAmount(state.industry?.reports[b.id]?.input ?? {}, kind) > 0)),
      ctx => '魔導部品、板材、水晶石、木晶石が組み合わさり、魔導具 ' + output(combined(ctx, 'devices')) + '／日 が完成しました。'),
    ], { advanceDays: 15, hints: ['材料や魔力が不足したら、工房の詳細から該当の資源・属性を確認してください。'] }),
  ]),
  lesson(34, 'industrial-city', '産業都市の総合実習', '複数のチェーンを同時に安定稼働させる', site.stoneWorks, 'industry-limits', [
    act('産業全体を三日間安定させる', 'さあ、最後は街をまるごと任せるよ。鉱山と魔導網を活かして、伐採から魔導具づくりまで、三日続けて動かしてみよう。', [
      check('木材10・板材6・建材5・魔導具1以上を三日連続で生産', ({ state }) => (state.industry?.stableDays ?? 0) >= 3,
        ({ state }) => state.industry!.stableDays + '日連続で、すべての目標量を満たしました。'),
      check('火・水・木の魔力を実際に消費', ({ magic }) => activeAttributes.every(kind => magic.attributes[kind].consumed > 0),
        '三属性の魔力が都市の施設に届きました。'),
    ], { guide: { side: 'resources' }, advanceDays: 1, hints: ['製材所、建材工房、魔導部品工房、魔導具工房の順に準備すると、建材と部品を確保しやすくなります。',
      '材料が分かれた地区にある場合は道路を結びます。どこに建てるかは自由です。'] }),
  ]),
]
