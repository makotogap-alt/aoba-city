import type { Density, FacilityKind, RoadKind, ScenicKind, ZoneKind } from './types'

type Coordinate = readonly [x: number, y: number]
type Route = readonly [RoadKind, Coordinate, Coordinate, ...Coordinate[]]
type Block = { kind: ZoneKind; density: Exclude<Density, 'auto'> }
type Grid = { columns: readonly number[]; rows: readonly number[]; blocks: ReadonlyArray<ReadonlyArray<Block | null>> }
type CivicSite = readonly [FacilityKind, string, Coordinate]
type Landmark = readonly [ScenicKind | 'farm', string, Coordinate, Coordinate]

const houses: Block = { kind: 'residential', density: 'low' }
const apartments: Block = { kind: 'residential', density: 'medium' }
const condos: Block = { kind: 'residential', density: 'high' }
const shops: Block = { kind: 'commercial', density: 'low' }
const offices: Block = { kind: 'commercial', density: 'medium' }
const towers: Block = { kind: 'commercial', density: 'high' }
const workshops: Block = { kind: 'industrial', density: 'low' }
const industry: Block = { kind: 'industrial', density: 'medium' }

export const exampleDistricts = [
  { name: '月鏡湖畔', center: { x: 16, y: 18 }, label: { name: '湖畔', x: 10, y: 16 } },
  { name: '北丘学園地区', center: { x: 63, y: 15 }, label: { name: '北丘', x: 63, y: 4 } },
  { name: '古森の村', center: { x: 12, y: 54 } },
  { name: 'ルーン中央', center: { x: 49, y: 46 }, label: { name: 'ルーン中央', x: 51, y: 31 } },
  { name: 'ルーン港・灯塔島', center: { x: 83, y: 35 }, label: { name: 'ルーン港', x: 83, y: 42 } },
  { name: '銀枝川南の街', center: { x: 29, y: 85 }, label: { name: '南岸', x: 30, y: 79 } },
  { name: '南浜の炉工房', center: { x: 71, y: 87 }, label: { name: '南浜', x: 73, y: 77 } },
  { name: '南浜の魔導網', center: { x: 62, y: 83 } },
]

export const streetGrids: readonly Grid[] = [
  // Low houses, gardens and a market around the lake road.
  { columns: [6, 12, 18, 24], rows: [5, 10, 15], blocks: [
    [houses, null, houses],
    [houses, houses, shops],
  ] },
  // A campus and neighbourhood shops separate the residential blocks.
  { columns: [45, 53, 61, 69, 76], rows: [6, 13, 19, 25], blocks: [
    [houses, null, houses, apartments],
    [houses, shops, apartments, offices],
    [null, apartments, houses, houses],
  ] },
  // Towers concentrate around the two main avenues.
  { columns: [34, 41, 48, 55, 62, 68], rows: [33, 39, 46, 53, 59], blocks: [
    [houses, apartments, null, offices, houses],
    [apartments, offices, towers, offices, shops],
    [shops, condos, towers, condos, offices],
    [houses, apartments, offices, null, apartments],
  ] },
  // A small settlement on the forest edge, with farmland behind it.
  { columns: [6, 13, 19], rows: [55, 61], blocks: [[houses, houses]] },
  // A quieter south bank with local shops along its main road.
  { columns: [8, 16, 23, 31, 39, 47], rows: [81, 88, 95], blocks: [
    [houses, houses, shops, apartments, houses],
    [null, houses, apartments, shops, houses],
  ] },
  // Freight and utilities occupy the coast beyond the pond.
  { columns: [64, 70, 77], rows: [81, 86, 91, 96], blocks: [
    [industry, workshops],
    [industry, null],
    [null, industry],
  ] },
]

export const connectingRoads: readonly Route[] = [
  ['avenue', [0, 10], [28, 10]],
  ['street', [24, 15], [28, 15]],
  ['street', [6, 15], [4, 19], [4, 27], [8, 32], [15, 34], [22, 34]],
  ['street', [15, 34], [15, 38], [18, 40], [23, 40]],
  ['street', [22, 31], [21, 25], [23, 22]],
  ['avenue', [26, 13], [76, 13]],
  ['street', [76, 13], [80, 13], [80, 8]],
  ['street', [76, 19], [80, 19]],
  ['street', [34, 13], [37, 20], [41, 24], [41, 33]],
  ['avenue', [48, 13], [48, 62]],
  ['avenue', [23, 46], [68, 46]],
  ['arcane', [48, 39], [48, 58]],
  ['cobble', [34, 46], [34, 59]],
  ['street', [27, 49], [34, 49]],
  ['street', [23, 53], [34, 53]],
  ['street', [3, 55], [23, 55]],
  ['street', [6, 61], [3, 63]],
  ['street', [19, 61], [21, 64], [27, 64]],
  ['street', [23, 41], [34, 41]],
  ['street', [29, 41], [29, 53]],
  ['street', [68, 33], [73, 33], [73, 35]],
  ['avenue', [68, 39], [70, 39], [73, 36], [73, 35]],
  ['bridge', [73, 35], [84, 35]],
  ['street', [84, 35], [94, 35]],
  ['street', [90, 32], [90, 37], [91, 39], [92, 39]],
  ['street', [90, 32], [93, 32]],
  ['street', [68, 53], [69, 56], [69, 63], [66, 66], [62, 66]],
  ['street', [62, 59], [62, 66]],
  ['bridge', [48, 62], [48, 73]],
  ['avenue', [48, 73], [48, 81]],
  ['street', [28, 76], [37, 76], [48, 76]],
  ['avenue', [8, 81], [79, 81]],
  ['street', [9, 81], [5, 84], [5, 91], [8, 95]],
  ['street', [47, 95], [49, 94], [64, 94]],
  ['street', [64, 81], [67, 78], [73, 78]],
]

