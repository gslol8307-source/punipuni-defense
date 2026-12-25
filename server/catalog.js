'use strict';
/* NEON DEFENSE catalog (Phase 0 split from server.js) - data definitions, server authoritative */
const crypto = require('crypto');
const XMAS_ACTIVE = process.env.XMAS_EVENT !== '0';
const { RELEASE, PROTOCOL_VERSION, FLAGS } = require('./infra');
// ===== データ定義（サーバーが正）=====
const RARITIES = {
  common:    { id: 'common',    label: 'Common',    name: 'コモン',       color: '#9e9e9e' },
  uncommon:  { id: 'uncommon',  label: 'Uncommon',  name: 'アンコモン',   color: '#66bb6a' },
  rare:      { id: 'rare',      label: 'Rare',      name: 'レア',         color: '#42a5f5' },
  epic:      { id: 'epic',      label: 'Epic',      name: 'エピック',     color: '#ab47bc' },
  legend:    { id: 'legend',    label: 'Legend',    name: 'レジェンド',   color: '#ffb300' },
  mythic:    { id: 'mythic',    label: 'Mythic',    name: 'ミシック',     color: '#ef5350' },
  godly:     { id: 'godly',     label: 'Godly',     name: 'ゴッドリー',   color: '#1565ff' },
  exclusive: { id: 'exclusive', label: 'Exclusive', name: 'エクスクルーシブ', color: '#ce93d8' },
  christmas: { id: 'christmas', label: 'Christmas', name: 'クリスマス',   color: '#e53935', color2: '#43a047' },
};
const RARITY_HP = { common: 150, uncommon: 260, rare: 420, epic: 680, legend: 1050, mythic: 1650, godly: 2700, exclusive: 950, christmas: 950 };
const DUP_SHARDS = { common: 2, uncommon: 5, rare: 10, epic: 20, legend: 40, mythic: 80, godly: 150, exclusive: 60, christmas: 60 };
// [id,name,rarity,role,atk,cost,range,rate,color,scale,desc,extra]
const UNIT_ROWS = [
  ['vector','ヴェクター','common','single',10,100,12,0.8,'#42a5f5',1,'バランス型の単体攻撃',{}],
  ['bolt','ボルト','common','single',12,120,11,0.7,'#ffee58',1,'速射の電撃ボルト',{}],
  ['pico','ピコ','common','farm',0,150,10,1,'#aed581',0.9,'Wave開始時にコイン+5',{farm:5}],
  ['snipe_jr','スナイプJr','common','single',18,180,20,1.4,'#90a4ae',1,'射程の長い狙撃',{}],
  ['guard','ガード','common','single',8,100,10,1,'#78909c',1.2,'HPの高い守護者',{hp:450}],
  ['stinger','スティンガー','uncommon','single',25,250,12,0.8,'#ffb300',1,'鋭い一撃を叩き込む',{}],
  ['blast','ブラスト','uncommon','aoe',18,200,12,1.1,'#ab47bc',1,'範囲爆撃で群れを薙ぐ',{aoe:4.5}],
  ['frosty','フロスティ','uncommon','slow',10,180,13,1,'#4dd0e1',1,'敵を冷やして減速させる',{slow:0.65,slowDur:1.2}],
  ['coinbot','コインボット','uncommon','farm',0,300,10,1,'#ffd54f',1,'Wave開始時にコイン+12',{farm:12}],
  ['ranger','レンジャー','uncommon','single',30,300,16,1,'#66bb6a',1,'中距離の安定火力',{}],
  ['phantom','ファントム','rare','single',55,500,13,0.7,'#00e5ff',1,'影から放つ高速連射',{}],
  ['nova','ノヴァ','rare','aoe',40,450,13,1.1,'#ff40a0',1,'超新星ブラスト',{aoe:5.5}],
  ['cryo','クライオ','rare','slow',35,400,15,1.1,'#26c6da',1,'凍結減速の高火力砲',{slow:0.55,slowDur:1.4}],
  ['quake','クエイク','epic','aoe',90,800,13,1.3,'#ef5350',1.1,'大地を揺らす広範囲砲撃',{aoe:6}],
  ['blizzard','ブリザード','epic','slow',70,700,16,1.1,'#80deea',1,'吹雪で敵群を鈍らせる',{aoe:4,slow:0.5,slowDur:1.6}],
  ['vault','ヴォールト','epic','farm',0,600,10,1,'#ffca28',1.1,'Wave開始時にコイン+30',{farm:30}],
  ['railgun_ace','レールガン・エース','legend','single',180,1200,18,1.2,'#ffd600',1,'超高速レールガンの一撃',{}],
  ['galaxia','ギャラクシア','legend','aoe',140,1100,15,1.2,'#aa00ff',1.1,'銀河級の衝撃波',{aoe:7}],
  ['arctica','アークティカ','legend','slow',120,1000,17,1.1,'#7c4dff',1,'絶対零度の範囲凍結',{aoe:4.5,slow:0.4,slowDur:1.8}],
  ['zero_kaiser','ゼロ・カイザー','mythic','single',350,2200,16,0.9,'#ff1744',1.1,'皇帝の連射で戦場を制圧',{}],
  ['void_reaper','ヴォイドリーパー','mythic','single',380,2400,14,1,'#651fff',1.1,'虚空の大鎌で刈り取る',{}],
  ['tempest','テンペスト','mythic','aoe',280,2100,15,1.2,'#00bfa5',1.1,'嵐の渦で敵群を粉砕',{aoe:6.5}],
  ['glacier','グレイシャー','mythic','slow',260,2000,17,1.2,'#40c4ff',1.2,'氷河の冷気で凍てつかせる',{aoe:5,slow:0.35,slowDur:2}],
  ['midas','ミダス','mythic','farm',0,1200,10,1,'#ffc400',1.1,'Wave開始時にコイン+80',{farm:80}],
  ['seraph','セラフ','mythic','single',400,2500,17,1.1,'#fff59d',1,'聖なる光の裁き',{}],
  ['nebula','ネビュラ','mythic','aoe',320,2300,16,1.3,'#7e57c2',1.1,'星雲爆発の範囲攻撃',{aoe:7}],
  ['aegis_prime','イージス・プライム','godly','single',800,4000,18,1.2,'#1565ff',1.3,'神の盾と矛を併せ持つ',{hp:3000}],
  ['chronos','クロノス','godly','aoe',650,3800,18,1.4,'#283593',1.2,'時を歪め敵を鈍らせる',{aoe:7,slow:0.45,slowDur:2}],
  ['voltina','ヴォルティーナ','exclusive','single',500,2500,16,1,'#ce93d8',1,'雷を纏う少女。電撃が3体へ連鎖',{chain:3,featured:true,girl:true}],
  ['juggerbolt','ジャガーボルト','exclusive','aoe',300,2000,13,1.4,'#ba68c8',1.8,'巨大な雷撃要塞',{aoe:6,hp:3000}],
  ['spark','スパーク','exclusive','single',40,300,12,0.6,'#ea80fc',0.9,'小柄な電撃ユニット',{}],
  ['amp','アンプ','exclusive','farm',0,350,10,1,'#f48fb1',1,'Wave開始時にコイン+20',{farm:20}],
  ['frostqueen','フロストクイーン','christmas','aoe',700,3500,18,1.3,'#e53935',1.1,'氷雪の女王。範囲凍結の最強格',{aoe:7,slow:0.35,slowDur:2.2,featured:true,girl:true}],
  ['noelle','ノエル','christmas','single',420,2000,16,1,'#43a047',1,'聖夜の少女の祝福射撃',{girl:true}],
  ['santa_titan','サンタ・タイタン','christmas','aoe',260,1800,14,1.4,'#c62828',1.8,'巨大サンタのプレゼント爆撃',{aoe:6.5,hp:2400}],
  ['ginger','ジンジャー','christmas','farm',0,400,10,1,'#a1887f',0.9,'Wave開始時にコイン+25',{farm:25}],
  ['snowball','スノーボール','christmas','slow',30,250,13,0.9,'#eceff1',0.9,'雪玉で敵を減速させる',{slow:0.6,slowDur:1.3}],
  ['santa_farm','Santa Farm','christmas','farm',0,300,10,1,'#d32f2f',1.4,'限定ファーム。Waveごとにコイン+150、強化5回で+2000。最大3個まで',{farm:150,hp:1800,featured:true,placeLimit:3}],
];
const PLACE_LIMITS={vector:6,bolt:6,pico:5,snipe_jr:4,guard:5,stinger:5,blast:4,frosty:4,coinbot:4,ranger:5,phantom:4,nova:4,cryo:4,quake:3,blizzard:3,vault:3,railgun_ace:3,galaxia:3,arctica:3,zero_kaiser:2,void_reaper:2,tempest:2,glacier:2,midas:2,seraph:2,nebula:2,aegis_prime:1,chronos:1,voltina:1,juggerbolt:2,spark:5,amp:3,frostqueen:1,noelle:2,santa_titan:2,ginger:3,snowball:5,santa_farm:3};
const UNITS = {};
for (const [id, name, rarity, role, atk, cost, range, rate, color, scale, desc, ex] of UNIT_ROWS) {
  UNITS[id] = {
    id, name, rarity, role, atk, baseAtk: atk,
    hp: ex.hp || Math.max(100, Math.min(3000, Math.round(RARITY_HP[rarity] * scale))),
    range, rate, cost, color, scale, desc,
    aoe: ex.aoe || 0, slow: ex.slow || 0, slowDur: ex.slowDur || 0,
    farm: ex.farm || 0, chain: ex.chain || 0,
    featured: !!ex.featured, girl: !!ex.girl,
    placeLimit: PLACE_LIMITS[id] || 4,
  };
  UNITS[id].baseHp = UNITS[id].hp;
}
const STARTERS = ['vector', 'blast', 'frosty'];
const GACHA_RATES = { godly: 0.1, mythic: 1, legend: 10, epic: 18, rare: 25, uncommon: 25.9, common: 20 };
const GACHA = { cost: 100, tenCost: 900, rates: GACHA_RATES, pityAt: 50 };
const BOXES = {
  lightning: { id: 'lightning', name: 'Lightning Box', priceGems: 50,
    contents: [{ unitId: 'voltina', rate: 1 }, { unitId: 'juggerbolt', rate: 5 }, { unitId: 'spark', rate: 47 }, { unitId: 'amp', rate: 47 }] },
  xmas: { id: 'xmas', name: 'Xmas Box', priceGinger: 10,
    contents: [{ unitId: 'frostqueen', rate: 0.5 }, { unitId: 'noelle', rate: 3 }, { unitId: 'santa_titan', rate: 5 }, { unitId: 'ginger', rate: 45.75 }, { unitId: 'snowball', rate: 45.75 }] },
};
const STAGES = [
  { id: 'meadow', name: 'ネオンシティ外郭', desc: '要塞の最前線。まずはここを守れ', color: '#00e5ff', unlock: null },
  { id: 'desert', name: '紅蓮の荒野', desc: '灼熱の戦場', color: '#ff5722', unlock: 'meadow' },
  { id: 'snow', name: '氷結セクター', desc: '最難関セクター', color: '#40c4ff', unlock: 'desert' },
  { id: 'xmas', name: 'クリスマス要塞', desc: 'イベント限定。WaveクリアでジンジャーブレッドToken', color: '#e53935', unlock: null, xmasOnly: true },
];
const STAGE_MAP = Object.fromEntries(STAGES.map(s => [s.id, s]));

