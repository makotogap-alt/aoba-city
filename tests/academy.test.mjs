import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, appType: 'custom', server: { middlewareMode: true, ws: false } })
after(() => vite.close())
const { GameSystem } = await vite.ssrLoadModule('/src/sim/GameSystem.ts')
const { occupiedPoints } = await vite.ssrLoadModule('/src/sim/BuildingSystem.ts')
const { defaultPriority } = await vite.ssrLoadModule('/src/sim/MagicConfig.ts')
const { FACILITIES } = await vite.ssrLoadModule('/src/sim/config.ts')
const { deserializeGame, loadGame, saveGame, serializeGame } = await vite.ssrLoadModule('/src/sim/SaveSystem.ts')
const { ACADEMY_DAY, academyGame, academyPlots, academySites: sites, createAcademyCity, industrySites } = await vite.ssrLoadModule('/src/learning/AcademyCity.ts')
const { academyLessons, lessonById, lessonContext, studyFeatures } = await vite.ssrLoadModule('/src/learning/AcademyLessons.ts')
const {
  ACADEMY_STORAGE_KEY, beginAttempt, blankProgress, checkAnswers, decodeProgress, lessonStatus,
  progressStep, readProgress, resumeState, skipAttempt, writeProgress,
} = await vite.ssrLoadModule('/src/learning/AcademyProgress.ts')
const { bookEntries, bookIdForBuilding, searchBook } = await vite.ssrLoadModule('/src/learning/Compendium.ts')

const observation = (view = {}) => ({ actions: [], side: null, overlay: 'none', selected: null, light: 'day', ...view })
const ok = result => assert.ok(result.ok, result.message)
const p = (x, y) => ({ x, y })
const wire = (game, start, end = start, remove = false) => ok(game.utilityLine(start, end, 'powerLine', remove))
const tile = (game, point) => game.state.map.tiles[point.y * game.state.map.width + point.x]

function drill(id) {
  const lesson = lessonById(id)
  const game = createAcademyCity(lesson.scenario)
  let progress = { ...blankProgress(), active: beginAttempt(lesson, blankProgress()) }
  function step(view = {}, read = false) {
    assert.equal(progress.active.status, 'active')
    const attempt = progress.active
    const old = attempt.step
    const context = lessonContext(game.state, observation(view))
    progress = progressStep(progress, context, read)
    const conditions = lesson.steps[old].kind === 'action'
      ? lesson.steps[old].checks.filter((_, index) => !checkAnswers(lesson, attempt, context)[index]).map(item => item.label)
      : []
    assert.equal(progress.active.step, old + 1, `${id} / ${lesson.steps[old].title} ${conditions.join('、')}`)
    const result = progress.active.result
    if (lesson.steps[old].kind === 'action') {
      assert.equal(progress.active.result.length, lesson.steps[old].checks.length)
      progress = progressStep(progress, context, true)
    }
    return result
  }
  return {
    game, step, read: () => step({}, true),
    pending: (view = {}, read = false) => {
      const old = progress.active.step
      progress = progressStep(progress, lessonContext(game.state, observation(view)), read)
      assert.equal(progress.active.step, old)
      assert.equal(progress.active.status, 'active')
    },
    finished: () => {
      assert.equal(progress.active.status, 'completed')
      assert.equal(progress.completed[id], lesson.version)
    },
    place: (kind, point) => ok(game.place(point, kind, 'low')),
    inspect: point => step({ side: 'inspect', selected: point }),
  }
}

test('34 playable lessons build deterministic 100×100 cities and gate missing features', () => {
  assert.equal(academyLessons.length, 34)
  assert.equal(new Set(academyLessons.map(lesson => lesson.chapter)).size, 34)
  assert.equal(new Set(academyLessons.map(lesson => lesson.id)).size, 34)
  assert.equal(lessonById('not-implemented'), undefined)
  assert.equal(lessonById('delivery', studyFeatures.filter(feature => feature !== 'magic')), undefined)
  assert.equal(lessonById('logging', studyFeatures.filter(feature => feature !== 'production')), undefined)
  const industryScenarios = new Set(academyLessons.filter(lesson => lesson.chapter >= 25).map(lesson => lesson.scenario))
  for (const scenario of new Set(academyLessons.map(lesson => lesson.scenario))) {
    const state = createAcademyCity(scenario).state
    assert.equal(state.map.width, 100)
    assert.equal(state.map.height, 100)
    assert.equal(state.day, ACADEMY_DAY + Number(industryScenarios.has(scenario)))
    assert.equal(state.name, 'アルカナ学園都市')
    assert.ok(state.metrics.population > 100)
    const payload = serializeGame(state)
    assert.equal(serializeGame(createAcademyCity(scenario).state), payload)
    assert.ok(deserializeGame(payload), scenario)
  }
})

