'use strict';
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
const FLAGS={perfOverlay:false,lazyModels:true,townLobby:true,worldMap:true,story:false};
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
  settings:Object.assign({quality:'high',volume:0.7,bgm:true,se:true,sens:1,effects:1,dmgNumbers:true},
    JSON.parse(localStorage.getItem('neonSettings')||'{}')),
};
function saveSettings(){localStorage.setItem('neonSettings',JSON.stringify(S.settings));}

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
  const out={atk:0,hp:0,range:0,rate:0,farm:0,reward:0,list:[]};
  const eq=myEquipment();const slots=eq.equipped[unitId]||{};
  for(const slot of equipCatalog().slots){
    const uid=slots[slot];const item=uid&&eq.items[uid];if(!item)continue;
    const def=equipDef(item.defId);if(!def)continue;
    const st=equipScaled(def,item.lv);
    for(const k in st)out[k]=(out[k]||0)+st[k];
    out.list.push({slot:slot,uid:uid,defId:def.id,name:def.name,rarity:def.rarity,icon:def.icon,color:def.color,lv:item.lv||1,stats:st});
  }
  return out;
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
function toast(msg,cls){
  const d=document.createElement('div');d.className='toast '+(cls||'');d.textContent=msg;
  $('toasts').appendChild(d);
  setTimeout(()=>{d.style.opacity='0';d.style.transition='opacity .4s';},2600);
  setTimeout(()=>d.remove(),3100);
  while($('toasts').children.length>4)$('toasts').firstChild.remove();
}
/* 通貨アイコン(SVG)入りトースト用。呼び出し側でユーザー由来文字列はesc()すること */
function toastHtml(html,cls){
  const d=document.createElement('div');d.className='toast '+(cls||'');d.innerHTML=html;
  $('toasts').appendChild(d);
  setTimeout(()=>{d.style.opacity='0';d.style.transition='opacity .4s';},2600);
  setTimeout(()=>d.remove(),3100);
  while($('toasts').children.length>4)$('toasts').firstChild.remove();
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