/* ===== Phase 3: ワールドマップ（島12+イベント島） =====
 * 既存ステージ(meadow/desert/snow/xmas)を土台に、島ごとに敵構成・倍率・テーマを割り当てる。
 * 解放はサーバー判定: 前島Wave10クリア or 推奨Lv+2到達（管理者は全解放）。 */
const ISLANDS = [
  { id:'neon_meadow', no:1, name:'ネオン草原島', theme:'草原・初心者エリア', stage:'meadow', color:'#22d3ee', recLv:1, hpMul:0.9, rewardMul:1.0, speedMul:1, bias:{kind:'drone',label:'ドローン中心'}, desc:'要塞の玄関口。まずはここを守り切れ', x:6, y:78 },
  { id:'crystal_bay', no:2, name:'結晶湾島', theme:'結晶の入り江', stage:'meadow', color:'#38bdf8', recLv:2, hpMul:1.05, rewardMul:1.15, speedMul:1, bias:{kind:'raptor',label:'ラプター多め'}, desc:'青い結晶が光る湾。速い敵が増える', x:16, y:58 },
  { id:'ember_dune', no:3, name:'紅蓮砂丘島', theme:'灼熱の砂丘', stage:'desert', color:'#fb923c', recLv:3, hpMul:1.2, rewardMul:1.3, speedMul:1, bias:{kind:'brute',label:'ブルート多め'}, desc:'熱風の戦場。硬い敵が押し寄せる', x:27, y:72 },
  { id:'mirage_oasis', no:4, name:'蜃気楼オアシス島', theme:'幻影のオアシス', stage:'desert', color:'#facc15', recLv:4, hpMul:1.35, rewardMul:1.45, speedMul:1.08, bias:{kind:'speeder',label:'スピーダー多め'}, desc:'蜃気楼の向こうから高速部隊が来る', x:37, y:50 },
  { id:'frost_sector', no:5, name:'氷結セクター島', theme:'凍土セクター', stage:'snow', color:'#7dd3fc', recLv:5, hpMul:1.55, rewardMul:1.65, speedMul:1, bias:{kind:'armored',label:'アーマード多め'}, desc:'装甲部隊の進軍路。減速が効く', x:47, y:66 },
  { id:'aurora_peak', no:6, name:'オーロラ峰島', theme:'極光の山頂', stage:'snow', color:'#34d399', recLv:6, hpMul:1.75, rewardMul:1.85, speedMul:1.05, bias:{kind:'swarm',label:'スウォーム多め'}, desc:'オーロラの下、小型群が雪崩れる', x:56, y:42 },
  { id:'storm_reef', no:7, name:'嵐礁島', theme:'嵐の岩礁', stage:'meadow', color:'#818cf8', recLv:7, hpMul:1.95, rewardMul:2.05, speedMul:1.12, bias:{kind:'speeder',label:'スピーダー多め'}, desc:'嵐と共に高速の群れが上陸する', x:65, y:60 },
  { id:'magma_core', no:8, name:'マグマ核島', theme:'溶岩コア', stage:'desert', color:'#f87171', recLv:8, hpMul:2.25, rewardMul:2.35, speedMul:1, bias:{kind:'brute',label:'ブルート多め'}, desc:'溶岩の核を巡る重装戦', x:73, y:38 },
  { id:'void_shard', no:9, name:'ヴォイド破片島', theme:'虚空の破片', stage:'snow', color:'#c084fc', recLv:9, hpMul:2.6, rewardMul:2.7, speedMul:1.05, bias:{kind:'healer',label:'リペアラー多め'}, desc:'回復部隊を伴う虚空の軍勢', x:81, y:56 },
  { id:'titan_grave', no:10, name:'タイタン墓標島', theme:'巨人の墓標', stage:'desert', color:'#f472b6', recLv:10, hpMul:3.0, rewardMul:3.1, speedMul:1, bias:{kind:'armored',label:'アーマード多め'}, desc:'タイタンの残骸が眠る決戦地', x:88, y:34 },
  { id:'chronos_ring', no:11, name:'クロノス環島', theme:'時の環', stage:'meadow', color:'#a78bfa', recLv:12, hpMul:3.5, rewardMul:3.6, speedMul:1.15, bias:{kind:'raptor',label:'ラプター多め'}, desc:'時間が歪む環状島。全てが速い', x:93, y:52 },
  { id:'neon_abyss', no:12, name:'ネオン深淵島', theme:'深淵・エンドコンテンツ', stage:'snow', color:'#e879f9', recLv:14, hpMul:4.2, rewardMul:4.5, speedMul:1.1, bias:{kind:'healer',label:'リペアラー多め'}, desc:'最果ての深淵。最強の編成で挑め', x:97, y:26 },
  { id:'xmas_island', no:0, name:'クリスマス島', theme:'イベント限定', stage:'xmas', color:'#ef4444', recLv:1, hpMul:1.1, rewardMul:1.2, speedMul:1, bias:{kind:'swarm',label:'スウォーム多め'}, desc:'イベント限定。WaveクリアでTokenが貰える', x:12, y:24, event:true },
];
const ISLAND_MAP = Object.fromEntries(ISLANDS.map(i => [i.id, i]));
function prevIsland(island) {
  if (!island || island.event || island.no <= 1) return null;
  return ISLANDS.find(i => i.no === island.no - 1) || null;
}
function islandUnlocked(island, ctx) {
  if (!island) return false;
  if (ctx && ctx.isAdmin) return true;
  const prev = prevIsland(island);
  if (!prev) return true;
  const cleared = (ctx && ctx.clearedIslands) || [];
  if (cleared.includes(prev.id)) return true;
  return ((ctx && ctx.level) || 1) >= island.recLv + 2;
}
function islandUnlockText(island) {
  const prev = prevIsland(island);
  if (!prev) return island.event ? 'イベント開催中はいつでも出撃可' : '最初から解放';
  return '「' + prev.name + '」Wave10クリア または Lv' + (island.recLv + 2) + '到達';
}