test('orientation, pan, zoom and inspection reflect real observations', () => {
  const first = drill('first')
  first.pending()
  first.read()
  first.pending({}, true)
  first.step({ side: 'city' })
  first.pending({}, true)
  first.game.advance(1)
  first.step()
  first.finished()

  const camera = drill('camera')
  camera.pending({ actions: ['pan'] })
  camera.step({ actions: ['zoom'] })
  camera.pending({ side: 'inspect', selected: p(3, 3) }, true)
  camera.inspect(sites.hall)
  camera.finished()
})

const resourceView = kind => ({ side: 'resources', actions: ['resource:' + kind] })

test('industry fieldwork reads real deposits, harvests timber and consumes it to make planks', () => {
  const geology = drill('geology')
  geology.pending({ overlay: 'resource-timber' }, true)
  geology.pending({ overlay: 'resource-ore' })
  geology.step({ overlay: 'resource-crystals' })
  geology.pending({ overlay: 'resource-remaining' })
  geology.step({ side: 'inspect', overlay: 'resource-remaining', selected: industrySites.forest })
  geology.finished()

  for (const [id, kind, site, resource] of [
    ['logging', 'loggingCamp', industrySites.timber, 'timber'],
    ['sawmilling', 'sawmill', industrySites.saw, 'planks'],
  ]) {
    const lesson = drill(id)
    lesson.pending({}, true)
    lesson.place(kind, site)
    lesson.step()
    lesson.pending(resourceView(resource), true)
    lesson.game.advance(15)
    lesson.step(resourceView(resource))
    lesson.finished()
  }
})

test('industrial shortages can be diagnosed and repaired through roads, recovery and warehouse capacity', () => {
  const broken = drill('broken-chain')
  broken.inspect(industrySites.saw)
  broken.game.advance(1)
  broken.pending()
  ok(broken.game.roadLine(p(12, 84), p(12, 88), { kind: 'cobble' }))
  broken.game.advance(1)
  broken.step()
  broken.finished()

  const reserves = drill('limited-reserves')
  reserves.inspect(industrySites.iron)
  const logger = reserves.game.state.buildings.find(building => building.kind === 'loggingCamp')
  ok(reserves.game.configureProduction(logger.id, 'stopped'))
  reserves.game.advance(5)
  reserves.step()
  reserves.finished()

  const full = drill('full-storage')
  full.inspect(industrySites.timber)
  full.pending()
  full.place('warehouse', industrySites.warehouse)
  full.game.advance(15)
  full.step()
  full.finished()
})

test('industry magic exercises record the measured gain from supplying fire and combining water with wood', () => {
  const lesson = drill('powered-sawmill')
  lesson.inspect(industrySites.saw)
  lesson.pending({}, true)
  wire(lesson.game, p(18, 81), p(21, 81))
  lesson.pending()
  lesson.game.advance(1)
  const result = lesson.step().join(' ')
  assert.match(result, /板材生産 30 → 42／日/)
  assert.match(result, /木材消費 40 → 56／日/)
  lesson.finished()

  const farm = drill('growth-fields')
  wire(farm.game, p(48, 83), p(48, 86))
  farm.game.advance(1)
  farm.step()
  farm.pending({}, true)
  wire(farm.game, p(57, 83), p(57, 86))
  farm.game.advance(1)
  assert.match(farm.step().join(' '), /成長魔法.+ → /)
  farm.finished()
})

