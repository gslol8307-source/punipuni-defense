'use strict';
/* Canvas roundRect fallback (older school-PC browsers) */
if(typeof CanvasRenderingContext2D!=='undefined'&&!CanvasRenderingContext2D.prototype.roundRect){
  CanvasRenderingContext2D.prototype.roundRect=function(x,y,w,h,r){
    r=Math.min(r||0,w/2,h/2);this.moveTo(x+r,y);
    this.arcTo(x+w,y,x+w,y+h,r);this.arcTo(x+w,y+h,x,y+h,r);
    this.arcTo(x,y+h,x,y,r);this.arcTo(x,y,x+w,y,r);this.closePath();return this;};
}
/* ================= NEON DEFENSE client ================= */
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
function angLerp(a,b,t){let d=(b-a)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return a+d*t;}
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Math.floor(Number(n)||0).toLocaleString('ja-JP');
/* ===== Phase 0 基盤: リリース/プロトコル/機能フラグ/性能計測/遅延読み込み ===== */
const RELEASE='__RELEASE__';
const PROTOCOL_VERSION=__PROTOCOL_VERSION__;
const FLAGS={perfOverlay:false,lazyModels:true,townLobby:true,worldMap:true,story:true,dungeon:true,islandBoss:true,growth:true,season:true,eventCalendar:true,titles:true,habits:true,auction:true,clanWar:true,arena:true,gachaExchange:true,limitedBox:true,home:true,pet:true,minigame:true,shortsLink:true};
function flagOn(name){return !!FLAGS[name];}
const PERF={t0:performance.now(),marks:{},fps:0,frames:0,lastFpsAt:performance.now()};
function perfMark(name){PERF.marks[name]=Math.round(performance.now()-PERF.t0);}
window.__neonPerf=PERF;
(function perfLoop(){
  requestAnimationFrame(perfLoop);
  PERF.frames++;
  const nowMs=performance.now();
  if(nowMs-PERF.lastFpsAt>=1000){PERF.fps=PERF.frames;PERF.frames=0;PERF.lastFpsAt=nowMs;
    const el=document.getElementById('perfOverlay');
    if(el)el.textContent='v'+RELEASE+' FPS '+PERF.fps+'\n'+Object.entries(PERF.marks).map(([k,v])=>k+' '+v+'ms').join('\n')+(performance.memory?'\nheap '+Math.round(performance.memory.usedJSHeapSize/1048576)+'MB':'');}
})();
if(new URLSearchParams(location.search).get('perf')==='1'){
  FLAGS.perfOverlay=true;
  document.addEventListener('DOMContentLoaded',()=>{
    const d=document.createElement('div');d.id='perfOverlay';document.body.appendChild(d);
  });
}
/* 遅延読み込みの土台: 同じURLは一度だけ読み、Promiseを共有する */
const _lazyCache={};
function neonLazyLoad(src){
  if(_lazyCache[src])return _lazyCache[src];
  _lazyCache[src]=new Promise((resolve,reject)=>{
    const el=document.createElement('script');el.src=src;el.async=true;
    el.onload=()=>resolve(src);el.onerror=()=>{delete _lazyCache[src];reject(new Error('load failed: '+src));};
    document.head.appendChild(el);
  });
  return _lazyCache[src];
}
window.neonLazyLoad=neonLazyLoad;
/* currency icons: drawn SVG (same shapes as top bar), no emoji */
const CUR_SVG={
 coin:'<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="url(#curCoinG)" stroke="#92400e" stroke-width="3"/><circle cx="24" cy="24" r="14.5" fill="none" stroke="#b45309" stroke-width="2.4"/><path d="M24 14l3.1 6.3 6.9 1-5 4.9 1.2 6.8L24 29.8l-6.2 3.2L19 26.2l-5-4.9 6.9-1z" fill="#fff7d6" stroke="#b45309" stroke-width="1.6" stroke-linejoin="round"/></svg>',
 gem:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 6h20l9 12-19 24L5 18z" fill="url(#curGemG)" stroke="#075985" stroke-width="3" stroke-linejoin="round"/><path d="M5 18h38M14 6l10 12L34 6M24 18v24" fill="none" stroke="#e0faff" stroke-width="2" stroke-linejoin="round"/></svg>',
 shard:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3l13 20-6 22H17L11 23z" fill="url(#curShardG)" stroke="#4c1d95" stroke-width="3" stroke-linejoin="round"/><path d="M24 3v42M11 23h26" fill="none" stroke="#f5f3ff" stroke-width="2" stroke-linejoin="round"/></svg>',
 token:'<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="7" y="14" width="34" height="28" rx="4" fill="url(#curTokenG)" stroke="#78350f" stroke-width="3"/><rect x="4" y="7" width="40" height="10" rx="3" fill="#dc2626" stroke="#7f1d1d" stroke-width="2.6"/><path d="M24 7v35" stroke="#fff7ed" stroke-width="5"/></svg>',
 xp:'<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4l5.9 12 13.1 1.9-9.5 9.2 2.3 13L24 34l-11.8 6.1 2.3-13L5 17.9 18.1 16z" fill="#34d399" stroke="#065f46" stroke-width="3" stroke-linejoin="round"/></svg>'
};
const CUR_LABEL={coin:'コイン',gem:'ジェム',shard:'シャード',token:'Token',xp:'XP'};
function curHtml(kind,amt,plus){
  return '<span class="curAmt '+kind+'">'+CUR_SVG[kind]+'<small>'+CUR_LABEL[kind]+'</small>'+(plus?'+':'')+fmt(amt)+'</span>';
}
function rwHtml(kind,amt){
  return '<span class="rwChip">'+curHtml(kind,amt)+'</span>';
}

const now=()=>performance.now()/1000;

const S={
  mode:'login',
  socket:null, catalog:null, profile:null, mySid:null,
  lobbyPlayers:[], battle:null, prevPhase:null, battleOverShown:false,
  selectedUnit:null, placing:null, selectedTower:null,
  playSel:{stage:null,islandId:null,storyChapter:null,difficulty:null,roomCode:'',mode:'normal'},
  trade:null, panel:null, camMode:'follow',
  settings:(()=>{const d={quality:'high',volume:0.7,bgmVolume:1,seVolume:1,bgm:true,se:true,sens:1,effects:1,dmgNumbers:true,stickSize:1,shiftLock:false,strikeMouseSens:1,strikeTouchSens:1,strikeAdsSens:0.6,arenaSens:1};
    let saved={};try{saved=JSON.parse(localStorage.getItem('neonSettings')||'{}')||{};}catch(e){saved={};}
    if(!saved.quality){const mob=/Android|iPhone|iPad/i.test(navigator.userAgent);
      d.quality=(mob&&(navigator.hardwareConcurrency||8)<=4)?'low':mob?'mid':'high';}
    const s=Object.assign(d,saved);
    if(!['low','mid','high'].includes(s.quality))s.quality='mid';
    s.volume=clamp(Number(s.volume)||0,0,1);s.effects=clamp(Number(s.effects==null?1:s.effects),0,1);
    /* bgmVolume/seVolume: 全体音量(volume)に対する個別倍率。既定1で従来の音量と完全互換 */
    s.bgmVolume=clamp(s.bgmVolume==null?1:Number(s.bgmVolume),0,1);
    s.seVolume=clamp(s.seVolume==null?1:Number(s.seVolume),0,1);
    if(isNaN(s.bgmVolume))s.bgmVolume=1;
    if(isNaN(s.seVolume))s.seVolume=1;
    s.sens=clamp(Number(s.sens)||1,0.3,2.5);
    s.strikeMouseSens=clamp(Number(s.strikeMouseSens)||1,0.2,3);
    s.strikeTouchSens=clamp(Number(s.strikeTouchSens)||1,0.2,3);
    s.strikeAdsSens=clamp(s.strikeAdsSens==null?0.6:Number(s.strikeAdsSens),0.2,1.5);
    if(isNaN(s.strikeAdsSens))s.strikeAdsSens=0.6;
    s.arenaSens=clamp(Number(s.arenaSens)||1,0.2,3);s.stickSize=clamp(Number(s.stickSize)||1,0.6,1.6);
    return s;})(),
};
function saveSettings(){localStorage.setItem('neonSettings',JSON.stringify(S.settings));}
/* ===== UI操作感: モーション削減判定 / 押下フィードバック / スライダー塗り =====
   reduced-motion・低画質・エフェクト0ではアニメーションを削減する。
   body.reducedMotion / body.lowFx はCSS側の削減スイッチ。 */
const _reducedMotionMq=window.matchMedia?matchMedia('(prefers-reduced-motion: reduce)'):null;
function uiMotionReduced(){
  return !!((_reducedMotionMq&&_reducedMotionMq.matches)
    ||S.settings.quality==='low'||S.settings.effects===0);
}
function applyUiMotion(){
  const b=document.body;if(!b)return;
  b.classList.toggle('reducedMotion',uiMotionReduced());
  b.classList.toggle('lowFx',S.settings.quality==='low'||uiMotionReduced());
}
if(_reducedMotionMq&&_reducedMotionMq.addEventListener)_reducedMotionMq.addEventListener('change',applyUiMotion);
document.addEventListener('DOMContentLoaded',applyUiMotion);
/* rangeスライダーの塗り割合(--p)をCSSへ渡す */
function setRangeFill(el){
  if(!el||el.type!=='range')return;
  const min=Number(el.min)||0,max=Number(el.max)||100;
  const p=max>min?clamp((Number(el.value)-min)/(max-min)*100,0,100):0;
  el.style.setProperty('--p',p+'%');
}
document.addEventListener('input',e=>{if(e.target&&e.target.type==='range')setRangeFill(e.target);},true);
/* ボタン押下反応の共通委譲: 縮小+発光(.pressed)とクリック音。
   既存ハンドラがSE.click()を鳴らした直後は二重に鳴らさない。 */
let _lastClickSeAt=0,_clickSeWrapped=false;
function _wrapClickSe(){
  if(_clickSeWrapped||typeof SE==='undefined'||!SE||typeof SE.click!=='function')return;
  const orig=SE.click;
  SE.click=function(){_lastClickSeAt=performance.now();return orig.apply(SE,arguments);};
  _clickSeWrapped=true;
}
const PRESS_SEL='button,.btn,.railBtn,.ucard,.placeCard,.diffBtn,.slot,.stageCard,.islNode,[role="button"]';
function _pressTarget(e){
  const t=e.target;
  if(!t||!t.closest)return null;
  const el=t.closest(PRESS_SEL);
  if(!el||el.disabled||el.classList.contains('hidden'))return null;
  if(el.closest('#stickBase')||el.classList.contains('touchBtn'))return null; /* ゲーム操作ボタンは既存演出のまま */
  return el;
}
document.addEventListener('pointerdown',e=>{
  _wrapClickSe();
  const el=_pressTarget(e);if(!el)return;
  el.classList.add('pressed');
  const clear=()=>{el.classList.remove('pressed');
    el.removeEventListener('pointerup',clear);el.removeEventListener('pointercancel',clear);
    el.removeEventListener('pointerleave',clear);};
  el.addEventListener('pointerup',clear);
  el.addEventListener('pointercancel',clear);
  el.addEventListener('pointerleave',clear);
  setTimeout(clear,450);
},true);
document.addEventListener('click',e=>{
  const el=_pressTarget(e);if(!el)return;
  if(el.dataset&&el.dataset.noClickSound!=null)return;
  /* 既存ハンドラ側で鳴った場合は委譲側では鳴らさない（同一クリックの二重音防止） */
  if(performance.now()-_lastClickSeAt<150)return;
  if(typeof SE!=='undefined'&&SE&&typeof SE.click==='function')SE.click();
});
/* Stage 7: サーバー時刻との差を保持し、残り時間表示をサーバー判定に合わせる */
S.serverNowOffset=0;
function serverNowMs(){return Date.now()+(S.serverNowOffset||0);}
function noteServerNow(serverNow){if(serverNow)S.serverNowOffset=serverNow-Date.now();}
function fmtRemain(ms){
  ms=Math.max(0,ms||0);
  const d=Math.floor(ms/86400000),h=Math.floor(ms%86400000/3600000),m=Math.floor(ms%3600000/60000);
  if(d>0)return 'あと'+d+'日'+(h?h+'時間':'');
  if(h>=10)return 'あと'+h+'時間';
  if(h>0)return 'あと'+h+'時間'+(m?m+'分':'');
  if(m>0)return 'あと'+m+'分';
  return 'まもなく終了';
}
function fmtUntil(ms){
  ms=Math.max(0,ms||0);
  const d=Math.floor(ms/86400000),h=Math.floor(ms%86400000/3600000),m=Math.floor(ms%3600000/60000);
  if(d>0)return d+'日後';
  if(h>=10)return h+'時間後';
  if(h>0)return h+'時間'+(m?m+'分':'')+'後';
  if(m>0)return m+'分後';
  return 'まもなく開始';
}
function fmtDateJST(ms){
  try{return new Date(ms).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});}
  catch(e){return '';}
}

