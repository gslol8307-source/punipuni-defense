/* ================= panels ================= */
const PANEL_TITLES={
  loadout:'編成 <span class="accent">/ UNITS</span>',
  gacha:'召喚ゲート <span class="accent">/ GACHA</span>',
  shop:'ショップ <span class="accent">/ SHOP</span>',
  event:'イベント <span class="accent">/ EVENT</span>',
  quests:'クエスト <span class="accent">/ QUESTS</span>',
  pass:'バトルパス <span class="accent">/ PASS</span>',
  ranking:'ランキング <span class="accent">/ RANKING</span>',
  online:'オンライン <span class="accent">/ PLAYERS</span>',
  settings:'設定 <span class="accent">/ SETTINGS</span>',
  profile:'プロフィール <span class="accent">/ PROFILE</span>',
  play:'ワールドマップ <span class="accent">/ WORLD MAP</span>',
  admin:'管理者 <span class="accent">/ ADMIN</span>',
  mail:'郵便 <span class="accent">/ MAIL</span>',
  clan:'クラン <span class="accent">/ CLAN</span>',
  market:'トレード広場 <span class="accent">/ MARKET</span>',
  collection:'図鑑 <span class="accent">/ COLLECTION</span>',
  equipment:'装備 <span class="accent">/ EQUIPMENT</span>',
};
const PANEL_NAV=[['quests','クエスト'],['pass','パス'],['ranking','ランキング'],['mail','郵便'],['clan','クラン'],['market','トレード広場'],['collection','図鑑'],['equipment','装備'],['online','オンライン'],['settings','設定']];
const PANEL_NAV_GROUPS=[['報酬',['quests','pass','mail']],['交流',['clan','market','online','ranking']],['育成',['collection','equipment']],['その他',['settings']]];
function renderPanelNav(name){
  const nav=$('panelNav');
  if(!['shop','loadout','event','quests','pass','ranking','online','settings','profile','mail','clan','market','collection','equipment'].includes(name)){
    nav.classList.add('hidden');nav.innerHTML='';return;
  }
  const claimable=S.profile&&(S.profile.quests||[]).some(q=>!q.claimed&&(q.progress||0)>=(q.target||1));
  const navLabel=Object.fromEntries(PANEL_NAV);
  nav.innerHTML=PANEL_NAV_GROUPS.map(([grp,keys])=>
    '<span class="navGrp">'+grp+'</span>'+keys.map(key=>
    '<button data-nav="'+key+'"'+(key===name?' class="on"':'')+'>'+navLabel[key]+
    (key==='quests'&&claimable?'<span class="badge">!</span>':'')+'</button>').join('')).join('');
  nav.classList.remove('hidden');
  nav.querySelectorAll('[data-nav]').forEach(b=>{
    b.onclick=()=>{SE.click();openPanel(b.dataset.nav);};
  });
}
function openPanel(name){
  if(S.mode==='battle'){toast('バトル中は開けません（ロビーで開いてね）');return;}
  S.panel=name;
  $('panelTitle').innerHTML=PANEL_TITLES[name]||name;
  $('panelWrap').classList.remove('hidden');
  $('prompt').classList.add('hidden');
  renderPanelNav(name);
  renderPanel(name);
}
function closePanel(){
  S.panel=null;
  $('panelWrap').classList.add('hidden');
  $('panelBody').innerHTML='';
  disposePreview();
}
$('panelClose').addEventListener('click',()=>{SE.click();closePanel();});
$('panelWrap').addEventListener('pointerdown',e=>{
  if(e.target===$('panelWrap'))closePanel();
});
document.querySelectorAll('#rail .railBtn').forEach(b=>{
  b.addEventListener('click',()=>{SE.click();openPanel(b.dataset.open);});
});
$('profileBtn').addEventListener('click',()=>{SE.click();openPanel('profile');});
function renderPanel(name){
  const body=$('panelBody');
  const fn=PANEL_RENDER[name];
  if(fn)fn(body);
}

/* ---- unit card thumbnails: render the real 3D model once, cache as image ---- */
const unitThumbCache={};
let thumbRenderer=null;
function unitThumbUrl(u){
  if(!u||!u.id)return null;
  if(unitThumbCache[u.id])return unitThumbCache[u.id];
  try{
    if(!thumbRenderer){
      const c=document.createElement('canvas');c.width=256;c.height=192;
      thumbRenderer=new THREE.WebGLRenderer({canvas:c,alpha:true,antialias:true,preserveDrawingBuffer:true});
      thumbRenderer.setSize(256,192,false);
    }
    const sc=new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xd8f2ff,0x1a2340,1.25));
    const dl=new THREE.DirectionalLight(0xffffff,1.1);dl.position.set(3,6,5);sc.add(dl);
    const rim=new THREE.PointLight(unitColor(u),1.4,14);rim.position.set(-3.5,2.5,-2.5);sc.add(rim);
    const disc=new THREE.Mesh(new THREE.CircleGeometry(1.05,36),
      new THREE.MeshBasicMaterial({color:0x0ea5e9,transparent:true,opacity:0.3}));
    disc.rotation.x=-Math.PI/2;disc.position.y=0.02;sc.add(disc);
    const ring=new THREE.Mesh(new THREE.RingGeometry(1.0,1.12,44),
      new THREE.MeshBasicMaterial({color:unitColor(u),transparent:true,opacity:0.95,side:THREE.DoubleSide}));
    ring.rotation.x=-Math.PI/2;ring.position.y=0.04;sc.add(ring);
    const model=buildUnitModel(u);
    if(!model)return null;
    const base=model.userData.baseScale||1;
    model.scale.multiplyScalar(Math.min(base,1.3)/base);
    model.rotation.y=0.55;
    sc.add(model);
    const cam=new THREE.PerspectiveCamera(38,256/192,0.1,50);
    cam.position.set(0.6,1.6,4.0);cam.lookAt(0,1.02,0);
    thumbRenderer.render(sc,cam);
    const url=thumbRenderer.domElement.toDataURL('image/png');
    unitThumbCache[u.id]=url;
    return url;
  }catch(e){return null;}
}
function unitFaceHtml(u){
  const bg='background:radial-gradient(circle at 50% 85%,'+colorCss(lighten(unitColor(u),0.15))+','+colorCss(darken(unitColor(u),0.55))+' 78%)';
  const url=unitThumbUrl(u);
  if(url)return '<div class="face thumb" style="'+bg+'"><img alt="" src="'+url+'"></div>';
  /* fallback: drawn silhouette (never a bare letter) */
  const col=colorCss(lighten(unitColor(u),0.35));
  return '<div class="face thumb" style="'+bg+'"><svg viewBox="0 0 100 80" style="width:72%;height:88%">'+
    '<ellipse cx="50" cy="72" rx="26" ry="5" fill="rgba(34,211,238,.45)"/>'+
    '<rect x="38" y="34" width="24" height="30" rx="6" fill="'+col+'"/>'+
    '<rect x="41" y="14" width="18" height="18" rx="5" fill="'+col+'"/>'+
    '<rect x="45" y="21" width="10" height="4" rx="2" fill="#0a1526"/>'+
    '<rect x="28" y="38" width="8" height="22" rx="4" fill="'+col+'"/>'+
    '<rect x="64" y="38" width="8" height="22" rx="4" fill="'+col+'"/>'+
    '<rect x="41" y="64" width="7" height="10" rx="3" fill="'+col+'"/>'+
    '<rect x="52" y="64" width="7" height="10" rx="3" fill="'+col+'"/></svg></div>';
}
function unitCardHtml(u,opts){
  opts=opts||{};
  const own=ownedOf(u.id);
  const st=effStats(u,own);
  const r=rarityInfo(u.rarity);
  const inTeam=(S.profile&&S.profile.loadout||[]).includes(u.id);
  return '<button class="ucard '+rarityClass(u.rarity)+(S.selectedUnit===u.id?' sel':'')+'" '+
    'style="'+rarityBorderStyle(u.rarity)+'" data-unit="'+esc(u.id)+'">'+
    (inTeam?'<span class="inTeam">編成中</span>':'')+
    unitFaceHtml(u)+
    '<div class="nm">'+esc(u.name)+'</div>'+
    '<div class="small" style="color:'+esc(r.color)+';font-weight:800">'+esc(r.label)+
      (own?'　Lv'+st.lv+(st.evo?' ★'+st.evo:'')+'　×'+(own.count||1):'')+'</div>'+
    '<div class="st">攻撃 '+fmt(st.atk)+'　HP '+fmt(st.hp)+'<br>射程 '+esc(u.range||'-')+
      '　コスト '+curHtml('coin',u.cost)+'　設置上限 '+(u.placeLimit||4)+'</div>'+
    '<div class="tags">'+roleTags(u).map(t=>'<span class="chip">'+esc(t)+'</span>').join('')+
    equipBonusOf(u.id).list.map(e=>'<span class="chip" title="'+esc(e.name)+'">'+esc(e.icon||'')+' Lv'+esc(e.lv)+'</span>').join('')+'</div>'+
    '</button>';
}
function ownedUnitsSorted(){
  const order=Object.keys(rarities());
  return Object.values(units())
    .filter(u=>ownedOf(u.id))
    .sort((a,b)=>{
      const ra=order.indexOf(b.rarity)-order.indexOf(a.rarity);
      if(ra)return ra;
      return effStats(b,ownedOf(b.id)).atk-effStats(a,ownedOf(a.id)).atk;
    });
}
function contentsHtml(contents){
  if(!contents||!contents.length)return '<span class="muted">内容不明</span>';
  return contents.map(c=>{
    const u=unitOf(c.unitId);
    const r=u?rarityInfo(u.rarity):null;
    return '<div><b'+(r?' style="color:'+esc(r.color)+'"':'')+'>'+esc(u?u.name:c.unitId)+'</b>'+
      (r?' <span class="small">['+esc(r.label)+']</span>':'')+
      '　<span class="muted">'+esc(c.rate)+'%</span></div>';
  }).join('');
}
function ratesHtml(rates){
  if(!rates)return '';
  const entries=Array.isArray(rates)
    ?rates.map(r=>[r.rarity||r.key,r.rate])
    :Object.entries(rates);
  return entries.map(([k,v])=>{
    const r=rarityInfo(k);
    return '<span class="chip" style="color:'+esc(r.color)+'">'+esc(r.label)+' '+esc(v)+'%</span>';
  }).join(' ');
}