test('arcane industry produces real devices and sustains linked production for three days', () => {
  const artifice = drill('artifice')
  artifice.step(resourceView('parts'))
  artifice.place('deviceWorks', industrySites.device)
  artifice.step()
  artifice.pending({}, true)
  artifice.game.advance(15)
  artifice.step()
  artifice.finished()

  const city = drill('industrial-city')
  city.pending({}, true)
  for (const [kind, site] of [
    ['sawmill', industrySites.saw], ['materialsWorks', industrySites.stoneWorks],
    ['partsWorks', industrySites.parts], ['deviceWorks', industrySites.device],
  ]) city.place(kind, site)
  city.game.advance(18)
  city.step()
  city.finished()
})

test('columns of real roads, demolition and a bridge fulfil the road lesson', () => {
  const road = drill('roads')
  road.pending({}, true)
  ok(road.game.roadLine(p(25, 46), p(29, 46), { kind: 'street' }))
  road.step()
  road.pending()
  ok(road.game.demolish([sites.remove]))
  road.step()
  road.pending()
  ok(road.game.roadLine(sites.bridgeNear, sites.bridgeFar, { kind: 'bridge' }))
  road.step()
  road.finished()
})

test('all three private development exercises require zoning and occupancy', () => {
  for (const [id, kind] of [['housing', 'residential'], ['market', 'commercial'], ['industry', 'industrial']]) {
    const lesson = drill(id)
    if (id === 'market') lesson.read()
    lesson.pending()
    ok(lesson.game.zone(occupiedPoints(academyPlots[kind]), kind, 'low'))
    lesson.step()
    lesson.pending()
    lesson.game.advance(90)
    lesson.step()
    if (id === 'industry') lesson.step({ overlay: 'pollution' })
    lesson.finished()
  }
})

test('financial improvement is recorded by the normal monthly accounts, and scenery uses real construction', () => {
  const finances = drill('finances')
  finances.step({ side: 'finances' })
  finances.pending()
  for (const kind of ['residential', 'commercial', 'industrial']) ok(finances.game.setTaxes(kind, 14))
  finances.step()
  finances.pending()
  finances.game.advance(30)
  finances.step()
  finances.finished()

  const scenery = drill('scenery')
  scenery.place('park', sites.park)
  scenery.step()
  scenery.pending({ light: 'day' }, true)
  scenery.step({ light: 'night' })
  scenery.finished()
})

test('essence layers and facility inspections can be visited in any order', () => {
  const essence = drill('essence')
  essence.read()
  essence.pending({ overlay: 'essence-WOOD' })
  essence.pending({ overlay: 'essence-FIRE' })
  essence.step({ overlay: 'essence-WATER' })
  essence.finished()

  const attributes = drill('attributes')
  attributes.read()
  attributes.pending({ side: 'inspect', selected: sites.farm })
  attributes.pending({ side: 'inspect', selected: sites.workshop })
  attributes.inspect(sites.home)
  attributes.finished()
})

test('generation reaches all three attributes and compares two real facilities', () => {
  const generation = drill('generation')
  for (const [kind, point] of [['manaFire', sites.fire], ['manaFire', sites.lowFire], ['manaWater', sites.water], ['manaWood', sites.wood]]) {
    generation.pending()
    generation.place(kind, point)
    generation.step()
  }
  generation.pending()
  generation.game.advance(70)
  generation.step()
  generation.finished()
})

test('the interrupted delivery network and water shortage require working repairs', () => {
  const delivery = drill('delivery')
  delivery.step({ overlay: 'manaNetwork' })
  delivery.pending({}, true)
  wire(delivery.game, sites.pipeStart, sites.pipeEnd)
  delivery.step()
  delivery.step({ overlay: 'manaRange' })
  delivery.finished()

  const shortages = drill('shortages')
  shortages.step({ side: 'magic' })
  shortages.inspect(sites.home)
  shortages.pending()
  shortages.place('manaWater', sites.water)
  shortages.game.advance(60)
  shortages.step()
  shortages.finished()
})