const DIFFICULTIES = [
  { id: 'easy', name: 'Easy', hpMul: 0.6, rewardMul: 1, waves: 15 },
  { id: 'medium', name: 'Medium', hpMul: 1.4, rewardMul: 1.8, waves: 25 },
  { id: 'hard', name: 'Hard', hpMul: 3.2, rewardMul: 3.5, waves: 35 },
  { id: 'nightmare', name: 'Nightmare', hpMul: 7, rewardMul: 6, waves: 50 },
];
const DIFF_MAP = Object.fromEntries(DIFFICULTIES.map(d => [d.id, d]));
const LOGIN_BONUS_TABLE = [
  { day: 1, coins: 50, gems: 0 }, { day: 2, coins: 100, gems: 0 }, { day: 3, coins: 200, gems: 0 },
  { day: 4, coins: 300, gems: 0 }, { day: 5, coins: 500, gems: 0 }, { day: 6, coins: 1000, gems: 0 },
  { day: 7, coins: 0, gems: 25 },
];
const SKINS = [
  { id: 'skin_default', name: 'ミッドナイト', icon: '🌑', color: '#37474f', price: 0 },
  { id: 'skin_sakura', name: 'クリムゾン', icon: '🩸', color: '#d32f2f', price: 300 },
  { id: 'skin_sky', name: 'サイバーブルー', icon: '🔷', color: '#00b0ff', price: 300 },
  { id: 'skin_mint', name: 'ヴェノム', icon: '☣️', color: '#00c853', price: 400 },
  { id: 'skin_grape', name: 'ヴァイオレット', icon: '🔮', color: '#7c4dff', price: 500 },
  { id: 'skin_gold', name: 'ゴールドアーマー', icon: '🏆', color: '#ffb300', price: 1000 },
  { id: 'skin_rainbow', name: 'プリズム', icon: '💠', color: '#ff4081', price: 1500 },
];
const QUESTS = [
  { id: 'd_wave3', kind: 'daily', name: 'デイリー: Waveを3回クリア', stat: 'd_waves', target: 3, coins: 80, gems: 0, xp: 40 },
  { id: 'd_kill50', kind: 'daily', name: 'デイリー: 敵を50体倒す', stat: 'd_kills', target: 50, coins: 80, gems: 0, xp: 40 },
  { id: 'd_play1', kind: 'daily', name: 'デイリー: 1回プレイする', stat: 'd_games', target: 1, coins: 50, gems: 0, xp: 30 },
  { id: 'd_gacha1', kind: 'daily', name: 'デイリー: ガチャを1回回す', stat: 'd_gacha', target: 1, coins: 30, gems: 0, xp: 20 },
  { id: 'w_wave15', kind: 'weekly', name: 'ウィークリー: Waveを15回クリア', stat: 'w_waves', target: 15, coins: 400, gems: 20, xp: 200 },
  { id: 'w_kill300', kind: 'weekly', name: 'ウィークリー: 敵を300体倒す', stat: 'w_kills', target: 300, coins: 400, gems: 25, xp: 200 },
  { id: 'w_gacha10', kind: 'weekly', name: 'ウィークリー: ガチャを10回回す', stat: 'w_gacha', target: 10, coins: 300, gems: 15, xp: 150 },
  { id: 'm_wave10', kind: 'main', name: 'Wave10に到達する', stat: 'bestWave', target: 10, coins: 300, gems: 10, xp: 150 },
  { id: 'm_wave20', kind: 'main', name: 'Wave20に到達する', stat: 'bestWave', target: 20, coins: 800, gems: 30, xp: 400 },
  { id: 'm_kill500', kind: 'main', name: '敵を累計500体倒す', stat: 'kills', target: 500, coins: 400, gems: 15, xp: 200 },
  { id: 'm_coop5', kind: 'main', name: '協力プレイを5回する', stat: 'coop', target: 5, coins: 300, gems: 15, xp: 150 },
  { id: 'm_gacha30', kind: 'main', name: 'ガチャを累計30回回す', stat: 'gacha', target: 30, coins: 500, gems: 20, xp: 200 },
  { id: 'm_units6', kind: 'main', name: 'ユニットを6種類集める', stat: 'units', target: 6, coins: 400, gems: 20, xp: 200 },
];
const ACHS = [
  { id: 'a_first', name: '🎖️ 初陣（初プレイ）', stat: 'games', target: 1, coins: 50, gems: 0 },
  { id: 'a_boss', name: '💀 タイタン討伐者（Wave10到達）', stat: 'bestWave', target: 10, coins: 200, gems: 5 },
  { id: 'a_kill1k', name: '🌌 ヴォイド・ハンター（1000体撃破）', stat: 'kills', target: 1000, coins: 600, gems: 15 },
  { id: 'a_collect', name: '🃏 コレクター（ユニット20種）', stat: 'units', target: 20, coins: 1000, gems: 30 },
  { id: 'a_lv10', name: '⭐ コマンダー（Lv10到達）', stat: 'level', target: 10, coins: 500, gems: 10 },
];
const BP_TIERS = Array.from({ length: 10 }, (_, i) => {
  const tier = i + 1;
  return tier % 2 === 1
    ? { tier, needXp: tier * 100, coins: 200 * tier, gems: 0 }
    : { tier, needXp: tier * 100, coins: 0, gems: tier === 10 ? 50 : 5 + tier * 2 };
});
const MODES=[
 {id:'normal',name:'通常',desc:'Wave10制圧を目指す基本モード'},
 {id:'story',name:'ストーリー',desc:'章クリアで次ステージ解放・報酬増'},
 {id:'endless',name:'エンドレス',desc:'終わりなき生存・記録更新'},
 {id:'bossrush',name:'ボスRush',desc:'タイタン連戦'},
 {id:'challenge',name:'デイリーチャレンジ',desc:'日替わり特殊ルール'},
 {id:'raid',name:'レイド',desc:'巨大ボスを全員で討伐'},
 {id:'pvp',name:'ランク対戦',desc:'同じ部屋で撃破/Waveを競うスコア対戦'},
 {id:'legacy',name:'レガシー',desc:'旧仕様風・報酬控えめ/敵弱め'},
];
const MODE_MAP=Object.fromEntries(MODES.map(m=>[m.id,m]));
const TRAITS=[
 {id:'power',name:'パワー',desc:'攻撃+15%',atk:1.15,rate:1,range:1,weight:30},
 {id:'rapid',name:'ラピッド',desc:'攻撃速度+15%',atk:1,rate:0.87,range:1,weight:25},
 {id:'sniper',name:'スナイパー',desc:'射程+20%',atk:1,rate:1,range:1.2,weight:20},
 {id:'greedy',name:'グリーディ',desc:'撃破報酬+25%',atk:1,rate:1,range:1,reward:1.25,weight:12},
 {id:'berserk',name:'バーサーク',desc:'攻撃+35%・速度+10%',atk:1.35,rate:0.91,range:1,weight:8},
 {id:'unique',name:'ユニーク',desc:'攻撃2倍・射程+10%',atk:2,rate:1,range:1.1,weight:1},
 {id:'none',name:'なし',desc:'特性なし',atk:1,rate:1,range:1,weight:4},
];
const TRAIT_MAP=Object.fromEntries(TRAITS.map(t=>[t.id,t]));
// ===== 装備（TTD系: 武器/防具/アクセサリー、キャラ毎に3スロット）=====
const EQUIP_SLOTS=['weapon','armor','accessory'];
const EQUIP_SLOT_LABEL={weapon:'武器',armor:'防具',accessory:'アクセサリー'};
const EQUIP_DEFS=[
 {id:'neon_blade',name:'ネオンブレード',slot:'weapon',rarity:'common',icon:'🗡️',color:'#9e9e9e',stats:{atk:0.06}},
 {id:'plasma_rifle',name:'プラズマライフル',slot:'weapon',rarity:'uncommon',icon:'🔫',color:'#66bb6a',stats:{atk:0.10,range:0.05}},
 {id:'rail_lance',name:'レールランス',slot:'weapon',rarity:'rare',icon:'🔱',color:'#42a5f5',stats:{atk:0.16}},
 {id:'void_scythe',name:'ヴォイドサイズ',slot:'weapon',rarity:'epic',icon:'🌙',color:'#ab47bc',stats:{atk:0.24,rate:-0.05}},
 {id:'dragon_cannon',name:'ドラゴンキャノン',slot:'weapon',rarity:'legend',icon:'🐲',color:'#ffb300',stats:{atk:0.38}},
 {id:'starfall_guitar',name:'スターフォールギター',slot:'weapon',rarity:'mythic',icon:'🎸',color:'#ef5350',stats:{atk:0.55,range:0.10}},
 {id:'scrap_plate',name:'スクラッププレート',slot:'armor',rarity:'common',icon:'🛡️',color:'#9e9e9e',stats:{hp:0.10}},
 {id:'neon_armor',name:'ネオンアーマー',slot:'armor',rarity:'uncommon',icon:'🦺',color:'#66bb6a',stats:{hp:0.18}},
 {id:'aegis_shield',name:'イージスシールド',slot:'armor',rarity:'rare',icon:'🔰',color:'#42a5f5',stats:{hp:0.30}},
 {id:'titan_mail',name:'タイタンメイル',slot:'armor',rarity:'epic',icon:'🏰',color:'#ab47bc',stats:{hp:0.45}},
 {id:'prism_armor',name:'プリズムアーマー',slot:'armor',rarity:'legend',icon:'💠',color:'#ffb300',stats:{hp:0.70,atk:0.10}},
 {id:'lucky_charm',name:'ラッキーチャーム',slot:'accessory',rarity:'common',icon:'🍀',color:'#9e9e9e',stats:{reward:0.10,farm:0.10}},
 {id:'swift_boots',name:'スイフトブーツ',slot:'accessory',rarity:'uncommon',icon:'👢',color:'#66bb6a',stats:{rate:-0.08}},
 {id:'scope_lens',name:'スコープレンズ',slot:'accessory',rarity:'rare',icon:'🔭',color:'#42a5f5',stats:{range:0.15}},
 {id:'greed_ring',name:'グリードリング',slot:'accessory',rarity:'epic',icon:'💍',color:'#ab47bc',stats:{reward:0.25,farm:0.20}},
 {id:'chrono_core',name:'クロノコア',slot:'accessory',rarity:'legend',icon:'⏳',color:'#ffb300',stats:{rate:-0.15,atk:0.10}},
 {id:'void_crown',name:'ヴォイドクラウン',slot:'accessory',rarity:'mythic',icon:'👑',color:'#ef5350',stats:{atk:0.25,reward:0.20}},
];
const EQUIP_MAP=Object.fromEntries(EQUIP_DEFS.map(d=>[d.id,d]));
const EQUIP_GACHA={cost:300,tenCost:2700,pityAt:30,rates:{common:40,uncommon:30,rare:18,epic:8,legend:3,mythic:1}};
const EQUIP_DISMANTLE={common:2,uncommon:5,rare:12,epic:25,legend:60,mythic:150};
const EQUIP_MAX_LV=10;
function equipScaledStats(def,lv){const m=1+0.25*((lv||1)-1);const o={};for(const[k,v]of Object.entries(def.stats||{}))o[k]=v*m;return o;}
function equipBonus(a,unitId){
  const out={atk:0,hp:0,range:0,rate:0,farm:0,reward:0,list:[]};
  const eq=a&&a.equipment;if(!eq)return out;
  const slots=(eq.equipped||{})[unitId]||{};
  for(const slot of EQUIP_SLOTS){
    const uid=slots[slot];const item=uid&&(eq.items||{})[uid];if(!item)continue;
    const def=EQUIP_MAP[item.defId];if(!def||def.slot!==slot)continue;
    const st=equipScaledStats(def,item.lv);
    for(const k of Object.keys(out))if(k!=='list'&&st[k])out[k]+=st[k];
    out.list.push({slot,uid,defId:def.id,name:def.name,rarity:def.rarity,icon:def.icon,color:def.color,lv:item.lv||1,stats:st});
  }
  return out;
}
function grantEquip(a,defId){
  if(!EQUIP_MAP[defId])return null;
  if(!a.equipment||typeof a.equipment!=='object')a.equipment={items:{},equipped:{}};
  if(!a.equipment.items)a.equipment.items={};
  const uid='eq'+Date.now().toString(36)+crypto.randomBytes(3).toString('hex');
  a.equipment.items[uid]={defId,lv:1,at:Date.now()};
  return uid;
}
const CODES={
 NEONSTART:{coins:500,gems:10,msg:'スタート応援'},
 VOLTINA:{coins:300,gems:5,shards:20,msg:'ヴォルティーナ記念'},
 WEEKEND:{coins:1000,msg:'週末ボーナス'},
 XMAS2026:{ginger:20,gems:10,msg:'クリスマス記念'},
};
const COLLECTION_REWARDS=[{count:5,coins:300,gems:5},{count:10,coins:600,gems:10},{count:15,coins:1000,gems:20},{count:20,coins:1500,gems:30},{count:28,coins:3000,gems:50},{count:37,coins:5000,gems:100}];
const BEGINNER=[{id:'b1',name:'初バトル',stat:'games',target:1,coins:200,gems:5},{id:'b2',name:'Wave5到達',stat:'bestWave',target:5,coins:300,gems:5},{id:'b3',name:'ガチャ5回',stat:'gacha',target:5,coins:300,gems:10},{id:'b4',name:'ユニット5種',stat:'units',target:5,coins:500,gems:10}];
function challengeMod(){const d=Math.floor(Date.now()/86400000)%3;return [{id:'fast',name:'敵速度+30%・報酬+50%',speed:1.3,hp:1,reward:1.5},{id:'tough',name:'敵HP+50%・報酬+80%',speed:1,hp:1.5,reward:1.8},{id:'rich',name:'敵弱め・報酬2倍',speed:0.9,hp:0.8,reward:2}][d];}
const OLD_UNIT_MAP = {
  cam: 'vector', cam_gold: 'stinger', cam_neon: 'phantom', cam_legend: 'zero_kaiser',
  spk: 'blast', spk_rock: 'quake', spk_party: 'nova', spk_legend: 'galaxia',
  tv: 'cryo', tv_4k: 'blizzard', tv_holo: 'arctica', tv_legend: 'glacier',
};
function unitStats(def, lv, evo) {
  const mul = (1 + 0.12 * ((lv || 1) - 1)) * (1 + 0.35 * (evo || 0));
  return { atk: Math.round(def.atk * mul), hp: Math.round(def.hp * mul) };
}
function pickupNow() {
  const pool = Object.values(UNITS).filter(u => ['legend', 'mythic', 'godly'].includes(u.rarity));
  const hour = Math.floor(Date.now() / 3600000);
  return { unitId: pool[hour % pool.length].id, endsAt: (hour + 1) * 3600000 };
}
function catalogPayload() {
  return {
    name: 'NEON DEFENSE ―ネオン要塞―', release: RELEASE, protocolVersion: PROTOCOL_VERSION, flags: { ...FLAGS },
    units: UNITS, rarities: RARITIES,
    gacha: { cost: GACHA.cost, tenCost: GACHA.tenCost, rates: GACHA_RATES, pityAt: GACHA.pityAt, pickup: pickupNow() },
    boxes: BOXES, stages: STAGES, islands: ISLANDS.map(i=>({...i, unlockText: islandUnlockText(i)})), difficulties: DIFFICULTIES,
    loginBonusTable: LOGIN_BONUS_TABLE, xmasActive: XMAS_ACTIVE, skins: SKINS, modes: MODES, traits: TRAITS, collectionRewards: COLLECTION_REWARDS, beginner: BEGINNER, challenge: challengeMod(),
    dupShards: DUP_SHARDS, equipment:{defs:EQUIP_DEFS,slots:EQUIP_SLOTS,slotLabels:EQUIP_SLOT_LABEL,gacha:EQUIP_GACHA,dismantle:EQUIP_DISMANTLE,maxLv:EQUIP_MAX_LV}, evolution: { maxEvo: 2, requiredLv: 10, costs: [50, 120] },
    unitStatsFormula: 'atk=round(base*(1+0.12*(lv-1))*(1+0.35*evo)), hp=round(baseHp*(1+0.12*(lv-1))*(1+0.35*evo))',
  };
}

module.exports = { XMAS_ACTIVE, RARITIES, RARITY_HP, DUP_SHARDS, UNIT_ROWS, PLACE_LIMITS, UNITS, STARTERS, GACHA_RATES, GACHA, BOXES, STAGES, STAGE_MAP, ISLANDS, ISLAND_MAP, prevIsland, islandUnlocked, islandUnlockText, DIFFICULTIES, DIFF_MAP, LOGIN_BONUS_TABLE, SKINS, QUESTS, ACHS, BP_TIERS, MODES, MODE_MAP, TRAITS, TRAIT_MAP, EQUIP_SLOTS, EQUIP_SLOT_LABEL, EQUIP_DEFS, EQUIP_MAP, EQUIP_GACHA, EQUIP_DISMANTLE, EQUIP_MAX_LV, equipScaledStats, equipBonus, grantEquip, CODES, COLLECTION_REWARDS, BEGINNER, challengeMod, OLD_UNIT_MAP, unitStats, pickupNow, catalogPayload };