/* ---------- catalog helpers ---------- */
const units=()=> (S.catalog&&S.catalog.units)||{};
const unitOf=id=>units()[id]||null;
const rarities=()=> (S.catalog&&S.catalog.rarities)||{};
function rarityInfo(key){
  const r=rarities()[key]||{};
  return {label:r.label||key||'?',color:r.color||'#94a3b8',color2:r.color2||null};
}
function rarityClass(key){
  const k=String(key||'').toLowerCase();
  if(k.includes('christmas')||k.includes('xmas'))return 'rar-christmas';
  if(k.includes('godly'))return 'rar-godly';
  if(k.includes('exclusive'))return 'rar-exclusive';
  return '';
}
function rarityBorderStyle(key){
  const k=String(key||'').toLowerCase(),r=rarityInfo(key);
  if(k.includes('christmas')||k.includes('xmas'))
    return 'border-color:#e11d48;background-image:linear-gradient(160deg,rgba(225,29,72,.16),rgba(22,163,74,.16))';
  if(k.includes('godly'))return 'border-color:#1d4ed8';
  if(k.includes('exclusive'))return 'border-color:#c4b5fd';
  return 'border-color:'+r.color;
}
function isHighRarity(key){
  const k=String(key||'').toLowerCase();
  return /godly|exclusive|christmas|xmas|legend|mythic|secret|ultra/.test(k);
}
const ROLE_LABEL={single:'単体',aoe:'AoE',slow:'スロー',farm:'ファーム',chain:'連鎖',
  support:'支援',sniper:'狙撃',summon:'召喚',heal:'回復',tank:'タンク',dps:'火力'};