/* ---- unit preview (small separate renderer) ---- */
let preview=null;
function ensurePreview(canvas){
  if(preview&&preview.canvas===canvas)return preview;
  disposePreview();
  const r=new THREE.WebGLRenderer({canvas:canvas,alpha:true,antialias:true});
  r.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
  const sc=new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xd8f2ff,0x1a2340,1.3));
  const dl=new THREE.DirectionalLight(0xffffff,1.15);dl.position.set(3,6,5);sc.add(dl);
  const rim=new THREE.PointLight(0x38bdf8,1.2,14);rim.position.set(-3.5,2.5,-2.5);sc.add(rim);
  const pl=new THREE.PointLight(0x22d3ee,0.9,12);pl.position.set(-3,2.5,3);sc.add(pl);
  const cam=new THREE.PerspectiveCamera(38,1,0.1,50);
  cam.position.set(0.9,1.75,4.9);cam.lookAt(0,1.05,0);
  const pedestal=new THREE.Mesh(new THREE.CylinderGeometry(1.18,1.32,0.16,40),
    new THREE.MeshStandardMaterial({color:0x14263f,roughness:0.45,metalness:0.35}));
  pedestal.position.y=-0.08;sc.add(pedestal);
  const disc=new THREE.Mesh(new THREE.CircleGeometry(1.15,32),
    new THREE.MeshBasicMaterial({color:0x0ea5e9,transparent:true,opacity:0.28}));
  disc.rotation.x=-Math.PI/2;disc.position.y=0.02;sc.add(disc);
  const ring=new THREE.Mesh(new THREE.RingGeometry(1.1,1.22,40),
    new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.9,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2;ring.position.y=0.04;sc.add(ring);
  preview={renderer:r,scene:sc,camera:cam,canvas:canvas,model:null,unitId:null};
  return preview;
}
function setPreviewUnit(unitId){
  const canvas=$('previewCanvas');if(!canvas)return;
  const pv=ensurePreview(canvas);
  if(pv.unitId===unitId&&pv.model)return;
  if(pv.model)pv.scene.remove(pv.model);
  const u=unitOf(unitId);
  pv.model=u?buildUnitModel(u):null;
  if(pv.model&&u)applyEquipVisual(pv.model,equipBonusOf(u.id).list);
  pv.unitId=unitId;
  if(pv.model){
    const base=pv.model.userData.baseScale||1;
    pv.model.scale.multiplyScalar(Math.min(base,1.38)/base);
    pv.model.rotation.y=0.55;
    pv.scene.add(pv.model);
  }
}
function renderPreview(dt){
  const canvas=$('previewCanvas');
  if(!canvas||!preview||preview.canvas!==canvas)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(canvas.width!==Math.round(w*preview.renderer.getPixelRatio())){
    preview.renderer.setSize(w,h,false);
    preview.camera.aspect=w/h;preview.camera.updateProjectionMatrix();
  }
  if(preview.model){
    preview.model.rotation.y+=dt*0.7;
    animateHumanoid(preview.model,now(),'idle',0,0);
  }
  preview.renderer.render(preview.scene,preview.camera);
}
function disposePreview(){
  if(!preview)return;
  try{preview.renderer.dispose();preview.renderer.forceContextLoss();}catch(e){}
  preview=null;
}

/* ---- panel renderers ---- */
function unitValue(u){const base={common:10,uncommon:25,rare:60,epic:150,legend:400,mythic:1200,godly:5000,exclusive:800,christmas:800};return base[u.rarity]||10;}
function traitName(id){const t=((S.catalog&&S.catalog.traits)||[]).find(x=>x.id===id);return t?t.name:'';}
function act(event,payload,panel,okMsg){emitCb(event,payload).then(res=>{
  if(res&&res.ok===false){toast(res.error||'できない');SE.error();}
  else{toast(okMsg||'完了！','reward');SE.coin();if(res.profile){S.profile=res.profile;updateProfileUI();}if(panel)renderPanel(panel);}
});}
const PANEL_RENDER={};
let questTab='daily';
let pickupTimer=null;

PANEL_RENDER.loadout=function(body){
  const p=S.profile||{};
  const loadout=(p.loadout||[]).filter(id=>unitOf(id));
  if(!S.selectedUnit||!unitOf(S.selectedUnit))
    S.selectedUnit=loadout[0]||(ownedUnitsSorted()[0]||{}).id||null;
  const sel=S.selectedUnit?unitOf(S.selectedUnit):null;
  const selOwn=sel?ownedOf(sel.id):null;
  const selSt=sel?effStats(sel,selOwn):null;
  let slots='';
  for(let i=0;i<4;i++){
    const id=loadout[i],u=id?unitOf(id):null;
    slots+='<button class="slot'+(u?' filled':'')+'" data-slot="'+i+'"'+
      (u?' style="'+rarityBorderStyle(u.rarity)+'"':'')+'>'+
      '<div class="no">SLOT '+(i+1)+'</div>'+
      (u?'<div class="nm">'+esc(u.name)+'</div><div class="small muted">'+curHtml('coin',u.cost)+
         '　'+roleTags(u).join('/')+'</div>'
        :'<div class="muted" style="margin-top:8px">空き</div>')+'</button>';
  }
  const owned=ownedUnitsSorted();
  body.innerHTML=
    '<div class="slotRow">'+slots+'</div>'+
    '<div class="row" style="margin:8px 0">'+[0,1,2].map(i=>'<span class="chip">編成'+(i+1)+' <button class="btn small" data-preset-save="'+i+'">保存</button> <button class="btn small" data-preset-load="'+i+'">読込</button></span>').join('')+
    '<input id="unitSearch" class="inp" placeholder="ユニット検索" style="width:160px"></div>'+
    '<div id="loadoutWrap"><div>'+
      '<div class="section" style="margin-top:0">所持ユニット（'+owned.length+'）</div>'+
      (owned.length
        ?'<div class="grid">'+owned.map(u=>unitCardHtml(u)).join('')+'</div>'
        :'<p class="muted">まだユニットを持っていません。召喚ゲートでガチャを引こう！</p>')+
    '</div><div id="previewBox">'+
      '<canvas id="previewCanvas"></canvas>'+
      (sel
        ?'<div style="font-weight:900;font-size:17px;margin-top:8px">'+esc(sel.name)+'</div>'+
         '<div class="small" style="color:'+esc(rarityInfo(sel.rarity).color)+';font-weight:800">'+
           esc(rarityInfo(sel.rarity).label)+'　'+roleTags(sel).join(' / ')+'</div>'+
         '<div class="small muted" style="line-height:1.8;margin:6px 0">'+
           'Lv '+selSt.lv+'　進化 ★'+selSt.evo+'　所持 ×'+((selOwn&&selOwn.count)||0)+((selOwn&&selOwn.shiny)?'　シャイニー':'')+((selOwn&&selOwn.trait)?'　特性:'+esc(traitName(selOwn.trait)):'')+'　価値 '+curHtml('gem',unitValue(sel))+'<br>'+
           '攻撃 <b style="color:var(--text)">'+fmt(selSt.atk)+'</b>　HP <b style="color:var(--text)">'+fmt(selSt.hp)+'</b><br>'+
           '射程 '+esc(sel.range||'-')+'　攻撃速度 '+esc(sel.rate||'-')+'　コスト '+curHtml('coin',sel.cost)+
           (sel.aoe?'<br>AoE範囲 '+esc(sel.aoe):'')+
           (sel.slow?'<br>スロー効果あり':'')+
           (sel.farm?'<br>ファーム（収入）':'')+
           (sel.chain?'<br>連鎖 '+esc(sel.chain):'')+
         '</div>'+
         (equipBonusText(sel.id)?'<div class="small" style="color:var(--gold);font-weight:800;margin:4px 0">装備補正: '+esc(equipBonusText(sel.id))+'</div>':'')+
         (sel.desc?'<div class="small muted" style="margin-bottom:8px">'+esc(sel.desc)+'</div>':'')+
         '<div class="row" style="justify-content:center">'+
           (loadout.includes(sel.id)
             ?'<button class="btn" id="loRemove">編成から外す</button>'
             :'<button class="btn primary" id="loAdd"'+(loadout.length>=4?' disabled':'')+'>編成に入れる</button>')+
         '</div>'+
         '<div class="row" style="justify-content:center;margin-top:8px">'+
           '<button class="btn gold small" id="loUpgrade">強化（シャード）</button>'+
           '<button class="btn small" id="loEvolve" style="border-color:#c084fc;color:#e9d5ff">進化</button>'+
           '<button class="btn small" id="loTrait">特性ロール '+curHtml('shard',10)+'</button>'+
           '<button class="btn small primary" id="loEquip">◆ 装備</button>'+
           '<button class="btn small" id="loFav">'+(((p.favorites||[]).includes(sel.id))?'★お気に入り':'☆お気に入り')+'</button>'+
         '</div>'+
         '<div style="margin-top:6px">所持 '+curHtml('shard',p.shards)+'</div>'
        :'<p class="muted">ユニットを選択</p>')+
    '</div></div>';
  if(sel)setPreviewUnit(sel.id);
  body.querySelectorAll('[data-unit]').forEach(card=>{
    card.onclick=()=>{S.selectedUnit=card.dataset.unit;SE.click();renderPanel('loadout');};
  });
  body.querySelectorAll('[data-slot]').forEach(slot=>{
    slot.onclick=()=>{
      const id=loadout[Number(slot.dataset.slot)];
      if(id){S.selectedUnit=id;renderPanel('loadout');}
    };
  });
  const add=$('loAdd'),rem=$('loRemove');
  if(add)add.onclick=()=>setLoadout(loadout.concat([sel.id]));
  if(rem)rem.onclick=()=>setLoadout(loadout.filter(id=>id!==sel.id));
  const up=$('loUpgrade');
  if(up)up.onclick=()=>{
    emitCb('upgradeUnit',{unitId:sel.id}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'強化できない');SE.error();}
      else{toast(sel.name+' を強化した！','reward');SE.coin();
        if(res.profile){S.profile=res.profile;updateProfileUI();}renderPanel('loadout');}
    });
  };
  const ev=$('loEvolve');
  if(ev)ev.onclick=()=>{
    emitCb('evolveUnit',{unitId:sel.id}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'進化できない');SE.error();}
      else{toast(sel.name+' が進化した！','reward');SE.gacha();
        if(res.profile){S.profile=res.profile;updateProfileUI();}renderPanel('loadout');}
    });
  };
  body.querySelectorAll('[data-preset-save]').forEach(b=>{b.onclick=()=>act('savePreset',{index:Number(b.dataset.presetSave)},'loadout','編成を保存した');});
  body.querySelectorAll('[data-preset-load]').forEach(b=>{b.onclick=()=>act('loadPreset',{index:Number(b.dataset.presetLoad)},'loadout','編成を読み込んだ');});
  const srch=$('unitSearch');if(srch)srch.oninput=()=>{const q=srch.value.toLowerCase();
    body.querySelectorAll('[data-unit]').forEach(c=>{const u=unitOf(c.dataset.unit);
      c.style.display=(!q||(u&&u.name.toLowerCase().includes(q)))?'':'none';});};
  const tr=$('loTrait');if(tr)tr.onclick=()=>act('rollTrait',{unitId:sel.id},'loadout','特性ロール完了');
  const fv=$('loFav');if(fv)fv.onclick=()=>act('toggleFavorite',{unitId:sel.id},'loadout','お気に入り更新');
  const le=$('loEquip');if(le)le.onclick=()=>{SE.click();openPanel('equipment');};
}
function setLoadout(ids){
  emitCb('setLoadout',{ids:ids}).then(res=>{
    if(res&&res.ok===false){toast(res.error||'編成を変更できない');SE.error();}
    else{
      if(res.profile){S.profile=res.profile;updateProfileUI();}
      else if(S.profile)S.profile.loadout=ids;
      SE.click();renderPanel('loadout');renderPlaceBar();
    }
  });
}

