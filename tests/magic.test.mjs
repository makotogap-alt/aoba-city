import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, appType: 'custom', server: { middlewareMode: true, ws: false } })
after(() => vite.close())
const { GameSystem } = await vite.ssrLoadModule('/src/sim/GameSystem.ts')
const { createExampleCity } = await vite.ssrLoadModule('/src/sim/ExampleCity.ts')
const { activeAttributes, defaultPriority } = await vite.ssrLoadModule('/src/sim/MagicConfig.ts')
const { advanceMagic, fusionFulfillment, magicSnapshot } = await vite.ssrLoadModule('/src/sim/MagicSystem.ts')
const { manaCapacity, readDeposit } = await vite.ssrLoadModule('/src/sim/ManaResources.ts')
const { utilityTopology } = await vite.ssrLoadModule('/src/sim/UtilityTopology.ts')
const { deserializeGame, serializeGame } = await vite.ssrLoadModule('/src/sim/SaveSystem.ts')
const { utilityNetwork } = await vite.ssrLoadModule('/src/sim/UtilitySystem.ts')
const { advancePollution } = await vite.ssrLoadModule('/src/sim/PollutionSystem.ts')

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`)

function fixture(express = true) {
  const game = new GameSystem(7284, 'diorama', 100)
  for (const tile of game.state.map.tiles) {
    Object.assign(tile, { terrain: 'grass', elevation: 7, forest: 0 })
    delete tile.road
  }
  assert.ok(game.roadLine({ x: 12, y: 50 }, { x: 89, y: 50 }, { kind: 'street' }).ok)
  if (express) place(game, 'residential', 80, { density: 'high', occupants: 64 })
  for (const kind of activeAttributes) game.state.magic.concentrations[kind].fill(80)
  return game
}

function place(game, kind, x, { y = 51, density = 'low', occupants = 0, variant } = {}) {
  const result = game.place({ x, y }, kind, density)
  assert.ok(result.ok, result.message)
  const building = game.state.buildings.at(-1)
  building.readyAt = game.state.day
  building.occupants = occupants
  if (variant !== undefined) building.variant = variant
  game.state.revision++
  return building
}

function wire(game, x, end, remove = false, y = 50, endY = y) {
  const result = game.utilityLine({ x, y }, { x: end, y: endY }, 'powerLine', remove)
  assert.ok(result.ok, result.message)
  return result
}

function at(game, building) { return magicSnapshot(game.state).buildings.get(building.id) }

test('seeded terrain gives rich water and woods while fire output depends on local concentration and workers', () => {
  const state = new GameSystem(7284, 'diorama', 100).state
  const other = new GameSystem(7284, 'diorama', 100).state
  assert.deepEqual(state.magic.concentrations, other.magic.concentrations)
  assert.ok(state.map.tiles.some((tile, index) => tile.terrain === 'water' && state.magic.concentrations.WATER[index] >= 72))
  assert.ok(state.map.tiles.some((tile, index) => tile.terrain === 'forest' && state.magic.concentrations.WOOD[index] >= 87))
  for (const field of Object.values(state.magic.concentrations)) assert.ok(field.every(value => value <= 100))

  const rich = fixture()
  const poor = fixture()
  poor.state.magic.concentrations.FIRE.fill(14)
  const vacant = fixture(false)
  for (const game of [rich, poor, vacant]) { place(game, 'manaFire', 20); wire(game, 19, 24); game.advance(1) }
  close(magicSnapshot(rich.state).attributes.FIRE.generated, 80)
  close(magicSnapshot(poor.state).attributes.FIRE.generated, 14)
  close(magicSnapshot(vacant.state).attributes.FIRE.generated, 0)
})

test('all three sources travel in one conduit, and overlapping towers count a lot only once', () => {
  const game = fixture()
  place(game, 'manaFire', 18)
  place(game, 'manaWater', 24)
  place(game, 'manaWood', 30)
  const tower = place(game, 'manaTower', 38)
  place(game, 'manaTower', 43)
  const house = place(game, 'residential', 41)
  const farm = place(game, 'magicFarm', 46)
  const outside = place(game, 'residential', 56)
  wire(game, 17, 57)
  game.advance(1)
  const snapshot = magicSnapshot(game.state)
  close(snapshot.attributes.FIRE.generated, 80)
  close(snapshot.attributes.WATER.generated, 80)
  close(snapshot.attributes.WOOD.generated, 64)
  assert.deepEqual(at(game, house).received, { FIRE: 1, WATER: 2 })
  // The farm now takes optional fire for life-heat. Its overlapping towers still count it only once.
  const fireDemand = at(game, house).demand.FIRE + at(game, farm).demand.FIRE
  close(snapshot.networks[0].attributes.FIRE.demand, fireDemand)
  close(snapshot.attributes.FIRE.consumed, fireDemand)
  assert.equal(at(game, house).network, at(game, tower).network)
  assert.equal(at(game, outside).network, undefined)
  close(at(game, outside).utilityPower, 0)
  close(at(game, farm).operation, 1)
  close(snapshot.food, 42)
})

test('diagonal construction, shared component caching and removal use the normal utilities tool', () => {
  const game = fixture()
  const diagonal = wire(game, 23, 27, false, 46, 50)
  assert.equal(diagonal.cost, 5 * 15)
  const topology = utilityTopology(game.state.map, 'powerLine')
  const id = topology.ids[46 * 100 + 23]
  assert.equal(topology.ids[50 * 100 + 27], id)
  assert.ok(game.setTaxes('commercial', 11).ok)
  assert.equal(utilityTopology(game.state.map, 'powerLine'), topology)
  wire(game, 25, 25, true, 48)
  const split = utilityTopology(game.state.map, 'powerLine')
  assert.notEqual(split, topology)
  assert.notEqual(split.ids[46 * 100 + 23], split.ids[50 * 100 + 27])
})

test('disconnected or out-of-range facilities cannot consume a different network’s output', () => {
  const game = fixture()
  place(game, 'manaFire', 20)
  place(game, 'manaTower', 39)
  const shop = place(game, 'commercial', 43, { variant: 1 })
  const remote = place(game, 'commercial', 56, { variant: 1 })
  wire(game, 19, 57)
  game.advance(1)
  close(at(game, shop).received.FIRE, 2)
  close(at(game, remote).received.FIRE ?? 0, 0)
  wire(game, 32, 32, true)
  const immediately = magicSnapshot(game.state)
  assert.equal(immediately.actual, false)
  assert.equal(immediately.networks.length, 2)
  close(at(game, shop).received.FIRE ?? 0, 0)
  game.advance(1)
  close(at(game, shop).received.FIRE ?? 0, 0)
})

test('medical priority, proportional allocation and player reordering govern shortages', () => {
  const game = fixture()
  game.state.magic.concentrations.FIRE.fill(2)
  place(game, 'manaFire', 22)
  place(game, 'manaTower', 39)
  const hospital = place(game, 'hospital', 36)
  const house1 = place(game, 'residential', 42)
  const house2 = place(game, 'residential', 43)
  const shop = place(game, 'industrial', 45, { variant: 1 })
  wire(game, 21, 48)
  game.advance(1)
  close(at(game, hospital).received.FIRE, 1)
  close(at(game, house1).received.FIRE, .5)
  close(at(game, house2).received.FIRE, .5)
  close(at(game, shop).received.FIRE, 0)
  assert.ok(game.prioritizeMagic(['industry', ...defaultPriority.filter(kind => kind !== 'industry')]).ok)
  assert.equal(game.prioritizeMagic(['industry', 'housing']).ok, false)
  game.advance(1)
  assert.ok(at(game, shop).received.FIRE > 0)
  close(at(game, hospital).received.FIRE, 0)
})

test('surplus storage is bounded, releases only into its own network and never repeats a day', () => {
  const game = fixture()
  place(game, 'manaFire', 23)
  const warehouse = place(game, 'manaStorage', 37)
  place(game, 'manaTower', 42)
  const home = place(game, 'residential', 46)
  wire(game, 22, 50)
  game.advance(1)
  const initial = warehouse.manaStock.FIRE
  assert.ok(initial > 70)
  const before = JSON.stringify(game.state.magic.deposits)
  assert.equal(advanceMagic(game.state).size, 0)
  assert.equal(JSON.stringify(game.state.magic.deposits), before)
  close(warehouse.manaStock.FIRE, initial)

  wire(game, 32, 32, true)
  game.advance(1)
  close(magicSnapshot(game.state).attributes.FIRE.released, 1)
  close(at(game, home).received.FIRE, 1)
  close(warehouse.manaStock.FIRE, initial - 1)
  wire(game, 40, 40, true)
  game.advance(1)
  close(at(game, home).received.FIRE ?? 0, 0)
  close(warehouse.manaStock.FIRE, initial - 1)

  wire(game, 32, 32)
  for (let day = 0; day < 10; day++) game.advance(1)
  close(warehouse.manaStock.FIRE, 500)
  const balance = magicSnapshot(game.state).attributes.FIRE
  close(balance.supply, balance.consumed + balance.charged + balance.excess)
  assert.ok(game.demolish([{ x: warehouse.x, y: warehouse.y }]).ok)
  close(magicSnapshot(game.state).attributes.FIRE.stored, 0)
})

test('an attribute shortage limits fusions, with fallback output for an ordinary farm', () => {
  const game = fixture()
  place(game, 'manaFire', 19)
  place(game, 'manaWater', 26)
  place(game, 'manaTower', 40)
  const ordinary = place(game, 'farm', 36)
  const enchanted = place(game, 'magicFarm', 44)
  wire(game, 18, 49)
  game.advance(1)
  close(magicSnapshot(game.state).attributes.WOOD.supply, 0)
  close(at(game, enchanted).food, 0)
  assert.ok(at(game, ordinary).food > 0)
  close(fusionFulfillment('steam', { FIRE: 12, WATER: 10 }, { FIRE: 12, WATER: 6 }), .6)
  close(fusionFulfillment('lifeHeat', { FIRE: 12, WOOD: 5 }, { FIRE: 12, WOOD: 2.5 }), .5)
  place(game, 'manaWood', 31)
  game.advance(1)
  assert.ok(at(game, enchanted).food > 0)
  close(at(game, enchanted).fusion.fulfillment, 1)
})

test('harvest and regeneration use finite tile stocks and environmental impacts track activity', () => {
  const game = fixture()
  place(game, 'manaFire', 18)
  place(game, 'manaWater', 24)
  place(game, 'manaWood', 30)
  place(game, 'manaTower', 40)
  const workshop = place(game, 'industrial', 44, { variant: 1 })
  const garden = place(game, 'park', 46)
  wire(game, 17, 48)
  const magic = game.state.magic
  const index = (x, y) => y * 100 + x
  for (const [kind, left, right] of [['WATER', 21, 28], ['WOOD', 29, 36]]) {
    magic.concentrations[kind].fill(0)
    const stock = magic.deposits[kind] = {}
    for (let x = left; x <= right; x++) {
      const site = index(x, 56)
      Object.assign(game.state.map.tiles[site], { terrain: kind === 'WATER' ? 'water' : 'forest', forest: .8 })
      magic.concentrations[kind][site] = 80
      stock[site] = { remaining: 2, day: 0 }
    }
  }
  game.state.map.tiles[index(47, 52)].pollution = .20
  game.state.revision++
  game.state.day++
  const effects = advanceMagic(game.state)
  assert.ok(effects.get(index(workshop.x, workshop.y)).pollution > 0)
  assert.ok(effects.get(index(garden.x + 1, garden.y + 1)).pollution < 0)
  advancePollution(game.state, effects)
  assert.ok(game.state.map.tiles[index(workshop.x, workshop.y)].pollution > 0)
  assert.ok(game.state.map.tiles[index(garden.x + 1, garden.y + 1)].pollution < .20)
  assert.ok(game.state.map.tiles[index(24, 56)].pollution > 0)
  assert.ok(game.state.map.tiles[index(31, 56)].forest < .8)
  for (const kind of activeAttributes) {
    const sites = Object.entries(magic.deposits[kind])
    assert.ok(sites.length > 0)
    for (const [key, value] of sites) {
      const cap = manaCapacity(kind, magic.concentrations[kind][key])
      assert.ok(value.remaining >= 0 && value.remaining <= cap)
      const future = readDeposit(magic, kind, Number(key), game.state.day + 1000).remaining
      if (kind === 'FIRE') close(future, value.remaining)
      else close(future, cap)
    }
  }
})

test('v3 round trip retains concentrations, depletion, pipes, facilities, storage and order', () => {
  const game = fixture()
  place(game, 'manaFire', 24)
  place(game, 'manaTower', 37)
  const store = place(game, 'manaStorage', 42)
  wire(game, 23, 48)
  const priority = [...defaultPriority].reverse()
  assert.ok(game.prioritizeMagic(priority).ok)
  game.advance(1)
  const save = serializeGame(game.state)
  assert.equal(JSON.parse(save).version, 3)
  const restored = deserializeGame(save)
  assert.ok(restored)
  assert.deepEqual(restored.magic, game.state.magic)
  assert.deepEqual(restored.buildings.find(b => b.id === store.id).manaStock, store.manaStock)
  assert.ok(restored.map.tiles[50 * 100 + 30].powerLine)
  const resumed = new GameSystem(restored)
  resumed.advance(1)
  assert.ok(magicSnapshot(resumed.state).attributes.FIRE.stored > store.manaStock.FIRE)
  const invalid = JSON.parse(save)
  invalid.state.buildings.find(b => b.id === store.id).manaStock.FIRE = -1
  assert.equal(deserializeGame(JSON.stringify(invalid)), null)
})

test('both legacy save formats open and the original conventional utilities work', () => {
  const game = fixture()
  const source = place(game, 'power', 23)
  const home = place(game, 'residential', 32)
  wire(game, source.x, home.x)
  close(utilityNetwork(game.state).at(home).power, 1)
  for (const version of [1, 2]) {
    const state = version === 2 ? JSON.parse(serializeGame(game.state)).state : { ...game.state }
    const legacy = { version, state }
    delete state.magic
    const parsed = deserializeGame(JSON.stringify(legacy))
    assert.ok(parsed)
    assert.equal(parsed.buildings.length, game.state.buildings.length)
    assert.ok(parsed.magic.concentrations.FIRE instanceof Uint8Array)
    close(utilityNetwork(new GameSystem(parsed).state).at(home).power, 1)
  }
})

test('the live example exercises production, delivery, reserves, farms and monthly bookkeeping', () => {
  const game = createExampleCity()
  const { state } = game
  const snapshot = magicSnapshot(state)
  for (const kind of activeAttributes) {
    assert.ok(snapshot.attributes[kind].generated > 0)
    assert.ok(snapshot.attributes[kind].consumed > 0)
    assert.ok(snapshot.attributes[kind].stored > 0)
  }
  assert.ok(snapshot.food > 0 && state.metrics.population > 2500)
  assert.ok(state.history.length > 0 && Number.isFinite(state.metrics.monthBalance))
})
