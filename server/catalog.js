'use strict';
/* NEON DEFENSE catalog (Phase 0 split from server.js) - data definitions, server authoritative */
const crypto = require('crypto');
/* Stage 7: XMAS_EVENT は手動トグルからイベント定義へ移行。
 * 未設定=カレンダー判定（12/1〜1/5）、'1'=強制開催、'0'=強制停止（互換維持）。
 * 実際の開催判定は下部の xmasActive(now)（サーバー時刻）が正。 */
const XMAS_ENV = process.env.XMAS_EVENT;
const XMAS_ACTIVE = XMAS_ENV === '1'; // 互換用の初期値。判定には xmasActive() を使う
const { RELEASE, PROTOCOL_VERSION, FLAGS } = require('./infra');
const life = require('./life');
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
  ['pico','ピコ','common','farm',0,150,10,1,'#aed581',0.9,'Wave開始時にコイン+15',{farm:15}],
  ['snipe_jr','スナイプJr','common','single',22,180,20,1.4,'#90a4ae',1,'射程の長い狙撃',{}],
  ['guard','ガード','common','single',13,100,10,1,'#78909c',1.2,'HPの高い守護者',{hp:450}],
  ['stinger','スティンガー','uncommon','single',25,250,12,0.8,'#ffb300',1,'鋭い一撃を叩き込む',{}],
  ['blast','ブラスト','uncommon','aoe',18,200,12,1.1,'#ab47bc',1,'範囲爆撃で群れを薙ぐ',{aoe:4.5}],
  ['frosty','フロスティ','uncommon','slow',14,180,13,1,'#4dd0e1',1,'敵を冷やして減速させる',{slow:0.65,slowDur:1.2}],
  ['coinbot','コインボット','uncommon','farm',0,300,10,1,'#ffd54f',1,'Wave開始時にコイン+30',{farm:30}],
  ['ranger','レンジャー','uncommon','single',34,300,16,1,'#66bb6a',1,'中距離の安定火力',{}],
  ['phantom','ファントム','rare','single',55,500,13,0.7,'#00e5ff',1,'影から放つ高速連射',{}],
  ['nova','ノヴァ','rare','aoe',40,450,13,1.1,'#ff40a0',1,'超新星ブラスト',{aoe:5.5}],
  ['cryo','クライオ','rare','slow',42,400,15,1.1,'#26c6da',1,'凍結減速の高火力砲',{slow:0.55,slowDur:1.4}],
  ['quake','クエイク','epic','aoe',90,800,13,1.3,'#ef5350',1.1,'大地を揺らす広範囲砲撃',{aoe:6}],
  ['blizzard','ブリザード','epic','slow',70,700,16,1.1,'#80deea',1,'吹雪で敵群を鈍らせる',{aoe:4,slow:0.5,slowDur:1.6}],
  ['vault','ヴォールト','epic','farm',0,600,10,1,'#ffca28',1.1,'Wave開始時にコイン+70',{farm:70}],
  ['railgun_ace','レールガン・エース','legend','single',200,1200,18,1.2,'#ffd600',1,'超高速レールガンの一撃',{}],
  ['galaxia','ギャラクシア','legend','aoe',140,1100,15,1.2,'#aa00ff',1.1,'銀河級の衝撃波',{aoe:7}],
  ['arctica','アークティカ','legend','slow',110,1000,17,1.1,'#7c4dff',1,'絶対零度の範囲凍結',{aoe:4.5,slow:0.4,slowDur:1.8}],
  ['zero_kaiser','ゼロ・カイザー','mythic','single',350,2200,16,0.9,'#ff1744',1.1,'皇帝の連射で戦場を制圧',{}],
  ['void_reaper','ヴォイドリーパー','mythic','single',380,2400,14,1,'#651fff',1.1,'虚空の大鎌で刈り取る',{}],
  ['tempest','テンペスト','mythic','aoe',280,2100,15,1.2,'#00bfa5',1.1,'嵐の渦で敵群を粉砕',{aoe:6.5}],
  ['glacier','グレイシャー','mythic','slow',240,2000,17,1.2,'#40c4ff',1.2,'氷河の冷気で凍てつかせる',{aoe:5,slow:0.35,slowDur:2}],
  ['midas','ミダス','mythic','farm',0,1200,10,1,'#ffc400',1.1,'Wave開始時にコイン+120',{farm:120}],
  ['seraph','セラフ','mythic','single',400,2500,17,1.1,'#fff59d',1,'聖なる光の裁き',{}],
  ['nebula','ネビュラ','mythic','aoe',320,2300,16,1.3,'#7e57c2',1.1,'星雲爆発の範囲攻撃',{aoe:7}],
  ['aegis_prime','イージス・プライム','godly','single',800,4000,18,1.2,'#1565ff',1.3,'神の盾と矛を併せ持つ',{hp:3000}],
  ['chronos','クロノス','godly','aoe',650,3800,18,1.4,'#283593',1.2,'時を歪め敵を鈍らせる',{aoe:7,slow:0.45,slowDur:2}],
  ['voltina','ヴォルティーナ','exclusive','single',440,2500,16,1,'#ce93d8',1,'雷を纏う少女。電撃が3体へ連鎖',{chain:3,featured:true,girl:true}],
  ['juggerbolt','ジャガーボルト','exclusive','aoe',300,2000,13,1.4,'#ba68c8',1.8,'巨大な雷撃要塞',{aoe:6,hp:3000}],
  ['spark','スパーク','exclusive','single',36,300,12,0.6,'#ea80fc',0.9,'小柄な電撃ユニット',{}],
  ['amp','アンプ','exclusive','farm',0,350,10,1,'#f48fb1',1,'Wave開始時にコイン+35',{farm:35}],
  ['frostqueen','フロストクイーン','christmas','aoe',640,3500,18,1.3,'#e53935',1.1,'氷雪の女王。範囲凍結の最強格',{aoe:7,slow:0.35,slowDur:2.2,featured:true,girl:true}],
  ['noelle','ノエル','christmas','single',420,2000,16,1,'#43a047',1,'聖夜の少女の祝福射撃',{girl:true}],
  ['santa_titan','サンタ・タイタン','christmas','aoe',260,1800,14,1.4,'#c62828',1.8,'巨大サンタのプレゼント爆撃',{aoe:6.5,hp:2400}],
  ['ginger','ジンジャー','christmas','farm',0,400,10,1,'#a1887f',0.9,'Wave開始時にコイン+40',{farm:40}],
  ['snowball','スノーボール','christmas','slow',30,250,13,0.9,'#eceff1',0.9,'雪玉で敵を減速させる',{slow:0.6,slowDur:1.3}],
  ['santa_farm','Santa Farm','christmas','farm',0,300,10,1,'#d32f2f',1.4,'限定ファーム。Waveごとにコイン+90、強化5回で+1200。最大3個まで',{farm:90,hp:1800,featured:true,placeLimit:3}],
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
/* Stage 6: ユニットセリフ（詳細画面表示。目玉キャラ/Santa系の見た目には触れない） */
const UNIT_LINES={
  vector:'防衛線は任せろ。ここを通すわけにはいかない。',
  bolt:'電撃チャージ完了！ 一気に駆け抜けるよ。',
  pico:'コイン、コイン！ Waveのたびに貯まっていくよ。',
  guard:'盾はここにある。後ろは守り切る。',
  blast:'まとめて吹き飛ばすのが一番気持ちいい！',
  frosty:'冷やして足止めするね。慌てなくて大丈夫。',
  ranger:'距離を取って、確実に当てる。それが仕事だ。',
  phantom:'影から撃つ。気づいた時には終わってる。',
  nova:'超新星の輝き、見せてあげる！',
  cryo:'絶対零度まで、あと少し。',
  railgun_ace:'照準固定。レールガン、発射！',
  midas:'黄金の手で、戦場を豊かにしよう。',
  seraph:'聖なる光が、要塞を包みますように。',
  quake:'大地よ、揺れろ！ 群れごと薙ぎ払う。',
};
for (const [id,line] of Object.entries(UNIT_LINES)) if (UNITS[id]) UNITS[id].line=line;
/* ===== 品質仕上げ: 役割・個性の明示（表示用データ追加のみ、既存role/数値の意味は不変） =====
 * クライアントは units[id].roleLabel / strength / weakness / comboHint / recommendedWith を表示する。
 * dps は単体相手の基礎値（AoE/連鎖は相手の数で増える）。costEfficiency=dps/cost。 */