test('a completed action keeps its result until acknowledged, including after reload and on the last step', () => {
  const lesson = lessonById('delivery')
  const game = createAcademyCity(lesson.scenario)
  const initial = { ...blankProgress(), active: beginAttempt(lesson, blankProgress()) }
  const context = (view = {}) => lessonContext(game.state, observation(view))
  const network = progressStep(initial, context({ overlay: 'manaNetwork' }))
  assert.deepEqual(network.active.result, ['魔導管の接続を表示'])

  wire(game, sites.pipeStart, sites.pipeEnd)
  assert.equal(progressStep(network, context()), network)
  const ready = progressStep(network, context(), true)
  assert.equal(ready.active.step, 1)
  assert.equal(ready.active.result, undefined)
  const supplied = progressStep(ready, context())
  assert.equal(supplied.active.step, 2)
  assert.match(supplied.active.result[0], /実習住宅に火と水の魔力が届き/)

  const saved = decodeProgress(JSON.stringify({ ...supplied, snapshot: serializeGame(game.state) }))
  assert.deepEqual(saved.active.result, supplied.active.result)
  assert.ok(resumeState(saved))
  assert.equal(progressStep(saved, context({ overlay: 'manaRange' })), saved)
  const finish = progressStep(progressStep(saved, context(), true), context({ overlay: 'manaRange' }))
  assert.equal(finish.active.status, 'completed')
  assert.equal(finish.completed.delivery, lesson.version)
  const restoredFinish = decodeProgress(JSON.stringify(finish))
  assert.deepEqual(restoredFinish.active.result, ['魔導塔の供給範囲を表示'])
  assert.equal(progressStep(restoredFinish, context(), true).active.result, undefined)
})

test('storage teaches both actual accumulation and release, and priorities permit multiple outcomes', () => {
  const storage = drill('storage')
  storage.place('manaStorage', sites.store)
  storage.step()
  storage.game.advance(60)
  storage.step()
  storage.pending()
  wire(storage.game, sites.pipeCut, sites.pipeCut, true)
  storage.pending()
  storage.game.advance(1)
  storage.step()
  storage.finished()

  for (const category of ['industry', 'food']) {
    const choice = drill('priority')
    choice.read()
    choice.pending()
    ok(choice.game.prioritizeMagic([category, ...defaultPriority.filter(kind => kind !== category)]))
    choice.step()
    choice.finished()
  }
})

test('fusion and pollution respond to interventions in the normal simulation', () => {
  const fusion = drill('fusion')
  fusion.read()
  fusion.pending({ side: 'inspect', selected: sites.workshop })
  fusion.inspect(sites.farm)
  fusion.pending()
  fusion.place('manaWood', sites.wood)
  fusion.game.advance(65)
  fusion.step()
  fusion.finished()

  const environment = drill('environment')
  environment.pending({ overlay: 'pollution' })
  environment.step({ overlay: 'essence-FIRE' })
  environment.pending()
  ok(environment.game.demolish([sites.workshop]))
  environment.game.advance(60)
  environment.step()
  environment.finished()
})

test('all application challenges accept a solution built with regular game actions', () => {
  const budget = drill('practice-budget')
  budget.pending()
  budget.place('manaFire', sites.fire)
  budget.game.advance(65)
  budget.step()
  budget.finished()

  const balance = drill('practice-balance')
  balance.pending()
  balance.place('manaWater', sites.water)
  balance.game.advance(65)
  balance.step()
  balance.finished()

  const reserve = drill('practice-reserve')
  reserve.pending()
  wire(reserve.game, p(42, 62), p(44, 62))
  reserve.game.advance(3)
  reserve.pending()
  reserve.game.advance(1)
  reserve.step()
  reserve.finished()

  const sustainability = drill('practice-sustain')
  sustainability.pending()
  sustainability.place('manaFire', sites.lowFire)
  sustainability.game.advance(65)
  sustainability.step()
  sustainability.finished()

  const compact = drill('practice-compact')
  compact.pending()
  compact.place('manaWater', sites.water)
  compact.place('manaWood', sites.wood)
  compact.game.advance(65)
  compact.step()
  compact.finished()
})

