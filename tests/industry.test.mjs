import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, appType: 'custom', server: { middlewareMode: true, ws: false } })
after(() => vite.close())
const { GameSystem } = await vite.ssrLoadModule('/src/sim/GameSystem.ts')
const { FACILITIES } = await vite.ssrLoadModule('/src/sim/config.ts')
const { activeAttributes } = await vite.ssrLoadModule('/src/sim/MagicConfig.ts')
const { magicSnapshot } = await vite.ssrLoadModule('/src/sim/MagicSystem.ts')
const { PRODUCTION_RECIPES } = await vite.ssrLoadModule('/src/sim/IndustryConfig.ts')
const { inventorySnapshot, roadDistrict } = await vite.ssrLoadModule('/src/sim/IndustryInventory.ts')
const { setDepot } = await vite.ssrLoadModule('/src/sim/IndustryState.ts')
const { advanceIndustry, productionMagic } = await vite.ssrLoadModule('/src/sim/IndustrySystem.ts')
const { readResource, setResourceSite } = await vite.ssrLoadModule('/src/sim/ResourceMap.ts')
const { deserializeGame, serializeGame } = await vite.ssrLoadModule('/src/sim/SaveSystem.ts')
const { industryLabor, workforceCount } = await vite.ssrLoadModule('/src/sim/Workforce.ts')