PANEL_RENDER.gacha=function(body){
  const g=(S.catalog&&S.catalog.gacha)||{};
  const pickup=g.pickup||{};
  const pu=pickup.unitId?unitOf(pickup.unitId):null;
  const pity=(S.profile&&S.profile.pity);
  body.innerHTML=
    '<div style="text-align:center;padding:6px 0 2px">'+
      '<div style="font-size:44px">◎</div>'+
      '<div style="font-weight:900;font-size:20px;letter-spacing:.1em">ユニット召喚</div>'+
      (pu?'<div style="margin-top:8px"><span class="chip" style="color:var(--gold);border-color:var(--gold)">PICKUP</span> '+
        '<b style="color:'+esc(rarityInfo(pu.rarity).color)+'">'+esc(pu.name)+'</b>'+
        ' <span class="muted small">['+esc(rarityInfo(pu.rarity).label)+']</span></div>'+
        '<div class="small muted" id="pickupRemain"></div>'
      :'')+
      (pity!=null?'<div class="small muted" style="margin-top:4px">天井まであと '+esc(pity)+' 回</div>':'')+
    '</div>'+
    '<div class="row" style="justify-content:center;margin:16px 0">'+
      '<button class="btn primary" id="pull1" style="padding:14px 26px;font-size:16px">1回召喚 '+curHtml('coin',g.cost)+'</button>'+
      '<button class="btn gold" id="pull10" style="padding:14px 26px;font-size:16px">10連召喚 '+curHtml('coin',g.tenCost)+'</button>'+
    '</div>'+
    '<div style="text-align:center">所持 '+curHtml('coin',S.profile&&S.profile.coins)+'</div>'+
    '<div class="section">排出率</div>'+
    '<div class="row">'+ratesHtml(g.rates)+'</div>'+
    '<div class="section">排出ユニット</div>'+
    '<div class="grid">'+Object.values(units())
      .sort((a,b)=>Object.keys(rarities()).indexOf(b.rarity)-Object.keys(rarities()).indexOf(a.rarity))
      .map(u=>unitCardHtml(u)).join('')+'</div>';
  body.querySelectorAll('[data-unit]').forEach(card=>{
    card.onclick=()=>{S.selectedUnit=card.dataset.unit;openPanel('loadout');};
  });
  $('pull1').onclick=()=>doPull('pullGacha',{count:1});
  $('pull10').onclick=()=>doPull('pullGacha',{count:10});
  clearInterval(pickupTimer);
  if(pu&&pickup.endsAt){
    const update=()=>{
      const el=$('pickupRemain');if(!el){clearInterval(pickupTimer);return;}
      let end=pickup.endsAt;
      if(typeof end==='string')end=Date.parse(end);
      if(end<1e12)end*=1000;
      let remain=Math.max(0,end-Date.now());
      const d=Math.floor(remain/86400000),h=Math.floor(remain%86400000/3600000),
            m=Math.floor(remain%3600000/60000),s=Math.floor(remain%60000/1000);
      el.textContent='ピックアップ終了まで '+(d?d+'日 ':'')+h+'時間 '+m+'分 '+s+'秒';
    };
    update();pickupTimer=setInterval(update,1000);
  }
};

function boxCardHtml(box,priceLabel,priceValue,openId){
  if(!box)return '';
  return '<div class="boxCard"><h3>'+esc(box.name||box.id)+'</h3>'+
    '<div class="row" style="margin:6px 0">価格 '+curHtml(priceLabel,priceValue)+'</div>'+
    '<div class="section" style="font-size:13px">中身と確率</div>'+
    '<div class="contentsList">'+contentsHtml(box.contents)+'</div>'+
    '<div class="row" style="margin-top:12px">'+
      '<button class="btn primary" data-openbox="'+esc(box.id)+'" data-count="1">1個開ける</button>'+
      '<button class="btn gold" data-openbox="'+esc(box.id)+'" data-count="10">10個開ける</button>'+
    '</div></div>';
}
function bindBoxButtons(body){
  body.querySelectorAll('[data-openbox]').forEach(b=>{
    b.onclick=()=>doPull('openBox',{boxId:b.dataset.openbox,count:Number(b.dataset.count)});
  });
}

PANEL_RENDER.shop=function(body){
  const boxes=(S.catalog&&S.catalog.boxes)||{};
  const p=S.profile||{};
  const skins=skinList();
  const ownedSkins=p.skinsOwned||[];
  body.innerHTML=
    '<div class="row"><span class="chip">'+curHtml('gem',p.gems)+'</span>'+
    '<span class="chip">'+curHtml('token',p.ginger)+'</span>'+
    '<span class="chip">ボックスチケット '+fmt(p.boxTickets)+'</span></div>'+
    '<div class="section">Lightning Box</div>'+
    boxCardHtml(boxes.lightning,'gem',boxes.lightning&&boxes.lightning.priceGems)+
    '<div class="section">ジンジャーブレッドToken交換</div>'+
    '<div class="boxCard"><div class="muted small" style="margin-bottom:10px">ジェムをクリスマスイベント用Tokenに交換します。</div>'+
    '<div class="row"><input id="exCount" class="inp" type="number" min="1" value="10" style="width:130px">'+
    '<button class="btn gold" id="exGo">交換する</button></div></div>'+
    '<div class="section">◆ コード入力</div>'+
    '<div class="boxCard"><div class="row"><input id="codeInp" class="inp" placeholder="コード（例 NEONSTART）" style="width:220px">'+
    '<button class="btn gold" id="codeGo">受け取る</button></div>'+
    '<div class="small muted" style="margin-top:6px">配布コードを入力すると報酬がもらえます。</div></div>'+
    '<div class="section">被り交換・ギフト</div>'+
    '<div class="boxCard"><div class="row"><button class="btn" id="dupeGo">被りをシャードに交換</button></div>'+
    '<div class="row" style="margin-top:10px"><input id="giftId" class="inp" placeholder="相手ID" style="width:150px">'+
    '<input id="giftCoins" class="inp" type="number" placeholder="コイン" style="width:110px">'+
    '<input id="giftGems" class="inp" type="number" placeholder="ジェム" style="width:110px">'+
    '<button class="btn primary" id="giftGo">ギフト送信</button></div></div>'+
    '<div class="section">◆ 装備クレート</div>'+
    '<div class="boxCard"><h3>装備ガチャ</h3>'+
    '<div class="muted small">武器・防具・アクセサリーを入手してキャラに装備。攻撃・HP・射程などが上がる。</div>'+
    '<div class="row" style="margin-top:10px"><button class="btn gold" id="goEquip">装備画面へ</button></div></div>'+
    '<div class="section">◆ アバタースキン</div>'+
    (skins.length
      ?'<div class="grid">'+skins.map(sk=>{
          const owned=ownedSkins.includes(sk.id)||p.skin===sk.id;
          const price=sk.priceGems!=null?sk.priceGems:(sk.price!=null?sk.price:sk.cost);
          return '<div class="ucard" style="cursor:default">'+
            '<div class="face thumb" style="background:radial-gradient(circle at 50% 85%,'+colorCss(lighten(skinColor(sk.id),0.2))+','+colorCss(darken(skinColor(sk.id),0.55))+' 78%)"><svg viewBox="0 0 100 80" style="width:72%;height:88%"><ellipse cx="50" cy="72" rx="26" ry="5" fill="rgba(34,211,238,.45)"/><rect x="38" y="34" width="24" height="30" rx="6" fill="'+colorCss(lighten(skinColor(sk.id),0.4))+'"/><rect x="41" y="14" width="18" height="18" rx="5" fill="'+colorCss(lighten(skinColor(sk.id),0.4))+'"/><rect x="45" y="21" width="10" height="4" rx="2" fill="#0a1526"/><rect x="28" y="38" width="8" height="22" rx="4" fill="'+colorCss(lighten(skinColor(sk.id),0.4))+'"/><rect x="64" y="38" width="8" height="22" rx="4" fill="'+colorCss(lighten(skinColor(sk.id),0.4))+'"/></svg></div>'+
            '<div class="nm">'+esc(sk.name||sk.id)+'</div>'+
            '<div class="st">'+(owned?(p.skin===sk.id?'装備中':'所持中'):curHtml('gem',price))+'</div>'+
            '<div style="margin-top:8px">'+
              (owned
                ?'<button class="btn small primary" data-equip="'+esc(sk.id)+'"'+(p.skin===sk.id?' disabled':'')+'>装備</button>'
                :'<button class="btn small gold" data-buyskin="'+esc(sk.id)+'">購入</button>')+
            '</div></div>';
        }).join('')+'</div>'
      :'<p class="muted">スキンはまだありません。</p>');
  bindBoxButtons(body);
  const ge=$('goEquip');if(ge)ge.onclick=()=>{SE.click();openPanel('equipment');};
  $('codeGo').onclick=()=>act('redeemCode',{code:$('codeInp').value},'shop','コード報酬を受け取った');
  $('dupeGo').onclick=()=>act('exchangeDupes',{},'shop','被りを交換した');
  $('giftGo').onclick=()=>act('sendGift',{targetId:$('giftId').value,coins:Number($('giftCoins').value)||0,gems:Number($('giftGems').value)||0},'shop','ギフトを送った');
  $('exGo').onclick=()=>{
    const count=Math.max(1,Math.floor(Number($('exCount').value)||0));
    emitCb('exchangeGinger',{count:count}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'交換できない');SE.error();}
      else{toast('Tokenに交換した！','reward');SE.coin();
        if(res.profile){S.profile=res.profile;updateProfileUI();}renderPanel('shop');}
    });
  };
  body.querySelectorAll('[data-buyskin]').forEach(b=>{
    b.onclick=()=>{
      emitCb('buySkin',{id:b.dataset.buyskin}).then(res=>{
        if(res&&res.ok===false){toast(res.error||'購入できない');SE.error();}
        else{toast('スキンを購入した！','reward');SE.coin();
          if(res.profile){S.profile=res.profile;updateProfileUI();}renderPanel('shop');}
      });
    };
  });
  body.querySelectorAll('[data-equip]').forEach(b=>{
    b.onclick=()=>{
      emitCb('equipSkin',{id:b.dataset.equip}).then(res=>{
        if(res&&res.ok===false){toast(res.error||'装備できない');SE.error();}
        else{
          if(res.profile){S.profile=res.profile;}
          else if(S.profile)S.profile.skin=b.dataset.equip;
          updateProfileUI();
          setPlayerMesh(S.profile.skin,S.profile.displayName,S.profile.isAdmin);
          toast('スキンを装備した');renderPanel('shop');
        }
      });
    };
  });
};