test('waterworks and civic services require actual utilities and road access, with no random incidents', () => {
  const waterworks = drill('waterworks')
  waterworks.place('water', sites.intake)
  waterworks.step()
  waterworks.game.advance(65)
  waterworks.pending()
  ok(waterworks.game.utilityLine(p(39, 34), p(41, 34), 'waterPipe'))
  waterworks.step()
  waterworks.pending()
  waterworks.place('sewage', sites.treatment)
  waterworks.game.advance(65)
  waterworks.step()
  waterworks.pending()
  waterworks.place('waste', sites.waste)
  waterworks.game.advance(65)
  waterworks.step()
  waterworks.finished()

  const civic = drill('civic')
  civic.place('hospital', sites.clinic)
  civic.step()
  civic.place('police', sites.patrol)
  civic.step()
  civic.game.advance(65)
  civic.pending()
  ok(civic.game.roadLine(p(19, 34), p(23, 34), { kind: 'cobble' }))
  civic.step()
  civic.step({ side: 'civic' })
  civic.finished()
  assert.equal(civic.game.state.incidents.totals.medical.created, 0)
  assert.equal(civic.game.state.incidents.totals.crime.created, 0)
})

test('normal saves, academy checkpoints, skip, replay and content versions are independent', async () => {
  const slots = new Map()
  const previous = globalThis.localStorage
  globalThis.localStorage = { getItem: key => slots.get(key) ?? null, setItem: (key, value) => slots.set(key, value) }
  try {
    const normal = new GameSystem(45, 'diorama', 100)
    ok(normal.renameCity('通常都市のセーブ'))
    ok(await saveGame(normal.state))
    const savedCity = slots.get('aoba-city-save-v1')
    const delivery = lessonById('delivery')
    const progress = { ...blankProgress(), completed: { first: 1 }, active: beginAttempt(delivery, blankProgress()) }
    const game = createAcademyCity('brokenGrid')
    wire(game, sites.pipeStart, sites.pipeStart)
    const walkthrough = progressStep(progress, lessonContext(game.state, observation({ overlay: 'manaNetwork' })))
    assert.equal(walkthrough.active.step, 1)
    const practiceTile = p(33, 62)
    wire(game, practiceTile)
    assert.ok(writeProgress(walkthrough, game.state))
    assert.equal(slots.get('aoba-city-save-v1'), savedCity)
    assert.equal((await loadGame()).name, '通常都市のセーブ')
    const loaded = readProgress()
    assert.equal(loaded.active.step, 1)
    assert.deepEqual(loaded.active.result, ['魔導管の接続を表示'])
    assert.ok(tile(academyGame(resumeState(loaded)), practiceTile).powerLine)
    const reset = createAcademyCity(delivery.scenario)
    assert.equal(tile(reset, practiceTile).powerLine, undefined)
    const skipped = skipAttempt(loaded)
    assert.equal(skipped.active.status, 'skipped')
    assert.equal(skipped.active.result, undefined)
    assert.equal(skipped.completed.delivery, undefined)
    assert.equal(lessonStatus(delivery, skipped), 'スキップ')
    assert.equal(lessonStatus({ ...lessonById('first'), version: 2 }, skipped), '更新あり')
    const replay = { ...skipped, active: beginAttempt(lessonById('first'), skipped) }
    assert.equal(replay.active.step, 0)
    assert.equal(replay.completed.first, 1)
    assert.ok(slots.get(ACADEMY_STORAGE_KEY))
    assert.deepEqual(decodeProgress('{invalid'), blankProgress())
  } finally {
    if (previous) globalThis.localStorage = previous
    else delete globalThis.localStorage
  }
})

test('the encyclopedia indexes definitions, costs, and playable academy deep links', () => {
  const [furnace] = searchBook('火の炉', '施設')
  assert.equal(furnace.id, 'manaFire')
  assert.equal(furnace.facts.find(([label]) => label === '建設費')[1], `${FACILITIES.manaFire.cost.toLocaleString('ja-JP')} G`)
  assert.equal(searchBook('ＦＩＲＥ', '属性魔法')[0].id, 'FIRE')
  assert.equal(bookIdForBuilding('industrial', 'low', 1), 'smithy')
  assert.equal(searchBook('明らかに存在しない用語').length, 0)
  assert.ok(bookEntries.every(entry => !entry.lesson || lessonById(entry.lesson)))
})