function roleTags(u){
  const t=[];
  if(u.role)t.push(ROLE_LABEL[String(u.role).toLowerCase()]||u.role);
  if(u.aoe&&!t.includes('AoE'))t.push('AoE');
  if(u.slow&&!t.includes('スロー'))t.push('スロー');
  if(u.farm&&!t.includes('ファーム'))t.push('ファーム');
  if(u.chain&&!t.includes('連鎖'))t.push('連鎖');
  return t;
}
function ownedOf(id){return (S.profile&&S.profile.units&&S.profile.units[id])||null;}
function effStats(u,own){
  const lv=(own&&own.lv)||1, evo=(own&&own.evo)||0;
  const m=(1+0.12*(lv-1))*(1+0.35*evo);
  const eq=equipBonusOf(u.id);
  return {atk:Math.round((u.atk||0)*m*(1+eq.atk)),hp:Math.round((u.hp||0)*m*(1+eq.hp)),lv,evo,eq};
}
/* ---- equipment (client mirror of server defs; server is authoritative) ---- */
function equipCatalog(){return (S.catalog&&S.catalog.equipment)||{defs:[],slots:['weapon','armor','accessory'],slotLabels:{weapon:'武器',armor:'防具',accessory:'アクセサリー'},gacha:{cost:300,tenCost:2700,pityAt:30,rates:{}},dismantle:{},maxLv:10};}
function equipDef(defId){return equipCatalog().defs.find(d=>d.id===defId)||null;}
function myEquipment(){const e=(S.profile&&S.profile.equipment)||{};return {items:e.items||{},equipped:e.equipped||{}};}
function equipScaled(def,lv){const m=1+0.25*((lv||1)-1);const o={};for(const k in (def.stats||{}))o[k]=def.stats[k]*m;return o;}
function equipBonusOf(unitId){
  const out={atk:0,hp:0,range:0,rate:0,farm:0,reward:0,list:[],sets:[],setBonus:{}};
  const eq=myEquipment();const slots=eq.equipped[unitId]||{};
  for(const slot of equipCatalog().slots){
    const uid=slots[slot];const item=uid&&eq.items[uid];if(!item)continue;
    const def=equipDef(item.defId);if(!def)continue;
    const st=equipScaled(def,item.lv);
    for(const k in st)out[k]=(out[k]||0)+st[k];
    out.list.push({slot:slot,uid:uid,defId:def.id,name:def.name,rarity:def.rarity,icon:def.icon,color:def.color,lv:item.lv||1,stats:st,set:def.set||null});
  }
  /* Stage 6: 装備セット効果（サーバー計算のミラー） */
  if(flagOn('growth')){
    const sets=(equipCatalog().sets)||{};
    const counts={};
    out.list.forEach(e=>{if(e.set&&sets[e.set])counts[e.set]=(counts[e.set]||0)+1;});
    Object.keys(counts).forEach(setId=>{
      const def=sets[setId],count=counts[setId],tiers=[];
      if(count>=2&&def.bonus2)tiers.push(2);
      if(count>=3&&def.bonus3)tiers.push(3);
      tiers.forEach(tier=>{
        const bonus=tier===2?def.bonus2:def.bonus3;
        Object.keys(bonus).forEach(k=>{out[k]=(out[k]||0)+bonus[k];out.setBonus[k]=(out.setBonus[k]||0)+bonus[k];});
      });
      out.sets.push({id:setId,name:def.name,count:count,pieces:def.pieces,activeTiers:tiers,bonus2:def.bonus2,bonus3:def.bonus3});
    });
  }
  return out;
}
function equipSetText(unitId){
  const eq=equipBonusOf(unitId);
  if(!eq.sets.length)return '';
  return eq.sets.map(s=>s.name+' '+s.count+'/'+s.pieces+'点'+
    (s.activeTiers.length?'（'+s.activeTiers.join('+')+'点効果発動中）':'（あと'+(2-s.count)+'点で発動）')).join('　');
}
function evoInfo(){
  return (S.catalog&&S.catalog.evolution)||{maxEvo:3,requiredLv:10,costs:[50,120,260],names:['通常','進化I','進化II','進化III']};
}
function traitProbHtml(currentId){
  const list=(S.catalog&&S.catalog.traitProbabilities)||[];
  if(!list.length)return '';
  return list.map(t=>'<span class="chip"'+(t.id===currentId?' style="border-color:var(--gold);color:var(--gold)"':'')+
    ' title="'+esc(t.desc)+'">'+esc(t.name)+' '+esc(t.pct)+'%</span>').join(' ');
}
const EQUIP_STAT_LABEL={atk:'攻撃',hp:'HP',range:'射程',rate:'攻撃速度',farm:'生成量',reward:'撃破報酬'};
function equipStatText(stats){
  return Object.keys(stats||{}).map(k=>{
    const v=stats[k];const pct=Math.round(Math.abs(v)*100);
    const sign=k==='rate'?(v<0?'+':'-'):(v>=0?'+':'-');
    return (EQUIP_STAT_LABEL[k]||k)+' '+sign+pct+'%';
  }).join('　');
}
function equipBonusText(unitId){
  const eq=equipBonusOf(unitId);
  if(!eq.list.length)return '';
  const st={};for(const k of ['atk','hp','range','rate','farm','reward'])if(eq[k])st[k]=eq[k];
  return equipStatText(st);
}
function unitColor(u){
  if(!u)return 0x22d3ee;
  if(typeof u.color==='number')return u.color;
  if(typeof u.color==='string'&&u.color){const c=parseInt(u.color.replace('#',''),16);if(!isNaN(c))return c;}
  const rc=rarityInfo(u.rarity).color;const c=parseInt(String(rc).replace('#',''),16);
  return isNaN(c)?0x22d3ee:c;
}
function colorCss(c){return '#'+(c>>>0).toString(16).padStart(6,'0').slice(-6);}
function skinColor(skinId){
  const list=skinList();
  const sk=list.find(s=>s&&(s.id===skinId));
  if(sk&&sk.color){const c=typeof sk.color==='number'?sk.color:parseInt(String(sk.color).replace('#',''),16);
    if(!isNaN(c))return c;}
  if(!skinId)return 0x2563eb;
  let h=0;const str=String(skinId);for(let i=0;i<str.length;i++)h=(h*31+str.charCodeAt(i))>>>0;
  return new THREE.Color().setHSL((h%360)/360,0.75,0.5).getHex();
}
function skinList(){
  const skins=(S.catalog&&S.catalog.skins)||[];
  return Array.isArray(skins)?skins:Object.keys(skins).map(k=>Object.assign({id:k},skins[k]));
}