const ROLE_META = {
  single: { id: 'single', label: '単体火力', desc: '1体を集中して削る。ボス・硬い敵に強い', color: '#42a5f5' },
  aoe:    { id: 'aoe',    label: '範囲火力', desc: '群れをまとめて薙ぐ。単体相手は効率が落ちる', color: '#ab47bc' },
  slow:   { id: 'slow',   label: '減速支援', desc: '敵を遅くして味方の攻撃時間を稼ぐ', color: '#26c6da' },
  farm:   { id: 'farm',   label: '経済支援', desc: 'Wave開始時に収入。序盤に置くほど回収できる', color: '#ffd54f' },
};
/* [強み, 弱み, おすすめ組み合わせ説明, おすすめ相手ユニットID] */
const UNIT_ROLE_NOTES = {
  vector: ['安くて万能。序盤の主力', '群れ処理は苦手', '減速で足止めして撃ち続ける', ['frosty', 'blast']],
  bolt: ['速射で小型敵を次々処理', '硬い敵には火力不足', '範囲で削ってから仕留める', ['blast', 'frosty']],
  pico: ['最安の収入源。序盤投資向き', '攻撃できない', '火力2体とセットで置く', ['vector', 'blast']],
  snipe_jr: ['射程20で安全圏から狙撃', '連射が遅く群れに弱い', '減速した敵を遠距離で落とす', ['frosty', 'blast']],
  guard: ['安くて頑丈な前衛', '射程が短く火力は控えめ', 'カーブ内側で範囲と重ねる', ['blast', 'frosty']],
  stinger: ['単体への一撃が重い', '群れには手数が足りない', '範囲で群れを薄くしてから刺す', ['blast', 'cryo']],
  blast: ['安い範囲で群れを薙ぐ', 'ボス単体には効率が悪い', '減速で群れを固めて爆撃', ['frosty', 'vector']],
  frosty: ['序盤から使える減速の要', '火力はほぼ無い', '範囲・単体の前に置いて時間を稼ぐ', ['blast', 'vector']],
  coinbot: ['安定した中盤の収入', '攻撃できない', '減速と火力が揃ってから追加', ['frosty', 'nova']],
  ranger: ['射程16の中距離安定火力', '爆発力はない', '減速ゾーンを長く撃ち続ける', ['cryo', 'blast']],
  phantom: ['高速連射の単体キラー', '射程は普通で群れに弱い', '減速で射程内に留める', ['cryo', 'nova']],
  nova: ['広い範囲で群れを消す', '連射が遅い', '減速で固めた群れに当てる', ['cryo', 'phantom']],
  cryo: ['強い減速とそこそこの火力', '範囲減速ではない（強化で変化）', '範囲火力の手前に置く', ['nova', 'phantom']],
  quake: ['広範囲の高火力砲撃', '設置コストと連射が重い', 'ブリザードで鈍らせてから砲撃', ['blizzard', 'railgun_ace']],
  blizzard: ['範囲減速で群れ全体を鈍らせる', '単体火力は控えめ', '範囲火力と重ねて凍結爆撃', ['quake', 'galaxia']],
  vault: ['中盤以降の大きな収入', '初期投資が重い', '防衛が安定してから置く', ['blizzard', 'quake']],
  railgun_ace: ['射程18・単体に超火力', '群れ処理はできない', '減速したボスを狙撃し続ける', ['arctica', 'galaxia']],
  galaxia: ['最大級の範囲で群れを粉砕', 'ボス単体には過剰', '範囲減速と重ねる', ['arctica', 'railgun_ace']],
  arctica: ['範囲凍結の要。減速が強い', '火力は範囲勢に劣る', '範囲・単体両方の相棒', ['galaxia', 'railgun_ace']],
  zero_kaiser: ['連射の単体最高峰', '群れは範囲に任せる必要がある', '氷河で止めて連射を浴びせる', ['glacier', 'tempest']],
  void_reaper: ['単体への一撃が最重級', '射程14と短め', '減速ゾーンの出口で刈り取る', ['glacier', 'nebula']],
  tempest: ['範囲火力の上位。群れを粉砕', '単体ボスには効率低下', '範囲減速で固めて渦に巻く', ['glacier', 'zero_kaiser']],
  glacier: ['最強級の範囲減速', '火力は支援寄り', '単体・範囲の前に置く要', ['zero_kaiser', 'tempest']],
  midas: ['最大級の収入源', '投資回収に時間がかかる', '長期戦・高難易度で真価', ['glacier', 'seraph']],
  seraph: ['射程17の安定した高火力', '群れ処理は範囲任せ', '減速と組み合わせて撃ち続ける', ['glacier', 'nebula']],
  nebula: ['広範囲・高火力の星雲爆発', '連射が遅い', '凍結で固めた群れに当てる', ['glacier', 'seraph']],
  aegis_prime: ['単体火力と耐久の頂点。1体制限', '設置コストが最大級', '減速で射程内に留める', ['chronos', 'glacier']],
  chronos: ['範囲＋減速を1体で担う。1体制限', '連射が遅い', '単体火力の相棒に最適', ['aegis_prime', 'zero_kaiser']],
  voltina: ['電撃が3体へ連鎖する万能型。1体制限', '単体ボスでは連鎖分が活きない', '減速で群れを固めると連鎖が増える', ['arctica', 'glacier']],
  juggerbolt: ['頑丈な範囲要塞', '射程13・連射が遅い', 'カーブで減速と重ねる', ['blizzard', 'voltina']],
  spark: ['安くて速射。序盤の群れ処理', '硬い敵には火力不足', '範囲で削って仕留める', ['blast', 'frosty']],
  amp: ['手頃な収入源', '攻撃できない', '火力が揃った後に追加', ['spark', 'nova']],
  frostqueen: ['範囲凍結の最強格。1体制限', '設置コストが非常に重い', '単体火力と組んでボスも群れも止める', ['zero_kaiser', 'voltina']],
  noelle: ['安定した高火力の単体射撃', '群れ処理は範囲任せ', '減速ゾーンで撃ち続ける', ['snowball', 'santa_titan']],
  santa_titan: ['頑丈な範囲爆撃', '連射が遅い', '雪玉の減速で固めて爆撃', ['snowball', 'noelle']],
  ginger: ['イベント収入源', '攻撃できない', '防衛安定後に置く', ['snowball', 'noelle']],
  snowball: ['安い減速。序盤の支援', '火力は控えめ', '範囲爆撃の手前に置く', ['santa_titan', 'noelle']],
  santa_farm: ['限定ファーム。強化で収入が跳ねる', '強化コストが重い。最大3個', '長期戦で早めに置いて育てる', ['frostqueen', 'noelle']],
};
for (const u of Object.values(UNITS)) {
  const note = UNIT_ROLE_NOTES[u.id] || ['', '', '', []];
  const tags = [];
  if (u.chain) tags.push('連鎖' + u.chain);
  if (u.aoe && u.slow) tags.push('範囲減速');
  else if (u.aoe) tags.push('半径' + u.aoe);
  else if (u.slow) tags.push('速度' + Math.round(u.slow * 100) + '%');
  if (u.range >= 17) tags.push('長射程');
  if (u.rate <= 0.7 && u.atk > 0) tags.push('速射');
  if (u.hp >= 1800) tags.push('高耐久');
  if (u.placeLimit === 1) tags.push('1体制限');
  u.roleLabel = ROLE_META[u.role].label + (tags.length ? '・' + tags[0] : '');
  u.roleTags = tags;
  u.strength = note[0]; u.weakness = note[1]; u.comboHint = note[2];
  u.recommendedWith = note[3].filter(id => UNITS[id]);
  u.dps = u.atk > 0 ? Math.round(u.atk / u.rate * 10) / 10 : 0;
  u.costEfficiency = u.atk > 0 ? Math.round(u.dps / u.cost * 1000) / 1000 : 0;
  u.farmPaybackWaves = u.farm > 0 ? Math.round(u.cost / u.farm * 10) / 10 : 0;
}
const STARTERS = ['vector', 'blast', 'frosty'];
const GACHA_RATES = { godly: 0.1, mythic: 1, legend: 10, epic: 18, rare: 25, uncommon: 25.9, common: 20 };
const GACHA = { cost: 100, tenCost: 900, rates: GACHA_RATES, pityAt: 50 };
const BOXES = {
  lightning: { id: 'lightning', name: 'Lightning Box', priceGems: 50,
    contents: [{ unitId: 'voltina', rate: 1 }, { unitId: 'juggerbolt', rate: 5 }, { unitId: 'spark', rate: 47 }, { unitId: 'amp', rate: 47 }] },
  xmas: { id: 'xmas', name: 'Xmas Box', priceGinger: 10,
    contents: [{ unitId: 'frostqueen', rate: 0.5 }, { unitId: 'noelle', rate: 3 }, { unitId: 'santa_titan', rate: 5 }, { unitId: 'ginger', rate: 45.75 }, { unitId: 'snowball', rate: 45.75 }] },
  /* Stage 11: 期間限定BOX（週替わりで交互開催。判定は life.limitedBoxState） */
  aurora: { id: 'aurora', name: 'オーロラBOX', priceGems: 60, limited: true, pickupUnitId: 'nebula',
    contents: [{ unitId: 'nebula', rate: 2 }, { unitId: 'galaxia', rate: 6 }, { unitId: 'nova', rate: 22 }, { unitId: 'phantom', rate: 30 }, { unitId: 'cryo', rate: 40 }] },
  void: { id: 'void', name: 'ヴォイドBOX', priceGems: 60, limited: true, pickupUnitId: 'void_reaper',
    contents: [{ unitId: 'void_reaper', rate: 2 }, { unitId: 'tempest', rate: 6 }, { unitId: 'blizzard', rate: 22 }, { unitId: 'quake', rate: 30 }, { unitId: 'frosty', rate: 40 }] },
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

/* ===== Stage 5: 島専用ボス（既存タイタン系を土台に島テーマで個性付け） =====
 * 弱点ロール（single/aoe/slow）の攻撃は+25%。HP50%で装甲破壊→被ダメージ増（サーバー判定）。 */
const ISLAND_BOSSES=[
  {islandId:'neon_meadow',name:'ヴェルデ・タイタン',epithet:'草原の守護巨人',color:'#34d399',hpMul:0.9,speedMul:1.0,rewardMul:1.0,weakRole:'aoe',weakLabel:'AoE',desc:'草原を踏み荒らす巨人。範囲攻撃で装甲ごと削れ'},
  {islandId:'crystal_bay',name:'クリスタル・ゴーレム',epithet:'結晶の巨像',color:'#38bdf8',hpMul:1.0,speedMul:0.95,rewardMul:1.15,weakRole:'single',weakLabel:'単体',desc:'結晶の体は硬いが、一点集中に弱い'},
  {islandId:'ember_dune',name:'イグニス・タイタン',epithet:'紅蓮の灼熱巨人',color:'#fb923c',hpMul:1.15,speedMul:0.9,rewardMul:1.3,weakRole:'slow',weakLabel:'スロー',desc:'灼熱の体を冷やして止めろ'},
  {islandId:'mirage_oasis',name:'ミラージュ・ファントム',epithet:'蜃気楼の幻影',color:'#facc15',hpMul:1.05,speedMul:1.25,rewardMul:1.45,weakRole:'slow',weakLabel:'スロー',desc:'速い幻影。減速で実体を捕まえろ'},
  {islandId:'frost_sector',name:'フロスト・ジャガーノート',epithet:'凍土の重装巨人',color:'#7dd3fc',hpMul:1.3,speedMul:0.85,rewardMul:1.65,weakRole:'single',weakLabel:'単体',desc:'分厚い氷の装甲は集中砲火で砕け'},
  {islandId:'aurora_peak',name:'オーロラ・タイタン',epithet:'極光を纏う巨人',color:'#6ee7b7',hpMul:1.2,speedMul:1.05,rewardMul:1.85,weakRole:'aoe',weakLabel:'AoE',desc:'極光の群れを引き連れる。まとめて薙げ'},
  {islandId:'storm_reef',name:'テンペスト・リヴァイアサン',epithet:'嵐礁の海獣',color:'#818cf8',hpMul:1.25,speedMul:1.15,rewardMul:2.05,weakRole:'slow',weakLabel:'スロー',desc:'嵐と共に上陸する。足を止めれば怖くない'},
  {islandId:'magma_core',name:'マグマ・コアタイタン',epithet:'溶岩核の番人',color:'#f87171',hpMul:1.5,speedMul:0.85,rewardMul:2.35,weakRole:'single',weakLabel:'単体',desc:'核を一点集中で撃ち抜け'},
  {islandId:'void_shard',name:'ヴォイド・イーター',epithet:'虚空を喰らう者',color:'#c084fc',hpMul:1.4,speedMul:1.0,rewardMul:2.7,weakRole:'aoe',weakLabel:'AoE',desc:'虚空の群れごと爆ぜさせろ'},
  {islandId:'titan_grave',name:'グレイヴ・タイタン',epithet:'墓標の巨人',color:'#f472b6',hpMul:1.6,speedMul:0.8,rewardMul:3.1,weakRole:'single',weakLabel:'単体',desc:'眠りを妨げられた巨人。火力を集中しろ'},
  {islandId:'chronos_ring',name:'クロノ・ウォーデン',epithet:'時の環の番人',color:'#a78bfa',hpMul:1.45,speedMul:1.3,rewardMul:3.6,weakRole:'slow',weakLabel:'スロー',desc:'時間を歪めて速く動く。減速が鍵だ'},
  {islandId:'neon_abyss',name:'アビス・オーバーロード',epithet:'深淵の支配者',color:'#e879f9',hpMul:1.9,speedMul:1.1,rewardMul:4.5,weakRole:'aoe',weakLabel:'AoE',desc:'最果ての支配者。全軍で迎え撃て'},
  {islandId:'xmas_island',name:'ホリデー・タイタン',epithet:'聖夜の巨人',color:'#ef4444',hpMul:1.1,speedMul:0.95,rewardMul:1.2,weakRole:'aoe',weakLabel:'AoE',desc:'イベント島の巨人。プレゼントは報酬で返そう'},
];
const ISLAND_BOSS_MAP=Object.fromEntries(ISLAND_BOSSES.map(b=>[b.islandId,b]));
function islandBoss(islandId){return ISLAND_BOSS_MAP[islandId]||null;}

/* ===== Stage 5: 協力ダンジョン（全5Wave） =====
 * Wave3=罠（敵速度+25%）、Wave4=隠し部屋（群れ追加＋宝箱レア以上確定）、
 * Wave5=島専用ボス。Waveクリアごとに宝箱（可変報酬、台帳経由・1回だけ）。 */
const DUNGEON={waves:5,trapWave:3,hiddenWave:4,bossWave:5,trapSpeedMul:1.25,
  chestTiers:[
    {id:'common',label:'宝箱',rate:55,coins:[60,140],gems:0,shards:[0,4],battleMoney:60},
    {id:'rare',label:'銀の宝箱',rate:30,coins:[140,260],gems:0,shards:[5,12],battleMoney:100},
    {id:'epic',label:'金の宝箱',rate:12,coins:[260,420],gems:[3,8],shards:[10,20],battleMoney:150},
    {id:'legend',label:'虹の宝箱',rate:3,coins:[500,800],gems:[12,25],shards:[25,45],battleMoney:220},
  ]};
function rollDungeonChest(rng,wave,rewardMul){
  const rand=typeof rng==='function'?rng:Math.random;
  const hidden=wave===DUNGEON.hiddenWave;
  let tiers=DUNGEON.chestTiers;
  if (hidden) tiers=tiers.filter(t=>t.id!=='common'); // 隠し部屋はレア以上確定
  const total=tiers.reduce((s,t)=>s+t.rate,0);
  let r=rand()*total,tier=tiers[tiers.length-1];
  for (const t of tiers){if(r<t.rate){tier=t;break;}r-=t.rate;}
  const pick=range=>Array.isArray(range)?Math.round(range[0]+rand()*(range[1]-range[0])):(range||0);
  const mul=(rewardMul||1)*(1+0.15*Math.max(0,(wave||1)-1));
  return {tier:tier.id,label:(hidden?'隠し部屋の':'')+tier.label,hidden,
    coins:Math.round(pick(tier.coins)*mul),gems:pick(tier.gems),
    shards:Math.round(pick(tier.shards)*mul),xp:Math.round(30*mul),
    battleMoney:tier.battleMoney};
}
function dungeonEventForWave(wave){
  if (wave===DUNGEON.trapWave) return {id:'trap',label:'罠発動 ― 敵速度+25%'};
  if (wave===DUNGEON.hiddenWave) return {id:'hidden',label:'隠し部屋発見 ― 群れ追加・宝箱レア以上確定'};
  if (wave===DUNGEON.bossWave) return {id:'boss',label:'島ボス出現'};
  return null;
}


/* ===== Phase 4: ストーリー（4章ずつ段階公開、まず1〜4章） ===== */
const STORY_CHAPTERS = [
  { id:'ch1', no:1, title:'第1章 ネオン草原の防衛線', islandId:'neon_meadow', reward:{coins:400,gems:5,xp:200},
    lines:[['ヴェクター','要塞コアに敵影接近。まずは草原の防衛線を守るぞ。'],['ブラスト','任せて！ 群れはまとめて吹き飛ばす。'],['フロスティ','冷やして足止めするね。Wave10まで耐え切ろう。']] },
  { id:'ch2', no:2, title:'第2章 結晶湾のラプター', islandId:'crystal_bay', reward:{coins:600,gems:8,xp:300},
    lines:[['フロスティ','結晶の湾が光ってる…でもラプターの足音も速い。'],['ヴェクター','速度に押されるな。配置を分散させろ。'],['ブラスト','湾の結晶、守り切ったら綺麗だろうな！']] },
  { id:'ch3', no:3, title:'第3章 紅蓮砂丘の重装兵', islandId:'ember_dune', reward:{coins:900,gems:12,xp:450},
    lines:[['ブラスト','暑い…ブルートまで来てる。硬すぎるって。'],['ヴェクター','火力を集中しろ。砂丘を越えさせるな。'],['フロスティ','熱で溶けそう。でも、ここが踏ん張りどころ。']] },
  { id:'ch4', no:4, title:'第4章 蜃気楼の高速部隊', islandId:'mirage_oasis', reward:{coins:1300,gems:18,xp:650},
    lines:[['ヴェクター','蜃気楼の向こうにスピーダー部隊。幻に惑わされるな。'],['フロスティ','速い敵は減速で捕まえる。任せて。'],['ブラスト','オアシスを守って、次は氷の島だ！']] },
];
const STORY_MAP = Object.fromEntries(STORY_CHAPTERS.map(c => [c.id, c]));

const DIFFICULTIES = [
  { id: 'easy', name: 'Easy', hpMul: 0.6, rewardMul: 1, waves: 15 },
  { id: 'medium', name: 'Medium', hpMul: 1.4, rewardMul: 1.8, waves: 25 },
  { id: 'hard', name: 'Hard', hpMul: 3.2, rewardMul: 4.2, waves: 35 },
  { id: 'nightmare', name: 'Nightmare', hpMul: 7, rewardMul: 9, waves: 50 },
];
const DIFF_MAP = Object.fromEntries(DIFFICULTIES.map(d => [d.id, d]));
const LOGIN_BONUS_TABLE = [
  { day: 1, coins: 50, gems: 0 }, { day: 2, coins: 100, gems: 0 }, { day: 3, coins: 200, gems: 0 },
  { day: 4, coins: 300, gems: 0 }, { day: 5, coins: 500, gems: 0 }, { day: 6, coins: 1000, gems: 0 },
  { day: 7, coins: 0, gems: 25 },
];
const SKINS = [
  { id: 'skin_default', name: 'ミッドナイト', icon: 'moon', color: '#37474f', price: 0 },
  { id: 'skin_sakura', name: 'クリムゾン', icon: 'drop', color: '#d32f2f', price: 300 },
  { id: 'skin_sky', name: 'サイバーブルー', icon: 'diamond', color: '#00b0ff', price: 300 },
  { id: 'skin_mint', name: 'ヴェノム', icon: 'venom', color: '#00c853', price: 400 },
  { id: 'skin_grape', name: 'ヴァイオレット', icon: 'orb', color: '#7c4dff', price: 500 },
  { id: 'skin_gold', name: 'ゴールドアーマー', icon: 'trophy', color: '#ffb300', price: 1000 },
  { id: 'skin_rainbow', name: 'プリズム', icon: 'prism', color: '#ff4081', price: 1500 },
  /* Stage 6: 新スキン（色違い＋名前、コイン購入。stage6印はフラグOFF時に購入/表示を止める） */
  { id: 'skin_emerald', name: 'エメラルド', icon: 'diamond', color: '#10b981', price: 600, stage6: true },
  { id: 'skin_sunset', name: 'サンセット', icon: 'drop', color: '#f97316', price: 600, stage6: true },
  { id: 'skin_rose', name: 'ネオンローズ', icon: 'orb', color: '#f472b6', price: 700, stage6: true },
  { id: 'skin_glacier', name: 'グレイシャーブルー', icon: 'prism', color: '#7dd3fc', price: 800, stage6: true },
  { id: 'skin_obsidian', name: 'オブシディアン', icon: 'moon', color: '#475569', price: 800, stage6: true },
  /* Stage 10: アリーナ・マスター到達報酬の限定スキン（購入不可、arenaOnly） */
  { id: 'skin_arena_master', name: 'アリーナ・マスター', icon: 'crown', color: '#f472b6', price: 0, arenaOnly: true },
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
  { id: 'a_first', name: '初陣（初プレイ）', icon: 'medal', stat: 'games', target: 1, coins: 50, gems: 0 },
  { id: 'a_boss', name: 'タイタン討伐者（Wave10到達）', icon: 'skull', stat: 'bestWave', target: 10, coins: 200, gems: 5 },
  { id: 'a_kill1k', name: 'ヴォイド・ハンター（1000体撃破）', icon: 'orb', stat: 'kills', target: 1000, coins: 600, gems: 15 },
  { id: 'a_collect', name: 'コレクター（ユニット20種）', icon: 'card', stat: 'units', target: 20, coins: 1000, gems: 30 },
  { id: 'a_lv10', name: 'コマンダー（Lv10到達）', icon: 'star', stat: 'level', target: 10, coins: 500, gems: 10 },
  /* Stage 7: 実績追加（既存IDは不変・追加のみ） */
  { id: 'a_wave20', name: '深淵への挑戦者（Wave20到達）', icon: 'skull', stat: 'bestWave', target: 20, coins: 1200, gems: 25 },
  { id: 'a_wave30', name: '要塞の伝説（Wave30到達）', icon: 'crown', stat: 'bestWave', target: 30, coins: 3000, gems: 60 },
  { id: 'a_kill5k', name: 'ヴォイド・スレイヤー（5000体撃破）', icon: 'orb', stat: 'kills', target: 5000, coins: 2500, gems: 50 },
  { id: 'a_coop10', name: '頼れる相棒（協力10回）', icon: 'medal', stat: 'coop', target: 10, coins: 800, gems: 20 },
  { id: 'a_dungeon1', name: 'ダンジョン踏破（初クリア）', icon: 'gift', stat: 'dungeonClears', target: 1, coins: 600, gems: 15 },
  { id: 'a_dungeon10', name: '宝箱ハンター（ダンジョン10回クリア）', icon: 'gift', stat: 'dungeonClears', target: 10, coins: 2000, gems: 40 },
  { id: 'a_islands6', name: '島巡りの旅人（6島制圧）', icon: 'diamond', stat: 'islands', target: 6, coins: 1500, gems: 30 },
  { id: 'a_islands12', name: 'ネオン海の覇者（12島制圧）', icon: 'crown', stat: 'islands', target: 12, coins: 5000, gems: 100 },
  { id: 'a_story4', name: '物語の目撃者（ストーリー4章クリア）', icon: 'card', stat: 'story', target: 4, coins: 1200, gems: 25 },
  { id: 'a_login7', name: '皆勤の守護者（連続ログイン7日）', icon: 'star', stat: 'loginBest', target: 7, coins: 700, gems: 20 },
  { id: 'a_login30', name: '不動の要塞（連続ログイン30日）', icon: 'trophy', stat: 'loginBest', target: 30, coins: 3000, gems: 80 },
  { id: 'a_collect38', name: '図鑑コンプリート（全38種）', icon: 'trophy', stat: 'units', target: 38, coins: 8000, gems: 150 },
  { id: 'a_gacha100', name: '召喚の達人（ガチャ累計100回）', icon: 'prism', stat: 'gacha', target: 100, coins: 1500, gems: 30 },
  { id: 'a_lv20', name: 'グランド・コマンダー（Lv20到達）', icon: 'crown', stat: 'level', target: 20, coins: 3000, gems: 60 },
  { id: 'a_season1000', name: 'シーズンの星（シーズンポイント累計1000）', icon: 'star', stat: 'seasonLifetime', target: 1000, coins: 1500, gems: 35 },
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
 {id:'dungeon',name:'協力ダンジョン',desc:'島専用・全5Wave。宝箱/罠/隠し部屋と島ボス'},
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
/* Stage 6: 特性厳選。ロック再ロールは高コストの代わりに現在より下がらない */
const TRAIT_RANK={none:0,power:1,rapid:1,sniper:1,greedy:1,berserk:2,unique:3};
const TRAIT_REROLL={cost:10,lockCost:25};
function traitProbabilities(){
  const total=TRAITS.reduce((s,t)=>s+t.weight,0);
  return TRAITS.map(t=>({id:t.id,name:t.name,desc:t.desc,weight:t.weight,pct:Math.round(t.weight/total*1000)/10}));
}
// ===== 装備（TTD系: 武器/防具/アクセサリー、キャラ毎に3スロット）=====
const EQUIP_SLOTS=['weapon','armor','accessory'];
const EQUIP_SLOT_LABEL={weapon:'武器',armor:'防具',accessory:'アクセサリー'};
const EQUIP_DEFS=[
 {id:'neon_blade',name:'ネオンブレード',slot:'weapon',set:'neon',rarity:'common',icon:'blade',color:'#9e9e9e',stats:{atk:0.06}},
 {id:'plasma_rifle',name:'プラズマライフル',slot:'weapon',set:'plasma',rarity:'uncommon',icon:'rifle',color:'#66bb6a',stats:{atk:0.10,range:0.05}},
 {id:'rail_lance',name:'レールランス',slot:'weapon',set:'aegis',rarity:'rare',icon:'lance',color:'#42a5f5',stats:{atk:0.16}},
 {id:'void_scythe',name:'ヴォイドサイズ',slot:'weapon',set:'void',rarity:'epic',icon:'scythe',color:'#ab47bc',stats:{atk:0.24,rate:-0.05}},
 {id:'dragon_cannon',name:'ドラゴンキャノン',slot:'weapon',set:'prism',rarity:'legend',icon:'cannon',color:'#ffb300',stats:{atk:0.38}},
 {id:'starfall_guitar',name:'スターフォールギター',slot:'weapon',set:'starfall',rarity:'mythic',icon:'guitar',color:'#ef5350',stats:{atk:0.55,range:0.10}},
 {id:'scrap_plate',name:'スクラッププレート',slot:'armor',set:'plasma',rarity:'common',icon:'shield',color:'#9e9e9e',stats:{hp:0.10}},
 {id:'neon_armor',name:'ネオンアーマー',slot:'armor',set:'neon',rarity:'uncommon',icon:'armor',color:'#66bb6a',stats:{hp:0.18}},
 {id:'aegis_shield',name:'イージスシールド',slot:'armor',set:'aegis',rarity:'rare',icon:'aegis',color:'#42a5f5',stats:{hp:0.30}},
 {id:'titan_mail',name:'タイタンメイル',slot:'armor',set:'void',rarity:'epic',icon:'mail',color:'#ab47bc',stats:{hp:0.45}},
 {id:'prism_armor',name:'プリズムアーマー',slot:'armor',set:'prism',rarity:'legend',icon:'prism',color:'#ffb300',stats:{hp:0.70,atk:0.10}},
 {id:'lucky_charm',name:'ラッキーチャーム',slot:'accessory',set:'plasma',rarity:'common',icon:'clover',color:'#9e9e9e',stats:{reward:0.10,farm:0.10}},
 {id:'swift_boots',name:'スイフトブーツ',slot:'accessory',set:'neon',rarity:'uncommon',icon:'boots',color:'#66bb6a',stats:{rate:-0.08}},
 {id:'scope_lens',name:'スコープレンズ',slot:'accessory',set:'aegis',rarity:'rare',icon:'scope',color:'#42a5f5',stats:{range:0.15}},
 {id:'greed_ring',name:'グリードリング',slot:'accessory',set:'void',rarity:'epic',icon:'ring',color:'#ab47bc',stats:{reward:0.25,farm:0.20}},
 {id:'chrono_core',name:'クロノコア',slot:'accessory',set:'prism',rarity:'legend',icon:'hourglass',color:'#ffb300',stats:{rate:-0.15,atk:0.10}},
 {id:'void_crown',name:'ヴォイドクラウン',slot:'accessory',set:'starfall',rarity:'mythic',icon:'crown',color:'#ef5350',stats:{atk:0.25,reward:0.20}},
];
const EQUIP_MAP=Object.fromEntries(EQUIP_DEFS.map(d=>[d.id,d]));
/* Stage 6: 装備セット効果。同系統を2/3点揃えると追加ボーナス（3点は2点分に加算）。
 * サーバー計算が正（equipBonus）。既存装備の基礎性能は下げない上方互換。 */
const EQUIP_SETS={
  neon:{id:'neon',name:'ネオンセット',pieces:3,bonus2:{atk:0.08,rate:-0.05},bonus3:{atk:0.12,reward:0.10}},
  plasma:{id:'plasma',name:'プラズマセット',pieces:3,bonus2:{hp:0.15,farm:0.10},bonus3:{hp:0.20,atk:0.08}},
  aegis:{id:'aegis',name:'イージスセット',pieces:3,bonus2:{hp:0.18,range:0.08},bonus3:{hp:0.25,atk:0.10}},
  void:{id:'void',name:'ヴォイドセット',pieces:3,bonus2:{atk:0.12,reward:0.10},bonus3:{atk:0.18,rate:-0.08}},
  prism:{id:'prism',name:'プリズムセット',pieces:3,bonus2:{atk:0.10,hp:0.15},bonus3:{atk:0.15,range:0.10,reward:0.10}},
  starfall:{id:'starfall',name:'スターフォールセット',pieces:2,bonus2:{atk:0.20,reward:0.15},bonus3:null},
};
const EQUIP_GACHA={cost:300,tenCost:2700,pityAt:30,rates:{common:40,uncommon:30,rare:18,epic:8,legend:3,mythic:1}};
const EQUIP_DISMANTLE={common:2,uncommon:5,rare:12,epic:25,legend:60,mythic:150};
const EQUIP_MAX_LV=10;
function equipScaledStats(def,lv){const m=1+0.25*((lv||1)-1);const o={};for(const[k,v]of Object.entries(def.stats||{}))o[k]=v*m;return o;}
function equipBonus(a,unitId){
  const out={atk:0,hp:0,range:0,rate:0,farm:0,reward:0,list:[],sets:[],setBonus:{}};
  const eq=a&&a.equipment;if(!eq)return out;
  const slots=(eq.equipped||{})[unitId]||{};
  for(const slot of EQUIP_SLOTS){
    const uid=slots[slot];const item=uid&&(eq.items||{})[uid];if(!item)continue;
    const def=EQUIP_MAP[item.defId];if(!def||def.slot!==slot)continue;
    const st=equipScaledStats(def,item.lv);
    for(const k of Object.keys(out))if(k!=='list'&&st[k])out[k]+=st[k];
    out.list.push({slot,uid,defId:def.id,name:def.name,rarity:def.rarity,icon:def.icon,color:def.color,lv:item.lv||1,stats:st,set:def.set||null});
  }
  /* Stage 6: セット効果（フラグOFF時は無効化できる） */
  if (FLAGS.growth) {
    const counts={};
    for (const e of out.list) if (e.set && EQUIP_SETS[e.set]) counts[e.set]=(counts[e.set]||0)+1;
    for (const [setId,count] of Object.entries(counts)) {
      const def=EQUIP_SETS[setId];
      const tiers=[];
      if (count>=2 && def.bonus2) tiers.push(2);
      if (count>=3 && def.bonus3) tiers.push(3);
      for (const tier of tiers) {
        const bonus=tier===2?def.bonus2:def.bonus3;
        for (const [k,v] of Object.entries(bonus)) { out[k]=(out[k]||0)+v; out.setBonus[k]=(out.setBonus[k]||0)+v; }
      }
      out.sets.push({id:setId,name:def.name,count,pieces:def.pieces,activeTiers:tiers,
        bonus2:def.bonus2,bonus3:def.bonus3});
    }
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
const COLLECTION_REWARDS=[{count:5,coins:300,gems:5},{count:10,coins:600,gems:10},{count:15,coins:1000,gems:20},{count:20,coins:1500,gems:30},{count:28,coins:3000,gems:50},{count:37,coins:5000,gems:100},{count:38,coins:10000,gems:200}];
const BEGINNER=[{id:'b1',name:'初バトル',stat:'games',target:1,coins:200,gems:5},{id:'b2',name:'Wave5到達',stat:'bestWave',target:5,coins:300,gems:5},{id:'b3',name:'ガチャ5回',stat:'gacha',target:5,coins:300,gems:10},{id:'b4',name:'ユニット5種',stat:'units',target:5,coins:500,gems:10}];
function challengeMod(){const d=Math.floor(Date.now()/86400000)%3;return [{id:'fast',name:'敵速度+30%・報酬+50%',speed:1.3,hp:1,reward:1.5},{id:'tough',name:'敵HP+50%・報酬+80%',speed:1,hp:1.5,reward:1.8},{id:'rich',name:'敵弱め・報酬2倍',speed:0.9,hp:0.8,reward:2}][d];}
const OLD_UNIT_MAP = {
  cam: 'vector', cam_gold: 'stinger', cam_neon: 'phantom', cam_legend: 'zero_kaiser',
  spk: 'blast', spk_rock: 'quake', spk_party: 'nova', spk_legend: 'galaxia',
  tv: 'cryo', tv_4k: 'blizzard', tv_holo: 'arctica', tv_legend: 'glacier',
};
/* Stage 6: 進化は3段階目まで（既存evo0-2の性能は不変、IIIは上方互換） */
const EVOLUTION={maxEvo:3,requiredLv:10,costs:[50,120,260],names:['通常','進化I','進化II','進化III']};
function unitStats(def, lv, evo) {
  const mul = (1 + 0.12 * ((lv || 1) - 1)) * (1 + 0.35 * (evo || 0));
  return { atk: Math.round(def.atk * mul), hp: Math.round(def.hp * mul) };
}
/* ===== 品質仕上げ: 組み合わせシナジー（サーバー権威・上限付き） =====
 * 設置済みタワー全体（協力時は全プレイヤー分）で判定する。単一ロール偏重では発動せず、
 * 役割を混ぜる編成・配置が小さく得をする。攻撃ボーナス合計は1体あたり最大+12%。
 * クライアントは catalog.synergies の定義と battleState.synergy（発動中ID配列）で表示する。 */
const SYNERGY_ATK_CAP = 1.12;
const SYNERGIES = [
  { id: 'frost_blast', name: '凍結爆撃', needRoles: ['slow', 'aoe'], needLabel: '減速＋範囲',
    desc: '減速と範囲が揃うと範囲火力+8%', bonusText: '範囲火力+8%' },
  { id: 'pin_snipe', name: '足止め狙撃', needRoles: ['slow', 'single'], needLabel: '減速＋単体',
    desc: '減速と単体が揃うと単体火力+6%', bonusText: '単体火力+6%' },
  { id: 'chain_storm', name: '連鎖嵐', needRoles: ['slow'], needChain: true, needLabel: '減速＋連鎖',
    desc: '減速と連鎖が揃うと連鎖対象+1（最大5体）', bonusText: '連鎖対象+1' },
  { id: 'trinity', name: '三位一体', needRoles: ['single', 'aoe', 'slow'], needLabel: '単体＋範囲＋減速',
    desc: '3つの戦闘ロールが揃うと全戦闘タワー火力+4%', bonusText: '全火力+4%' },
  { id: 'economy', name: '経済支援', needRoles: ['farm'], needCombatRoles: 2, needLabel: '経済＋戦闘2ロール',
    desc: '経済と戦闘2ロールが揃うとファーム収入+10%', bonusText: '収入+10%' },
  { id: 'farm_aura', name: '支援オーラ', needRoles: ['farm'], needLabel: '経済Lv3以上（または進化III）',
    desc: '育ったファームの半径11以内の味方火力+5%（重複なし）', bonusText: '周囲火力+5%' },
];
const SYNERGY_MAP = Object.fromEntries(SYNERGIES.map(s => [s.id, s]));
/* towers: [{id?,unitId?,role,chain?,farm?,lv?,evo?,x?,z?,farmAura?}]
 * 戻り値: {active:[id], atkMulByRole, farmMul, chainBonus, mulByTowerId}
 * mulByTowerId は id がある場合のみ（オーラ込み・上限適用済み）。 */
function computeSynergy(towers) {
  const list = Array.isArray(towers) ? towers.filter(Boolean) : [];
  const roles = new Set(list.map(t => t.role).filter(Boolean));
  const hasChain = list.some(t => (t.chain || 0) > 0);
  const combatRoles = ['single', 'aoe', 'slow'].filter(r => roles.has(r)).length;
  const active = [];
  const add = { single: 0, aoe: 0, slow: 0 };
  let farmMul = 1, chainBonus = 0;
  if (roles.has('slow') && roles.has('aoe')) { active.push('frost_blast'); add.aoe += 0.08; }
  if (roles.has('slow') && roles.has('single')) { active.push('pin_snipe'); add.single += 0.06; }
  if (roles.has('slow') && hasChain) { active.push('chain_storm'); chainBonus = 1; }
  if (combatRoles === 3) { active.push('trinity'); add.single += 0.04; add.aoe += 0.04; add.slow += 0.04; }
  if (roles.has('farm') && combatRoles >= 2) { active.push('economy'); farmMul = 1.10; }
  const auraFarms = list.filter(t => t.role === 'farm' && t.farmAura && isFinite(t.x) && isFinite(t.z));
  if (auraFarms.length) active.push('farm_aura');
  const atkMulByRole = {};
  for (const r of Object.keys(add)) atkMulByRole[r] = Math.min(SYNERGY_ATK_CAP, 1 + add[r]);
  const mulByTowerId = {};
  for (const t of list) {
    if (t.id == null || t.role === 'farm' || !atkMulByRole[t.role]) continue;
    let mul = atkMulByRole[t.role];
    if (auraFarms.length && isFinite(t.x) && isFinite(t.z) &&
        auraFarms.some(f => Math.hypot(f.x - t.x, f.z - t.z) <= 11)) mul += 0.05;
    mulByTowerId[t.id] = Math.round(Math.min(SYNERGY_ATK_CAP, mul) * 1000) / 1000;
  }
  return { active, atkMulByRole, farmMul, chainBonus, mulByTowerId, cap: SYNERGY_ATK_CAP };
}
/* 編成（ユニットID配列）でのシナジー見込み。発動中と「あと1つで発動」を返す（表示用）。 */
function synergyForLoadout(unitIds) {
  const defs = (Array.isArray(unitIds) ? unitIds : []).map(id => UNITS[id]).filter(Boolean);
  const cur = computeSynergy(defs.map(d => ({ role: d.role, chain: d.chain })));
  const roles = new Set(defs.map(d => d.role));
  const hasChain = defs.some(d => d.chain > 0);
  const combatRoles = ['single', 'aoe', 'slow'].filter(r => roles.has(r)).length;
  const missing = [];
  for (const s of SYNERGIES) {
    if (cur.active.includes(s.id) || s.id === 'farm_aura') continue;
    const lackRoles = (s.needRoles || []).filter(r => !roles.has(r));
    const lackChain = !!s.needChain && !hasChain;
    const lackCombat = s.needCombatRoles ? Math.max(0, s.needCombatRoles - combatRoles) : 0;
    if (lackRoles.length + (lackChain ? 1 : 0) + lackCombat === 1) {
      const need = lackChain ? '連鎖ユニット'
        : lackCombat ? '戦闘ロールをもう1種'
        : ROLE_META[lackRoles[0]].label;
      missing.push({ id: s.id, name: s.name, needLabel: s.needLabel, desc: s.desc,
        bonusText: s.bonusText, missing: need, hint: 'あと「' + need + '」で発動' });
    }
  }
  return { active: cur.active.map(id => ({ id, name: SYNERGY_MAP[id].name,
      desc: SYNERGY_MAP[id].desc, bonusText: SYNERGY_MAP[id].bonusText })),
    missing, atkMulByRole: cur.atkMulByRole, farmMul: cur.farmMul, chainBonus: cur.chainBonus };
}

/* ===== 品質仕上げ: 強化・進化で攻撃方法が変わる質的変化 =====
 * バトル内強化 Lv3 / Lv5 と、メタ進化II / III で質的に変わる。セーブ形式は不変
 * （既存の tower.lv と units[].evo から毎回導出するだけ）。
 * クライアントは catalog.upgradeMilestones と battleState towers[].qualTier(0/1/2) で表示する。 */
const UPGRADE_MILESTONES = [
  { at: 'battleLv3', label: 'バトル強化 Lv3', desc: '単体は副砲撃、連鎖は対象+1、範囲は半径拡大、単体減速は範囲減速化、経済は支援オーラ解放' },
  { at: 'battleLv5', label: 'バトル強化 Lv5', desc: '副砲撃2体・連鎖さらに+1、範囲減衰緩和、減速強化' },
  { at: 'evo2', label: '進化II', desc: '役割特性が付く（副砲撃/連鎖+1/半径拡大/減速時間延長/収入増）' },
  { at: 'evo3', label: '進化III', desc: '特性が完成する（連鎖さらに+1・範囲減衰緩和・減速強化・オーラ常時）' },
];
/* def + バトルLv + 進化段階 -> 実効パラメータと表示ラベル（純粋関数・サーバー権威） */
function towerQualitative(def, battleLv, evo) {
  const lv = Math.max(1, Math.floor(battleLv) || 1);
  const ev = Math.max(0, Math.min(3, Math.floor(evo) || 0));
  const q = { tier: lv >= 5 ? 2 : lv >= 3 ? 1 : 0,
    multiShot: 0, multiShotFactor: 0.5,
    chain: def.chain || 0, aoe: def.aoe || 0, aoeDecay: [1, 0.6, 0.4],
    slow: def.slow || 0, slowDur: def.slowDur || 0,
    farmMul: 1, farmAura: false, labels: [] };
  const isChain = (def.chain || 0) > 0;
  /* --- バトル内強化 --- */
  if (lv >= 3) {
    if (def.role === 'single' && isChain) { q.chain += 1; q.labels.push('連鎖対象+1'); }
    else if (def.role === 'single') { q.multiShot = 1; q.labels.push('副砲撃（2体目へ50%）'); }
    else if (def.role === 'aoe') { q.aoe = Math.round(q.aoe * 1.15 * 10) / 10; q.labels.push('爆発半径+15%'); }
    else if (def.role === 'slow' && !def.aoe) { q.aoe = 2.5; q.labels.push('範囲減速化（半径2.5）'); }
    else if (def.role === 'slow') { q.aoe = Math.round(q.aoe * 1.15 * 10) / 10; q.labels.push('凍結半径+15%'); }
    else if (def.role === 'farm') { q.farmAura = true; q.labels.push('支援オーラ解放（周囲火力+5%）'); }
  }
  if (lv >= 5) {
    if (def.role === 'single' && isChain) { q.chain += 1; q.labels.push('連鎖対象さらに+1'); }
    else if (def.role === 'single') { q.multiShot = 2; q.labels.push('副砲撃2体へ'); }
    else if (def.role === 'aoe') { q.aoeDecay = [1, 0.75, 0.55]; q.labels.push('範囲減衰緩和'); }
    else if (def.role === 'slow') { q.slow = Math.max(0.28, Math.round(q.slow * 0.85 * 100) / 100); q.labels.push('減速強化'); }
    else if (def.role === 'farm') { q.farmMul *= 1.25; q.labels.push('収入+25%'); }
  }
  /* --- メタ進化（所持データの evo から導出・セーブ互換） --- */
  if (ev >= 2) {
    if (def.role === 'single' && isChain) { q.chain += 1; q.labels.push('進化II: 連鎖対象+1'); }
    else if (def.role === 'single') { q.multiShot = Math.max(q.multiShot, 1); q.multiShotFactor = Math.max(q.multiShotFactor, 0.5); q.labels.push('進化II: 副砲撃'); }
    else if (def.role === 'aoe') { q.aoe = Math.round(q.aoe * 1.08 * 10) / 10; q.labels.push('進化II: 爆発半径+8%'); }
    else if (def.role === 'slow') { q.slowDur = Math.round(q.slowDur * 1.25 * 100) / 100; q.labels.push('進化II: 減速時間+25%'); }
    else if (def.role === 'farm') { q.farmMul *= 1.15; q.labels.push('進化II: 収入+15%'); }
  }
  if (ev >= 3) {
    if (def.role === 'single' && isChain) { q.chain += 1; q.labels.push('進化III: 連鎖対象さらに+1'); }
    else if (def.role === 'single') { q.multiShotFactor = 0.65; q.labels.push('進化III: 副砲撃65%'); }
    else if (def.role === 'aoe') { q.aoeDecay = [1, 0.75, 0.55]; q.labels.push('進化III: 範囲減衰緩和'); }
    else if (def.role === 'slow') { q.slow = Math.max(0.28, Math.round(q.slow * 0.9 * 100) / 100); q.labels.push('進化III: 減速強化'); }
    else if (def.role === 'farm') { q.farmAura = true; q.labels.push('進化III: 支援オーラ常時'); }
  }
  q.chain = Math.min(5, q.chain);
  q.multiShot = Math.min(2, q.multiShot);
  q.farmMul = Math.round(q.farmMul * 1000) / 1000;
  return q;
}
function pickupNow(now) {
  now = now || Date.now();
  const pool = Object.values(UNITS).filter(u => ['legend', 'mythic', 'godly'].includes(u.rarity));
  const hour = Math.floor(now / 3600000);
  const unit = pool[hour % pool.length];
  /* Stage 11: ピックアップ対象・ウェイト・実確率を明示する。
   * 確率 = レアリティ排出率 x ウェイト/(ウェイト+同レアリティ他ユニット数) */
  const weight = eventEffects(now).pickupWeight;
  const sameRarity = Object.values(UNITS).filter(u => u.rarity === unit.rarity).length;
  const chancePct = Math.round(GACHA_RATES[unit.rarity] * weight / (weight + sameRarity - 1) * 1000) / 1000;
  return { unitId: unit.id, rarity: unit.rarity, endsAt: (hour + 1) * 3600000,
    weight, chancePct, fever: weight > 3 };
}
/* ===== Stage 7: シーズン / イベントカレンダー / 称号 / 習慣系 =====
 * 全てサーバー時刻（JST）で自動判定。課金前提にしない（ゲーム内通貨のみ）。
 * シーズン切替でリセットされるのはシーズンポイント・報酬受取・ランキングのみ。
 * キャラ/装備/通貨は一切リセットしない。過去シーズンは履歴として保持する。 */
const JST_MS = 9 * 3600000, DAY_MS = 86400000;
function jstParts(now) {
  const d = new Date((now || Date.now()) + JST_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
    dow: d.getUTCDay(), h: d.getUTCHours(), min: d.getUTCMinutes() };
}
function jstTime(y, m, d, h) { return Date.UTC(y, m - 1, d, h || 0) - JST_MS; }
function jstDateMs(now) { const p = jstParts(now); return jstTime(p.y, p.m, p.d); }

const SEASON_LEN_MS = 56 * DAY_MS; // 8週間
const SEASON_EPOCH = jstTime(2026, 10, 26); // 月曜0時JST起点
const SEASON_NAMES = ['ネオンの夜明け', '結晶の嵐', '紅蓮の咆哮', '氷結の王冠', 'ヴォイドの深淵', 'クロノスの環'];
const SEASON_REWARDS = [
  { tier: 1, points: 30, coins: 300, gems: 0, shards: 0 },
  { tier: 2, points: 150, coins: 600, gems: 5, shards: 10 },
  { tier: 3, points: 400, coins: 1000, gems: 10, shards: 20 },
  { tier: 4, points: 800, coins: 1600, gems: 15, shards: 35 },
  { tier: 5, points: 1400, coins: 2400, gems: 25, shards: 55 },
  { tier: 6, points: 2200, coins: 3400, gems: 35, shards: 80 },
  { tier: 7, points: 3200, coins: 4800, gems: 50, shards: 110 },
  { tier: 8, points: 4500, coins: 6500, gems: 70, shards: 150 },
  { tier: 9, points: 6000, coins: 9000, gems: 100, shards: 200 },
  { tier: 10, points: 8000, coins: 14000, gems: 160, shards: 300 },
];
function seasonInfo(now) {
  now = now || Date.now();
  let idx = Math.floor((now - SEASON_EPOCH) / SEASON_LEN_MS);
  if (idx < 0) idx = 0;
  const startsAt = SEASON_EPOCH + idx * SEASON_LEN_MS;
  const endsAt = startsAt + SEASON_LEN_MS;
  return { no: idx + 1, name: SEASON_NAMES[idx % SEASON_NAMES.length],
    startsAt, endsAt, lenDays: 56,
    daysLeft: Math.max(0, Math.ceil((endsAt - now) / DAY_MS)),
    msLeft: Math.max(0, endsAt - now), serverNow: now };
}
function ensureSeasonData(a, now) {
  const info = seasonInfo(now);
  if (!a.season || typeof a.season !== 'object')
    a.season = { no: info.no, points: 0, claimed: [], history: [], lifetimePoints: 0 };
  const s = a.season;
  if (typeof s.no !== 'number') s.no = info.no;
  if (typeof s.points !== 'number') s.points = 0;
  if (!Array.isArray(s.claimed)) s.claimed = [];
  if (!Array.isArray(s.history)) s.history = [];
  if (typeof s.lifetimePoints !== 'number') s.lifetimePoints = s.points;
  if (s.no < info.no) {
    /* シーズン切替: 履歴へ退避してポイント/受取だけリセット（所持・通貨は不変） */
    s.history.push({ no: s.no, points: s.points, claimed: [...s.claimed], endedAt: info.startsAt });
    s.history = s.history.slice(-12);
    s.no = info.no; s.points = 0; s.claimed = [];
  }
  return s;
}
function addSeasonPoints(a, pts, now) {
  if (!a || !FLAGS.season || !(pts > 0)) return 0;
  const s = ensureSeasonData(a, now);
  const mul = eventEffects(now).seasonPointMul || 1;
  const gained = Math.max(1, Math.round(pts * mul));
  s.points += gained; s.lifetimePoints += gained;
  return gained;
}
/* シーズン報酬の受取判定＋受取済み記録（通貨付与は呼び出し側が台帳経由で行う）。
 * 二重受取はここで弾く（同一tierは1回だけ）。 */
function claimSeasonRewardData(a, tier, now) {
  if (!FLAGS.season) return { ok: false, error: 'シーズンは停止中だ' };
  const s = ensureSeasonData(a, now);
  const def = SEASON_REWARDS.find(r => r.tier === tier);
  if (!def) return { ok: false, error: 'そのシーズン報酬は存在しない' };
  if (s.claimed.includes(tier)) return { ok: false, error: '受取済みだ' };
  if (s.points < def.points)
    return { ok: false, error: 'シーズンポイントが足りない（あと' + (def.points - s.points) + 'pt）' };
  s.claimed.push(tier);
  return { ok: true, reward: { ...def }, seasonNo: s.no };
}

/* ---- イベント定義（サーバー時刻で自動開催/終了） ---- */
const EVENT_DEFS = [
  { id: 'weekend_coin', name: '週末コイン2倍', desc: '土日はバトル/クエストのコイン報酬が2倍', color: '#facc15' },
  { id: 'pickup_fever', name: 'ピックアップフィーバー', desc: '毎日19〜22時はピックアップ排出ウェイト強化', color: '#f472b6' },
  { id: 'limited_boss', name: '限定ボス出現', desc: '金曜18時〜日曜はボス撃破報酬1.5倍', color: '#fb7185' },
  { id: 'xmas', name: 'クリスマスイベント', desc: 'クリスマス島・Xmas Box・Tokenが登場', color: '#ef4444' },
  { id: 'newyear', name: 'ニューイヤーフェス', desc: '年末年始はXP報酬1.5倍', color: '#38bdf8' },
  { id: 'season_finale', name: 'シーズンフィナーレ', desc: 'シーズン最終週はシーズンポイント2倍', color: '#a78bfa' },
];
const EVENT_DEF_MAP = Object.fromEntries(EVENT_DEFS.map(e => [e.id, e]));
function eventOccurrences(now) {
  now = now || Date.now();
  const occ = [];
  const push = (id, startsAt, endsAt, extra) => {
    if (endsAt > now - DAY_MS && startsAt < now + 28 * DAY_MS)
      occ.push({ id, name: EVENT_DEF_MAP[id].name, desc: EVENT_DEF_MAP[id].desc,
        color: EVENT_DEF_MAP[id].color, startsAt, endsAt, ...(extra || {}) });
  };
  const today = jstDateMs(now), p = jstParts(now);
  /* 週末コイン2倍: 土曜0時〜月曜0時 */
  const satOffset = (6 - p.dow + 7) % 7;
  for (const w of [-1, 0, 1, 2]) {
    const start = today + (satOffset + w * 7) * DAY_MS;
    push('weekend_coin', start, start + 2 * DAY_MS);
  }
  /* ピックアップフィーバー: 毎日19〜22時 */
  for (let d = -1; d <= 7; d++) push('pickup_fever', today + d * DAY_MS + 19 * 3600000, today + d * DAY_MS + 22 * 3600000);
  /* 限定ボス: 金曜18時〜月曜0時 */
  const friOffset = (5 - p.dow + 7) % 7;
  for (const w of [-1, 0, 1, 2]) {
    const start = today + (friOffset + w * 7) * DAY_MS + 18 * 3600000;
    push('limited_boss', start, today + (friOffset + w * 7 + 3) * DAY_MS);
  }
  /* クリスマス: 12/1〜1/6（XMAS_EVENT=1/0 は強制上書きで互換維持） */
  if (XMAS_ENV === '1') push('xmas', now - DAY_MS, now + 30 * DAY_MS, { forced: true });
  else if (XMAS_ENV !== '0') {
    for (const y of [p.y - 1, p.y, p.y + 1]) push('xmas', jstTime(y, 12, 1), jstTime(y + 1, 1, 6));
  }
  /* ニューイヤー: 12/31〜1/8 */
  for (const y of [p.y - 1, p.y, p.y + 1]) push('newyear', jstTime(y, 12, 31), jstTime(y + 1, 1, 8));
  /* シーズンフィナーレ: 最終7日 */
  const s0 = seasonInfo(now);
  push('season_finale', s0.endsAt - 7 * DAY_MS, s0.endsAt);
  push('season_finale', s0.endsAt + SEASON_LEN_MS - 7 * DAY_MS, s0.endsAt + SEASON_LEN_MS);
  return occ.sort((a, b) => a.startsAt - b.startsAt);
}
function eventCalendar(now) {
  now = now || Date.now();
  if (!FLAGS.eventCalendar) return { serverNow: now, active: [], upcoming: [], effects: eventEffects(now) };
  const list = eventOccurrences(now).map(o => ({
    ...o,
    status: now >= o.startsAt && now < o.endsAt ? 'active' : (now < o.startsAt ? 'upcoming' : 'ended'),
    msLeft: Math.max(0, o.endsAt - now), msUntil: Math.max(0, o.startsAt - now),
  })).filter(o => o.status !== 'ended');
  const seenActive = new Set(), seenUp = new Set();
  const active = list.filter(o => o.status === 'active' && !seenActive.has(o.id) && seenActive.add(o.id));
  const upcoming = list.filter(o => o.status === 'upcoming' && !seenUp.has(o.id) && seenUp.add(o.id))
    .slice(0, 8);
  return { serverNow: now, active, upcoming, effects: eventEffects(now) };
}
function eventEffects(now) {
  now = now || Date.now();
  const fx = { coinMul: 1, xpMul: 1, pickupWeight: 3, bossRewardMul: 1, seasonPointMul: 1, xmas: false, activeIds: [] };
  if (!FLAGS.eventCalendar) { fx.xmas = XMAS_ENV !== '0'; if (fx.xmas) fx.activeIds.push('xmas'); return fx; }
  for (const o of eventOccurrences(now)) {
    if (!(now >= o.startsAt && now < o.endsAt)) continue;
    if (!fx.activeIds.includes(o.id)) fx.activeIds.push(o.id);
    if (o.id === 'weekend_coin') fx.coinMul = Math.max(fx.coinMul, 2);
    if (o.id === 'pickup_fever') fx.pickupWeight = Math.max(fx.pickupWeight, 6);
    if (o.id === 'limited_boss') fx.bossRewardMul = Math.max(fx.bossRewardMul, 1.5);
    if (o.id === 'xmas') fx.xmas = true;
    if (o.id === 'newyear') fx.xpMul = Math.max(fx.xpMul, 1.5);
    if (o.id === 'season_finale') fx.seasonPointMul = Math.max(fx.seasonPointMul, 2);
  }
  return fx;
}
function xmasActive(now) { return eventEffects(now).xmas; }

/* ---- 称号（獲得条件を満たすと選んで名前横に表示できる） ---- */
const TITLES = [
  { id: 't_rookie', name: 'ルーキー・ディフェンダー', stat: 'level', target: 2, desc: 'Lv2到達' },
  { id: 't_guardian', name: '要塞の守護者', stat: 'level', target: 5, desc: 'Lv5到達' },
  { id: 't_veteran', name: 'ベテラン・コマンダー', stat: 'level', target: 10, desc: 'Lv10到達' },
  { id: 't_legend_cmd', name: 'レジェンド・コマンダー', stat: 'level', target: 15, desc: 'Lv15到達' },
  { id: 't_void_breaker', name: 'ヴォイドを砕く者', stat: 'bestWave', target: 20, desc: 'Wave20到達' },
  { id: 't_fortress_legend', name: '要塞の伝説', stat: 'bestWave', target: 30, desc: 'Wave30到達' },
  { id: 't_collector', name: 'コレクター', stat: 'units', target: 20, desc: 'ユニット20種所持' },
  { id: 't_complete', name: '図鑑の覇者', stat: 'units', target: 38, desc: '図鑑コンプリート' },
  { id: 't_coop', name: '頼れる相棒', stat: 'coop', target: 10, desc: '協力プレイ10回' },
  { id: 't_dungeon', name: '宝箱ハンター', stat: 'dungeonClears', target: 10, desc: 'ダンジョン10回クリア' },
  { id: 't_islands', name: 'ネオン海の覇者', stat: 'islands', target: 12, desc: '12島制圧' },
  { id: 't_login', name: '不動の要塞', stat: 'loginBest', target: 30, desc: '連続ログイン30日' },
  { id: 't_season', name: 'シーズンの星', stat: 'seasonLifetime', target: 1000, desc: 'シーズンポイント累計1000' },
  { id: 't_season_king', name: 'シーズン王者', stat: 'seasonLifetime', target: 8000, desc: 'シーズンポイント累計8000' },
  /* Stage 10: アリーナ称号（stat は profile.statValue の arenaRating/arenaWins） */
  { id: 't_arena_diamond', name: 'アリーナの覇者', stat: 'arenaRating', target: 1500, desc: 'アリーナ・ダイヤモンド到達' },
  { id: 't_arena_master', name: '闘技場の王', stat: 'arenaRating', target: 1750, desc: 'アリーナ・マスター到達' },
  { id: 't_arena_100win', name: '百戦錬磨', stat: 'arenaWins', target: 100, desc: 'アリーナ100勝' },
];
const TITLE_MAP = Object.fromEntries(TITLES.map(t => [t.id, t]));

/* ---- 習慣系: 連続ログイン節目 / 無料箱 / ランダムワールドイベント ---- */
const LOGIN_MILESTONES = [
  { days: 14, coins: 1500, gems: 20, shards: 0 },
  { days: 30, coins: 3500, gems: 50, shards: 50 },
  { days: 50, coins: 6000, gems: 80, shards: 100 },
  { days: 100, coins: 15000, gems: 200, shards: 250 },
  { days: 200, coins: 35000, gems: 400, shards: 500 },
  { days: 365, coins: 80000, gems: 1000, shards: 1000 },
];
const FREE_BOX = { intervalMs: 4 * 3600000, label: '無料ボックス' };
function freeBoxState(a, now) {
  now = now || Date.now();
  const last = (a && typeof a.freeBoxLast === 'number') ? a.freeBoxLast : 0;
  const nextAt = last ? last + FREE_BOX.intervalMs : now;
  return { ready: now >= nextAt, nextAt, msLeft: Math.max(0, nextAt - now), intervalMs: FREE_BOX.intervalMs };
}
function claimFreeBoxData(a, now, rng) {
  if (!FLAGS.habits) return { ok: false, error: '無料ボックスは停止中だ' };
  const st = freeBoxState(a, now);
  if (!st.ready) return { ok: false, error: '無料ボックスはまだ開けられない', nextAt: st.nextAt, msLeft: st.msLeft };
  const rand = typeof rng === 'function' ? rng : Math.random;
  const r = rand();
  const reward = r < 0.55 ? { coins: 150 + Math.floor(rand() * 250), gems: 0, shards: 5 + Math.floor(rand() * 10), label: '無料ボックス' }
    : r < 0.85 ? { coins: 300 + Math.floor(rand() * 400), gems: 3 + Math.floor(rand() * 6), shards: 10 + Math.floor(rand() * 15), label: '銀の無料ボックス' }
    : { coins: 700 + Math.floor(rand() * 700), gems: 12 + Math.floor(rand() * 14), shards: 25 + Math.floor(rand() * 30), label: '金の無料ボックス' };
  a.freeBoxLast = now || Date.now();
  return { ok: true, reward, nextAt: a.freeBoxLast + FREE_BOX.intervalMs };
}
/* ランダムワールドイベント: 3時間スロット内のランダムな20分間だけロビーにボーナス発生。
 * スロット番号から決定的に導くので再起動しても同じ判定になる（サーバー判定）。 */
const WORLD_EVENT = { slotMs: 3 * 3600000, durationMs: 20 * 60000 };
function worldEventSlot(slot) {
  const hash = (Math.imul(slot + 1, 2654435761) >>> 0);
  const offsetMin = hash % 140;
  const startsAt = slot * WORLD_EVENT.slotMs + offsetMin * 60000;
  const tier = hash % 10;
  const reward = tier < 6 ? { coins: 200, gems: 0, shards: 10, label: 'ネオンシャワー' }
    : tier < 9 ? { coins: 450, gems: 5, shards: 20, label: 'ネオンシャワー・改' }
    : { coins: 1000, gems: 20, shards: 50, label: 'レインボーネオンシャワー' };
  return { slotId: 'we' + slot, startsAt, endsAt: startsAt + WORLD_EVENT.durationMs, reward };
}
function randomWorldEvent(now) {
  now = now || Date.now();
  const slot = Math.floor(now / WORLD_EVENT.slotMs);
  const cur = worldEventSlot(slot), next = worldEventSlot(slot + 1);
  const active = now >= cur.startsAt && now < cur.endsAt ? cur : null;
  const upcoming = active ? next : (now < cur.startsAt ? cur : next);
  return { active: active ? { ...active, msLeft: active.endsAt - now } : null,
    next: { ...upcoming, msUntil: Math.max(0, upcoming.startsAt - now) }, serverNow: now };
}
function claimWorldEventData(a, now) {
  if (!FLAGS.habits) return { ok: false, error: 'ワールドイベントは停止中だ' };
  const ev = randomWorldEvent(now);
  if (!ev.active) return { ok: false, error: '今はワールドイベントが発生していない', next: ev.next };
  if (a.worldEventClaimed === ev.active.slotId) return { ok: false, error: '受取済みだ' };
  a.worldEventClaimed = ev.active.slotId;
  return { ok: true, reward: { ...ev.active.reward }, slotId: ev.active.slotId, endsAt: ev.active.endsAt };
}
function collectionInfo(a) {
  const total = Object.keys(UNITS).length;
  const owned = a && a.units ? Object.keys(a.units).filter(id => UNITS[id]).length : 0;
  const claimed = (a && a.collectionClaimed) || [];
  const nextReward = COLLECTION_REWARDS.find(r => !claimed.includes(r.count)) || null;
  return { owned, total, pct: total ? Math.round(owned / total * 1000) / 10 : 0,
    remaining: Math.max(0, total - owned), nextReward,
    claimable: COLLECTION_REWARDS.some(r => owned >= r.count && !claimed.includes(r.count)) };
}

function catalogPayload(now) {
  now = now || Date.now();
  return {
    name: 'NEON DEFENSE ―ネオン要塞―', release: RELEASE, protocolVersion: PROTOCOL_VERSION, flags: { ...FLAGS },
    serverNow: now,
    season: { ...seasonInfo(now), rewards: SEASON_REWARDS },
    eventCalendar: eventCalendar(now), eventDefs: EVENT_DEFS,
    titles: TITLES, loginMilestones: LOGIN_MILESTONES,
    freeBox: { intervalMs: FREE_BOX.intervalMs, label: FREE_BOX.label },
    worldEvent: randomWorldEvent(now),
    units: UNITS, rarities: RARITIES,
    gacha: { cost: GACHA.cost, tenCost: GACHA.tenCost, rates: GACHA_RATES, pityAt: GACHA.pityAt, pickup: pickupNow(now),
      exchangePrices: life.EXCHANGE_PRICES, exchangeExcluded: life.EXCHANGE_EXCLUDED },
    boxes: Object.fromEntries(Object.entries(BOXES).map(([id, b]) => [id,
      b.limited ? { ...b, ...life.limitedBoxState(id, now) } : b])),
    limitedBox: life.limitedBoxWindow(now),
    furniture: life.FURNITURE, homeGrid: life.HOME_GRID,
    pets: life.PETS, petStages: life.PET_STAGES, petFeed: life.PET_FEED,
    minigames: life.MINIGAMES, minigameDailyPointCap: life.MINIGAME_DAILY_POINT_CAP,
    youtube: { channelName: 'じーえす', url: 'https://www.youtube.com/channel/UCXPVcW5ryzohXuyJLUmUzOA' }, stages: STAGES, islands: ISLANDS.map(i=>({...i, unlockText: islandUnlockText(i), boss: islandBoss(i.id)})), storyChapters: STORY_CHAPTERS, difficulties: DIFFICULTIES,
    islandBosses: ISLAND_BOSSES, dungeon: DUNGEON,
    loginBonusTable: LOGIN_BONUS_TABLE, xmasActive: xmasActive(now), skins: SKINS, modes: MODES, traits: TRAITS, collectionRewards: COLLECTION_REWARDS, beginner: BEGINNER, challenge: challengeMod(),
    dupShards: DUP_SHARDS, equipment:{defs:EQUIP_DEFS,slots:EQUIP_SLOTS,slotLabels:EQUIP_SLOT_LABEL,gacha:EQUIP_GACHA,dismantle:EQUIP_DISMANTLE,maxLv:EQUIP_MAX_LV,sets:EQUIP_SETS}, evolution: EVOLUTION, traitReroll: TRAIT_REROLL, traitProbabilities: traitProbabilities(),
    roleMeta: ROLE_META, synergies: SYNERGIES, synergyAtkCap: SYNERGY_ATK_CAP, upgradeMilestones: UPGRADE_MILESTONES,
    unitStatsFormula: 'atk=round(base*(1+0.12*(lv-1))*(1+0.35*evo)), hp=round(baseHp*(1+0.12*(lv-1))*(1+0.35*evo))',
  };
}

module.exports = { XMAS_ACTIVE, XMAS_ENV, xmasActive, SEASON_LEN_MS, SEASON_EPOCH, SEASON_REWARDS, seasonInfo, ensureSeasonData, addSeasonPoints, claimSeasonRewardData, EVENT_DEFS, EVENT_DEF_MAP, eventOccurrences, eventCalendar, eventEffects, TITLES, TITLE_MAP, LOGIN_MILESTONES, FREE_BOX, freeBoxState, claimFreeBoxData, WORLD_EVENT, worldEventSlot, randomWorldEvent, claimWorldEventData, collectionInfo, jstParts, jstTime, UNIT_LINES, ISLAND_BOSSES, ISLAND_BOSS_MAP, islandBoss, DUNGEON, rollDungeonChest, dungeonEventForWave, TRAIT_RANK, TRAIT_REROLL, traitProbabilities, EQUIP_SETS, EVOLUTION, RARITIES, RARITY_HP, DUP_SHARDS, UNIT_ROWS, PLACE_LIMITS, UNITS, STARTERS, GACHA_RATES, GACHA, BOXES, STAGES, STAGE_MAP, ISLANDS, ISLAND_MAP, STORY_CHAPTERS, STORY_MAP, prevIsland, islandUnlocked, islandUnlockText, DIFFICULTIES, DIFF_MAP, LOGIN_BONUS_TABLE, SKINS, QUESTS, ACHS, BP_TIERS, MODES, MODE_MAP, TRAITS, TRAIT_MAP, EQUIP_SLOTS, EQUIP_SLOT_LABEL, EQUIP_DEFS, EQUIP_MAP, EQUIP_GACHA, EQUIP_DISMANTLE, EQUIP_MAX_LV, equipScaledStats, equipBonus, grantEquip, CODES, COLLECTION_REWARDS, BEGINNER, challengeMod, OLD_UNIT_MAP, unitStats, pickupNow, catalogPayload, ROLE_META, UNIT_ROLE_NOTES, SYNERGIES, SYNERGY_MAP, SYNERGY_ATK_CAP, computeSynergy, synergyForLoadout, UPGRADE_MILESTONES, towerQualitative };