PANEL_RENDER.equipment=function(body){
  const p=S.profile||{};const cat=equipCatalog();const eq=myEquipment();
  const owned=ownedUnitsSorted();
  if(!S.selectedUnit||!ownedOf(S.selectedUnit))
    S.selectedUnit=(p.loadout||[])[0]||(owned[0]||{}).id||null;
  const sel=S.selectedUnit?unitOf(S.selectedUnit):null;
  const bonus=sel?equipBonusOf(sel.id):{list:[]};
  const equippedUids=new Set();
  Object.values(eq.equipped).forEach(slots=>Object.values(slots||{}).forEach(uid=>equippedUids.add(uid)));
  const equippedTo={};
  Object.entries(eq.equipped).forEach(([unitId,slots])=>Object.entries(slots||{}).forEach(([slot,uid])=>{equippedTo[uid]=unitId;}));
  const items=Object.entries(eq.items).map(([uid,item])=>({uid:uid,item:item,def:equipDef(item.defId)}))
    .filter(x=>x.def)
    .sort((a,b)=>{
      const order=Object.keys(rarities());
      return order.indexOf(b.def.rarity)-order.indexOf(a.def.rarity)||b.item.lv-a.item.lv;
    });
  const slotHtml=cat.slots.map(slot=>{
    const cur=bonus.list.find(e=>e.slot===slot);
    const r=cur?rarityInfo(cur.rarity):null;
    return '<div class="eqSlot'+(cur?' filled':'')+'"'+(cur?' style="border-color:'+esc(cur.color)+'"':'')+'>'+
      '<div class="small muted" style="font-weight:900;letter-spacing:.1em">'+esc(cat.slotLabels[slot]||slot)+'</div>'+
      (cur
        ?'<div style="font-size:34px;line-height:1.3">'+esc(cur.icon||'')+'</div>'+
         '<div style="font-weight:900;color:'+esc(r.color)+'">'+esc(cur.name)+' Lv'+esc(cur.lv)+'</div>'+
         '<div class="small muted">'+esc(equipStatText(cur.stats))+'</div>'+
         '<button class="btn small danger" data-unequip="'+esc(slot)+'" style="margin-top:8px">外す</button>'
        :'<div class="muted" style="margin-top:22px">未装備</div>')+
      '</div>';
  }).join('');
  const g=cat.gacha||{};
  body.innerHTML=
    '<div class="row"><span class="chip">'+curHtml('coin',p.coins)+'</span>'+
    '<span class="chip">'+curHtml('shard',p.shards)+'</span>'+
    '<span class="chip">装備 '+items.length+' 個</span>'+
    '<span class="chip">天井まであと '+Math.max(0,(g.pityAt||30)-(p.equipPity||0))+' 回</span></div>'+
    '<div class="section">◆ 装備クレート（ガチャ）</div>'+
    '<div class="boxCard"><div class="row">'+
    '<button class="btn primary" id="eqPull1" style="padding:12px 22px">1回 '+curHtml('coin',g.cost)+'</button>'+
    '<button class="btn gold" id="eqPull10" style="padding:12px 22px">10連 '+curHtml('coin',g.tenCost)+'</button></div>'+
    '<div class="row" style="margin-top:10px">'+ratesHtml(g.rates)+'</div>'+
    '<div class="small muted" style="margin-top:6px">武器・防具・アクセサリーがランダムで出る。'+esc(g.pityAt||30)+'回でLegend以上確定。</div></div>'+
    '<div class="section">装備するキャラ</div>'+
    '<div class="row">'+owned.map(u=>'<button class="btn small'+(sel&&u.id===sel.id?' primary':'')+'" data-equnit="'+esc(u.id)+'">'+esc(u.name)+'</button>').join('')+'</div>'+
    (sel
      ?'<div class="section">'+esc(sel.name)+' の装備'+(equipBonusText(sel.id)?'　<span style="color:var(--gold);font-size:13px">補正: '+esc(equipBonusText(sel.id))+'</span>':'')+'</div>'+
       '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px">'+slotHtml+'</div>'
      :'<p class="muted">キャラを持っていません。</p>')+
    '<div class="section">所持装備（'+items.length+'）</div>'+
    (items.length
      ?'<div class="grid">'+items.map(x=>{
          const def=x.def,item=x.item,r=rarityInfo(def.rarity);
          const to=equippedTo[x.uid];const toUnit=to?unitOf(to):null;
          const isHere=sel&&to===sel.id;
          const rarMul={common:1,uncommon:1.5,rare:2.5,epic:4,legend:7,mythic:12}[def.rarity]||1;
          const coinCost=Math.round(100*item.lv*rarMul),shardCost=Math.ceil(2*item.lv*rarMul);
          return '<div class="eqCard" style="border-color:'+esc(def.color)+'">'+
            '<div class="ic">'+esc(def.icon||'')+'</div>'+
            '<div style="font-weight:900;color:'+esc(r.color)+'">'+esc(def.name)+'</div>'+
            '<div class="small muted">'+esc(r.label)+' / '+esc(cat.slotLabels[def.slot]||def.slot)+' / Lv'+esc(item.lv)+'/'+esc(cat.maxLv)+'</div>'+
            '<div class="small" style="margin:5px 0">'+esc(equipStatText(equipScaled(def,item.lv)))+'</div>'+
            (toUnit?'<div class="small" style="color:var(--gold);font-weight:800">装備中: '+esc(toUnit.name)+'</div>':'')+
            '<div class="row" style="margin-top:8px">'+
            (isHere
              ?'<button class="btn small" disabled>装備中</button>'
              :'<button class="btn small primary" data-eqequip="'+esc(x.uid)+'"'+(sel?'':' disabled')+'>'+esc(sel?sel.name:'キャラ')+'に装備</button>')+
            (item.lv<(cat.maxLv||10)
              ?'<button class="btn small gold" data-eqenhance="'+esc(x.uid)+'">強化 '+curHtml('coin',coinCost)+' '+curHtml('shard',shardCost)+'</button>'
              :'<span class="chip">MAX</span>')+
            (equippedUids.has(x.uid)?'':'<button class="btn small danger" data-eqdismantle="'+esc(x.uid)+'">分解 '+curHtml('shard',(cat.dismantle[def.rarity]||2)+(item.lv-1)*2)+'</button>')+
            '</div></div>';
        }).join('')+'</div>'
      :'<p class="muted">装備がありません。クレートを開けよう！</p>');
  body.querySelectorAll('[data-equnit]').forEach(b=>{b.onclick=()=>{S.selectedUnit=b.dataset.equnit;SE.click();renderPanel('equipment');};});
  body.querySelectorAll('[data-unequip]').forEach(b=>{b.onclick=()=>act('unequipItem',{unitId:sel.id,slot:b.dataset.unequip},'equipment','装備を外した');});
  body.querySelectorAll('[data-eqequip]').forEach(b=>{b.onclick=()=>act('equipItem',{unitId:sel.id,uid:b.dataset.eqequip},'equipment','装備した！');});
  body.querySelectorAll('[data-eqenhance]').forEach(b=>{b.onclick=()=>act('enhanceEquip',{uid:b.dataset.eqenhance},'equipment','装備を強化した！');});
  body.querySelectorAll('[data-eqdismantle]').forEach(b=>{b.onclick=()=>act('dismantleEquip',{uid:b.dataset.eqdismantle},'equipment','分解してシャードにした');});
  const pull=n=>emitCb('pullEquipGacha',{count:n}).then(res=>{
    if(res&&res.ok===false){toast(res.error||'引けない');SE.error();return;}
    if(res.profile){S.profile=res.profile;updateProfileUI();}
    const names=(res.results||[]).map(r=>(r.icon||'')+r.name).join(' / ');
    toast('装備入手: '+names,'reward');SE.gacha();renderPanel('equipment');
  });
  const p1=$('eqPull1'),p10=$('eqPull10');
  if(p1)p1.onclick=()=>pull(1);
  if(p10)p10.onclick=()=>pull(10);
};