/* ---------- toast / announce / chat ---------- */
function _toastExit(d,holdMs){
  setTimeout(()=>d.classList.add('toastOut'),holdMs);
  setTimeout(()=>d.remove(),holdMs+420);
  while($('toasts').children.length>4)$('toasts').firstChild.remove();
}
function toast(msg,cls){
  const d=document.createElement('div');d.className='toast '+(cls||'');d.textContent=msg;
  $('toasts').appendChild(d);
  _toastExit(d,2600);
}
/* 通貨アイコン(SVG)入りトースト用。呼び出し側でユーザー由来文字列はesc()すること */
function toastHtml(html,cls){
  const d=document.createElement('div');d.className='toast '+(cls||'');d.innerHTML=html;
  $('toasts').appendChild(d);
  _toastExit(d,2600);
}

/* ===== Stage 4: drawn SVG icons (catalog icon keys, no emoji) ===== */
const ICON_PATHS={
 blade:'<path d="M34 4l6 6-20 20-7 2 2-7z" fill="currentColor"/><path d="M13 27l8 8M9 31l8 8-4 4-8-8z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/>',
 rifle:'<path d="M4 30h24l6-8h8v6h-9l-3 6h-6l2-6H12l-3 8H4z" fill="currentColor"/><circle cx="38" cy="14" r="3.4" fill="currentColor"/>',
 lance:'<path d="M24 3v34M13 12l11-7 11 7M17 20l7-5 7 5" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 45h12" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
 scythe:'<path d="M38 5a17 17 0 1 0 5 24A20 20 0 0 1 38 5z" fill="currentColor"/><path d="M14 40l18-18" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
 cannon:'<circle cx="18" cy="32" r="11" fill="currentColor"/><path d="M24 26l16-14 5 5-14 16z" fill="currentColor"/><path d="M10 44h24" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
 guitar:'<circle cx="17" cy="33" r="11" fill="currentColor"/><circle cx="17" cy="33" r="4.5" fill="#0d1528"/><path d="M24 26L42 8l4 4-18 18z" fill="currentColor"/>',
 shield:'<path d="M24 4l16 5v13c0 11-7 18-16 22C15 40 8 33 8 22V9z" fill="currentColor"/><path d="M24 10l10 3v9c0 7-4 12-10 15-6-3-10-8-10-15v-9z" fill="rgba(13,21,40,.45)"/>',
 armor:'<path d="M16 6h16l8 10-6 4v20H14V20l-6-4z" fill="currentColor"/><path d="M18 14h12M18 24h12M18 34h12" stroke="rgba(13,21,40,.5)" stroke-width="3.4" stroke-linecap="round"/>',
 aegis:'<path d="M24 3l17 6v13c0 11-7 18-17 22C14 40 7 33 7 22V9z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M24 13l3.2 6.5 7.1 1-5.1 5 1.2 7.1L24 29.2l-6.4 3.4 1.2-7.1-5.1-5 7.1-1z" fill="currentColor"/>',
 mail:'<path d="M8 44V20l8-6v-8h16v8l8 6v24h-9V30H17v14z" fill="currentColor"/><path d="M21 14h6v6h-6z" fill="rgba(13,21,40,.55)"/>',
 prism:'<path d="M24 4l14 20-14 20L10 24z" fill="currentColor"/><path d="M10 24h28M24 4v40" stroke="rgba(13,21,40,.45)" stroke-width="3"/>',
 clover:'<circle cx="17" cy="17" r="9" fill="currentColor"/><circle cx="31" cy="17" r="9" fill="currentColor"/><circle cx="17" cy="30" r="9" fill="currentColor"/><circle cx="31" cy="30" r="9" fill="currentColor"/><path d="M24 34c0 6-2 9-6 11" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>',
 boots:'<path d="M14 5h13v22l13 8v8H14z" fill="currentColor"/><path d="M14 43h28" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
 scope:'<circle cx="20" cy="20" r="13" fill="none" stroke="currentColor" stroke-width="5"/><path d="M30 30l13 13" stroke="currentColor" stroke-width="6" stroke-linecap="round"/><circle cx="20" cy="20" r="3.4" fill="currentColor"/>',
 ring:'<circle cx="24" cy="31" r="13" fill="none" stroke="currentColor" stroke-width="5"/><path d="M17 12h14l-7 9z" fill="currentColor"/>',
 hourglass:'<path d="M13 4h22M13 44h22M16 4c0 12 16 12 16 20S16 36 16 44M32 4c0 12-16 12-16 20s16 8 16 20" fill="none" stroke="currentColor" stroke-width="3.8" stroke-linecap="round"/>',
 crown:'<path d="M6 36L4 14l13 9 7-15 7 15 13-9-2 22z" fill="currentColor"/><path d="M8 43h32" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
 moon:'<path d="M36 5a19 19 0 1 0 7 27A22 22 0 0 1 36 5z" fill="currentColor"/>',
 drop:'<path d="M24 4c7 10 13 17 13 26a13 13 0 1 1-26 0c0-9 6-16 13-26z" fill="currentColor"/>',
 diamond:'<path d="M24 5l17 19-17 19L7 24z" fill="currentColor"/><path d="M7 24h34M24 5v38" stroke="rgba(13,21,40,.4)" stroke-width="3"/>',
 venom:'<circle cx="24" cy="24" r="7" fill="currentColor"/><path d="M24 6a18 18 0 0 1 15 9l-8 3a11 11 0 0 0-7-5zM41 33a18 18 0 0 1-15 9l-1-9a11 11 0 0 0 8-4zM16 40A18 18 0 0 1 9 22l9 2a11 11 0 0 0 3 8z" fill="currentColor"/>',
 orb:'<circle cx="24" cy="24" r="17" fill="currentColor"/><ellipse cx="24" cy="24" rx="22" ry="7" fill="none" stroke="currentColor" stroke-width="3" transform="rotate(-18 24 24)"/>',
 trophy:'<path d="M14 5h20v12a10 10 0 0 1-20 0z" fill="currentColor"/><path d="M14 9H6a8 8 0 0 0 9 9M34 9h8a8 8 0 0 1-9 9M24 27v8M14 43h20M18 35h12v8H18z" fill="none" stroke="currentColor" stroke-width="3.8" stroke-linecap="round"/>',
 medal:'<circle cx="24" cy="31" r="12" fill="currentColor"/><path d="M24 24l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="rgba(13,21,40,.5)"/><path d="M16 5l8 15 8-15" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/>',
 skull:'<path d="M24 5a16 15 0 0 1 16 15c0 6-3 9-7 11v8H15v-8c-4-2-7-5-7-11A16 15 0 0 1 24 5z" fill="currentColor"/><circle cx="17" cy="22" r="4" fill="#0d1528"/><circle cx="31" cy="22" r="4" fill="#0d1528"/><path d="M20 39v-5M28 39v-5" stroke="#0d1528" stroke-width="3.4" stroke-linecap="round"/>',
 star:'<path d="M24 4l5.9 12 13.1 1.9-9.5 9.2 2.3 13L24 34l-11.8 6.1 2.3-13L5 17.9 18.1 16z" fill="currentColor"/>',
 card:'<rect x="10" y="5" width="28" height="38" rx="5" fill="currentColor"/><path d="M24 14l3 6 6.6 1-4.8 4.6 1.2 6.6-6-3.2-6 3.2 1.2-6.6L14.4 21 21 20z" fill="rgba(13,21,40,.5)"/>',
 gift:'<rect x="7" y="18" width="34" height="25" rx="3" fill="currentColor"/><rect x="4" y="10" width="40" height="9" rx="3" fill="currentColor" opacity=".75"/><path d="M24 10v33" stroke="rgba(13,21,40,.45)" stroke-width="5"/>',
 mailicon:'<rect x="5" y="11" width="38" height="27" rx="4" fill="currentColor"/><path d="M7 14l17 13 17-13" fill="none" stroke="rgba(13,21,40,.55)" stroke-width="4" stroke-linejoin="round"/>'
};
function iconHtml(key,color,size){
  const path=ICON_PATHS[key]||ICON_PATHS.star;
  const c=/^#[0-9a-fA-F]{3,8}$/.test(String(color||''))?color:'#fde68a';
  const sz=size||22;
  return '<span class="drawnIcon" style="color:'+c+';width:'+sz+'px;height:'+sz+'px" aria-hidden="true">'+
    '<svg viewBox="0 0 48 48" width="'+sz+'" height="'+sz+'">'+path+'</svg></span>';
}
/* ===== Stage 4: shared reward FX (count-up + currency fly-to-bar) ===== */
function fxOn(){return (!S.settings||S.settings.effects==null||S.settings.effects>0)&&!uiMotionReduced();}
function fxScale(){return clamp(S.settings&&S.settings.effects!=null?S.settings.effects:1,0,1);}
function countUp(el,to,dur,prefix){
  if(!el)return;
  to=Math.round(Number(to)||0);
  if(!fxOn()||dur===0){el.textContent=(prefix||'')+fmt(to);return;}
  const t0=performance.now(),ms=dur||750;
  const step=t=>{
    const f=clamp((t-t0)/ms,0,1),e=1-Math.pow(1-f,3);
    el.textContent=(prefix||'')+fmt(Math.round(to*e));
    if(f<1&&el.isConnected)requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function curTargetEl(kind){
  const map={coin:'curCoins',gem:'curGems',shard:'curShards',token:'curGinger'};
  if(S.mode==='battle'&&kind==='coin'){const b=$('bMoneyWrap');if(b&&b.offsetParent)return b;}
  const el=$(map[kind]||'curCoins');
  return (el&&el.offsetParent)?el:null;
}
function flyCurrency(kind,count,fromXY){
  if(!fxOn()||!CUR_SVG[kind])return;
  const target=curTargetEl(kind);
  const tx=target?target.getBoundingClientRect().left+10:innerWidth-90;
  const ty=target?target.getBoundingClientRect().top+10:70;
  const fx=fromXY?fromXY.x:innerWidth/2, fy=fromXY?fromXY.y:innerHeight*0.55;
  const n=clamp(Math.round(count||8),3,14);
  for(let i=0;i<n;i++){
    const d=document.createElement('div');
    d.className='flyCur';d.innerHTML=CUR_SVG[kind];
    d.style.left=fx+'px';d.style.top=fy+'px';
    document.body.appendChild(d);
    const spread=(Math.random()-0.5)*130, arc=-(50+Math.random()*90);
    const anim=d.animate([
      {transform:'translate(-50%,-50%) scale(.6) rotate(0deg)',opacity:0},
      {transform:'translate(calc(-50% + '+spread+'px),calc(-50% + '+arc+'px)) scale(1.15) rotate(160deg)',opacity:1,offset:0.38},
      {transform:'translate(calc(-50% + '+(tx-fx)+'px),calc(-50% + '+(ty-fy)+'px)) scale(.55) rotate(340deg)',opacity:0.95}
    ],{duration:780+Math.random()*320,delay:i*45,easing:'cubic-bezier(.25,.7,.3,1)',fill:'forwards'});
    anim.onfinish=()=>{d.remove();
      if(target){target.classList.remove('curPulse');void target.offsetWidth;target.classList.add('curPulse');}};
    setTimeout(()=>d.remove(),1800);
  }
}
/* Reward toast with count-up amounts + fly FX. amounts: {coin,gem,shard,token,xp} */
function rewardToast(reason,amounts){
  const kinds=[['coin','コイン'],['gem','ジェム'],['token','Token'],['shard','シャード'],['xp','XP']]
    .filter(([k])=>amounts&&amounts[k]);
  const d=document.createElement('div');d.className='toast reward rewardToast';
  d.innerHTML=(reason?'<span class="rwReason">'+esc(reason)+'</span>':'')+
    kinds.map(([k,label])=>'<span class="rwAmt">'+CUR_SVG[k]+'<small>'+label+'</small><b data-rw="'+k+'">+0</b></span>').join('');
  $('toasts').appendChild(d);
  kinds.forEach(([k])=>countUp(d.querySelector('[data-rw="'+k+'"]'),amounts[k],800,'+'));
  const main=kinds.find(([k])=>k!=='xp');
  if(main)flyCurrency(main[0],Math.min(12,4+Math.log10(Math.max(10,amounts[main[0]]))*3),
    {x:innerWidth/2,y:innerHeight-190});
  _toastExit(d,3000);
  return d;
}
/* レベルアップ演出（中央バナー+リング）。レベル変化を検知した側から呼ぶ */
let _levelUpTimer=null;
function showLevelUp(level){
  let el=$('levelUpBanner');
  if(!el){el=document.createElement('div');el.id='levelUpBanner';document.body.appendChild(el);}
  el.innerHTML='<span class="luRing" aria-hidden="true"></span>'+
    '<span class="luMain">LEVEL UP</span>'+
    '<span class="luSub">Lv'+esc(level)+'</span>';
  el.classList.remove('hidden','luOut');
  el.classList.remove('luIn');void el.offsetWidth;el.classList.add('luIn');
  clearTimeout(_levelUpTimer);
  _levelUpTimer=setTimeout(()=>{
    el.classList.add('luOut');
    setTimeout(()=>el.classList.add('hidden'),uiMotionReduced()?0:380);
  },2400);
}

let announceTimer=null;
function showAnnounce(text,from){
  const a=$('announce');
  a.innerHTML='<span class="txt">'+esc(text)+(from?'<span class="from">― '+esc(from)+' ―</span>':'')+'</span>';
  a.classList.remove('hidden');
  clearTimeout(announceTimer);
  announceTimer=setTimeout(()=>a.classList.add('hidden'),5000);
  SE.announce();
}
function addChat(name,msg,sys){
  const log=$('chatLog');const d=document.createElement('div');
  d.innerHTML=sys?'<span style="color:#fbbf24;font-weight:700">'+esc(msg)+'</span>'
    :'<span class="cn">'+esc(name)+'</span> '+esc(msg);
  log.appendChild(d);
  while(log.children.length>40)log.firstChild.remove();
  log.scrollTop=log.scrollHeight;
}