const p = (x, y = 50) => ({ x, y })
const ok = result => assert.ok(result.ok, result.message)
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`)
const report = (game, building) => game.state.industry.reports[building.id]
const totals = game => inventorySnapshot(game.state).totals()
const lasts = game => game.state.industry.history.at(-1)

function fixture(stock = {}, residents = 5) {
  const game = new GameSystem(7284, 'diorama', 100, { incidents: false })
  game.state.funds = 100_000
  for (const tile of game.state.map.tiles) {
    Object.assign(tile, { terrain: 'grass', elevation: 0, forest: 0 })
    delete tile.road
  }
  game.state.terrainRevision++
  ok(game.roadLine(p(12), p(88), { kind: 'street' }))
  setDepot(game.state, p(12), stock)
  for (const [index] of Array.from({ length: residents }).entries()) {
    place(game, 'residential', p(65 + index * 4, 51), { density: 'high', occupants: 40 })
  }
  for (const kind of activeAttributes) game.state.magic.concentrations[kind].fill(85)
  return game
}

function place(game, kind, point, { density = 'low', occupants = 0, ready = true } = {}) {
  ok(game.place(point, kind, density))
  const building = game.state.buildings.at(-1)
  if (ready) building.readyAt = game.state.day
  building.occupants = occupants
  game.state.revision++
  return building
}

test('seeded forests, riverbanks and ore keep independent physical deposits across saves', () => {
  const { state } = new GameSystem(7284, 'diorama', 100)
  const reopened = deserializeGame(serializeGame(state))
  assert.ok(reopened)
  const forest = state.map.tiles.findIndex(tile => tile.terrain === 'forest')
  const water = state.map.tiles.findIndex(tile => tile.terrain === 'water')
  const ore = state.map.tiles.findIndex((_, i) => readResource(state, 'ore', i).quality > 0)
  assert.ok(forest >= 0 && water >= 0 && ore >= 0)
  assert.ok(readResource(state, 'timber', forest).quality >= 72)
  assert.equal(readResource(state, 'timber', water).quality, 0)
  for (const [kind, index] of [['timber', forest], ['ore', ore], ['waterCrystal', water]]) {
    assert.deepEqual(readResource(state, kind, index), readResource(reopened, kind, index))
  }
})

test('two mines share a tile without double extraction, and forests regrow after production is stopped', () => {
  const game = fixture()
  const a = place(game, 'ironMine', p(20, 51))
  const b = place(game, 'ironMine', p(24, 51))
  const tree = place(game, 'loggingCamp', p(38, 51))
  const ore = p(23, 53), timber = p(40, 54)
  setResourceSite(game.state, ore, 'ore', 7)
  setResourceSite(game.state, timber, 'timber', 70)
  game.advance(1)
  close(report(game, a).output.ore, 3.5)
  close(report(game, b).output.ore, 3.5)
  const remaining = () => readResource(game.state, 'timber', timber.y * 100 + timber.x).remaining
  const available = remaining()
  assert.ok(available < 70)
  ok(game.configureProduction(tree.id, 'stopped'))
  game.advance(2)
  assert.equal(readResource(game.state, 'ore', ore.y * 100 + ore.x).remaining, 0)
  assert.equal(report(game, a).rate, 0)
  assert.ok(report(game, a).constraints.some(item => item.kind === 'deposit'))
  assert.ok(remaining() > available && remaining() <= 70)
  assert.equal(report(game, tree).pollution, 0)
  assert.equal(lasts(game).made.timber, undefined)
})

test('shared input is apportioned independently of order, and a second update cannot replay the day', () => {
  const yields = []
  for (const positions of [[20, 24], [24, 20]]) {
    const game = fixture({ timber: 20 })
    const mills = positions.map(x => place(game, 'sawmill', p(x, 51)))
    const funds = game.state.funds
    game.advance(1)
    for (const mill of mills) {
      close(report(game, mill).output.planks, 7.5)
      close(report(game, mill).input.timber, 10)
      assert.ok(report(game, mill).constraints.some(item => item.kind === 'input'))
    }
    close(totals(game).amount.planks, 15)
    assert.equal(totals(game).amount.timber, undefined)
    assert.equal(game.state.funds, funds)
    const before = serializeGame(game.state)
    advanceIndustry(game.state, magicSnapshot(game.state), new Map())
    game.advance(0)
    assert.equal(serializeGame(game.state), before)
    yields.push(lasts(game).made)
  }
  assert.deepEqual(yields[0], yields[1])
})

test('food recipes consume their two inputs proportionally, feed nearby homes and respond to operating mode', () => {
  const game = fixture({ planks: 15, grain: 30, vegetables: 10 })
  const works = place(game, 'foodWorks', p(32, 51))
  // Finish construction and get a daily report using only the available vegetables.
  game.advance(1)
  close(report(game, works).input.grain, 15)
  close(report(game, works).input.vegetables, 10)
  close(report(game, works).output.food, 20)
  assert.ok(lasts(game).meals >= 20 && lasts(game).foodDemand >= lasts(game).meals)
  assert.equal(game.state.metrics.maintenance, 77 * 2 + FACILITIES.foodWorks.upkeep)
  ok(game.configureProduction(works.id, 'stopped'))
  game.advance(1)
  assert.equal(report(game, works).pollution, 0)
  assert.deepEqual(report(game, works).input, {})
  assert.deepEqual(report(game, works).output, {})

  const millGame = fixture({ timber: 200 })
  const mill = place(millGame, 'sawmill', p(32, 51))
  ok(millGame.configureProduction(mill.id, 'economy'))
  millGame.advance(1)
  close(report(millGame, mill).output.planks, 18)
  ok(millGame.configureProduction(mill.id, 'high'))
  millGame.advance(1)
  close(report(millGame, mill).output.planks, 37.5)
  close(report(millGame, mill).input.timber, 50)
})

test('a disconnected industry cannot use the depot, and a rebuilt road restores its materials', () => {
  const game = fixture({ timber: 120 })
  const mill = place(game, 'sawmill', p(50, 51))
  ok(game.demolish([p(37), p(38)]))
  assert.notEqual(roadDistrict(game.state, p(12)), roadDistrict(game.state, mill.entrance))
  game.advance(1)
  assert.equal(report(game, mill).rate, 0)
  close(totals(game).amount.timber, 120)
  ok(game.roadLine(p(37), p(38), { kind: 'street' }))
  game.advance(1)
  close(report(game, mill).output.planks, 30)
  close(totals(game).amount.timber, 80)
})

test('capacity limits preclude resource loss, and demolition leaves stock on the access road', () => {
  const game = fixture({ timber: 240 })
  const logger = place(game, 'loggingCamp', p(20, 51))
  const point = p(21, 54)
  setResourceSite(game.state, point, 'timber', 80)
  game.state.industry.stores['b' + logger.id] = { anchor: logger.entrance, stock: { timber: 150 } }
  game.advance(1)
  const index = point.y * 100 + point.x
  assert.equal(readResource(game.state, 'timber', index).remaining, 80)
  assert.equal(report(game, logger).rate, 0)
  assert.ok(report(game, logger).constraints.some(item => item.kind === 'storage'))
  const warehouse = place(game, 'warehouse', p(24, 51))
  game.advance(1)
  assert.ok(report(game, logger).output.timber > 0)
  const stored = totals(game).amount.timber
  assert.ok(game.state.industry.stores['b' + warehouse.id].stock.timber > 0)
  ok(game.demolish([p(24, 51)]))
  close(totals(game).amount.timber, stored)
})

test('construction reserves materials atomically, restores them on cancellation, and preserves saves', () => {
  const game = fixture({ stone: 15 })
  const cash = game.state.funds
  assert.equal(game.place(p(20, 51), 'smelter', 'low').ok, false)
  assert.equal(game.state.funds, cash)
  close(totals(game).amount.stone, 15)
  setDepot(game.state, p(12), { stone: 70, planks: 20 })
  game.state.revision++
  const planned = place(game, 'smelter', p(20, 51), { ready: false })
  assert.deepEqual(planned.reservedMaterials, { stone: 25 })
  close(totals(game).amount.stone, 45)

  let reopened = deserializeGame(serializeGame(game.state))
  assert.ok(reopened)
  assert.deepEqual(reopened.buildings.find(item => item.id === planned.id).reservedMaterials, { stone: 25 })
  assert.deepEqual(reopened.industry.stores, game.state.industry.stores)
  ok(game.demolish([p(20, 51)]))
  close(totals(game).amount.stone, 70)

  const completed = place(game, 'smelter', p(20, 51), { ready: false })
  game.advance(15)
  assert.equal(completed.reservedMaterials, undefined)
  close(lasts(game).used.stone, 25)
  const payload = JSON.parse(serializeGame(game.state))
  delete payload.state.industry
  reopened = deserializeGame(JSON.stringify(payload))
  assert.ok(reopened)
  assert.equal(reopened.industry.history.length, 0)
  assert.equal(reopened.industry.stores.depot.stock.stone, 70)
  assert.equal(reopened.buildings.at(-1).kind, completed.kind)
})

test('insufficient required magic stops production and worker assignments never exceed the common pool', () => {
  const game = fixture({ iron: 100, planks: 80, fireCrystal: 30 }, 1)
  const burner = place(game, 'manaFire', p(20, 51))
  const tower = place(game, 'manaTower', p(28, 51))
  const parts = place(game, 'partsWorks', p(33, 51))
  const mills = [place(game, 'sawmill', p(38, 51)), place(game, 'sawmill', p(43, 51))]
  ok(game.utilityLine(p(19), p(32), 'powerLine'))
  game.advance(1)
  assert.ok(report(game, parts).received.FIRE > 0)
  assert.ok(report(game, parts).output.parts > 0)
  assert.ok(report(game, parts).workers < PRODUCTION_RECIPES.parts.workers)
  const magic = magicSnapshot(game.state)
  const labor = industryLabor(game.state, magic.workersAssigned)
  assert.ok(magic.workersAssigned + labor.assigned <= workforceCount(game.state))
  assert.ok(game.state.metrics.employed <= workforceCount(game.state))
  for (const mill of mills) assert.ok(report(game, mill).constraints.some(item => item.kind === 'workers'))
  assert.equal(magic.buildings.get(burner.id).network, magic.buildings.get(tower.id).network)
  ok(game.utilityLine(p(25), p(26), 'powerLine', true))
  game.advance(1)
  assert.equal(report(game, parts).rate, 0)
  assert.deepEqual(report(game, parts).input, {})
  assert.ok(report(game, parts).constraints.some(item => item.kind === 'magic' && item.attribute === 'FIRE'))
})

test('partial supply applies each fusion once, by its least-supplied attribute and the common bonus cap', () => {
  const actual = productionMagic(PRODUCTION_RECIPES.iron, { demand: { FIRE: 15, WATER: 6 }, received: { FIRE: 15, WATER: 3 } })
  close(actual.fusion, .5)
  close(actual.bonus, .5 + .3 * .5)
  const farm = productionMagic(PRODUCTION_RECIPES.grain, { demand: { FIRE: 2, WATER: 3, WOOD: 2 }, received: { FIRE: 2, WATER: 3, WOOD: 1 } })
  close(farm.fusionRates.growth, .5)
  close(farm.fusionRates.lifeHeat, .5)
  close(farm.bonus, .3 + .2 * .5 + .3 * .5 + .1 * .5)
  const devices = productionMagic(PRODUCTION_RECIPES.devices, { demand: { FIRE: 10, WATER: 8, WOOD: 8 }, received: { FIRE: 10, WOOD: 8 } })
  assert.equal(devices.required, 0)
})

test('batched and individually advanced days give identical production and saved states', () => {
  const single = fixture({ timber: 120 })
  place(single, 'sawmill', p(24, 51))
  const batched = new GameSystem(deserializeGame(serializeGame(single.state)), 'diorama', 100, { incidents: false })
  // Construction on the restored state advances cache revisions only.
  single.state.revision = batched.state.revision
  single.state.terrainRevision = batched.state.terrainRevision
  for (let i = 0; i < 4; i++) single.advance(1)
  batched.advance(4)
  assert.deepEqual(batched.state.industry, single.state.industry)
  assert.deepEqual(deserializeGame(serializeGame(batched.state)).industry, batched.state.industry)
})