PANEL_RENDER.event=function(body){
  const boxes=(S.catalog&&S.catalog.boxes)||{};
  const p=S.profile||{};
  const xmas=!!(S.catalog&&S.catalog.xmasActive);
  const stages=(S.catalog&&S.catalog.stages)||[];
  const xmasStage=stages.find(s=>/xmas|christmas|クリスマス/i.test(String(s.id)+' '+(s.name||'')));
  const table=(S.catalog&&S.catalog.loginBonusTable)||[];
  body.innerHTML=
    (xmas
      ?'<div style="text-align:center"><svg viewBox="0 0 120 92" width="96" height="74" aria-hidden="true">'
       +'<path d="M60 4l16 24H68l18 26H70l20 28H30L50 54H34l18-26h-8z" fill="#15803d" stroke="#052e16" stroke-width="2.5" stroke-linejoin="round"/>'
       +'<rect x="54" y="80" width="12" height="10" fill="#92400e"/>'
       +'<circle cx="60" cy="26" r="4" fill="#facc15"/><circle cx="48" cy="48" r="4" fill="#ef4444"/><circle cx="72" cy="48" r="4" fill="#38bdf8"/><circle cx="42" cy="70" r="4" fill="#f472b6"/><circle cx="78" cy="70" r="4" fill="#facc15"/><circle cx="60" cy="62" r="4" fill="#ffffff"/>'
       +'<path d="M60 0l2.4 5 5.4.6-4 3.7 1.1 5.3L60 11.8l-4.9 2.8 1.1-5.3-4-3.7 5.4-.6z" fill="#fde68a" stroke="#b45309"/></svg></div>'+
       '<p style="text-align:center" class="muted">クリスマスイベント開催中！限定ユニットを手に入れよう。</p>'
      :'<p class="muted">現在開催中の季節イベントはありません。</p>')+
    '<div class="row"><span class="chip">'+curHtml('token',p.ginger)+'</span>'+
    '<span class="chip">連続ログイン '+esc(p.loginStreak||0)+' 日</span></div>'+
    (xmasStage
      ?'<div class="section">クリスマス限定ステージ</div>'+
       '<div class="boxCard"><h3>'+esc(xmasStage.name)+'</h3>'+
       '<div class="muted small">'+esc(xmasStage.desc||'')+'</div>'+
       '<button class="btn primary" id="goXmasStage" style="margin-top:10px">このステージへ出撃</button></div>'
      :'')+
    '<div class="section">★ イベント交換所</div>'+
    '<div class="boxCard"><h3>Santa Farm（限定）</h3>'+
    '<div class="muted small">Christmas / ファーム：Waveごとにコイン+150→300→550→950→1500→2000・設置コイン300・最大3個・トレード可</div>'+
    '<div class="row" style="margin-top:10px"><span class="chip">必要 '+curHtml('token',15000)+'</span>'+
    '<button class="btn gold" id="santaFarmGo"'+(((p.units||{}).santa_farm)?' disabled':'')+'>'+(((p.units||{}).santa_farm)?'所持中':'交換する')+'</button></div></div>'+
    '<div class="section">◆ Xmas Box</div>'+
    boxCardHtml(boxes.xmas,'token',boxes.xmas&&boxes.xmas.priceGinger)+
    '<div class="section">◆ ログインボーナス</div>'+
    (table.length
      ?'<div class="bonusGrid">'+table.map((b,i)=>{
          const day=b.day||i+1;
          const parts=[];
          if(b.coins)parts.push(curHtml('coin',b.coins,true));
          if(b.gems)parts.push(curHtml('gem',b.gems,true));
          if(b.ginger)parts.push(curHtml('token',b.ginger,true));
          if(b.shards)parts.push(curHtml('shard',b.shards,true));
          return '<div class="bonusCell'+(day===(p.loginStreak||0)?' today':'')+'">'+
            '<div class="d">'+esc(day)+'日目</div>'+(parts.join('<br>')||'-')+'</div>';
        }).join('')+'</div>'
      :'<p class="muted">ログインボーナス表はありません。</p>');
  bindBoxButtons(body);
  const sf=$('santaFarmGo');if(sf)sf.onclick=()=>act('exchangeSantaFarm',{},'event','Santa Farmを交換した！');
  const go=$('goXmasStage');
  if(go)go.onclick=()=>{
    S.playSel.stage=xmasStage.id;S.playSel.islandId='xmas_island';
    openPanel('play');
  };
};

PANEL_RENDER.quests=function(body){
  const quests=(S.profile&&S.profile.quests)||[];
  const kinds=[];
  quests.forEach(q=>{const k=q.kind||'main';if(!kinds.includes(k))kinds.push(k);});
  const KIND_LABEL={daily:'デイリー',weekly:'ウィークリー',main:'メイン',event:'イベント'};
  if(!kinds.includes(questTab))questTab=kinds[0]||'daily';
  const list=quests.filter(q=>(q.kind||'main')===questTab);
  body.innerHTML=
    '<div class="tabs" style="max-width:480px;margin-bottom:14px">'+
      kinds.map(k=>'<button data-qtab="'+esc(k)+'" class="'+(k===questTab?'on':'')+'">'+
        esc(KIND_LABEL[k]||k)+'</button>').join('')+
    '</div>'+
    (list.length?list.map(q=>{
      const done=(q.progress||0)>=(q.target||1);
      const pct=clamp((q.progress||0)/Math.max(1,q.target||1)*100,0,100);
      const rewards=[];
      if(q.coins)rewards.push(rwHtml('coin',q.coins));
      if(q.gems)rewards.push(rwHtml('gem',q.gems));
      if(q.xp)rewards.push(rwHtml('xp',q.xp));
      return '<div class="questRow"><div class="grow">'+
        '<div class="qTitle">'+esc(q.name||q.id)+'</div>'+
        '<div class="bar" style="margin:9px 0"><i style="width:'+pct+'%"></i></div>'+
        '<div class="qMeta"><b>'+fmt(q.progress)+' / '+fmt(q.target)+'</b><span class="muted">('+Math.floor(pct)+'%)</span>'+
        (rewards.length?'<span class="muted">報酬</span>'+rewards.join(''):'')+'</div></div>'+
        (q.claimed?'<span class="chip" style="color:var(--ok);border-color:var(--ok)">✓ 受取済み</span>'
          :done?'<button class="btn claimReady" data-claim="'+esc(q.id)+'">受け取る！</button>'
          :'<button class="btn claimWait" disabled>未達成</button>')+
        '</div>';
    }).join(''):'<p class="muted">このカテゴリのクエストはありません。</p>');
  body.querySelectorAll('[data-qtab]').forEach(b=>{
    b.onclick=()=>{questTab=b.dataset.qtab;SE.click();renderPanel('quests');};
  });
  body.querySelectorAll('[data-claim]').forEach(b=>{
    b.onclick=()=>{
      emitCb('claimQuest',{id:b.dataset.claim}).then(res=>{
        if(res&&res.ok===false){toast(res.error||'受け取れない');SE.error();}
        else{toast('クエスト報酬を受け取った！','reward');SE.coin();
          if(res.profile){S.profile=res.profile;updateProfileUI();}renderPanel('quests');}
      });
    };
  });
};

PANEL_RENDER.pass=function(body){
  const bp=(S.profile&&S.profile.battlePass)||{};
  let tiers=bp.tiers;
  if(!Array.isArray(tiers)||!tiers.length){
    tiers=[];
    for(let i=1;i<=10;i++)tiers.push({tier:i,xp:i*100,coins:i*150,gems:i%3===0?20:0});
  }
  const claimed=bp.claimed||[];
  const xp=bp.xp||0;
  body.innerHTML=
    '<div class="row"><span class="chip">パスXP '+fmt(xp)+'</span></div>'+
    '<div class="section">報酬ティア</div>'+
    '<div class="passRow">'+tiers.map((t,i)=>{
      const tierNo=t.tier!=null?t.tier:i+1;
      const need=t.xp!=null?t.xp:tierNo*100;
      const isClaimed=Array.isArray(claimed)?claimed.includes(tierNo):!!claimed[tierNo];
      const reachable=xp>=need;
      const rewards=[];
      if(t.coins)rewards.push(curHtml('coin',t.coins));
      if(t.gems)rewards.push(curHtml('gem',t.gems));
      if(t.shards)rewards.push(curHtml('shard',t.shards));
      if(t.ginger)rewards.push(curHtml('token',t.ginger));
      if(t.unitId){const u=unitOf(t.unitId);rewards.push(esc(u?u.name:t.unitId));}
      if(t.skinId)rewards.push('スキン');
      return '<div class="tier'+(isClaimed?' done':'')+'">'+
        '<div class="tn">TIER '+esc(tierNo)+'</div>'+
        '<div class="rw">'+(rewards.join('<br>')||'報酬')+'</div>'+
        '<div class="small muted">必要XP '+fmt(need)+'</div>'+
        '<div style="margin-top:8px">'+
        (isClaimed?'<span class="chip" style="color:var(--ok);border-color:var(--ok)">✓ 受取済み</span>'
          :reachable?'<button class="btn small claimReady" data-pass="'+esc(tierNo)+'">受け取る！</button>'
          :'<button class="btn small claimWait" disabled>未達成</button>')+
        '</div></div>';
    }).join('')+'</div>'+
    '<p class="small muted">バトルやクエストでXPをためて報酬を解放しよう。</p>';
  body.querySelectorAll('[data-pass]').forEach(b=>{
    b.onclick=()=>{
      emitCb('claimBattlePass',{tier:Number(b.dataset.pass)}).then(res=>{
        if(res&&res.ok===false){toast(res.error||'受け取れない');SE.error();}
        else{toast('バトルパス報酬を受け取った！','reward');SE.coin();
          if(res.profile){S.profile=res.profile;updateProfileUI();}renderPanel('pass');}
      });
    };
  });
};

