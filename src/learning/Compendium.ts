import { FACILITIES, ROADS, UTILITY_LINES, ZONES, buildingLabel } from '../sim/config'
import { activeAttributes, isGenerator, MAGIC_ATTRIBUTES, MAGIC_FUSIONS, MAGIC_GENERATORS, MANA_STORAGE_CAPACITY } from '../sim/MagicConfig'
import { magicRecipe } from '../sim/MagicSystem'
import { CONSTRUCTION_STOCK, PRODUCTION_MODES, PRODUCTION_RECIPES, RESOURCE_GROUPS, RESOURCES, WAREHOUSE_CAPACITY, WORKSHOP_BUFFER,
  industryFusions, recipeIds, recipesFor, resourceIds, type ProductionRecipe, type Quantities } from '../sim/IndustryConfig'
import type { BuildingKind, FacilityKind } from '../sim/types'

export const bookCategories = ['施設', '属性魔法', '資源', '操作'] as const
export type BookCategory = typeof bookCategories[number]
export interface BookEntry {
  id: string; category: BookCategory; title: string; description: string; facts?: [string, string][];
  lesson?: string; keywords?: string;
}

const money = (value: number) => `${value.toLocaleString('ja-JP')} G`
const facilityNotes: Record<FacilityKind, [string, string]> = {
  power: ['従来の基礎魔力を魔導管へ送ります。取水や住宅などの生活設備を支えます。', 'delivery'],
  water: ['水辺に建設し、魔力を受けて水道管に配水します。水源の汚染は供給水に響きます。', 'waterworks'],
  sewage: ['同じ水道網の下水を処理し、陸や水への排出を抑えます。', 'waterworks'],
  waste: ['ごみを処理します。維持費と周囲の汚染を考えて配置します。', 'waterworks'],
  school: ['教育環境を支えます。住宅から離れすぎないように配置します。', 'housing'],
  hospital: ['診療が必要な住民に道路を通じて対応します。魔力と水道の供給で稼働枠が増えます。', 'civic'],
  police: ['道路を通って事件へ対応します。街路でつながる配置にすると出動しやすくなります。', 'civic'],
  fire: ['街の公共サービスを支えます。水の属性魔力を使用します。', 'attributes'],
  park: ['住宅周辺の住み心地を改善します。水と木の属性魔力を使えます。', 'scenery'],
  manaFire: ['晶脈などの火魔素を採って火魔力にします。濃い晶脈は有限です。配管、労働力、施設の状態が生成量に影響します。', 'generation'],
  manaWater: ['池や川の水魔素から水魔力を生成します。過剰な採取は水源に負荷をかけます。', 'generation'],
  manaWood: ['森林の木魔素から木魔力を生成します。採取を集中させると森林が消耗します。', 'generation'],
  manaTower: ['接続された魔導網から周辺の建物へ配ります。複数の塔が届く場合でも一棟は一つの魔導網に属します。', 'delivery'],
  manaStorage: ['接続した網の余剰を属性ごとに貯蔵し、同じ網の不足時に放出します。', 'storage'],
  farm: ['穀物か野菜を栽培します。肥沃度や水・木の魔力で収穫が変わります。', 'growth-fields'],
  magicFarm: ['水と木の魔力を使って穀物か野菜を育てます。必要な属性のうち低い方が稼働を制限します。', 'growth-fields'],
  loggingCamp: ['森林から木材を採ります。木魔力と成長魔法は森林の回復を助けます。', 'logging'],
  quarry: ['岩場から石材を採ります。有限資源のため、残量を確かめて場所を選びます。', 'geology'],
  ironMine: ['鉄鉱脈の近くで採掘します。鉄鉱石は時間を進めても回復しません。', 'limited-reserves'],
  crystalMine: ['周辺にある火、水、木の晶石を採ります。詳細から採取対象を選びます。', 'geology'],
  sawmill: ['木材を使って板材をつくります。火、木、蒸気魔法で処理量と原材料消費が増えます。', 'powered-sawmill'],
  smelter: ['鉄鉱石を製錬します。火と蒸気魔法で増産し、水で熱負荷を軽減できます。', 'industrial-city'],
  materialsWorks: ['板材と石材を組み合わせ、一部の施設の工事に使える建材をつくります。', 'industrial-city'],
  foodWorks: ['穀物と野菜を加工します。同じ道路網につながった住宅に食料が届きます。', 'growth-fields'],
  partsWorks: ['鉄と火晶石を組み合わせます。火魔力が必要で、生命熱魔法で増産します。', 'artifice'],
  deviceWorks: ['魔導部品、板材、水晶石、木晶石を消費します。火、水、木の魔力が必要です。', 'artifice'],
  warehouse: ['道路網の保管上限を資源ごとに増やします。離れた道路網はそれぞれの在庫を使います。', 'full-storage'],
}