// A few irregular lots between the main grids and along the island promenade.
export const streetfronts = [
  { x: 5, y: 19, width: 2, height: 8, block: houses },
  { x: 21, y: 18, width: 5, height: 7, block: houses },
  { x: 25, y: 42, width: 8, height: 4, block: shops },
  { x: 25, y: 47, width: 8, height: 6, block: houses },
  { x: 69, y: 34, width: 4, height: 5, block: shops },
  { x: 89, y: 33, width: 7, height: 6, block: houses },
  { x: 40, y: 74, width: 7, height: 3, block: houses },
]

export const civicSites: readonly CivicSite[] = [
  ['school', '月鏡学び舎', [15, 11]], ['park', '湖畔公園', [12, 14]],
  ['hospital', '月鏡診療所', [22, 11]], ['police', '月鏡交番', [19, 14]],
  ['school', '北丘学園', [54, 13]], ['park', '北丘の庭', [62, 7]],
  ['hospital', '北丘総合診療所', [63, 18]], ['police', '北丘衛兵詰所', [69, 12]],
  ['hospital', 'ルーン市民診療所', [49, 47]], ['police', 'ルーン中央衛兵詰所', [53, 46]],
  ['fire', '中央消火隊詰所', [45, 47]], ['park', '中央公園', [55, 54]],
  ['school', 'ルーン中央学び舎', [34, 54]], ['hospital', '湾岸診療所', [68, 35]],
  ['police', 'ルーン港交番', [72, 36]], ['park', '海峡公園', [91, 36]],
  ['park', '古森の村公園', [14, 53]], ['park', '河口公園', [64, 64]],
  ['hospital', '銀枝川南診療所', [32, 84]], ['police', '南岸衛兵詰所', [31, 90]],
  ['school', '南岸学び舎', [24, 89]], ['park', '南岸緑地', [10, 89]],
  ['school', '川南第二学び舎', [41, 88]], ['fire', '南浜消火隊詰所', [70, 83]],
  ['waste', '南浜再生炉', [72, 91]], ['waste', 'ルーン西部処理場', [4, 64]],
  ['waste', '北部再生炉', [38, 14]], ['waste', '河口再生炉', [61, 62]],
  ['power', '北部魔導塔', [38, 11]], ['power', '北丘魔導塔', [74, 7]],
  ['power', '古森魔導塔', [21, 57]], ['power', '中央変電地区', [31, 39]],
  ['power', '河口魔導塔', [64, 60]], ['power', '銀枝川南魔導塔', [48, 78]],
  ['power', '南浜汽力魔導塔', [74, 88]], ['power', '南岸魔導塔', [18, 92]],
  ['power', '湖畔魔導塔', [23, 7]], ['power', '北丘第二魔導塔', [58, 20]],
  ['power', 'ルーン東魔導塔', [70, 59]], ['power', 'ルーン西魔導塔', [30, 43]],
  ['power', '南西部魔導塔', [6, 84]], ['power', '南浜第二魔導塔', [65, 96]],
  ['sewage', '河口浄化庭園', [63, 65]], ['sewage', '南浜浄化庭園', [75, 94]],
  ['sewage', '古森浄化庭園', [24, 62]], ['sewage', '北丘浄化庭園', [73, 24]],
  ['sewage', '南西部浄化庭園', [7, 92]], ['sewage', '月鏡浄化庭園', [25, 19]],
  ['sewage', '北部浄化庭園', [43, 20]], ['sewage', '中央浄化庭園', [57, 51]],
  ['sewage', '南岸浄化庭園', [35, 94]], ['sewage', '南浜第二浄化庭園', [66, 92]],
  ['water', '月鏡湖北取水場', [8, 16]], ['water', '月鏡湖東取水場', [21, 23]],
  ['water', '銀枝川上流取水場', [26, 65]], ['water', '銀枝川中央取水場', [46, 62]],
  ['water', '北丘海水の水塔', [76, 24]], ['water', 'ルーン港取水場', [74, 34]],
  ['water', '銀枝川南取水場', [28, 73]], ['water', '灯塔島取水場', [93, 33]],
  ['water', '南浜取水場', [79, 87]], ['water', '川南貯水池取水場', [57, 94]],
  ['water', '北丘第二海水の水塔', [80, 17]], ['water', '北岬の取水場', [81, 9]],
  ['water', '月鏡湖北東取水場', [14, 16]], ['water', '月鏡湖西取水場', [5, 20]],
]

export const landmarks: readonly Landmark[] = [
  ['farm', '月鏡の菜園', [13, 6], [4, 3]], ['boathouse', '月鏡湖の船小屋', [5, 24], [2, 2]],
  ['hall', '北丘学園本館', [54, 8], [4, 4]], ['greenhouse', '北丘植物園', [71, 20], [4, 4]],
  ['hall', '領主館', [49, 42], [4, 3]], ['plaza', '銀枝広場', [49, 40], [4, 2]],
  ['harbor', 'ルーン港', [71, 30], [4, 3]], ['lighthouse', 'ルーン灯台', [92, 37], [2, 2]],
  ['lighthouse', '沖ノ瀬灯台', [91, 63], [2, 2]], ['farm', '古森の農園', [7, 63], [4, 3]],
  ['farm', '南岸市民農園', [9, 90], [4, 3]], ['plaza', '川南貯水池の遊歩道', [53, 92], [4, 2]],
  ['harbor', '南浜の荷船着場', [78, 82], [3, 3]], ['greenhouse', '南浜緑地', [60, 92], [3, 2]],
]