PANEL_RENDER.ranking=function(body){
  body.innerHTML='<p class="muted">読み込み中…</p>';
  emitCb('leaderboard').then(list=>{
    if(S.panel!=='ranking')return;
    if(!Array.isArray(list)||!list.length){
      body.innerHTML='<p class="muted">ランキングデータがありません。</p>';return;
    }
    body.innerHTML='<div class="row" style="margin-bottom:10px"><button class="btn gold" id="rankReward">週間ランキング報酬を受け取る</button></div><table class="rank"><tr><th>順位</th><th>プレイヤー</th><th>最高WAVE</th><th>レベル</th></tr>'+
      list.map((r,i)=>'<tr><td>'+(i===0?'★':i+1)+'</td><td><b>'+esc(r.displayName)+'</b></td>'+
        '<td>'+esc(r.bestWave||0)+'</td><td>Lv'+esc(r.level||1)+'</td></tr>').join('')+
      '</table>';
    const rb=$('rankReward');if(rb)rb.onclick=()=>act('claimRankingReward',{},'ranking','ランキング報酬を受け取った');
  });
};

PANEL_RENDER.settings=function(body){
  const s=S.settings;
  body.innerHTML=
    '<div class="section" style="margin-top:0">画質</div>'+
    '<div class="diffRow">'+
      [['high','高'],['mid','中'],['low','低']].map(([v,label])=>
        '<button class="diffBtn'+(s.quality===v?' sel':'')+'" data-quality="'+v+'">'+label+'</button>').join('')+
    '</div>'+
    '<div class="section">音量</div>'+
    '<input id="setVolume" type="range" min="0" max="100" value="'+Math.round(s.volume*100)+'" style="width:100%">'+
    '<div class="row" style="margin-top:12px">'+
      '<button class="btn'+(s.bgm?' primary':'')+'" id="setBgm">BGM '+(s.bgm?'ON':'OFF')+'</button>'+
      '<button class="btn'+(s.se?' primary':'')+'" id="setSe">効果音 '+(s.se?'ON':'OFF')+'</button>'+
    '</div>'+
    '<div class="section">カメラ感度</div>'+
    '<input id="setSens" type="range" min="30" max="220" value="'+Math.round(s.sens*100)+'" style="width:100%">'+
    '<div class="section">エフェクト量</div>'+
    '<input id="setEffects" type="range" min="0" max="100" value="'+Math.round((s.effects==null?1:s.effects)*100)+'" style="width:100%">'+
    '<div class="row" style="margin-top:10px"><button class="btn'+(s.dmgNumbers!==false?' primary':'')+'" id="setDmg">ダメージ数字 '+(s.dmgNumbers!==false?'ON':'OFF')+'</button></div>'+
    '<p class="small muted" style="margin-top:14px">設定はこの端末に保存されます。</p>'+
    '<div class="section">取引履歴（直近）</div>'+
    (((S.profile&&S.profile.ledgerRecent)||[]).length
      ? (S.profile.ledgerRecent.slice(0,15).map(e=>'<div class="row" style="justify-content:space-between"><span class="small muted">'+esc(new Date(e.at).toLocaleString('ja-JP'))+' '+esc(e.reason||'')+'</span><b style="color:'+(e.amount>=0?'var(--green,#4ade80)':'var(--red,#f87171)')+'">'+(e.amount>=0?'+':'')+e.amount.toLocaleString()+' '+esc({coins:'コイン',gems:'ジェム',shards:'シャード',ginger:'Token'}[e.currency]||e.currency)+'</b></div>').join(''))
      : '<p class="small muted">まだ履歴がない。</p>');
  body.querySelectorAll('[data-quality]').forEach(b=>{
    b.onclick=()=>{
      S.settings.quality=b.dataset.quality;saveSettings();applyQuality();
      if(S.mode==='lobby')buildLobby();
      else if(S.battle)buildBattleArena(S.battle.path,S.battle.stage,S.battle.islandId);
      SE.click();renderPanel('settings');
    };
  });
  $('setVolume').oninput=e=>{
    S.settings.volume=Number(e.target.value)/100;saveSettings();applyVolume();
  };
  $('setSens').oninput=e=>{
    S.settings.sens=Number(e.target.value)/100;saveSettings();
  };
  $('setBgm').onclick=()=>{
    S.settings.bgm=!S.settings.bgm;saveSettings();
    if(S.settings.bgm)audioInit();
    renderPanel('settings');
  };
  $('setEffects').oninput=e=>{S.settings.effects=Number(e.target.value)/100;saveSettings();};
  $('setDmg').onclick=()=>{S.settings.dmgNumbers=S.settings.dmgNumbers===false;saveSettings();renderPanel('settings');};
  $('setSe').onclick=()=>{
    S.settings.se=!S.settings.se;saveSettings();SE.click();renderPanel('settings');
  };
};

PANEL_RENDER.profile=function(body){
  const p=S.profile||{};
  const ach=p.achievements||[];
  const achList=Array.isArray(ach)?ach:Object.values(ach);
  const history=p.tradeHistory||[];
  body.innerHTML=
    '<div class="row"><span class="chip">ID: '+esc(p.id||'-')+'</span>'+
    (p.isGuest?'<span class="chip">ゲスト</span>':'')+
    (p.isAdmin?'<span class="chip" style="color:var(--gold)">★ 管理者</span>':'')+
    (p.title?'<span class="chip">'+esc(p.title)+'</span>':'')+'</div>'+
    '<div class="section">表示名</div>'+
    '<div class="row"><input id="dispNameInp" class="inp" maxlength="16" style="width:240px" value="'+esc(p.displayName||'')+'">'+
    '<button class="btn primary" id="dispNameGo">変更</button></div>'+
    '<div class="section">ステータス</div>'+
    '<div class="contentsList">'+
      '<div>レベル <b>Lv'+esc(p.level||1)+'</b>　XP <b>'+fmt(p.xp)+'</b></div>'+
      '<div>最高到達WAVE <b>'+esc(p.bestWave||0)+'</b></div>'+
      (p.games!=null?'<div>プレイ回数 <b>'+fmt(p.games)+'</b></div>':'')+
      (p.kills!=null?'<div>撃破数 <b>'+fmt(p.kills)+'</b></div>':'')+
      '<div>所持ユニット <b>'+Object.keys(p.units||{}).length+'</b> 種</div>'+
      '<div>クリア済みステージ <b>'+esc((p.clearedStages||[]).length)+'</b></div>'+
      '<div>連続ログイン <b>'+esc(p.loginStreak||0)+' 日</b></div>'+
    '</div>'+
    '<div class="section">報酬・記録</div>'+
    '<div class="row"><button class="btn gold" id="afkGo">AFK報酬を受け取る</button>'+
    '<button class="btn" id="beginnerGo">初心者ミッション報酬</button>'+
    '<button class="btn" id="collectionGo">コレクション報酬</button></div>'+
    '<div class="contentsList" style="margin-top:10px">'+
    '<div>ランク対戦 レート <b>'+esc(p.pvpRating||1000)+'</b>　勝利 <b>'+esc(p.pvpWins||0)+'</b></div>'+
    '<div>クラン <b>'+esc(p.clanName||'未加入')+'</b>　貢献 <b>'+esc(p.clanContrib||0)+'</b></div>'+
    '<div>未読メール <b>'+esc(p.mailCount||0)+'</b></div></div>'+
    '<div class="section">フレンド招待報酬</div>'+
    '<div class="row"><span class="chip">自分のID: '+esc(p.id||'-')+'</span>'+
    '<input id="inviteFromInp" class="inp" placeholder="招待してくれた人のID" style="width:210px">'+
    '<button class="btn primary" id="inviteGo">報酬を受け取る</button></div>'+
    '<div class="section">戦績履歴</div>'+
    (((p.history||[]).length)?'<div class="contentsList">'+p.history.slice(0,10).map(h=>'<div>'+esc(h.mode||'normal')+' / Wave '+esc(h.wave)+' / 撃破 '+esc(h.kills||0)+' <span class="muted small">'+esc(new Date(h.at).toLocaleString('ja-JP'))+'</span></div>').join('')+'</div>':'<p class="muted small">まだ戦績がありません。</p>')+
    '<div class="section">実績</div>'+
    (achList.length
      ?'<div class="row">'+achList.map(a=>{
          const name=typeof a==='string'?a:(a.name||a.id);
          const done=typeof a==='string'?true:(a.done||a.claimed||a.unlocked);
          return '<span class="chip"'+(done?' style="color:var(--gold)"':'')+'>'+
            (done?'★ ':'')+esc(name)+'</span>';
        }).join('')+'</div>'
      :'<p class="muted small">実績はまだありません。</p>')+
    '<div class="section">トレード履歴</div>'+
    (history.length
      ?'<div class="contentsList">'+history.slice(-12).reverse().map(h=>{
          if(typeof h==='string')return '<div>'+esc(h)+'</div>';
          const gave=(h.gave||h.sent||[]).map(id=>{const u=unitOf(id);return u?u.name:id;}).join(', ');
          const got=(h.received||h.got||[]).map(id=>{const u=unitOf(id);return u?u.name:id;}).join(', ');
          return '<div>'+esc(h.partnerName||h.with||'')+
            (gave?'　渡した: <b>'+esc(gave)+'</b>':'')+
            (got?'　受け取った: <b>'+esc(got)+'</b>':'')+
            (h.at?'　<span class="muted small">'+esc(new Date(h.at).toLocaleString('ja-JP'))+'</span>':'')+
            '</div>';
        }).join('')+'</div>'
      :'<p class="muted small">トレード履歴はありません。</p>')+
    '<div class="row" style="margin-top:20px">'+
      '<button class="btn danger" id="logoutBtn">ログアウト</button></div>';
  $('dispNameGo').onclick=()=>{
    const name=$('dispNameInp').value.trim();
    if(!name){toast('表示名を入力してください');return;}
    emitCb('setDisplayName',{name:name}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'変更できない');SE.error();}
      else{
        if(res.profile)S.profile=res.profile;
        else if(S.profile)S.profile.displayName=name;
        updateProfileUI();
        setPlayerMesh(S.profile.skin,S.profile.displayName,S.profile.isAdmin);
        toast('表示名を変更した');renderPanel('profile');
      }
    });
  };
  $('afkGo').onclick=()=>act('claimAfk',{},'profile','AFK報酬を受け取った');
  $('beginnerGo').onclick=()=>act('claimBeginner',{},'profile','初心者ミッション報酬を受け取った');
  $('collectionGo').onclick=()=>act('claimCollection',{},'profile','コレクション報酬を受け取った');
  $('inviteGo').onclick=()=>act('redeemInvite',{inviterId:$('inviteFromInp').value},'profile','招待報酬を受け取った');
  $('logoutBtn').onclick=()=>{
    localStorage.removeItem('neonToken');
    location.reload();
  };
};