const listedAmounts = (amounts: Quantities) => resourceIds.flatMap(id => amounts[id] ? [RESOURCES[id].label + ' ' + amounts[id]] : []).join('・')
const percentage = (value: number) => Math.round(value * 100) + '%'

function demandFacts(kind: BuildingKind, density: 'low' | 'medium' | 'high' = 'low', variant = 1): [string, string][] {
  const demand = magicRecipe({ kind, density, variant })?.demand
  return demand ? activeAttributes.flatMap(attribute => demand[attribute] ? [[`${MAGIC_ATTRIBUTES[attribute].label}魔力需要／日`, String(demand[attribute])]] : []) : []
}

const facilityEntries = (Object.keys(FACILITIES) as FacilityKind[]).map((kind): BookEntry => {
  const spec = FACILITIES[kind]
  const [description, lesson] = facilityNotes[kind]
  const generator = isGenerator(kind) ? MAGIC_GENERATORS[kind] : undefined
  const facts: [string, string][] = [['建設費', money(spec.cost)], ['月間維持費', money(spec.upkeep)], ['敷地', `${spec.width} × ${spec.height} マス`]]
  if (generator) facts.push(['基礎生成量／日', String(generator.output)], ['必要労働者', `${generator.workers} 人`], ['採取半径', `${generator.range} マス`])
  else if (spec.range) facts.push(['範囲', `${spec.range} マス`])
  if (kind === 'manaStorage') facts.push(['貯蔵容量', `各属性 ${MANA_STORAGE_CAPACITY}`])
  if (kind === 'warehouse') facts.push(['各資源の保管容量', String(WAREHOUSE_CAPACITY)])
  facts.push(...demandFacts(kind))
  const availableRecipes = recipesFor(kind)
  if (availableRecipes.length) {
    facts.push(['生産物の場内保管', String(WORKSHOP_BUFFER) + '／品目'])
    for (const id of availableRecipes) {
      const recipe: ProductionRecipe = PRODUCTION_RECIPES[id]
      const entries = [listedAmounts(recipe.input), listedAmounts(recipe.output)].filter(Boolean)
      facts.push([recipe.label + '／日', entries.join(' → ')], [recipe.label + 'の労働者', recipe.workers + ' 人'])
      if (recipe.magic?.required) facts.push([recipe.label + 'の必須魔力', recipe.magic.required.map(kind => MAGIC_ATTRIBUTES[kind].label).join('・')])
      if (recipe.magic?.boost) facts.push([recipe.label + 'の属性強化', Object.entries(recipe.magic.boost)
        .map(([kind, bonus]) => MAGIC_ATTRIBUTES[kind as keyof typeof MAGIC_ATTRIBUTES].label + ' +' + percentage(bonus)).join('・')])
      for (const effect of industryFusions(recipe.magic)) facts.push([recipe.label + 'の融合', MAGIC_FUSIONS[effect.kind].label
        + (effect.boost ? ' +' + percentage(effect.boost) : 'で回復を補助')])
    }
    const materials = CONSTRUCTION_STOCK[PRODUCTION_RECIPES[availableRecipes[0]].facility]
    if (materials) facts.push(['工事で予約する資材', listedAmounts(materials)])
  }
  return { id: kind, category: '施設', title: buildingLabel(kind), description, facts, lesson, keywords: kind === 'manaWater' ? '水魔素 水道 みず' : kind }
})

const housingEntries = (['low', 'medium', 'high'] as const).map((density, index): BookEntry => ({
  id: `residential-${density}`, category: '施設', title: ['小住宅', '中住宅', '大住宅'][index],
  description: '道路沿いの住宅区域に建ちます。建設・入居のあと、魔力と水道の供給で住み心地が向上します。',
  facts: demandFacts('residential', density), lesson: 'housing', keywords: ZONES.residential.label,
}))