PANEL_RENDER.online=function(body){
  const list=S.mode==='battle'?((S.battle&&S.battle.players)||[]):S.lobbyPlayers;
  body.innerHTML=
    '<div class="row" style="margin-bottom:12px"><input id="playerSearch" class="inp" placeholder="プレイヤー検索" style="width:200px"></div>'+
    '<div class="row" style="margin-bottom:12px">'+
      '<span class="muted small">招待用ルームコード</span>'+
      '<input id="inviteCode" class="inp" maxlength="12" style="width:150px" placeholder="例: ABC123" value="'+
        esc(S.playSel.roomCode||'')+'">'+
      '<button class="btn small" id="genCode">ランダム生成</button>'+
    '</div>'+
    (list.length
      ?list.map(pl=>{
          const me=pl.sid===S.mySid;
          return '<div class="questRow"><div class="grow">'+
            '<div style="font-weight:800">'+(pl.isAdmin?'★ ':'')+esc(pl.displayName||'Player')+
            (me?' <span class="chip">自分</span>':'')+'</div>'+
            '<div class="small muted">'+esc(pl.id||'')+'</div></div>'+
            (me?'':'<button class="btn small primary" data-invite="'+esc(pl.sid)+'">バトルに招待</button>'+
                   '<button class="btn small" data-trade="'+esc(pl.sid)+'">トレード申請</button>')+
            '</div>';
        }).join('')
      :'<p class="muted">オンラインのプレイヤーがいません。</p>');
  const ps=$('playerSearch');if(ps)ps.oninput=()=>{const q=ps.value.toLowerCase();
    body.querySelectorAll('.questRow').forEach(r=>{r.style.display=r.textContent.toLowerCase().includes(q)?'':'none';});};
  const gen=$('genCode');
  if(gen)gen.onclick=()=>{
    const code=Math.random().toString(36).slice(2,8).toUpperCase();
    $('inviteCode').value=code;S.playSel.roomCode=code;SE.click();
  };
  body.querySelectorAll('[data-invite]').forEach(b=>{
    b.onclick=()=>{
      let code=$('inviteCode').value.trim();
      if(!code){code=Math.random().toString(36).slice(2,8).toUpperCase();$('inviteCode').value=code;}
      S.playSel.roomCode=code;
      if(S.socket)S.socket.emit('inviteFriend',{targetSid:b.dataset.invite,roomCode:code});
      toast('招待を送信した（ROOM '+code+'）');
      SE.click();
    };
  });
  body.querySelectorAll('[data-trade]').forEach(b=>{
    b.onclick=()=>{
      if(S.socket)S.socket.emit('tradeRequest',{targetSid:b.dataset.trade});
      toast('トレード申請を送信した');
      SE.click();
    };
  });
};

PANEL_RENDER.play=function(body){
  const stages=(S.catalog&&S.catalog.stages)||[];
  const diffs=(S.catalog&&S.catalog.difficulties)||[];
  const islands=(flagOn('worldMap')&&S.catalog&&S.catalog.islands)||[];
  if(!S.playSel.stage&&stages[0])S.playSel.stage=stages[0].id;
  if(!S.playSel.difficulty&&diffs[0])S.playSel.difficulty=diffs[0].id;
  const cleared=(S.profile&&S.profile.clearedStages)||[];
  const prog=(S.profile&&S.profile.islandProgress)||{cleared:[],bestWave:{}};
  const myLv=(S.profile&&S.profile.level)||1;
  const isAdmin=!!(S.profile&&S.profile.isAdmin);
  const islUnlocked=isl=>{
    if(isAdmin||isl.event||isl.no<=1)return true;
    const prev=islands.find(i=>i.no===isl.no-1);
    return (prev&&prog.cleared.includes(prev.id))||myLv>=isl.recLv+2;
  };
  let selIsland=null,mapHtml='';
  if(islands.length){
    if(!S.playSel.islandId||!islands.some(i=>i.id===S.playSel.islandId))S.playSel.islandId='neon_meadow';
    selIsland=islands.find(i=>i.id===S.playSel.islandId);
    S.playSel.stage=selIsland.stage;
    const route=islands.filter(i=>!i.event).sort((a,b)=>a.no-b.no);
    const pts=route.map(i=>i.x+','+i.y).join(' ');
    const lockSvg='<svg viewBox="0 0 24 24" class="islLock" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="#0f172a" stroke="#e2e8f0" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="#e2e8f0" stroke-width="2.4"/></svg>';
    mapHtml=
    '<div class="section" style="margin-top:0">ワールドマップ ― 島を選んで出撃（制圧 '+prog.cleared.filter(id=>id!=='xmas_island').length+' / 12）</div>'+
    '<div class="worldMap">'+
      '<svg class="wmRoute" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'+
        '<polyline points="'+pts+'" fill="none" stroke="rgba(125,211,252,.55)" stroke-width="0.7" stroke-dasharray="2.2 1.6" stroke-linecap="round"/>'+
      '</svg>'+
      islands.map(isl=>{
        const un=islUnlocked(isl), done=prog.cleared.includes(isl.id), sel=selIsland.id===isl.id;
        return '<button class="islNode'+(sel?' sel':'')+(un?'':' locked')+(done?' done':'')+'" data-island="'+esc(isl.id)+'" '+
          'style="left:'+isl.x+'%;top:'+isl.y+'%;--isl:'+esc(isl.color)+'" title="'+esc(isl.name)+'">'+
          '<span class="islDot">'+(un?(isl.event?'★':isl.no):lockSvg)+'</span>'+
          '<span class="islName">'+esc(isl.name)+(done?' ✓':'')+'</span></button>';
      }).join('')+
    '</div>'+
    (function(){
      const isl=selIsland,un=islUnlocked(isl),done=prog.cleared.includes(isl.id);
      const best=prog.bestWave[isl.id]||0;
      return '<div class="islDetail" style="--isl:'+esc(isl.color)+'">'+
        '<div class="islDetailHead"><span class="islBadge">'+(isl.event?'EVENT':'島 '+isl.no)+'</span>'+
        '<b>'+esc(isl.name)+'</b><span class="muted small">'+esc(isl.theme)+'</span>'+
        (done?'<span class="chip okChip">制圧済み</span>':un?'<span class="chip">出撃可能</span>':'<span class="chip lockChip">未解放</span>')+'</div>'+
        '<div class="small muted">'+esc(isl.desc)+'</div>'+
        '<div class="islStats">'+
          '<span>推奨 <b>Lv'+isl.recLv+'</b></span>'+
          '<span>敵HP <b>×'+isl.hpMul+'</b></span>'+
          '<span>報酬 <b>×'+isl.rewardMul+'</b></span>'+
          '<span>敵傾向 <b>'+esc(isl.bias.label)+'</b></span>'+
          (best?'<span>最高 <b>Wave'+best+'</b></span>':'')+
        '</div>'+
        (un?'':'<div class="small" style="color:#fda4af">解放条件: '+esc(isl.unlockText||'')+'</div>')+
      '</div>';
    })();
  }
  body.innerHTML=
    (islands.length?mapHtml:
    '<div class="section" style="margin-top:0">ステージ選択</div>'+
    '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr))">'+
      stages.map(st=>{
        const isXmas=/xmas|christmas|クリスマス/i.test(String(st.id)+' '+(st.name||''));
        return '<button class="stageCard'+(S.playSel.stage===st.id?' sel':'')+'" data-stage="'+esc(st.id)+'">'+
          '<div class="nm">'+(isXmas?'▲ ':'')+esc(st.name)+
          (cleared.includes(st.id)?' <span style="color:var(--ok)">✓</span>':'')+'</div>'+
          '<div class="small muted" style="margin-top:4px">'+esc(st.desc||'')+'</div></button>';
      }).join('')+
    '</div>')+
    '<div class="section">モード</div>'+
    '<div class="diffRow">'+((S.catalog&&S.catalog.modes)||[{id:'normal',name:'通常'}]).map(m=>
      '<button class="diffBtn'+((S.playSel.mode||'normal')===m.id?' sel':'')+'" data-mode="'+esc(m.id)+'">'+esc(m.name)+
      '<div class="small muted" style="font-weight:400;margin-top:3px">'+esc(m.desc||'')+'</div></button>').join('')+'</div>'+
    (((S.catalog&&S.catalog.challenge))?'<p class="small muted">今日のチャレンジ: '+esc(S.catalog.challenge.name)+'</p>':'')+
    '<div class="section">難易度</div>'+
    '<div class="diffRow">'+
      diffs.map(d=>'<button class="diffBtn'+(S.playSel.difficulty===d.id?' sel':'')+'" data-diff="'+esc(d.id)+'">'+
        esc(d.name)+(d.desc?'<div class="small muted" style="font-weight:400;margin-top:3px">'+esc(d.desc)+'</div>':'')+
        '</button>').join('')+
    '</div>'+
    '<div class="section">ルームコード（友達と一緒に入る場合は同じコード）</div>'+
    '<div class="row"><input id="roomCodeInp" class="inp" maxlength="12" style="width:220px" '+
      'placeholder="空欄で新規ルーム" value="'+esc(S.playSel.roomCode||'')+'">'+
      '<button class="btn" id="roomGen">ランダム生成</button></div>'+
    '<div class="row" style="margin-top:20px;justify-content:center">'+
      '<button class="btn primary" id="enterBattleBtn" style="padding:15px 44px;font-size:18px">'+(selIsland&&!islUnlocked(selIsland)?'未解放の島':'▶ '+(selIsland?esc(selIsland.name)+'へ出撃':'出撃する'))+'</button>'+' '+
      '<button class="btn" id="spectateBtn"> 観戦する</button>'+
    '</div>'+
    '<p class="small muted" style="text-align:center">編成は左端の「編成」からいつでも変更できます。</p>';
  body.querySelectorAll('[data-island]').forEach(b=>{
    b.onclick=()=>{S.playSel.islandId=b.dataset.island;SE.click();renderPanel('play');};
  });
  body.querySelectorAll('[data-stage]').forEach(b=>{
    b.onclick=()=>{S.playSel.stage=b.dataset.stage;SE.click();renderPanel('play');};
  });
  body.querySelectorAll('[data-mode]').forEach(b=>{
    b.onclick=()=>{S.playSel.mode=b.dataset.mode;SE.click();renderPanel('play');};
  });
  body.querySelectorAll('[data-diff]').forEach(b=>{
    b.onclick=()=>{S.playSel.difficulty=b.dataset.diff;SE.click();renderPanel('play');};
  });
  $('roomGen').onclick=()=>{
    S.playSel.roomCode=Math.random().toString(36).slice(2,8).toUpperCase();
    $('roomCodeInp').value=S.playSel.roomCode;SE.click();
  };
  $('enterBattleBtn').onclick=()=>{
    S.playSel.roomCode=$('roomCodeInp').value.trim();
    joinBattle(S.playSel.roomCode);
  };
  $('spectateBtn').onclick=()=>{
    S.playSel.roomCode=$('roomCodeInp').value.trim();
    if(!S.playSel.roomCode){toast('観戦するルームコードを入力してね');return;}
    emitCb('enterBattle',{stage:S.playSel.stage,islandId:flagOn('worldMap')?(S.playSel.islandId||null):null,difficulty:S.playSel.difficulty,mode:S.playSel.mode||'normal',roomCode:S.playSel.roomCode,spectate:true}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'観戦できない');SE.error();return;}
      closePanel();if(S.mode!=='battle')enterBattleMode(null);toast('観戦中 ');
    });
  };
};

PANEL_RENDER.mail=function(body){
  const p=S.profile||{};const mail=p.mailbox||[];
  body.innerHTML='<div class="row"><button class="btn gold" id="mailAll">全部受け取る</button></div>'+
   (mail.length?mail.map(m=>'<div class="questRow"><div class="grow"><div style="font-weight:800">'+esc(m.title||'メール')+(m.claimed?' <span class="chip">受取済</span>':'')+'</div>'+
     '<div class="small muted">'+esc(m.from||'')+'　'+(m.coins?curHtml('coin',m.coins)+' ':'')+(m.gems?curHtml('gem',m.gems):'')+'</div></div>'+
     (m.claimed?'':'<button class="btn small primary" data-mail="'+esc(m.id)+'">受け取る</button>')+'</div>').join('')
   :'<p class="muted">メールはありません。</p>');
  $('mailAll').onclick=()=>act('claimMail',{},'mail','メールを受け取った');
  body.querySelectorAll('[data-mail]').forEach(b=>{b.onclick=()=>act('claimMail',{id:b.dataset.mail},'mail','受け取った');});
};
PANEL_RENDER.clan=function(body){
  body.innerHTML='<p class="muted">読み込み中…</p>';
  emitCb('clanInfo').then(res=>{
    if(S.panel!=='clan')return;
    const members=(res&&res.members)||[];const clans=(res&&res.clans)||[];
    body.innerHTML=(res&&res.clanName
      ?'<div class="section" style="margin-top:0">◆ '+esc(res.clanName)+'</div>'+
       members.map(m=>'<div class="questRow"><div class="grow"><b>'+esc(m.displayName)+'</b> <span class="muted small">Lv'+esc(m.level)+'</span></div><span class="chip">貢献 '+esc(m.contrib)+'</span></div>').join('')+
       '<div class="row" style="margin-top:12px"><button class="btn gold" id="clanDonate">100コイン寄付（貢献+10）</button>'+
       '<button class="btn danger" id="clanLeave">脱退</button></div>'
      :'<div class="section" style="margin-top:0">クラン作成（500コイン）</div>'+
       '<div class="row"><input id="clanNameInp" class="inp" placeholder="クラン名" style="width:220px">'+
       '<button class="btn primary" id="clanCreate">作成</button></div>'+
       '<div class="section">クラン一覧</div>'+
       (clans.length?clans.map(c=>'<div class="questRow"><div class="grow"><b>'+esc(c.name)+'</b> <span class="muted small">'+esc(c.count)+'人</span></div>'+
         '<button class="btn small primary" data-clan-join="'+esc(c.name)+'">加入</button></div>').join(''):'<p class="muted">まだクランがありません。</p>'));
    const cc=$('clanCreate');if(cc)cc.onclick=()=>act('clanCreate',{name:$('clanNameInp').value},'clan','クランを作成した');
    const cd=$('clanDonate');if(cd)cd.onclick=()=>act('clanDonate',{},'clan','寄付した');
    const cl=$('clanLeave');if(cl)cl.onclick=()=>act('clanLeave',{},'clan','脱退した');
    body.querySelectorAll('[data-clan-join]').forEach(b=>{b.onclick=()=>act('clanJoin',{name:b.dataset.clanJoin},'clan','加入した');});
  });
};
PANEL_RENDER.market=function(body){
  const p=S.profile||{};
  body.innerHTML='<p class="muted">読み込み中…</p>';
  emitCb('marketListings').then(res=>{
    if(S.panel!=='market')return;
    const list=(res&&res.listings)||[];const feed=(res&&res.feed)||[];
    const dupes=Object.values(units()).filter(u=>ownedOf(u.id)&&ownedOf(u.id).count>=2);
    body.innerHTML='<div class="section" style="margin-top:0">◆ トレード広場（ブース出品）</div>'+
     '<p class="small muted">被りユニットをジェムで出品できます。価値は目安です。直接トレードはオンライン一覧から申請（二段階確認あり）。</p>'+
     (list.length?list.map(l=>{const u=unitOf(l.unitId)||{name:l.unitId,rarity:'common'};
       return '<div class="questRow"><div class="grow"><b>'+esc(u.name)+'</b> <span class="small" style="color:'+esc(rarityInfo(u.rarity).color)+'">'+esc(rarityInfo(u.rarity).label)+'</span>'+
       '<div class="small muted">出品: '+esc(l.sellerName)+'　価値目安 '+curHtml('gem',unitValue(u))+'</div></div>'+
       '<span class="chip">'+curHtml('gem',l.price)+'</span><button class="btn small gold" data-buy="'+esc(l.sellerId)+'">購入</button></div>';}).join('')
      :'<p class="muted">出品はまだありません。</p>')+
     '<div class="section">自分のブース</div>'+
     (p.marketListing?'<div class="row"><span class="chip">出品中: '+esc((unitOf(p.marketListing.unitId)||{}).name||p.marketListing.unitId)+' '+curHtml('gem',p.marketListing.price)+'</span>'+
       '<button class="btn danger small" id="marketCancel">取り下げ</button></div>'
      :(dupes.length?'<div class="row"><select id="marketUnit" class="inp">'+dupes.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.name)+'（価値ジェム'+unitValue(u)+'）</option>').join('')+'</select>'+
       '<input id="marketPrice" class="inp" type="number" placeholder="価格ジェム" style="width:140px">'+
       '<button class="btn primary" id="marketList">出品する</button></div>'
       :'<p class="muted small">出品できる被りユニットがありません。</p>'))+
     '<div class="section">最近の取引</div>'+
     (feed.length?'<div class="contentsList">'+feed.slice(0,15).map(f=>{
        if(f.type==='market'){const u=unitOf(f.unitId);return '<div>'+esc(f.from)+' → '+esc(f.to)+' : <b>'+esc(u?u.name:f.unitId)+'</b> '+curHtml('gem',f.price)+'</div>';}
        const names=ids=>(ids||[]).map(id=>{const u=unitOf(id);return u?u.name:id;}).join(',');
        return '<div>'+esc(f.from)+' ⇄ '+esc(f.to)+' : '+esc(names(f.gave))+' / '+esc(names(f.received))+'</div>';}).join('')+'</div>'
      :'<p class="muted small">まだ取引がありません。</p>');
    body.querySelectorAll('[data-buy]').forEach(b=>{b.onclick=()=>act('marketBuy',{sellerId:b.dataset.buy},'market','購入した');});
    const ml=$('marketList');if(ml)ml.onclick=()=>act('marketList',{unitId:$('marketUnit').value,price:Number($('marketPrice').value)||0},'market','出品した');
    const mc=$('marketCancel');if(mc)mc.onclick=()=>act('marketCancel',{},'market','取り下げた');
  });
};
PANEL_RENDER.collection=function(body){
  const all=Object.values(units());const owned=all.filter(u=>ownedOf(u.id));
  const rewards=(S.catalog&&S.catalog.collectionRewards)||[];
  body.innerHTML='<div class="row"><span class="chip">収集 '+owned.length+' / '+all.length+'</span>'+
   '<button class="btn gold" id="colClaim">コレクション報酬を受け取る</button></div>'+
   '<div class="section">報酬</div><div class="row">'+rewards.map(r=>'<span class="chip">'+r.count+'種: '+curHtml('coin',r.coins)+' '+curHtml('gem',r.gems)+(((S.profile||{}).collectionClaimed||[]).includes(r.count)?' ✓':'')+'</span>').join('')+'</div>'+
   '<div class="section">図鑑</div><div class="grid">'+all.map(u=>{
     const own=ownedOf(u.id);
     unitFaceHtml(u)+
     '<div class="nm">'+(own?esc(u.name):'？？？')+'</div><div class="st">'+esc(rarityInfo(u.rarity).label)+'<br>攻撃 '+fmt(u.atk)+' HP '+fmt(u.hp)+'<br>価値 '+curHtml('gem',unitValue(u))+((own&&own.shiny)?'<br>シャイニー':'')+'</div></div>';}).join('')+'</div>';
  $('colClaim').onclick=()=>act('claimCollection',{},'collection','コレクション報酬を受け取った');
};