export const bookEntries: readonly BookEntry[] = [
  ...facilityEntries, ...housingEntries,
  { id: 'commercial', category: '施設', title: '商店・市場', description: '商業区域の建物。用途によって魔力需要が変わります。',
    facts: [['商店の需要', demandFacts('commercial').map(([, v], i) => `${i ? '水' : '火'} ${v}`).join(' / ')],
      ['市場の需要', demandFacts('commercial', 'low', 0).map(([, v], i) => `${i ? '水' : '火'} ${v}`).join(' / ')]], lesson: 'market' },
  ...([['workshop', '工房', 2], ['smithy', '鍛冶屋', 1], ['zone-sawmill', '区域の製材所', 3]] as const).map(([id, title, variant]): BookEntry => ({
    id, title, category: '施設', description: '工業区域の建物。就業先と税収を生み、稼働中は周囲に汚染が出ます。',
    facts: demandFacts('industrial', 'low', variant), lesson: 'industry', keywords: '工業 産業'
  })),
  ...activeAttributes.map((kind): BookEntry => ({
    id: kind, category: '属性魔法', title: `${MAGIC_ATTRIBUTES[kind].label}魔法`,
    description: kind === 'FIRE' ? '暖房・炉を支える魔力。使用量に応じて熱汚染が加わります。'
      : kind === 'WATER' ? '暮らし、冷却、農業に利用する魔力。水道には設備と配管も必要です。'
        : '成長や環境改善に用いる魔力。採取地の森林の状態に気を配ります。', lesson: 'attributes', keywords: kind,
  })),
  ...Object.entries(MAGIC_FUSIONS).map(([id, spec]): BookEntry => ({
    id, title: spec.label, category: '属性魔法', description: '必要な属性のうち、最も低い充足率で稼働します。',
    facts: [['必要属性', spec.attributes.map(kind => MAGIC_ATTRIBUTES[kind].label).join(' ＋ ')]], lesson: 'fusion',
  })),
  { id: 'essence', category: '資源', title: '魔素', description: '地形ごとの未加工エネルギー。濃度は0〜100。川や池の水魔素や森の木魔素は回復し、濃い晶脈は有限です。', lesson: 'essence', keywords: '採取 鉱脈 晶脈 濃度' },
  { id: 'food', category: '資源', title: '食料の供給', description: '農場の穀物と野菜を食品加工所で加工します。加工食品は同じ道路網の住宅で消費され、食料が届くと幸福度が上がります。', lesson: 'growth-fields', keywords: '農業 生活' },
  ...resourceIds.map((id): BookEntry => {
    const spec = RESOURCES[id]
    const facts: [string, string][] = [['分類', spec.group], ['保管単位', spec.storageUnit], ['基準価格', money(spec.price)]]
    if ('natural' in spec) facts.push(['産地', spec.natural.terrain],
      ['自然回復', spec.natural.recovery ? '最大 ' + spec.natural.recovery + '／マス・日' : '有限'],
      ['埋蔵量の基準', spec.natural.capacity + '／マス'], ['採取速度の上限', spec.natural.rate + '／マス・日'])
    const producers = recipeIds.map(id => PRODUCTION_RECIPES[id] as ProductionRecipe).filter(recipe => recipe.output[id])
    const consumers = recipeIds.map(id => PRODUCTION_RECIPES[id] as ProductionRecipe).filter(recipe => recipe.input[id])
    facts.push(['生産施設', [...new Set(producers.map(recipe => FACILITIES[recipe.facility].label))].join('・')])
    if (consumers.length) facts.push(['加工先', [...new Set(consumers.map(recipe => FACILITIES[recipe.facility].label))].join('・')])
    return { id: 'resource-' + id, category: '資源', title: spec.label, description: spec.description, facts,
      lesson: spec.group === RESOURCE_GROUPS[3] || spec.group === RESOURCE_GROUPS[4] ? 'artifice' : 'geology' }
  }),
  { id: 'industry-basics', category: '操作', title: '資源の採取と生産チェーン',
    description: '情報表示で産地を探し、資源がある土地の道路沿いに施設を建てます。毎日、道路でつながる施設が材料を受け取り、加工品を保管します。工事の予約資材は竣工時に消費します。',
    facts: [['木材', '森林 → 木材 → 板材 → 建材'], ['金属', '鉄鉱石 → 鉄 → 魔導部品 → 魔導具'], ['食料', '穀物・野菜 → 加工食品 → 住宅']], lesson: 'geology' },
  { id: 'industry-limits', category: '操作', title: '生産能力と停止の原因',
    description: '生産は労働力、施設状態、土地、魔力、原材料の在庫と保管の空きで決まります。同じ工程の施設には同じ地区の材料を需要に応じて配ります。不足は生産施設の詳細で確認できます。',
    facts: [['倉庫の容量', '各資源 ' + WAREHOUSE_CAPACITY], ['魔力強化', '施設に届いた魔力に応じて処理量と原材料消費が増える'], ['属性融合', '必要な属性のうち低い方の充足率を使う']],
    lesson: 'broken-chain', keywords: '原材料 労働力 在庫 枯渇 保管' },
  { id: 'industry-modes', category: '操作', title: '生産モード',
    description: '施設詳細でモードを比較し、適用します。同種施設のモードもまとめて切り替えられます。',
    facts: Object.values(PRODUCTION_MODES).map(mode => [mode.label, '基準処理量 ' + percentage(mode.rate) + '／魔力需要 ' + percentage(mode.mana) + '／稼働当たり環境負荷 ' + percentage(mode.pollution)]),
    lesson: 'limited-reserves' },
  { id: 'heat', category: '資源', title: '土壌・水質と汚染', description: '火魔力の消費と工業が周囲に負荷を与えます。排出源を減らすと自然回復し、木魔法の消費には局所的な浄化効果があります。', lesson: 'environment', keywords: '熱汚染 過剰採取 森林' },
  { id: 'powerLine', category: '操作', title: UTILITY_LINES.powerLine.label, description: '魔力ツールでドラッグして敷き、設定から撤去できます。8方向でつながり、道路と重ねられます。水面は橋沿いに通します。',
    facts: [['敷設費／マス', money(UTILITY_LINES.powerLine.cost)], ['月間維持費／マス', money(UTILITY_LINES.powerLine.upkeep)]], lesson: 'delivery', keywords: '配管 供給 魔導網' },
  { id: 'waterPipe', category: '操作', title: UTILITY_LINES.waterPipe.label, description: '取水設備・処理施設と利用者をドラッグでつなぎます。水面の下にも敷設できます。',
    facts: [['敷設費／マス', money(UTILITY_LINES.waterPipe.cost)], ['月間維持費／マス', money(UTILITY_LINES.waterPipe.upkeep)]], lesson: 'waterworks' },
  ...Object.entries(ROADS).map(([id, spec]): BookEntry => ({
    id: `road-${id}`, title: spec.label, category: '操作', description: id === 'bridge' ? '水路を渡るときに使い、陸地と陸地をつなぎます。' : '道路ツールでドラッグして敷きます。接続と利用方向を確認できます。',
    facts: [['建設費／マス', money(spec.cost)], ['月間維持費／マス', money(spec.upkeep)], ['初期制限速度', `${spec.speed} km/h`]], lesson: 'roads', keywords: '道路 敷設 接続 みち',
  })),
  { id: 'camera', category: '操作', title: '地図の移動と拡大', description: 'ドラッグやWASDで移動。スクロールまたは＋／−で拡大縮小。建設中は右ドラッグかSpace＋ドラッグでも移動できます。学園では「目印へ移動」で課題の場所へ移り、使う道具は自分で選びます。選び方は先生のヒントで確認できます。', lesson: 'camera', keywords: 'カメラ ズーム 選択 目印' },
  { id: 'priority', category: '操作', title: '供給優先順位', description: '魔導管理で順序を変更します。同順位で足りない場合は、需要量に応じて割合で配ります。', lesson: 'priority', keywords: '不足 配分 供給 充足' },
  { id: 'shortages', category: '操作', title: '魔力不足を調べる', description: '魔導管理の不足施設から対象に移動できます。属性の不足、管の断線、塔の範囲外、施設や労働力の不足を個別に調べます。', lesson: 'shortages', keywords: '警告 断線 接続 理由' },
  { id: 'finances', category: '操作', title: '税収と維持費', description: '収支は月初に資金へ反映されます。税率は財政で変えられます。税率を上げると需要が冷え込む場合があります。', lesson: 'finances', keywords: '税金 経済 予算 資金' },
  { id: 'zones', category: '操作', title: '区域の指定', description: '道路に面した土地を住宅・商業・工業に指定します。需要があると着工し、建物の高さと敷地は密度によって変わります。', lesson: 'housing' },
]

const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ja-JP')
export function searchBook(query: string, category?: BookCategory) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean)
  return bookEntries.filter(entry => {
    if (category && entry.category !== category) return false
    const strings = normalize([entry.title, entry.description, entry.keywords, entry.category, ...(entry.facts?.flat() ?? [])].join(' '))
    return terms.every(term => strings.includes(term))
  })
}

export function bookIdForBuilding(kind: BuildingKind, density: 'low' | 'medium' | 'high', variant: number) {
  if (kind === 'residential') return `residential-${density}`
  if (kind === 'industrial') return ['zone-sawmill', 'smithy', 'workshop'][variant % 3]
  return bookEntries.some(entry => entry.id === kind) ? kind : undefined
}
