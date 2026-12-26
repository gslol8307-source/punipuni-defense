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
  story:'ストーリー <span class="accent">/ STORY</span>',
  play:'ワールドマップ <span class="accent">/ WORLD MAP</span>',
  admin:'管理者 <span class="accent">/ ADMIN</span>',
  mail:'郵便 <span class="accent">/ MAIL</span>',
  clan:'クラン <span class="accent">/ CLAN</span>',
  arena:'アリーナ <span class="accent">/ ARENA</span>',
  market:'トレード広場 <span class="accent">/ MARKET</span>',
  collection:'図鑑 <span class="accent">/ COLLECTION</span>',
  equipment:'装備 <span class="accent">/ EQUIPMENT</span>',
  home:'マイホーム <span class="accent">/ HOME &amp; PET</span>',
  minigame:'ミニゲーム広場 <span class="accent">/ MINIGAMES</span>',
};
const PANEL_NAV=[['event','イベント'],['quests','クエスト'],['pass','パス'],['ranking','ランキング'],['mail','郵便'],['clan','クラン'],['arena','アリーナ'],['market','トレード広場'],['collection','図鑑'],['equipment','装備'],['online','オンライン'],['home','ホーム'],['minigame','ミニゲーム'],['settings','設定']];
const PANEL_NAV_GROUPS=[['報酬',['event','quests','pass','mail']],['対戦',['arena','clan','ranking']],['交流',['market','online','home','minigame']],['育成',['collection','equipment']],['その他',['settings']]];
function renderPanelNav(name){
  const nav=$('panelNav');
  if(!['shop','loadout','event','quests','pass','ranking','online','settings','profile','mail','clan','arena','market','collection','equipment','home','minigame'].includes(name)){
    nav.classList.add('hidden');nav.innerHTML='';return;
  }
  const claimable=S.profile&&((S.profile.quests||[]).some(q=>!q.claimed&&(q.progress||0)>=(q.target||1))
    ||(S.profile.season&&S.profile.season.claimable&&S.profile.season.claimable.length)
    ||(S.profile.freeBox&&S.profile.freeBox.ready)
    ||(S.profile.worldEvent&&S.profile.worldEvent.active&&!S.profile.worldEvent.claimed));
  const navLabel=Object.fromEntries(PANEL_NAV);
  nav.innerHTML=PANEL_NAV_GROUPS.map(([grp,keys])=>
    '<span class="navGrp">'+grp+'</span>'+keys.map(key=>
    '<button data-nav="'+key+'"'+(key===name?' class="on"':'')+'>'+navLabel[key]+
    ((key==='quests'||key==='event')&&claimable?'<span class="badge">!</span>':'')+'</button>').join('')).join('');
  nav.classList.remove('hidden');
  nav.querySelectorAll('[data-nav]').forEach(b=>{
    b.onclick=()=>{SE.click();openPanel(b.dataset.nav);};
  });
}
let _panelCloseTimer=null,_panelLastFocus=null;
function openPanel(name){
  if(S.mode==='battle'&&name!=='settings'){toast('バトル中は開けません（ロビーで開いてね）');return;}
  const wrap=$('panelWrap'),wasOpen=!wrap.classList.contains('hidden')&&S.panel;
  clearTimeout(_panelCloseTimer);_panelCloseTimer=null;
  wrap.classList.remove('panelClosing');
  if(!wasOpen&&document.activeElement&&document.activeElement!==document.body)_panelLastFocus=document.activeElement;
  S.panel=name;
  $('panelTitle').innerHTML=PANEL_TITLES[name]||name;
  wrap.classList.remove('hidden');
  $('prompt').classList.add('hidden');
  renderPanelNav(name);
  renderPanel(name);
  $('panelBody').scrollTop=0;
  if(wasOpen){ /* パネル切替: 中身だけ滑らかに差し替える */
    const body=$('panelBody');
    body.classList.remove('panelSwap');void body.offsetWidth;body.classList.add('panelSwap');
  }
}
function closePanel(){
  const wrap=$('panelWrap');
  S.panel=null;
  disposePreview();
  const finish=()=>{
    _panelCloseTimer=null;
    wrap.classList.add('hidden');wrap.classList.remove('panelClosing');
    $('panelBody').innerHTML='';
    if(_panelLastFocus&&_panelLastFocus.isConnected&&_panelLastFocus.focus)_panelLastFocus.focus({preventScroll:true});
    _panelLastFocus=null;
  };
  if(wrap.classList.contains('hidden')||uiMotionReduced()){finish();return;}
  wrap.classList.add('panelClosing');
  clearTimeout(_panelCloseTimer);
  _panelCloseTimer=setTimeout(finish,170);
}
$('panelClose').addEventListener('click',()=>{SE.click();closePanel();});
$('panelWrap').addEventListener('pointerdown',e=>{
  if(e.target===$('panelWrap'))closePanel();
});
document.querySelectorAll('#rail .railBtn').forEach(b=>{
  b.addEventListener('click',()=>{SE.click();openPanel(b.dataset.open);});
});
$('profileBtn').addEventListener('click',()=>{SE.click();openPanel('profile');});
const settingsBtnEl=$('settingsBtn');if(settingsBtnEl)settingsBtnEl.addEventListener('click',()=>{SE.click();openPanel('settings');});
function renderPanel(name){
  const body=$('panelBody');
  const fn=PANEL_RENDER[name];
  if(fn)fn(body);
}
/* 強化/進化成功: プレビューと選択カードに光のリングを走らせる */
function flashUpgradeFx(strong){
  if(uiMotionReduced())return;
  const targets=[$('previewBox'),document.querySelector('#panelBody .ucard.sel')];
  targets.forEach(el=>{
    if(!el)return;
    el.classList.remove('upgradeFlash','evolveFlash');void el.offsetWidth;
    el.classList.add(strong?'evolveFlash':'upgradeFlash');
    setTimeout(()=>el.classList.remove('upgradeFlash','evolveFlash'),950);
  });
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
    equipBonusOf(u.id).list.map(e=>'<span class="chip" title="'+esc(e.name)+'">'+iconHtml(e.icon,e.color,15)+' Lv'+esc(e.lv)+'</span>').join('')+'</div>'+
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

/* ===== Stage 7 helpers: season / event calendar / habits ===== */
function rewardChipsHtml(r){
  const out=[];
  if(r.coins)out.push(curHtml('coin',r.coins));
  if(r.gems)out.push(curHtml('gem',r.gems));
  if(r.shards)out.push(curHtml('shard',r.shards));
  if(r.ginger)out.push(curHtml('token',r.ginger));
  if(r.xp)out.push(curHtml('xp',r.xp));
  return out.join(' ');
}
function countdownSpan(endsAt,cls){
  return '<span class="'+(cls||'fomoChip')+'" data-countdown-to="'+esc(endsAt)+'">'+esc(fmtRemain(endsAt-serverNowMs()))+'</span>';
}
setInterval(()=>{
  document.querySelectorAll('[data-countdown-to]').forEach(el=>{
    el.textContent=fmtRemain(Number(el.dataset.countdownTo)-serverNowMs());
  });
},20000);
function seasonHtml(p){
  const sn=p.season||(S.catalog&&S.catalog.season)||{};
  if(!flagOn('season'))return '';
  const rewards=sn.rewards||(S.catalog&&S.catalog.season&&S.catalog.season.rewards)||[];
  const points=sn.points||0, claimed=sn.claimed||[];
  const next=rewards.find(r=>points<r.points);
  const pct=next?clamp(points/next.points*100,0,100):100;
  return '<div class="seasonHero">'+
    '<div class="row" style="justify-content:space-between"><div>'+
    '<div class="seasonKicker">SEASON '+esc(sn.no||1)+' / 8週間シーズン</div>'+
    '<div class="seasonName">「'+esc(sn.name||'')+'」</div></div>'+
    '<div style="text-align:right"><div class="seasonDays">残り '+esc(sn.daysLeft!=null?sn.daysLeft:'-')+' 日</div>'+
    '<div class="small muted">'+esc(fmtDateJST(sn.endsAt))+' まで</div>'+countdownSpan(sn.endsAt)+'</div></div>'+
    '<div class="row" style="margin-top:10px"><span class="chip">シーズンポイント <b>'+fmt(points)+' pt</b></span>'+
    (next?'<span class="chip">次の報酬まであと <b>'+fmt(next.points-points)+' pt</b></span>'
      :'<span class="chip" style="color:var(--gold)">全報酬ライン到達</span>')+
    '<span class="chip">累計 '+fmt(sn.lifetimePoints||points)+' pt</span></div>'+
    '<div class="bar" style="margin:10px 0 4px"><i style="width:'+pct+'%"></i></div>'+
    '<div class="small muted">バトル・クエスト・ログイン・無料ボックス等で貯まる。シーズンが替わってもキャラ・装備・通貨は消えない（ポイントとランキングだけリセット、履歴は残る）。</div>'+
    '<div class="passRow" style="margin-top:12px">'+rewards.map(r=>{
      const isClaimed=claimed.includes(r.tier), reachable=points>=r.points;
      return '<div class="tier'+(isClaimed?' done':'')+(reachable&&!isClaimed?' claimableTier':'')+'">'+
        '<div class="tn">TIER '+esc(r.tier)+'</div>'+
        '<div class="rw">'+rewardChipsHtml(r)+'</div>'+
        '<div class="small muted">必要 '+fmt(r.points)+' pt</div>'+
        '<div style="margin-top:8px">'+
        (isClaimed?'<span class="chip" style="color:var(--ok);border-color:var(--ok)">✓ 受取済み</span>'
          :reachable?'<button class="btn small claimReady" data-season-tier="'+esc(r.tier)+'">受け取る！</button>'
          :'<button class="btn small claimWait" disabled>あと'+fmt(r.points-points)+'pt</button>')+
        '</div></div>';
    }).join('')+'</div>'+
    ((sn.history&&sn.history.length)
      ?'<div class="small muted">過去シーズン: '+sn.history.map(h=>'S'+esc(h.no)+' '+fmt(h.points)+'pt').join(' / ')+'</div>':'')+
    '<div id="seasonRank" class="small muted" style="margin-top:8px">シーズンランキング読み込み中…</div>'+
    '</div>';
}
function bindSeasonButtons(body,panel){
  body.querySelectorAll('[data-season-tier]').forEach(b=>{
    b.onclick=()=>act('claimSeasonReward',{tier:Number(b.dataset.seasonTier)},panel||'event','シーズン報酬を受け取った！');
  });
  const sr=$('seasonRank');
  if(sr&&flagOn('season'))emitCb('seasonRanking').then(res=>{
    if(!sr.isConnected||!res||!res.ok)return;
    const list=res.list||[];
    sr.innerHTML='<b>シーズンランキング</b>（自分: '+esc(res.myRank||'-')+'位 / '+fmt(res.myPoints)+'pt） '+
      (list.length?list.slice(0,5).map((r,i)=>(i+1)+'位 '+esc(r.displayName)+' '+fmt(r.seasonPoints)+'pt').join('　'):'まだ記録なし');
  });
}
function eventCalendarHtml(p){
  const cal=(p&&p.eventCalendar)||(S.catalog&&S.catalog.eventCalendar)||{};
  const fx=cal.effects||{};
  const fxChips=[];
  if(fx.coinMul>1)fxChips.push('コイン×'+fx.coinMul);
  if(fx.xpMul>1)fxChips.push('XP×'+fx.xpMul);
  if(fx.pickupWeight>3)fxChips.push('ピックアップ強化');
  if(fx.bossRewardMul>1)fxChips.push('ボス報酬×'+fx.bossRewardMul);
  if(fx.seasonPointMul>1)fxChips.push('シーズンポイント×'+fx.seasonPointMul);
  const card=(o,active)=>'<div class="eventCard'+(active?' active':'')+'" style="--ev:'+esc(o.color||'#22d3ee')+'">'+
    '<div class="row" style="justify-content:space-between"><b>'+esc(o.name)+'</b>'+
    (active?countdownSpan(o.endsAt):'<span class="chip">'+esc(fmtUntil(o.startsAt-serverNowMs()))+'開始</span>')+'</div>'+
    '<div class="small muted">'+esc(o.desc||'')+'</div>'+
    '<div class="small muted">'+esc(fmtDateJST(o.startsAt))+' 〜 '+esc(fmtDateJST(o.endsAt))+'</div></div>';
  return '<div class="section">イベントカレンダー</div>'+
    (fxChips.length?'<div class="row" style="margin-bottom:10px"><span class="chip" style="color:var(--gold)">開催中ボーナス: '+esc(fxChips.join(' / '))+'</span></div>':'')+
    ((cal.active&&cal.active.length)
      ?'<div class="eventGrid">'+cal.active.map(o=>card(o,true)).join('')+'</div>'
      :'<p class="muted small">現在開催中のイベントはありません。</p>')+
    ((cal.upcoming&&cal.upcoming.length)
      ?'<div class="small muted" style="margin:12px 0 6px">次回開催</div><div class="eventGrid">'+cal.upcoming.map(o=>card(o,false)).join('')+'</div>':'');
}
function habitHtml(p){
  if(!flagOn('habits'))return '';
  const login=p.login||{}, fb=p.freeBox||{}, afk=p.afk||{}, we=p.worldEvent||(S.catalog&&S.catalog.worldEvent)||{};
  const ms=login.nextMilestone;
  return '<div class="section">デイリー習慣</div><div class="eventGrid">'+
    '<div class="eventCard'+(we.active?' active':'')+'" style="--ev:#e879f9">'+
      '<div class="row" style="justify-content:space-between"><b>ランダムワールドイベント</b>'+
      (we.active?countdownSpan(we.active.endsAt):'')+'</div>'+
      (we.active
        ?'<div class="small">「'+esc(we.active.reward.label)+'」発生中！ '+rewardChipsHtml(we.active.reward)+'</div>'+
          (we.claimed?'<span class="chip" style="color:var(--ok)">✓ 受取済み</span>'
            :'<button class="btn small gold claimReady" id="worldEventGo" style="margin-top:8px">受け取る！</button>')
        :'<div class="small muted">次回は '+esc(we.next?fmtDateJST(we.next.startsAt):'-')+' 頃（'+esc(we.next?fmtUntil(we.next.startsAt-serverNowMs()):'')+'）。ロビーで時々ボーナスが発生する。</div>')+
    '</div>'+
    '<div class="eventCard'+(fb.ready?' active':'')+'" style="--ev:#facc15">'+
      '<div class="row" style="justify-content:space-between"><b>無料ボックス</b>'+
      (fb.ready?'<span class="fomoChip">開けられる！</span>':countdownSpan(fb.nextAt))+'</div>'+
      '<div class="small muted">4時間ごとに1回、コイン/ジェム/シャードがランダムで出る。</div>'+
      (fb.ready?'<button class="btn small gold claimReady" id="freeBoxGo" style="margin-top:8px">無料ボックスを開ける</button>'
        :'<div class="small muted">次回 '+esc(fmtDateJST(fb.nextAt))+'</div>')+
    '</div>'+
    '<div class="eventCard'+(afk.ready?' active':'')+'" style="--ev:#34d399">'+
      '<div class="row" style="justify-content:space-between"><b>AFK報酬</b>'+
      (afk.ready?'<span class="fomoChip">貯まってる！</span>':countdownSpan(afk.nextAt))+'</div>'+
      '<div class="small muted">10分ごとに貯まる（最大12時間分）。現在 '+fmt(afk.cappedMins)+'分分: '+curHtml('coin',afk.coins)+(afk.gems?' '+curHtml('gem',afk.gems):'')+'</div>'+
      (afk.ready?'<button class="btn small gold" id="afkGo2" style="margin-top:8px">AFK報酬を受け取る</button>':'')+
    '</div>'+
    '<div class="eventCard" style="--ev:#38bdf8">'+
      '<div class="row" style="justify-content:space-between"><b>連続ログイン '+esc(login.streak||p.loginStreak||0)+' 日</b>'+
      ((login.streak||0)>0?countdownSpan(login.streakDeadline):'')+'</div>'+
      '<div class="small muted">最高記録 '+esc(login.best||0)+'日。'+
      (login.loggedInToday?'明日ログインすれば継続する。':'今日ログインしないと途切れる！')+'</div>'+
      (ms?'<div class="small">次の節目: 連続'+esc(ms.days)+'日で '+rewardChipsHtml(ms)+
        (ms.claimed?'（受取済み）':ms.reached?'':'（あと'+esc(ms.remaining)+'日）')+'</div>'+
        (ms.reached&&!ms.claimed?'<button class="btn small gold claimReady" id="milestoneGo" data-days="'+esc(ms.days)+'" style="margin-top:8px">節目報酬を受け取る！</button>':'')
        :'<div class="small muted">節目報酬は全て受け取り済み。</div>')+
    '</div></div>';
}
function bindHabitButtons(body,panel){
  const wg=$('worldEventGo');if(wg)wg.onclick=()=>act('claimWorldEvent',{},panel||'event','ワールドイベント報酬を受け取った！');
  const fg=$('freeBoxGo');if(fg)fg.onclick=()=>act('claimFreeBox',{},panel||'event','無料ボックスを開けた！');
  const ag=$('afkGo2');if(ag)ag.onclick=()=>act('claimAfk',{},panel||'event','AFK報酬を受け取った');
  const mg=$('milestoneGo');if(mg)mg.onclick=()=>act('claimLoginMilestone',{days:Number(mg.dataset.days)},panel||'event','節目報酬を受け取った！');
}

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
  const syn=p.loadoutSynergy||{active:[],missing:[]};
  const synHtml=(syn.active.length||syn.missing.length)
    ?'<div class="row" style="margin:6px 0;flex-wrap:wrap;gap:6px">'+
      syn.active.map(a=>'<span class="chip" style="color:#67e8f9;border-color:rgba(34,211,238,.55)">シナジー発動: '+esc(a.name)+'（'+esc(a.bonusText||'')+'）</span>').join('')+
      syn.missing.slice(0,2).map(m=>'<span class="chip muted">'+esc(m.hint||('あと少しで「'+m.name+'」'))+'</span>').join('')+'</div>':'';
  const goals=(p.nextGoals||[]).slice(0,3);
  const goalHtml=goals.length
    ?'<div class="row" style="margin:6px 0;flex-wrap:wrap;gap:6px"><span class="small" style="font-weight:800;color:var(--gold)">次の目標</span>'+
      goals.map(g=>'<span class="chip">'+esc(g.label)+' '+esc(g.progress)+'/'+esc(g.target)+(g.claimable?' 受取可能！':'')+'</span>').join('')+'</div>':'';
  body.innerHTML=
    '<div class="slotRow">'+slots+'</div>'+synHtml+goalHtml+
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
           'Lv '+selSt.lv+'　'+esc(evoInfo().names[selSt.evo]||('進化 ★'+selSt.evo))+'（★'+selSt.evo+'/'+evoInfo().maxEvo+'）　所持 ×'+((selOwn&&selOwn.count)||0)+((selOwn&&selOwn.shiny)?'　シャイニー':'')+((selOwn&&selOwn.trait)?'　特性:'+esc(traitName(selOwn.trait))+((selOwn&&selOwn.traitLock)?'（ロック中）':''):'　特性:なし')+'　価値 '+curHtml('gem',unitValue(sel))+'<br>'+
           '攻撃 <b style="color:var(--text)">'+fmt(selSt.atk)+'</b>　HP <b style="color:var(--text)">'+fmt(selSt.hp)+'</b><br>'+
           '射程 '+esc(sel.range||'-')+'　攻撃速度 '+esc(sel.rate||'-')+'　コスト '+curHtml('coin',sel.cost)+
           (sel.aoe?'<br>AoE範囲 '+esc(sel.aoe):'')+
           (sel.slow?'<br>スロー効果あり':'')+
           (sel.farm?'<br>ファーム（収入）':'')+
           (sel.chain?'<br>連鎖 '+esc(sel.chain):'')+
         '</div>'+
         (sel.line?'<div class="unitQuote">「'+esc(sel.line)+'」</div>':'')+
         (equipBonusText(sel.id)?'<div class="small" style="color:var(--gold);font-weight:800;margin:4px 0">装備補正: '+esc(equipBonusText(sel.id))+'</div>':'')+
         (equipSetText(sel.id)?'<div class="setBox">セット効果: '+esc(equipSetText(sel.id))+'</div>':'')+
         (sel.desc?'<div class="small muted" style="margin-bottom:8px">'+esc(sel.desc)+'</div>':'')+
         (sel.roleLabel?'<div class="small" style="line-height:1.8;margin:4px 0"><b style="color:#67e8f9">'+esc(sel.roleLabel)+'</b>'+
           (sel.dps?'　DPS '+esc(sel.dps):'')+
           (sel.strength?'<br>強み: '+esc(sel.strength):'')+
           (sel.weakness?'<br>弱み: '+esc(sel.weakness):'')+
           (sel.comboHint?'<br>組み合わせ: '+esc(sel.comboHint):'')+
           ((sel.recommendedWith||[]).length?'<br>おすすめ相方: '+sel.recommendedWith.map(id=>{const ru=unitOf(id);return esc(ru?ru.name:id);}).join(' / '):'')+
         '</div>':'')+
         (flagOn('growth')?'<div class="small muted" style="line-height:1.9;margin:4px 0">特性確率: '+traitProbHtml(selOwn&&selOwn.trait)+'<br>'+
           'ロック中は '+curHtml('shard',25)+' で現在より下がらない厳選（通常 '+curHtml('shard',10)+'）</div>':'')+
         '<div class="row" style="justify-content:center">'+
           (loadout.includes(sel.id)
             ?'<button class="btn" id="loRemove">編成から外す</button>'
             :'<button class="btn primary" id="loAdd"'+(loadout.length>=4?' disabled':'')+'>編成に入れる</button>')+
         '</div>'+
         '<div class="row" style="justify-content:center;margin-top:8px">'+
           '<button class="btn gold small" id="loUpgrade">強化（シャード）</button>'+
           '<button class="btn small" id="loEvolve" style="border-color:#c084fc;color:#e9d5ff">'+
             (selSt.evo>=evoInfo().maxEvo?'進化MAX':'進化（Lv'+evoInfo().requiredLv+'・'+curHtml('shard',evoInfo().costs[selSt.evo])+')')+'</button>'+
           '<button class="btn small" id="loTrait">特性ロール '+curHtml('shard',(selOwn&&selOwn.traitLock)?25:10)+'</button>'+
           (flagOn('growth')?'<button class="btn small" id="loTraitLock">'+((selOwn&&selOwn.traitLock)?'特性ロック中（解除）':'特性をロック')+'</button>':'')+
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
        if(res.profile){S.profile=res.profile;updateProfileUI();}renderPanel('loadout');flashUpgradeFx(false);}
    });
  };
  const ev=$('loEvolve');
  if(ev)ev.onclick=()=>{
    emitCb('evolveUnit',{unitId:sel.id}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'進化できない');SE.error();}
      else{toast(sel.name+' が '+(res.evoName||'進化')+' になった！','reward');SE.gachaHigh();
        flyCurrency('shard',10,{x:innerWidth/2,y:innerHeight*0.5});
        if(res.profile){S.profile=res.profile;updateProfileUI();}renderPanel('loadout');flashUpgradeFx(true);}
    });
  };
  body.querySelectorAll('[data-preset-save]').forEach(b=>{b.onclick=()=>act('savePreset',{index:Number(b.dataset.presetSave)},'loadout','編成を保存した');});
  body.querySelectorAll('[data-preset-load]').forEach(b=>{b.onclick=()=>act('loadPreset',{index:Number(b.dataset.presetLoad)},'loadout','編成を読み込んだ');});
  const srch=$('unitSearch');if(srch)srch.oninput=()=>{const q=srch.value.toLowerCase();
    body.querySelectorAll('[data-unit]').forEach(c=>{const u=unitOf(c.dataset.unit);
      c.style.display=(!q||(u&&u.name.toLowerCase().includes(q)))?'':'none';});};
  const tr=$('loTrait');if(tr)tr.onclick=()=>{
    emitCb('rollTrait',{unitId:sel.id}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'ロールできない');SE.error();return;}
      const tn=(res.trait&&res.trait.name)||'なし';
      toast(res.kept?'ロックで特性「'+tn+'」を維持した':'特性「'+tn+'」になった！','reward');
      SE.gacha();
      if(res.profile){S.profile=res.profile;updateProfileUI();}
      renderPanel('loadout');
    });
  };
  const tl=$('loTraitLock');if(tl)tl.onclick=()=>act('toggleTraitLock',{unitId:sel.id},'loadout','特性ロックを切り替えた');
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
  const pity=(S.profile&&S.profile.pity)||0;
  const pityAt=g.pityAt||50;
  const pityLeft=Math.max(0,pityAt-pity);
  body.innerHTML=
    '<div style="text-align:center;padding:6px 0 2px">'+
      '<div style="font-size:44px">◎</div>'+
      '<div style="font-weight:900;font-size:20px;letter-spacing:.1em">ユニット召喚</div>'+
      (pu?'<div style="margin-top:8px"><span class="chip" style="color:var(--gold);border-color:var(--gold)">PICKUP</span> '+
        '<b style="color:'+esc(rarityInfo(pu.rarity).color)+'">'+esc(pu.name)+'</b>'+
        ' <span class="muted small">['+esc(rarityInfo(pu.rarity).label)+']</span></div>'+
        '<div class="small muted" id="pickupRemain"></div>'+
        '<div class="small">ピックアップ確率 <b style="color:var(--gold)">'+esc(pickup.chancePct!=null?pickup.chancePct:'-')+'%</b>'+
        '（同レアリティ内でウェイト'+esc(pickup.weight||3)+'倍'+(pickup.fever?'・フィーバー中':'')+'）</div>'
      :'')+
      '<div class="pityBox"><div class="pityHead"><span>天井カウンター</span>'+
        '<b class="'+(pityLeft<=10?'pityNear':'')+'">あと '+pityLeft+' 回でLegend以上確定</b></div>'+
        '<div class="pityTrack"><div class="pityFill" style="width:'+clamp(pity/pityAt*100,0,100)+'%"></div></div>'+
        '<div class="small muted">'+pity+' / '+pityAt+' 回（Legend以上でリセット）</div></div>'+
    '</div>'+
    '<div class="row" style="justify-content:center;margin:16px 0">'+
      '<button class="btn primary" id="pull1" style="padding:14px 26px;font-size:16px">1回召喚 '+curHtml('coin',g.cost)+'</button>'+
      '<button class="btn gold" id="pull10" style="padding:14px 26px;font-size:16px">10連召喚 '+curHtml('coin',g.tenCost)+'</button>'+
    '</div>'+
    '<div style="text-align:center">所持 '+curHtml('coin',S.profile&&S.profile.coins)+'</div>'+
    '<div class="section">排出率</div>'+
    '<div class="row">'+ratesHtml(g.rates)+'</div>'+
    exchangeHtml()+
    '<div class="section">排出ユニット</div>'+
    '<div class="grid">'+Object.values(units())
      .sort((a,b)=>Object.keys(rarities()).indexOf(b.rarity)-Object.keys(rarities()).indexOf(a.rarity))
      .map(u=>unitCardHtml(u)).join('')+'</div>';
  body.querySelectorAll('[data-unit]').forEach(card=>{
    card.onclick=()=>{S.selectedUnit=card.dataset.unit;openPanel('loadout');};
  });
  $('pull1').onclick=()=>doPull('pullGacha',{count:1});
  $('pull10').onclick=()=>doPull('pullGacha',{count:10});
  body.querySelectorAll('[data-exchange]').forEach(b=>{
    b.onclick=()=>act('exchangeUnit',{unitId:b.dataset.exchange},'gacha','交換所でユニットを交換した！');
  });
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
  const skins=skinList().filter(sk=>(flagOn('growth')||!sk.stage6)&&(!sk.arenaOnly||(p.skinsOwned||[]).includes(sk.id)));
  const ownedSkins=p.skinsOwned||[];
  body.innerHTML=
    '<div class="row"><span class="chip">'+curHtml('gem',p.gems)+'</span>'+
    '<span class="chip">'+curHtml('token',p.ginger)+'</span>'+
    '<span class="chip">ボックスチケット '+fmt(p.boxTickets)+'</span></div>'+
    limitedBoxesHtml(boxes)+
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
          const price=sk.price!=null?sk.price:(sk.cost||0);
          return '<div class="ucard" style="cursor:default">'+
            '<div class="face thumb" style="background:radial-gradient(circle at 50% 85%,'+colorCss(lighten(skinColor(sk.id),0.2))+','+colorCss(darken(skinColor(sk.id),0.55))+' 78%)"><svg viewBox="0 0 100 80" style="width:72%;height:88%"><ellipse cx="50" cy="72" rx="26" ry="5" fill="rgba(34,211,238,.45)"/><rect x="38" y="34" width="24" height="30" rx="6" fill="'+colorCss(lighten(skinColor(sk.id),0.4))+'"/><rect x="41" y="14" width="18" height="18" rx="5" fill="'+colorCss(lighten(skinColor(sk.id),0.4))+'"/><rect x="45" y="21" width="10" height="4" rx="2" fill="#0a1526"/><rect x="28" y="38" width="8" height="22" rx="4" fill="'+colorCss(lighten(skinColor(sk.id),0.4))+'"/><rect x="64" y="38" width="8" height="22" rx="4" fill="'+colorCss(lighten(skinColor(sk.id),0.4))+'"/></svg></div>'+
            '<div class="nm">'+esc(sk.name||sk.id)+'</div>'+
            '<div class="st">'+(owned?(p.skin===sk.id?'装備中':'所持中'):curHtml('coin',price))+'</div>'+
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
        ?'<div style="line-height:1.3">'+iconHtml(cur.icon,cur.color,44)+'</div>'+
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
    '<span class="chip">装備天井まであと '+Math.max(0,(g.pityAt||30)-(p.equipPity||0))+' 回</span></div>'+
    '<div class="pityBox"><div class="pityHead"><span>装備天井カウンター</span>'+
    '<b class="'+(Math.max(0,(g.pityAt||30)-(p.equipPity||0))<=5?'pityNear':'')+'">あと '+
    Math.max(0,(g.pityAt||30)-(p.equipPity||0))+' 回でLegend以上確定</b></div>'+
    '<div class="pityTrack"><div class="pityFill" style="width:'+
    clamp((p.equipPity||0)/(g.pityAt||30)*100,0,100)+'%"></div></div>'+
    '<div class="small muted">'+(p.equipPity||0)+' / '+(g.pityAt||30)+' 回</div></div>'+
    '<div class="section">◆ 装備クレート（ガチャ）</div>'+
    '<div class="boxCard"><div class="row">'+
    '<button class="btn primary" id="eqPull1" style="padding:12px 22px">1回 '+curHtml('coin',g.cost)+'</button>'+
    '<button class="btn gold" id="eqPull10" style="padding:12px 22px">10連 '+curHtml('coin',g.tenCost)+'</button></div>'+
    '<div class="row" style="margin-top:10px">'+ratesHtml(g.rates)+'</div>'+
    '<div class="small muted" style="margin-top:6px">武器・防具・アクセサリーがランダムで出る。'+esc(g.pityAt||30)+'回でLegend以上確定。</div></div>'+
    '<div class="section">装備するキャラ</div>'+
    '<div class="row">'+owned.map(u=>'<button class="btn small'+(sel&&u.id===sel.id?' primary':'')+'" data-equnit="'+esc(u.id)+'">'+esc(u.name)+'</button>').join('')+'</div>'+
    (flagOn('growth')&&cat.sets
      ?'<div class="section">◆ 装備セット効果（2/3点で発動）</div><div class="setBox">'+
       Object.values(cat.sets).map(s=>'<b>'+esc(s.name)+'</b>（全'+s.pieces+'点） 2点: '+esc(equipStatText(s.bonus2))+
         (s.bonus3?'　3点追加: '+esc(equipStatText(s.bonus3)):'')).join('<br>')+'</div>'
      :'')+
    (sel
      ?'<div class="section">'+esc(sel.name)+' の装備'+(equipBonusText(sel.id)?'　<span style="color:var(--gold);font-size:13px">補正: '+esc(equipBonusText(sel.id))+'</span>':'')+'</div>'+
       (equipSetText(sel.id)?'<div class="setBox">セット効果: '+esc(equipSetText(sel.id))+'</div>':'')+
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
            '<div class="ic">'+iconHtml(def.icon,def.color,42)+'</div>'+
            '<div style="font-weight:900;color:'+esc(r.color)+'">'+esc(def.name)+'</div>'+
            '<div class="small muted">'+esc(r.label)+' / '+esc(cat.slotLabels[def.slot]||def.slot)+' / Lv'+esc(item.lv)+'/'+esc(cat.maxLv)+
            (def.set&&cat.sets&&cat.sets[def.set]?' / <span style="color:var(--gold);font-weight:800">'+esc(cat.sets[def.set].name)+'</span>':'')+'</div>'+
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
    const names=(res.results||[]).map(r=>r.name).join(' / ');
    const best=(res.results||[]).some(r=>['legend','mythic'].includes(r.rarity));
    toast('装備入手: '+names,'reward');
    if(best)SE.gachaHigh();
    else SE.gacha();
    renderPanel('equipment');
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
  const streak=p.loginStreak||0;
  const todayCell=streak>0?((streak-1)%7)+1:0;
  const cal=(p.eventCalendar)||(S.catalog&&S.catalog.eventCalendar)||{};
  const xmasNext=(cal.upcoming||[]).find(o=>o.id==='xmas');
  const xmasActiveEv=(cal.active||[]).find(o=>o.id==='xmas');
  body.innerHTML=
    youtubeHtml()+
    seasonHtml(p)+
    habitHtml(p)+
    eventCalendarHtml(p)+
    '<div class="section">期間限定</div>'+
    (xmas
      ?'<div style="text-align:center"><svg viewBox="0 0 120 92" width="96" height="74" aria-hidden="true">'
       +'<path d="M60 4l16 24H68l18 26H70l20 28H30L50 54H34l18-26h-8z" fill="#15803d" stroke="#052e16" stroke-width="2.5" stroke-linejoin="round"/>'
       +'<rect x="54" y="80" width="12" height="10" fill="#92400e"/>'
       +'<circle cx="60" cy="26" r="4" fill="#facc15"/><circle cx="48" cy="48" r="4" fill="#ef4444"/><circle cx="72" cy="48" r="4" fill="#38bdf8"/><circle cx="42" cy="70" r="4" fill="#f472b6"/><circle cx="78" cy="70" r="4" fill="#facc15"/><circle cx="60" cy="62" r="4" fill="#ffffff"/>'
       +'<path d="M60 0l2.4 5 5.4.6-4 3.7 1.1 5.3L60 11.8l-4.9 2.8 1.1-5.3-4-3.7 5.4-.6z" fill="#fde68a" stroke="#b45309"/></svg></div>'+
       '<p style="text-align:center" class="muted">クリスマスイベント開催中！限定ユニットを手に入れよう。 '+
       (xmasActiveEv?countdownSpan(xmasActiveEv.endsAt):'')+'</p>'
      :'<p class="muted">クリスマスイベントは期間外です。'+(xmasNext?'次回は '+esc(fmtDateJST(xmasNext.startsAt))+' から（'+esc(fmtUntil(xmasNext.startsAt-serverNowMs()))+'）。':'')+'</p>')+
    '<div class="row"><span class="chip">'+curHtml('token',p.ginger)+'</span>'+
    '<span class="chip">連続ログイン '+esc(streak)+' 日</span></div>'+
    (xmas&&xmasStage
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
    (xmas?'<div class="section">◆ Xmas Box</div>'+boxCardHtml(boxes.xmas,'token',boxes.xmas&&boxes.xmas.priceGinger):'')+
    '<div class="section">◆ ログインボーナス（7日サイクル）</div>'+
    (table.length
      ?'<div class="bonusGrid">'+table.map((b,i)=>{
          const day=b.day||i+1;
          const parts=[];
          if(b.coins)parts.push(curHtml('coin',b.coins,true));
          if(b.gems)parts.push(curHtml('gem',b.gems,true));
          if(b.ginger)parts.push(curHtml('token',b.ginger,true));
          if(b.shards)parts.push(curHtml('shard',b.shards,true));
          if(xmas)parts.push(curHtml('token',5,true));
          return '<div class="bonusCell'+(day===todayCell?' today':'')+'">'+
            '<div class="d">'+esc(day)+'日目'+(day===todayCell?'（今日）':'')+'</div>'+(parts.join('<br>')||'-')+'</div>';
        }).join('')+'</div>'+
        '<p class="small muted">7日サイクルの先に、連続14日・30日・50日・100日…の節目報酬がある（上のデイリー習慣から受け取れる）。</p>'
      :'<p class="muted">ログインボーナス表はありません。</p>');
  bindBoxButtons(body);
  bindSeasonButtons(body,'event');
  bindHabitButtons(body,'event');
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
  const claimableN=quests.filter(q=>!q.claimed&&(q.progress||0)>=(q.target||1)).length;
  const jstNow=new Date(serverNowMs()+9*3600000);
  const resetMs=86400000-((jstNow.getUTCHours()*3600+jstNow.getUTCMinutes()*60+jstNow.getUTCSeconds())*1000);
  body.innerHTML=
    '<div class="row" style="margin-bottom:10px">'+
    (claimableN?'<span class="fomoChip">受け取れる報酬 '+claimableN+'件！</span>':'<span class="chip">受け取れる報酬なし</span>')+
    '<span class="chip">デイリー更新まで '+esc(fmtRemain(resetMs).replace('あと',''))+'</span>'+
    '<span class="chip">シーズンポイント: デイリー+30 / ウィークリー+80</span></div>'+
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
        (!q.claimed&&!done?'<span class="fomoChip">あと'+fmt(Math.max(0,(q.target||1)-(q.progress||0)))+'で達成！</span>':'')+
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
  const nextTier=tiers.find(t=>xp<((t.xp!=null?t.xp:(t.tier||1)*100)));
  body.innerHTML=
    '<div class="row"><span class="chip">パスXP '+fmt(xp)+'</span>'+
    (nextTier?'<span class="fomoChip">次の報酬まであと'+fmt(((nextTier.xp!=null?nextTier.xp:(nextTier.tier||1)*100)-xp))+'XP！</span>'
      :'<span class="chip" style="color:var(--gold)">全ティア到達</span>')+'</div>'+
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
    '<div class="setRow"><label for="setVolume">全体音量</label>'+
      '<input id="setVolume" type="range" min="0" max="100" value="'+Math.round(s.volume*100)+'">'+
      '<output id="setVolumeVal">'+Math.round(s.volume*100)+'%</output></div>'+
    '<div class="setRow"><label for="setBgmVolume">BGM音量</label>'+
      '<input id="setBgmVolume" type="range" min="0" max="100" value="'+Math.round((s.bgmVolume==null?1:s.bgmVolume)*100)+'">'+
      '<output id="setBgmVolumeVal">'+Math.round((s.bgmVolume==null?1:s.bgmVolume)*100)+'%</output></div>'+
    '<div class="setRow"><label for="setSeVolume">効果音音量</label>'+
      '<input id="setSeVolume" type="range" min="0" max="100" value="'+Math.round((s.seVolume==null?1:s.seVolume)*100)+'">'+
      '<output id="setSeVolumeVal">'+Math.round((s.seVolume==null?1:s.seVolume)*100)+'%</output></div>'+
    '<div class="row" style="margin-top:12px">'+
      '<button class="btn'+(s.bgm?' primary':'')+'" id="setBgm">BGM '+(s.bgm?'ON':'OFF')+'</button>'+
      '<button class="btn'+(s.se?' primary':'')+'" id="setSe">効果音 '+(s.se?'ON':'OFF')+'</button>'+
    '</div>'+
    '<div class="section">カメラ感度</div>'+
    '<input id="setSens" type="range" min="30" max="220" value="'+Math.round(s.sens*100)+'" style="width:100%">'+
    '<div class="section">NEON STRIKE 感度（1人称FPS）</div>'+
    [['setStrikeMouse','マウス感度（PC）','strikeMouseSens',20,300],
     ['setStrikeTouch','タッチ感度（スマホ）','strikeTouchSens',20,300],
     ['setStrikeAds','照準時（ADS）感度倍率','strikeAdsSens',20,150],
     ['setArenaSens','NEON ARENA 照準感度','arenaSens',20,300]].map(([id,label,key,min,max])=>
      '<div class="setRow"><label for="'+id+'">'+label+'</label>'+
      '<input id="'+id+'" type="range" min="'+min+'" max="'+max+'" value="'+Math.round((s[key]==null?1:s[key])*100)+'">'+
      '<output id="'+id+'Val">'+Math.round((s[key]==null?1:s[key])*100)+'%</output></div>').join('')+
    '<p class="small muted">STRIKE: 右クリック長押し／照準ボタンでADS（ズーム＋感度倍率が適用、移動は少し遅く、弾のばらつき減少）。感度はこの端末に保存されます。</p>'+
    '<div class="section">スティックの大きさ</div>'+
    '<input id="setStick" type="range" min="60" max="160" value="'+Math.round((s.stickSize||1)*100)+'" style="width:100%">'+
    '<div class="row" style="margin-top:10px"><button class="btn'+(s.shiftLock?' primary':'')+'" id="setShift">視点固定（シフトロック） '+(s.shiftLock?'ON':'OFF')+'</button></div>'+
    '<p class="small muted">操作: 左半分タッチでスティック出現 / 右半分ドラッグでカメラ / 2本指でズーム。PCはWASD＋マウス、スペース=ジャンプ、Shift=ダッシュ。</p>'+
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
      S.settings.quality=b.dataset.quality;saveSettings();applyQuality();applyUiMotion();
      if(S.mode==='lobby')buildLobby();
      else if(S.battle)buildBattleArena(S.battle.path,S.battle.stage,S.battle.islandId);
      SE.click();renderPanel('settings');
    };
  });
  body.querySelectorAll('input[type="range"]').forEach(setRangeFill);
  const volRow=(id,key)=>{
    const el=$(id),out=$(id+'Val');
    el.oninput=e=>{
      S.settings[key]=Number(e.target.value)/100;saveSettings();
      if(out)out.textContent=e.target.value+'%';
      if(typeof applyVolume==='function')applyVolume();
    };
  };
  volRow('setVolume','volume');
  volRow('setBgmVolume','bgmVolume');
  volRow('setSeVolume','seVolume');
  $('setSeVolume').onchange=()=>SE.click(); /* 離した時に試聴 */
  $('setSens').oninput=e=>{
    S.settings.sens=Number(e.target.value)/100;saveSettings();
  };
  [['setStrikeMouse','strikeMouseSens'],['setStrikeTouch','strikeTouchSens'],
   ['setStrikeAds','strikeAdsSens'],['setArenaSens','arenaSens']].forEach(([id,key])=>{
    const el=$(id),out=$(id+'Val');if(!el)return;
    el.oninput=e=>{S.settings[key]=Number(e.target.value)/100;saveSettings();
      if(out)out.textContent=e.target.value+'%';};
  });
  $('setStick').oninput=e=>{S.settings.stickSize=Number(e.target.value)/100;saveSettings();};
  $('setShift').onclick=()=>{S.settings.shiftLock=!S.settings.shiftLock;saveSettings();SE.click();renderPanel('settings');};
  $('setBgm').onclick=()=>{
    S.settings.bgm=!S.settings.bgm;saveSettings();
    if(S.settings.bgm)audioInit();
    if(typeof applyVolume==='function')applyVolume();
    renderPanel('settings');
  };
  $('setEffects').oninput=e=>{S.settings.effects=Number(e.target.value)/100;saveSettings();applyUiMotion();};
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
      (p.gamesPlayed!=null?'<div>プレイ回数 <b>'+fmt(p.gamesPlayed)+'</b></div>':'')+
      (p.totalKills!=null?'<div>撃破数 <b>'+fmt(p.totalKills)+'</b></div>':'')+
      '<div>所持ユニット <b>'+Object.keys(p.units||{}).length+'</b> 種'+
      (p.collection?'（図鑑コンプ率 <b>'+esc(p.collection.pct)+'%</b>・あと'+esc(p.collection.remaining)+'体）':'')+'</div>'+
      (p.season?'<div>シーズン'+esc(p.season.no)+'「'+esc(p.season.name)+'」 <b>'+fmt(p.season.points)+' pt</b>（残り'+esc(p.season.daysLeft)+'日）</div>':'')+
      '<div>クリア済みステージ <b>'+esc((p.clearedStages||[]).length)+'</b></div>'+
      '<div>連続ログイン <b>'+esc(p.loginStreak||0)+' 日</b>（最高 '+esc((p.login&&p.login.best)||p.loginStreak||0)+'日） '+
      ((p.loginStreak||0)>0&&p.login?countdownSpan(p.login.streakDeadline):'')+'</div>'+
    '</div>'+
    '<div class="section">報酬・記録</div>'+
    '<div class="row"><button class="btn gold" id="afkGo">AFK報酬を受け取る</button>'+
    '<button class="btn" id="beginnerGo">初心者ミッション報酬</button>'+
    '<button class="btn" id="collectionGo">コレクション報酬</button></div>'+
    habitHtml(p)+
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
    '<div class="section">称号（名前の横に表示）</div>'+
    '<div class="row" style="margin-bottom:10px"><span class="chip">現在: 〈'+esc(p.title||'新兵')+'〉</span>'+
    '<button class="btn small" data-title="">自動（レベル称号）に戻す</button></div>'+
    '<div class="eventGrid">'+((p.titles||[]).map(t=>
      '<div class="eventCard'+(t.selected?' active':'')+'" style="--ev:#fbbf24">'+
      '<div class="row" style="justify-content:space-between"><b>〈'+esc(t.name)+'〉</b>'+
      (t.selected?'<span class="chip" style="color:var(--gold)">表示中</span>'
        :t.earned?'<button class="btn small gold" data-title="'+esc(t.id)+'">表示する</button>'
        :'<span class="chip">あと'+fmt(t.remaining)+'</span>')+'</div>'+
      '<div class="small muted">'+esc(t.desc)+'（'+fmt(t.progress)+' / '+fmt(t.target)+'）</div>'+
      '<div class="bar" style="margin-top:6px"><i style="width:'+clamp(t.progress/Math.max(1,t.target)*100,0,100)+'%"></i></div>'+
      '</div>').join('')||'<p class="muted small">称号データがありません。</p>')+'</div>'+
    '<div class="section">実績（'+achList.filter(a=>a.claimed).length+' / '+achList.length+' 受取済み）</div>'+
    (achList.length
      ?achList.map(a=>{
          const done=a.earned||a.claimed;
          return '<div class="questRow"><div class="grow">'+
            '<div class="qTitle">'+iconHtml(a.icon||'star',done?'#fbbf24':'#93a9c9',18)+' '+esc(a.name)+'</div>'+
            '<div class="bar" style="margin:8px 0"><i style="width:'+clamp((a.progress||0)/Math.max(1,a.target||1)*100,0,100)+'%"></i></div>'+
            '<div class="qMeta"><b>'+fmt(a.progress)+' / '+fmt(a.target)+'</b>'+
            (!a.claimed&&!a.earned?'<span class="fomoChip">あと'+fmt(a.remaining)+'で達成！</span>':'')+
            '<span class="muted">報酬</span>'+rewardChipsHtml(a)+'</div></div>'+
            (a.claimed?'<span class="chip" style="color:var(--ok);border-color:var(--ok)">✓ 受取済み</span>'
              :a.earned?'<button class="btn claimReady" data-ach-claim="'+esc(a.id)+'">受け取る！</button>'
              :'<button class="btn claimWait" disabled>未達成</button>')+
            '</div>';
        }).join('')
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
        setPlayerMesh(S.profile.skin,S.profile.displayName,S.profile.isAdmin,null,S.profile.title);
        toast('表示名を変更した');renderPanel('profile');
      }
    });
  };
  $('afkGo').onclick=()=>act('claimAfk',{},'profile','AFK報酬を受け取った');
  bindHabitButtons(body,'profile');
  body.querySelectorAll('[data-title]').forEach(b=>{
    b.onclick=()=>act('setTitle',{titleId:b.dataset.title},'profile',b.dataset.title?'称号を表示した':'称号を自動に戻した');
  });
  body.querySelectorAll('[data-ach-claim]').forEach(b=>{
    b.onclick=()=>act('claimQuest',{id:b.dataset.achClaim},'profile','実績報酬を受け取った！');
  });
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
            (pl.title?' <span class="chip">〈'+esc(pl.title)+'〉</span>':'')+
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
        (flagOn('islandBoss')&&isl.boss
          ?'<div class="small" style="margin-top:8px;line-height:1.7"><b style="color:'+esc(isl.boss.color)+'">島ボス: '+esc(isl.boss.name)+'</b>'+
           '（'+esc(isl.boss.epithet)+'） 弱点 <b>'+esc(isl.boss.weakLabel)+'</b>（+25%） HP×'+isl.boss.hpMul+' 速度×'+isl.boss.speedMul+' 報酬×'+isl.boss.rewardMul+'<br>'+
           '<span class="muted">'+esc(isl.boss.desc)+'。HP50%で装甲破壊→被ダメージ上昇。</span></div>'
          :'')+
        (un?'':'<div class="small" style="color:#fda4af">解放条件: '+esc(isl.unlockText||'')+'</div>')+
        (flagOn('dungeon')
          ?(function(){
              const dg=(S.profile&&S.profile.dungeonProgress)||{cleared:[],bestWave:{}};
              const dgDone=dg.cleared.includes(isl.id), dgBest=dg.bestWave[isl.id]||0;
              return '<div class="dungeonBox"><b>協力ダンジョン（全5Wave）</b>'+
                (dgDone?' <span class="chip okChip">クリア済み</span>':' <span class="chip">初クリア報酬あり</span>')+
                (dgBest?' <span class="chip">最高 Wave'+dgBest+'/5</span>':'')+
                '<div class="small muted" style="line-height:1.7;margin:6px 0">Waveごとに宝箱（可変報酬）／Wave3 罠（敵速度+25%）／Wave4 隠し部屋（宝箱レア以上確定）／Wave5 島ボス。友達と同じルームコードで協力できる。</div>'+
                '<button class="btn gold" id="dungeonBtn"'+(un?'':' disabled')+'>'+(un?'協力ダンジョンへ出撃':'未解放の島')+'</button></div>';
            })()
          :'')+
      '</div>';
    })()+
    (flagOn('story')?'<div class="row" style="margin-top:12px"><button class="btn gold" id="goStory">ストーリー第1〜4章（会話＋章クリア報酬）</button></div>':'');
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
    '<div class="diffRow">'+(((S.catalog&&S.catalog.modes)||[{id:'normal',name:'通常'}]).filter(m=>flagOn('dungeon')||m.id!=='dungeon')).map(m=>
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
  const gs=$('goStory');if(gs)gs.onclick=()=>{SE.click();openPanel('story');};
  const dgBtn=$('dungeonBtn');
  if(dgBtn)dgBtn.onclick=()=>{
    S.playSel.mode='dungeon';S.playSel.storyChapter=null;
    const inp=$('roomCodeInp');S.playSel.roomCode=inp?inp.value.trim():'';
    SE.click();joinBattle(S.playSel.roomCode);
  };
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
    S.playSel.storyChapter=null;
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

PANEL_RENDER.story=function(body){
  const chapters=(S.catalog&&S.catalog.storyChapters)||[];
  const prog=(S.profile&&S.profile.storyProgress)||{cleared:[],claimed:[]};
  const islands=(S.catalog&&S.catalog.islands)||[];
  body.innerHTML='<div class="section" style="margin-top:0">ストーリー ― 章を選んで出撃、Wave10クリアで章クリア（全20章予定、まず1〜4章）</div>'+
    chapters.map(ch=>{
      const isl=islands.find(i=>i.id===ch.islandId)||{};
      const cleared=prog.cleared.includes(ch.id), claimed=prog.claimed.includes(ch.id);
      const unlocked=ch.no<=1||prog.cleared.includes('ch'+(ch.no-1))||(S.profile&&S.profile.isAdmin);
      return '<div class="questRow"><div class="grow">'+
        '<div style="font-weight:900;font-size:16px">'+esc(ch.title)+
        (cleared?' <span class="chip okChip">クリア済み</span>':unlocked?' <span class="chip">挑戦可能</span>':' <span class="chip lockChip">未解放</span>')+'</div>'+
        '<div class="small muted">舞台: '+esc(isl.name||'')+'　報酬 '+curHtml('coin',ch.reward.coins)+' '+curHtml('gem',ch.reward.gems)+' XP'+ch.reward.xp+'</div>'+
        '<div class="small muted" style="margin-top:4px">'+ch.lines.map(l=>esc(l[0])+'「'+esc(l[1])+'」').join('<br>')+'</div></div>'+
        '<div style="display:flex;flex-direction:column;gap:8px">'+
        '<button class="btn primary" data-story-go="'+esc(ch.id)+'"'+(unlocked?'':' disabled')+'>出撃</button>'+
        (cleared&&!claimed?'<button class="btn gold" data-story-claim="'+esc(ch.id)+'">報酬を受け取る</button>':
         claimed?'<button class="btn" disabled>受取済み</button>':'')+
        '</div></div>';
    }).join('')+
    '<p class="small muted">第5章以降は順次追加。章クリアは協力プレイでも達成できる。</p>';
  body.querySelectorAll('[data-story-go]').forEach(b=>{
    b.onclick=()=>{
      const ch=chapters.find(c=>c.id===b.dataset.storyGo);if(!ch)return;
      S.playSel.storyChapter=ch.id;S.playSel.islandId=ch.islandId;S.playSel.mode='story';
      showSimpleModal(esc(ch.title),ch.lines.map(l=>'<b>'+esc(l[0])+'</b>「'+esc(l[1])+'」').join('<br>'));
      const ok=$('modalOk');
      if(ok)ok.onclick=()=>{closeModal();joinBattle('');};
    };
  });
  body.querySelectorAll('[data-story-claim]').forEach(b=>{
    b.onclick=()=>act('claimStoryReward',{chapterId:b.dataset.storyClaim},'story','ストーリー報酬を受け取った！');
  });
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
/* ===== Stage 9: クラン対抗戦＋拠点カスタム ===== */
S.clanTab=S.clanTab||'war';
const CLAN_FLAG_PATHS={
  bolt:'<path d="M27 3L10 27h11l-4 18L36 19H24z" fill="currentColor"/>',
  shield:'<path d="M24 4l16 5v13c0 11-7 18-16 22C15 40 8 33 8 22V9z" fill="currentColor"/>',
  star:'<path d="M24 4l5.9 12 13.1 1.9-9.5 9.2 2.3 13L24 34l-11.8 6.1 2.3-13L5 17.9 18.1 16z" fill="currentColor"/>',
  crown:'<path d="M6 36L4 14l13 9 7-15 7 15 13-9-2 22z" fill="currentColor"/><path d="M8 43h32" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
  wave:'<path d="M3 18c7-8 14-8 21 0s14 8 21 0M3 32c7-8 14-8 21 0s14 8 21 0" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
  flame:'<path d="M24 3c3 9 12 13 12 24a12 12 0 1 1-24 0c0-6 3-9 6-13 1 4 3 6 6 7-2-6-2-12 0-18z" fill="currentColor"/>',
};
function clanFlagHtml(base,size){
  const b=base||{flag:'bolt',color:'#34d399'};
  const path=CLAN_FLAG_PATHS[b.flag]||CLAN_FLAG_PATHS.bolt;
  const sz=size||30;
  return '<span class="clanFlag" style="color:'+esc(b.color)+';width:'+sz+'px;height:'+sz+'px" aria-hidden="true">'+
    '<svg viewBox="0 0 48 48" width="'+sz+'" height="'+sz+'">'+path+'</svg></span>';
}
function catalogUnit(id){return (S.catalog&&S.catalog.units&&S.catalog.units[id])||null;}
function clanBannerHtml(res){
  const war=res.war||{};const base=war.base||{flag:'bolt',color:'#34d399',showcase:''};
  const show=base.showcase?catalogUnit(base.showcase):null;
  return '<div class="clanBanner" style="border-color:'+esc(base.color)+'">'+clanFlagHtml(base,44)+
    '<div class="grow"><div class="clanBannerName" style="color:'+esc(base.color)+'">'+esc(res.clanName)+'</div>'+
    '<div class="small muted">メンバー '+esc((res.members||[]).length)+'人'+
    (war.lockedClan?'　今週の対抗戦: 個人 '+fmt(war.personalScore)+'点':'')+'</div></div>'+
    (show?'<div class="clanShowcase">'+unitFaceHtml(show)+'<div class="small muted">展示: '+esc(show.name)+'</div></div>':'')+
    '</div>';
}
function clanWarTabHtml(res){
  const war=res.war||{};
  if(!war.enabled)return '<p class="muted">クラン対抗戦は現在停止中です。</p>';
  let h='';
  if(war.lockedClan&&war.matchup){
    const m=war.matchup;
    const total=Math.max(1,m.myScore+m.opponentScore);
    const pct=Math.round(m.myScore/total*100);
    const leading=m.myScore>m.opponentScore?'リード中！':m.myScore<m.opponentScore?'あと'+fmt(m.opponentScore-m.myScore+1)+'点で逆転':'同点！';
    h+='<div class="section" style="margin-top:0">週間クラン対抗戦 '+countdownSpan(war.endsAt)+'</div>'+
      '<div class="warCard"><div class="warVs">'+
      '<div class="warSide">'+clanFlagHtml(war.base,36)+'<div class="warName">'+esc(war.lockedClan)+'</div>'+
      '<div class="warScore">'+fmt(m.myScore)+'<small>点</small></div><div class="small muted">'+esc(m.myMembers)+'人参加</div></div>'+
      '<div class="warMid">VS<div class="small" style="color:var(--gold);font-weight:800">'+esc(leading)+'</div></div>'+
      '<div class="warSide"><div class="warName">'+(m.isCpu?'CPU目標スコア':esc(m.opponent))+'</div>'+
      '<div class="warScore opp">'+fmt(m.opponentScore)+'<small>点</small></div>'+
      '<div class="small muted">'+(m.isCpu?'相手クラン不在のため目標戦':esc(m.opponentMembers)+'人参加')+'</div></div></div>'+
      '<div class="warBar"><i style="width:'+pct+'%"></i></div>'+
      '<div class="row" style="justify-content:space-between"><span class="chip">あなたの貢献 '+fmt(war.personalScore)+'点</span>'+
      '<span class="small muted">終了: '+esc(new Date(war.endsAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}))+'</span></div></div>';
    if(war.currentClan&&war.currentClan!==war.lockedClan)
      h+='<p class="small" style="color:var(--gold)">今週は開始時所属の「'+esc(war.lockedClan)+'」で固定中（移籍先の「'+esc(war.currentClan)+'」では来週から参加）。スコアと報酬は固定先に付きます。</p>';
    h+='<div class="section">メンバー貢献（今週）</div>'+
      ((war.members||[]).length?war.members.map(mb=>'<div class="questRow"><div class="grow"><b>'+esc(mb.displayName)+'</b>'+
        (mb.currentClan!==war.lockedClan?' <span class="chip">移籍済み</span>':'')+'</div>'+
        '<span class="chip">'+fmt(mb.score)+'点</span></div>').join('')
        :'<p class="muted">まだスコアがありません。バトルに出撃しよう！</p>');
  }else if(res.clanName){
    h+='<div class="section" style="margin-top:0">週間クラン対抗戦</div>'+
      '<p class="muted">今週は週開始時点でクラン未所属だったため対象外です。来週の月曜から「'+esc(res.clanName)+'」で参加できます（開始時所属で固定、途中移籍で二重取りはできません）。</p>';
  }else{
    h+='<div class="section" style="margin-top:0">週間クラン対抗戦</div>'+
      '<p class="muted">クランに加入すると、週ごとのスコア戦に参加できます。バトル成績（Wave到達・撃破・勝利・ダンジョン）でクランスコアを稼ぎ、相手クラン（不在時はCPU目標）と競います。</p>';
  }
  h+='<div class="section">スコアの稼ぎ方・週間報酬</div>'+
    '<p class="small muted">バトル終了時に1回だけ加算: Wave到達×15点＋撃破×2点＋勝利100点（ダンジョン制覇は追加100点）。個人'+esc(war.minPersonal||50)+'点以上で週間報酬を受け取れます。</p>'+
    '<div class="row">'+['win','draw','lose'].map(k=>{
      const r=(war.rewards||{})[k]||{};const label=k==='win'?'勝利':k==='draw'?'引分':'敗北';
      return '<span class="chip">'+label+' '+curHtml('coin',r.coins)+' '+curHtml('gem',r.gems)+' '+curHtml('shard',r.shards)+'</span>';
    }).join('')+'<span class="small muted">＋個人スコア分コイン（上限1000）</span></div>';
  const prev=war.prevEntries||[];
  if(prev.length){
    h+='<div class="section">前週までの結果</div>'+prev.map(e=>{
      const label=e.result==='win'?'勝利':e.result==='draw'?'引分':'敗北';
      return '<div class="questRow"><div class="grow"><b>'+esc(e.clan)+'</b> <span class="chip">'+label+'</span>'+
        '<div class="small muted">'+esc(e.weekId)+'　'+fmt(e.myScore)+'点 vs '+(e.isCpu?'CPU目標 ':esc(e.opponent)+' ')+fmt(e.opponentScore)+'点　個人'+fmt(e.personalScore)+'点</div></div>'+
        (e.claimed?'<span class="chip">受取済</span>'
          :e.claimable?'<button class="btn small gold" data-war-claim="'+esc(e.weekId)+'">報酬を受け取る</button>'
          :'<span class="chip">個人'+esc(war.minPersonal||50)+'点未満</span>')+'</div>';
    }).join('');
  }
  return h;
}
function clanBaseTabHtml(res){
  const war=res.war||{};const base=war.base||{flag:'bolt',color:'#34d399',showcase:''};
  if(!res.clanName)return '<p class="muted">クランに加入すると拠点（旗・色・展示ユニット）をカスタムできます。</p>';
  const p=S.profile||{};const owned=Object.keys(p.units||{});
  return '<div class="section" style="margin-top:0">クラン拠点カスタム</div>'+
    '<p class="small muted">旗・色・展示ユニットはクラン会館（このパネル）とクラン一覧に表示されます。メンバーなら誰でも変更できます。</p>'+
    '<div class="small" style="font-weight:800;margin:8px 0 4px">旗</div><div class="row" id="clanFlagPick">'+
    (war.flags||[]).map(f=>'<button class="btn small'+(base.flag===f.id?' primary':'')+'" data-clan-flag="'+esc(f.id)+'">'+
      clanFlagHtml({flag:f.id,color:base.color},20)+' '+esc(f.name)+'</button>').join('')+'</div>'+
    '<div class="small" style="font-weight:800;margin:12px 0 4px">色</div><div class="row" id="clanColorPick">'+
    (war.colors||[]).map(c=>'<button class="colorSwatch'+(base.color===c?' on':'')+'" data-clan-color="'+esc(c)+'" style="background:'+esc(c)+'" aria-label="'+esc(c)+'"></button>').join('')+'</div>'+
    '<div class="small" style="font-weight:800;margin:12px 0 4px">展示ユニット（自分の所持から）</div>'+
    '<div class="row"><select id="clanShowcase" class="inp"><option value="">なし</option>'+
    owned.map(id=>{const u=catalogUnit(id);return '<option value="'+esc(id)+'"'+(base.showcase===id?' selected':'')+'>'+esc(u?u.name:id)+'</option>';}).join('')+
    '</select><button class="btn primary" id="clanBaseSave">拠点を保存</button></div>';
}
PANEL_RENDER.clan=function(body){
  body.innerHTML='<p class="muted">読み込み中…</p>';
  emitCb('clanInfo').then(res=>{
    if(S.panel!=='clan')return;
    if(!res||res.ok===false){body.innerHTML='<p class="muted">'+esc((res&&res.error)||'読み込めませんでした')+'</p>';return;}
    const members=res.members||[];const clans=res.clans||[];
    const tabs=[['war','対抗戦'],['members','メンバー'],['base','拠点カスタム']];
    let inner='';
    if(S.clanTab==='war')inner=clanWarTabHtml(res);
    else if(S.clanTab==='base')inner=clanBaseTabHtml(res);
    else inner=(res.clanName
      ?members.map(m=>'<div class="questRow"><div class="grow"><b>'+esc(m.displayName)+'</b> <span class="muted small">Lv'+esc(m.level)+'</span>'+
         (m.locked?' <span class="chip">今週参加中</span>':'')+'</div>'+
         '<span class="chip">貢献 '+esc(m.contrib)+'</span><span class="chip">今週 '+fmt(m.warScore)+'点</span></div>').join('')+
       '<div class="row" style="margin-top:12px"><button class="btn gold" id="clanDonate">100コイン寄付（貢献+10）</button>'+
       '<button class="btn danger" id="clanLeave">脱退</button></div>'+
       '<p class="small muted">脱退・移籍しても今週の対抗戦は開始時所属クランで固定されます。</p>'
      :'<div class="section" style="margin-top:0">クラン作成（500コイン）</div>'+
       '<div class="row"><input id="clanNameInp" class="inp" placeholder="クラン名" style="width:220px">'+
       '<button class="btn primary" id="clanCreate">作成</button></div>'+
       '<div class="section">クラン一覧</div>'+
       (clans.length?clans.map(c=>'<div class="questRow">'+clanFlagHtml(c.base,26)+
         '<div class="grow"><b>'+esc(c.name)+'</b> <span class="muted small">'+esc(c.count)+'人　今週 '+fmt(c.warScore)+'点</span></div>'+
         '<button class="btn small primary" data-clan-join="'+esc(c.name)+'">加入</button></div>').join(''):'<p class="muted">まだクランがありません。</p>'));
    body.innerHTML=(res.clanName?clanBannerHtml(res):'')+
      '<div class="tabs" style="margin-bottom:12px">'+tabs.map(([k,label])=>
        '<button data-clan-tab="'+k+'"'+(S.clanTab===k?' class="on"':'')+'>'+label+'</button>').join('')+'</div>'+inner;
    body.querySelectorAll('[data-clan-tab]').forEach(b=>{b.onclick=()=>{SE.click();S.clanTab=b.dataset.clanTab;renderPanel('clan');};});
    const cc=$('clanCreate');if(cc)cc.onclick=()=>act('clanCreate',{name:$('clanNameInp').value},'clan','クランを作成した');
    const cd=$('clanDonate');if(cd)cd.onclick=()=>act('clanDonate',{},'clan','寄付した');
    const cl=$('clanLeave');if(cl)cl.onclick=()=>act('clanLeave',{},'clan','脱退した');
    body.querySelectorAll('[data-clan-join]').forEach(b=>{b.onclick=()=>act('clanJoin',{name:b.dataset.clanJoin},'clan','加入した');});
    body.querySelectorAll('[data-war-claim]').forEach(b=>{b.onclick=()=>act('claimClanWarReward',{weekId:b.dataset.warClaim},'clan','週間報酬を受け取った！');});
    /* 拠点カスタム: 選択状態を保持して保存 */
    let pickFlag=(res.war&&res.war.base&&res.war.base.flag)||'bolt';
    let pickColor=(res.war&&res.war.base&&res.war.base.color)||'#34d399';
    body.querySelectorAll('[data-clan-flag]').forEach(b=>{b.onclick=()=>{SE.click();pickFlag=b.dataset.clanFlag;
      body.querySelectorAll('[data-clan-flag]').forEach(x=>x.classList.toggle('primary',x===b));};});
    body.querySelectorAll('[data-clan-color]').forEach(b=>{b.onclick=()=>{SE.click();pickColor=b.dataset.clanColor;
      body.querySelectorAll('[data-clan-color]').forEach(x=>x.classList.toggle('on',x===b));};});
    const save=$('clanBaseSave');
    if(save)save.onclick=()=>act('clanBaseSet',{flag:pickFlag,color:pickColor,showcase:$('clanShowcase').value},'clan','拠点を更新した');
  });
};
/* ===== Stage 10: アリーナ（編成同士の決定的オート対戦＋観戦リプレイ） ===== */
S.arenaMatch=null;S.arenaTimer=null;
function stopArenaReplay(){if(S.arenaTimer){clearInterval(S.arenaTimer);S.arenaTimer=null;}}
function arenaRankHtml(ar){
  const rank=ar.rank||{name:'シルバー',color:'#c0c8d4',min:900,next:null,toNext:0};
  const prevMin=rank.min;const nextMin=rank.next?rank.next.min:prevMin;
  const pct=rank.next?clamp((ar.rating-prevMin)/Math.max(1,nextMin-prevMin)*100,0,100):100;
  return '<div class="arenaRankCard" style="border-color:'+esc(rank.color)+'">'+
    iconHtml('trophy',rank.color,40)+
    '<div class="grow"><div class="arenaRankName" style="color:'+esc(rank.color)+'">'+esc(rank.name)+
    ' <span class="arenaRating">レート '+fmt(ar.rating)+'</span></div>'+
    '<div class="bar" style="margin:6px 0"><i style="width:'+pct+'%"></i></div>'+
    '<div class="small muted">'+(rank.next?esc(rank.next.name)+'まであと '+fmt(rank.toNext)+' レート':'最高ランク到達中！')+
    '　最高レート '+fmt(ar.bestRating)+'</div></div>'+
    '<div class="arenaRecord"><b>'+fmt(ar.wins)+'勝 '+fmt(ar.losses)+'敗 '+fmt(ar.draws)+'分</b>'+
    '<div class="small muted">連勝 '+fmt(ar.streak)+'（最高 '+fmt(ar.bestStreak)+'）</div></div></div>';
}
function arenaTeamHtml(team,title){
  return '<div class="small" style="font-weight:800;margin:8px 0 4px">'+esc(title)+'</div>'+
    '<div class="arenaTeam">'+(team||[]).map(t=>{
      const u=catalogUnit(t.unitId);
      return '<div class="arenaFighterCard">'+(u?unitFaceHtml(u):'')+
        '<div class="nm">'+esc(u?u.name:t.unitId)+'</div>'+
        '<div class="small muted">Lv'+esc(t.lv||1)+(t.evo?' ★'+esc(t.evo):'')+(t.shiny?' シャイニー':'')+'</div></div>';
    }).join('')+'</div>';
}
PANEL_RENDER.arena=function(body){
  stopArenaReplay();
  if(S.arenaMatch){renderArenaReplay(body,S.arenaMatch);return;}
  body.innerHTML='<p class="muted">読み込み中…</p>';
  emitCb('arenaInfo').then(res=>{
    if(S.panel!=='arena')return;
    if(!res||res.ok===false){body.innerHTML='<p class="muted">'+esc((res&&res.error)||'読み込めませんでした')+'</p>';return;}
    if(res.profile){S.profile=res.profile;}
    const ar=res.arena||{};const p=S.profile||{};
    const guest=!!p.isGuest;
    const cdSec=Math.ceil((ar.cooldownLeftMs||0)/1000);
    const canMatch=res.enabled&&!guest&&ar.dailyLeft>0&&cdSec<=0&&(res.team||[]).length;
    const reason=!res.enabled?'アリーナは現在停止中です'
      :guest?'ゲストは参加できません。登録すると対戦できます'
      :!(res.team||[]).length?'編成が空です。編成画面でユニットをセットしてね'
      :ar.dailyLeft<=0?'今日の対戦上限（'+ar.dailyLimit+'回）に達しました。明日また挑戦してね'
      :cdSec>0?'クールダウン中（あと'+cdSec+'秒）':'';
    const skinOwned=(p.skinsOwned||[]).includes('skin_arena_master');
    body.innerHTML=arenaRankHtml(ar)+
      '<div class="row" style="margin-top:10px"><button class="btn gold" id="arenaGo"'+(canMatch?'':' disabled')+'>アリーナ対戦へ</button>'+
      '<span class="chip">今日あと '+fmt(ar.dailyLeft)+' / '+fmt(ar.dailyLimit)+' 回</span>'+
      (reason?'<span class="small" style="color:var(--gold)">'+esc(reason)+'</span>':'')+'</div>'+
      '<p class="small muted">自分の編成と、レートの近い他プレイヤーの編成（不在時はCPU編成）が自動で戦います。賭け式ではなく、報酬はランク・称号・限定スキン中心です。</p>'+
      arenaTeamHtml(res.team,'あなたの編成（編成画面で変更）')+
      '<div class="section">ランク初回到達報酬</div>'+
      (ar.ranks||[]).filter(r=>r.reward).map(r=>{
        const claimed=(ar.claimedRanks||[]).includes(r.id);
        return '<div class="questRow"><div class="grow"><b style="color:'+esc(r.color)+'">'+esc(r.name)+'</b>'+
          ' <span class="muted small">レート'+fmt(r.min)+'到達</span>'+
          '<div class="small">'+curHtml('coin',r.reward.coins)+' '+curHtml('gem',r.reward.gems)+' '+curHtml('shard',r.reward.shards)+
          (r.reward.skin?' <span class="chip">限定スキン「アリーナ・マスター」</span>':'')+'</div></div>'+
          (claimed?'<span class="chip">受取済</span>':'<span class="chip">未到達</span>')+'</div>';
      }).join('')+
      (skinOwned?'<div class="row" style="margin-top:8px"><span class="chip">限定スキン所持中</span>'+
        '<button class="btn small primary" id="arenaSkinEquip"'+(p.skin==='skin_arena_master'?' disabled':'')+'>'+
        (p.skin==='skin_arena_master'?'装備中':'アリーナ・マスターを装備')+'</button></div>':'')+
      '<div class="section">最近の対戦</div>'+
      ((ar.history||[]).length?ar.history.map(h=>{
        const label=h.result==='win'?'勝利':h.result==='draw'?'引分':'敗北';
        return '<div class="questRow"><div class="grow"><b>'+esc(h.opponent)+'</b>'+(h.isCpu?' <span class="chip">CPU</span>':'')+
          ' <span class="muted small">'+esc(h.rounds)+'ターン</span></div>'+
          '<span class="chip">'+label+' '+(h.delta>0?'+':'')+esc(h.delta)+'</span>'+
          '<span class="chip">レート '+fmt(h.rating)+'</span></div>';
      }).join(''):'<p class="muted">まだ対戦していません。</p>');
    const go=$('arenaGo');
    if(go)go.onclick=()=>{
      go.disabled=true;go.textContent='対戦中…';
      emitCb('arenaMatch',{}).then(r=>{
        if(S.panel!=='arena')return;
        if(!r||r.ok===false){toast((r&&r.error)||'対戦できませんでした');SE.error();renderPanel('arena');return;}
        if(r.profile){S.profile=r.profile;updateProfileUI();}
        S.arenaMatch=r.match;renderPanel('arena');
      });
    };
    const eq=$('arenaSkinEquip');
    if(eq)eq.onclick=()=>act('equipSkin',{id:'skin_arena_master'},'arena','限定スキンを装備した');
    if(cdSec>0)setTimeout(()=>{if(S.panel==='arena'&&!S.arenaMatch)renderPanel('arena');},Math.min(cdSec,30)*1000+300);
  });
};
function renderArenaReplay(body,match){
  const sim=match.sim||{teamA:[],teamB:[],log:[]};
  const fighterHtml=(f,side)=>'<div class="arenaFighter" id="af-'+side+'-'+f.idx+'">'+
    '<div class="row" style="gap:6px"><b>'+esc(f.name)+'</b><span class="small muted">Lv'+esc(f.lv)+(f.evo?' ★'+esc(f.evo):'')+'</span></div>'+
    '<div class="bar arenaHp"><i style="width:100%"></i></div>'+
    '<div class="small muted arenaHpText">HP '+fmt(f.maxHp)+' / '+fmt(f.maxHp)+'</div></div>';
  const resultLabel=match.result==='win'?'VICTORY':match.result==='draw'?'DRAW':'DEFEAT';
  body.innerHTML=
    '<div class="warVs" style="margin-bottom:8px"><div class="warSide"><div class="warName">'+esc((S.profile&&S.profile.displayName)||'あなた')+'</div>'+
    '<div class="small muted">'+esc(match.rankBefore?match.rankBefore.name:'')+'</div></div>'+
    '<div class="warMid">VS</div>'+
    '<div class="warSide"><div class="warName">'+esc(match.opponent.name)+(match.opponent.isCpu?'（CPU）':'')+'</div>'+
    '<div class="small muted">レート '+fmt(match.opponent.rating)+'</div></div></div>'+
    '<div class="arenaVersus"><div class="arenaSideCol"><div class="small" style="font-weight:800">あなたの編成</div>'+
    sim.teamA.map(f=>fighterHtml(f,'A')).join('')+'</div>'+
    '<div class="arenaSideCol"><div class="small" style="font-weight:800">相手の編成</div>'+
    sim.teamB.map(f=>fighterHtml(f,'B')).join('')+'</div></div>'+
    '<div id="arenaLog" class="arenaLog"></div>'+
    '<div id="arenaResult"></div>'+
    '<div class="row" style="margin-top:10px"><button class="btn primary" id="arenaSkip">結果へスキップ</button>'+
    '<button class="btn" id="arenaBack">アリーナに戻る</button></div>';
  const logEl=$('arenaLog');let step=0;let finished=false;
  const nameOf=id=>{const u=catalogUnit(id);return u?u.name:id;};
  function applyStep(e){
    const el=$('af-'+e.targetSide+'-'+e.targetIdx);
    if(el){
      const pct=clamp(e.targetHp/Math.max(1,e.targetMaxHp)*100,0,100);
      const bar=el.querySelector('.arenaHp>i');if(bar)bar.style.width=pct+'%';
      const tx=el.querySelector('.arenaHpText');
      if(tx)tx.textContent='HP '+fmt(e.targetHp)+' / '+fmt(e.targetMaxHp)+(e.ko?'　撃破！':'');
      el.classList.remove('hitFlash');void el.offsetWidth;el.classList.add('hitFlash');
      if(e.ko)el.classList.add('ko');
    }
    const line=document.createElement('div');
    line.className='arenaLogLine'+(e.side==='A'?' mine':'');
    line.textContent='T'+e.round+' '+nameOf(e.unitId)+
      (e.kind==='heal'?' が '+nameOf(e.targetUnitId)+' を '+fmt(-e.dmg)+' 回復'
        :' → '+nameOf(e.targetUnitId)+' に '+fmt(e.dmg)+' ダメージ'+(e.crit?'（クリティカル！）':'')+(e.ko?'　撃破！':''));
    logEl.appendChild(line);logEl.scrollTop=logEl.scrollHeight;
  }
  function finish(){
    if(finished)return;finished=true;stopArenaReplay();
    while(step<sim.log.length)applyStep(sim.log[step++]);
    const rr=(match.rankRewards||[]).map(r=>'<div class="small" style="color:var(--gold);font-weight:800">'+
      esc(r.rankName)+'初回到達報酬！ '+curHtml('coin',r.coins)+' '+curHtml('gem',r.gems)+' '+curHtml('shard',r.shards)+
      (r.skin?' ＋限定スキン「アリーナ・マスター」':'')+'</div>').join('');
    $('arenaResult').innerHTML='<div class="arenaResultBanner '+match.result+'">'+resultLabel+'</div>'+
      '<div class="row" style="justify-content:center"><span class="chip">レート '+(match.delta>0?'+':'')+esc(match.delta)+
      '（'+esc(match.rankAfter?match.rankAfter.name:'')+'）</span>'+
      '<span class="chip">報酬 '+curHtml('coin',match.reward.coins)+' '+curHtml('gem',match.reward.gems)+' '+curHtml('shard',match.reward.shards)+'</span>'+
      '<span class="chip">'+esc(sim.rounds)+'ターン</span></div>'+rr;
    const sk=$('arenaSkip');if(sk)sk.textContent='もう一度対戦する';
    const rb=$('arenaResult');if(rb)rb.scrollIntoView({block:'end'});
    if(match.result==='win')SE.coin();else if(match.result==='lose')SE.error();
  }
  stopArenaReplay();
  S.arenaTimer=setInterval(()=>{
    if(S.panel!=='arena'){stopArenaReplay();return;}
    if(step>=sim.log.length){finish();return;}
    applyStep(sim.log[step++]);
    if(step>=sim.log.length)finish();
  },420);
  $('arenaSkip').onclick=()=>{
    if(!finished){SE.click();finish();}
    else{S.arenaMatch=null;renderPanel('arena');}
  };
  $('arenaBack').onclick=()=>{SE.click();stopArenaReplay();S.arenaMatch=null;renderPanel('arena');};
}
/* ===== Stage 8: オークション（マーケット拡張）===== */
S.marketTab=S.marketTab||'auction';
S.auctionUi=S.auctionUi||{q:'',rarity:'',favOnly:false,sort:'ending',openId:null};
S.auctionData=null;
function fmtAuctionRemain(endsAt){
  const ms=endsAt-serverNowMs();
  if(ms<=0)return '終了処理中';
  const s=Math.floor(ms/1000),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),
    m=Math.floor(s%3600/60),sec=s%60;
  if(d>0)return '残り'+d+'日'+h+'時間';
  if(h>0)return '残り'+h+'時間'+m+'分';
  if(m>0)return '残り'+m+'分'+String(sec).padStart(2,'0')+'秒';
  return '残り'+sec+'秒';
}
setInterval(()=>{
  let expired=false;
  document.querySelectorAll('[data-auction-ends]').forEach(el=>{
    const endsAt=Number(el.dataset.auctionEnds);
    el.textContent=fmtAuctionRemain(endsAt);
    el.classList.toggle('urgent',endsAt-serverNowMs()<=2*60*1000);
    if(endsAt-serverNowMs()<=0)expired=true;
  });
  if(expired&&S.panel==='market'&&S.marketTab==='auction'
    &&!(document.activeElement&&/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))
    &&Date.now()-(S._auctionRefetchAt||0)>6000){
    S._auctionRefetchAt=Date.now();renderPanel('market');
  }
},1000);
function auctionCardHtml(l,res){
  const p=S.profile||{};
  const u=unitOf(l.unitId)||{id:l.unitId,name:l.unitId,rarity:'common'};
  const r=rarityInfo(u.rarity);
  const mine=p.id&&String(p.id).toLowerCase()===l.sellerId;
  const myHigh=p.id&&String(p.id).toLowerCase()===l.highBidderId;
  const fav=(res.favorites||[]).includes(l.id);
  const open=S.auctionUi.openId===l.id;
  const price=l.currentBid||l.startPrice;
  const unitHistory=(res.history||[]).filter(h=>h.unitId===l.unitId).slice(0,5);
  return '<div class="auctionCard'+(mine?' mine':'')+(myHigh?' myHigh':'')+'" style="border-left-color:'+esc(r.color)+'">'+
   '<div class="auctionHead">'+unitFaceHtml(u)+
   '<div class="grow"><b class="auctionName">'+esc(u.name)+'</b> '+
   '<span class="small" style="color:'+esc(r.color)+';font-weight:800">'+esc(r.label)+'</span>'+
   (mine?'<span class="chip">自分の出品</span>':'')+(myHigh?'<span class="chip goldChip">最高入札中</span>':'')+
   '<div class="small muted">出品: '+esc(l.sellerName)+'　入札 '+esc(l.bidCount)+'件'+
   (l.highBidderName?'　最高: '+esc(l.highBidderName):'　入札なし')+
   (l.extensions?'　延長'+esc(l.extensions)+'回':'')+'</div>'+
   '<div class="auctionPrice">'+(l.currentBid?'現在 ':'開始 ')+curHtml('gem',price)+
   (l.buyNow?'　即決 '+curHtml('gem',l.buyNow):'')+
   '　<span class="auctionRemain" data-auction-ends="'+esc(l.endsAt)+'">'+esc(fmtAuctionRemain(l.endsAt))+'</span></div></div>'+
   '<div class="auctionBtns">'+
   '<button class="btn small favBtn'+(fav?' on':'')+'" data-auction-fav="'+esc(l.id)+'" aria-label="お気に入り">'+(fav?'★':'☆')+'</button>'+
   '<button class="btn small" data-auction-detail="'+esc(l.id)+'">'+(open?'閉じる':'詳細・入札')+'</button>'+
   '</div></div>'+
   (open?'<div class="auctionDetail">'+
     '<div class="small muted">終了: '+esc(fmtDateJST(l.endsAt))+'　開始価格 '+curHtml('gem',l.startPrice)+
     (l.buyNow?'　即決 '+curHtml('gem',l.buyNow):'　即決なし')+
     '　手数料5%（出品者負担）　入札額は預かり、負けたら返金</div>'+
     (l.bids&&l.bids.length?'<div class="section" style="margin:10px 0 6px">入札履歴</div>'+
       l.bids.slice().reverse().map(b=>'<div class="small">'+esc(b.name)+'　'+curHtml('gem',b.amount)+
       '　<span class="muted">'+esc(fmtDateJST(b.at))+'</span></div>').join('')
       :'<p class="small muted">まだ入札がありません。最初の入札は開始価格から。</p>')+
     '<div class="section" style="margin:10px 0 6px">価格履歴（このユニットの直近落札）</div>'+
     (unitHistory.length?unitHistory.map(h=>'<div class="small">'+curHtml('gem',h.finalPrice)+
       '　'+esc(h.sellerName)+' → '+esc(h.winnerName)+'　<span class="muted">'+esc(fmtDateJST(h.endedAt))+'</span></div>').join('')
       :'<p class="small muted">落札記録はまだありません。</p>')+
     (mine
       ?(l.bidCount?'<p class="small muted">入札があるため取り下げできません。終了で自動確定します。</p>'
         :'<div class="row"><button class="btn danger small" id="auctionCancel">出品を取り下げる（ユニット返却）</button></div>')
       :(p.isGuest?'<p class="small muted">ゲストは入札できません。登録すると参加できます。</p>'
         :'<div class="row" style="margin-top:10px">'+
           '<input class="inp" type="number" min="'+esc(l.minNextBid)+'" value="'+esc(l.minNextBid)+
           '" data-auction-amount="'+esc(l.id)+'" style="width:130px" aria-label="入札額ジェム">'+
           '<button class="btn primary" data-auction-bid="'+esc(l.id)+'">入札する（預かり）</button>'+
           (l.buyNow?'<button class="btn gold" data-auction-buynow="'+esc(l.id)+'">即決 '+curHtml('gem',l.buyNow)+'</button>':'')+
           '<span class="small muted">所持 '+curHtml('gem',p.gems||0)+'</span></div>'))+
     '</div>':'')+
   '</div>';
}
function renderAuctionList(){
  const wrap=$('auctionList');if(!wrap||!S.auctionData)return;
  const res=S.auctionData,ui=S.auctionUi;
  let list=[...(res.auctions||[])];
  const q=ui.q.trim().toLowerCase();
  if(q)list=list.filter(l=>{const u=unitOf(l.unitId)||{};
    return String(u.name||'').toLowerCase().includes(q)||l.unitId.toLowerCase().includes(q)
      ||String(l.sellerName||'').toLowerCase().includes(q);});
  if(ui.rarity)list=list.filter(l=>(unitOf(l.unitId)||{}).rarity===ui.rarity);
  if(ui.favOnly)list=list.filter(l=>(res.favorites||[]).includes(l.id));
  const priceOf=l=>l.currentBid||l.startPrice;
  if(ui.sort==='priceHigh')list.sort((a,b)=>priceOf(b)-priceOf(a));
  else if(ui.sort==='priceLow')list.sort((a,b)=>priceOf(a)-priceOf(b));
  else if(ui.sort==='newest')list.sort((a,b)=>b.createdAt-a.createdAt);
  else list.sort((a,b)=>a.endsAt-b.endsAt);
  wrap.innerHTML=list.length?list.map(l=>auctionCardHtml(l,res)).join('')
    :'<p class="muted">条件に合う出品はありません。</p>';
  wrap.querySelectorAll('[data-auction-detail]').forEach(b=>{b.onclick=()=>{
    S.auctionUi.openId=S.auctionUi.openId===b.dataset.auctionDetail?null:b.dataset.auctionDetail;
    renderAuctionList();};});
  wrap.querySelectorAll('[data-auction-fav]').forEach(b=>{b.onclick=()=>{
    const id=b.dataset.auctionFav;
    const fav=!(S.auctionData.favorites||[]).includes(id);
    emitCb('auctionFavorite',{auctionId:id,fav}).then(r=>{
      if(r&&r.ok===false){toast(r.error||'できない');SE.error();return;}
      if(r.profile){S.profile=r.profile;updateProfileUI();}
      S.auctionData.favorites=r.favorites||[];
      toast(fav?'お気に入りに追加した':'お気に入りを外した');renderAuctionList();});};});
  wrap.querySelectorAll('[data-auction-bid]').forEach(b=>{b.onclick=()=>{
    const inp=wrap.querySelector('[data-auction-amount="'+b.dataset.auctionBid+'"]');
    act('auctionBid',{auctionId:b.dataset.auctionBid,amount:Number(inp&&inp.value)||0},'market','入札した（ジェム預かり中）');};});
  wrap.querySelectorAll('[data-auction-buynow]').forEach(b=>{b.onclick=()=>
    act('auctionBuyNow',{auctionId:b.dataset.auctionBuynow},'market','即決で落札した');});
  const ac=$('auctionCancel');if(ac)ac.onclick=()=>act('auctionCancel',{},'market','取り下げてユニットが戻った');
}
function renderAuctionTab(body){
  const p=S.profile||{};
  if(!flagOn('auction')){
    body.innerHTML='<p class="muted">オークションは現在停止中です。終了済みの確定と返金は自動で行われます。</p>';
    return;
  }
  body.innerHTML='<p class="muted">読み込み中…</p>';
  emitCb('auctionListings').then(res=>{
    if(S.panel!=='market'||S.marketTab!=='auction')return;
    if(res&&res.serverNow)noteServerNow(res.serverNow);
    S.auctionData=res||{auctions:[],history:[],favorites:[]};
    const cfg=S.auctionData.config||{};
    const durH=Math.round((cfg.durationMs||86400000)/3600000);
    const ownedUnits=Object.values(units()).filter(u=>ownedOf(u.id));
    const mine=(S.auctionData.auctions||[]).find(l=>p.id&&String(p.id).toLowerCase()===l.sellerId);
    const rarityOpts=Object.keys(rarities()).map(k=>
      '<option value="'+esc(k)+'"'+(S.auctionUi.rarity===k?' selected':'')+'>'+esc(rarityInfo(k).label)+'</option>').join('');
    body.innerHTML=
     '<div class="auctionHero"><div class="seasonKicker">AUCTION / オークション</div>'+
     '<div class="small" style="line-height:1.7">ジェムで入札。期間'+esc(durH)+'時間、手数料5%（出品者負担）。'+
     '入札額は預かり、負けたら返金、落札で確定。終了2分前の入札で終了が2分延びます（上限あり）。'+
     '出品は別枠1件まで、ユニット1体を預かります（出品中は使えず、最後の1体なら編成から外れます）。</div></div>'+
     '<div class="row auctionControls">'+
     '<input id="auctionSearch" class="inp" placeholder="ユニット名・出品者で検索" value="'+esc(S.auctionUi.q)+'" style="flex:1;min-width:150px">'+
     '<select id="auctionRarity" class="inp"><option value="">全レアリティ</option>'+rarityOpts+'</select>'+
     '<select id="auctionSort" class="inp">'+
     '<option value="ending"'+(S.auctionUi.sort==='ending'?' selected':'')+'>終了が近い順</option>'+
     '<option value="priceHigh"'+(S.auctionUi.sort==='priceHigh'?' selected':'')+'>価格が高い順</option>'+
     '<option value="priceLow"'+(S.auctionUi.sort==='priceLow'?' selected':'')+'>価格が安い順</option>'+
     '<option value="newest"'+(S.auctionUi.sort==='newest'?' selected':'')+'>新着順</option></select>'+
     '<button class="btn small'+(S.auctionUi.favOnly?' primary':'')+'" id="auctionFavOnly">★ お気に入り</button>'+
     '<button class="btn small" id="auctionRefresh">更新</button></div>'+
     '<div id="auctionList"></div>'+
     '<div class="section">自分のオークション出品</div>'+
     (mine?'<p class="small muted">出品中です（上の一覧で詳細・取り下げができます）。終了・取り下げ後に次を出品できます。</p>'
       :(p.isGuest?'<p class="muted small">ゲストは出品できません。登録すると出品できます。</p>'
         :(ownedUnits.length?'<div class="row"><select id="auctionUnit" class="inp">'+
           ownedUnits.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.name)+'（×'+esc(ownedOf(u.id).count)+'・価値目安'+unitValue(u)+'）</option>').join('')+
           '</select><input id="auctionStart" class="inp" type="number" placeholder="開始価格ジェム" style="width:140px">'+
           '<input id="auctionBuyNow" class="inp" type="number" placeholder="即決（任意）" style="width:130px">'+
           '<button class="btn primary" id="auctionCreate">出品する</button></div>'+
           '<p class="small muted">落札者はLv1で受け取ります。不成立・取り下げでは元のLv/進化のまま戻ります。</p>'
           :'<p class="muted small">出品できるユニットがありません。</p>')))+
     '<div class="section">最近の落札（価格履歴）</div>'+
     ((S.auctionData.history||[]).length
       ?'<div class="contentsList">'+S.auctionData.history.slice(0,15).map(h=>{
          const u=unitOf(h.unitId);
          return '<div><b>'+esc(u?u.name:h.unitId)+'</b> '+curHtml('gem',h.finalPrice)+
            '　'+esc(h.sellerName)+' → '+esc(h.winnerName)+
            '　<span class="muted">'+esc(fmtDateJST(h.endedAt))+'</span></div>';}).join('')+'</div>'
       :'<p class="muted small">落札記録はまだありません。</p>');
    renderAuctionList();
    if(S._auctionScroll)$('panelBody').scrollTop=S._auctionScroll;
    const search=$('auctionSearch');
    if(search)search.oninput=()=>{S.auctionUi.q=search.value;renderAuctionList();};
    const rar=$('auctionRarity');
    if(rar)rar.onchange=()=>{S.auctionUi.rarity=rar.value;renderAuctionList();};
    const sort=$('auctionSort');
    if(sort)sort.onchange=()=>{S.auctionUi.sort=sort.value;renderAuctionList();};
    const favOnly=$('auctionFavOnly');
    if(favOnly)favOnly.onclick=()=>{S.auctionUi.favOnly=!S.auctionUi.favOnly;renderAuctionTab(body);};
    const refresh=$('auctionRefresh');
    if(refresh)refresh.onclick=()=>renderAuctionTab(body);
    const create=$('auctionCreate');
    if(create)create.onclick=()=>act('auctionCreate',{unitId:$('auctionUnit').value,
      startPrice:Number($('auctionStart').value)||0,
      buyNow:Number($('auctionBuyNow').value)||0},'market','オークションに出品した');
  });
}
function renderBoothTab(body){
  const p=S.profile||{};
  body.innerHTML='<p class="muted">読み込み中…</p>';
  emitCb('marketListings').then(res=>{
    if(S.panel!=='market'||S.marketTab!=='booth')return;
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
        if(f.type==='market'||f.type==='auction'){const u=unitOf(f.unitId);return '<div>'+esc(f.from)+' → '+esc(f.to)+' : <b>'+esc(u?u.name:f.unitId)+'</b> '+curHtml('gem',f.price)+(f.type==='auction'?'（オークション）':'')+'</div>';}
        const names=ids=>(ids||[]).map(id=>{const u=unitOf(id);return u?u.name:id;}).join(',');
        return '<div>'+esc(f.from)+' ⇄ '+esc(f.to)+' : '+esc(names(f.gave))+' / '+esc(names(f.received))+'</div>';}).join('')+'</div>'
      :'<p class="muted small">まだ取引がありません。</p>');
    body.querySelectorAll('[data-buy]').forEach(b=>{b.onclick=()=>act('marketBuy',{sellerId:b.dataset.buy},'market','購入した');});
    const ml=$('marketList');if(ml)ml.onclick=()=>act('marketList',{unitId:$('marketUnit').value,price:Number($('marketPrice').value)||0},'market','出品した');
    const mc=$('marketCancel');if(mc)mc.onclick=()=>act('marketCancel',{},'market','取り下げた');
  });
}
PANEL_RENDER.market=function(body){
  const sc=$('panelBody').scrollTop;if(sc>0)S._auctionScroll=sc;
  if(!flagOn('auction')&&S.marketTab==='auction')S.marketTab='booth';
  body.innerHTML='<div class="row" style="margin-bottom:12px">'+
   (flagOn('auction')?'<button class="btn'+(S.marketTab==='auction'?' primary':'')+'" data-market-tab="auction">オークション</button>':'')+
   '<button class="btn'+(S.marketTab==='booth'?' primary':'')+'" data-market-tab="booth">ブース出品</button></div>'+
   '<div id="marketTabBody"></div>';
  body.querySelectorAll('[data-market-tab]').forEach(b=>{b.onclick=()=>{
    S.marketTab=b.dataset.marketTab;SE.click();renderPanel('market');};});
  const tabBody=$('marketTabBody');
  if(S.marketTab==='auction'&&flagOn('auction'))renderAuctionTab(tabBody);
  else renderBoothTab(tabBody);
};
PANEL_RENDER.collection=function(body){
  const all=Object.values(units());const owned=all.filter(u=>ownedOf(u.id));
  const rewards=(S.catalog&&S.catalog.collectionRewards)||[];
  const p=S.profile||{};
  const col=p.collection||{owned:owned.length,total:all.length,
    pct:all.length?Math.round(owned.length/all.length*1000)/10:0,
    remaining:Math.max(0,all.length-owned.length),claimable:false};
  const claimed=p.collectionClaimed||[];
  const nextR=rewards.find(r=>!claimed.includes(r.count));
  body.innerHTML=
   '<div class="seasonHero" style="--ev:#22d3ee">'+
   '<div class="row" style="justify-content:space-between"><div>'+
   '<div class="seasonKicker">COLLECTION</div>'+
   '<div class="seasonName">図鑑コンプ率 '+esc(col.pct)+'%</div></div>'+
   '<div style="text-align:right"><div class="seasonDays">'+esc(col.owned)+' / '+esc(col.total)+' 種</div>'+
   (col.remaining>0?'<span class="fomoChip">コンプまであと'+esc(col.remaining)+'体！</span>'
     :'<span class="fomoChip">コンプリート！</span>')+'</div></div>'+
   '<div class="bar" style="margin:12px 0 6px"><i style="width:'+clamp(col.pct,0,100)+'%"></i></div>'+
   (nextR?'<div class="small muted">次のコレクション報酬: '+esc(nextR.count)+'種で '+rewardChipsHtml(nextR)+
     (col.owned>=nextR.count?'（受け取れる！）':'（あと'+esc(nextR.count-col.owned)+'種）')+'</div>'
     :'<div class="small muted">コレクション報酬は全て受け取り済み。</div>')+
   '<div class="row" style="margin-top:10px"><button class="btn gold'+(col.claimable?' claimReady':'')+'" id="colClaim">コレクション報酬を受け取る</button></div></div>'+
   '<div class="section">報酬</div><div class="row">'+rewards.map(r=>{
     const isClaimed=claimed.includes(r.count), reachable=col.owned>=r.count;
     return '<span class="chip"'+(isClaimed?' style="color:var(--ok);border-color:var(--ok)"':reachable?' style="color:var(--gold);border-color:var(--gold)"':'')+'>'+
       r.count+'種: '+rewardChipsHtml(r)+
       (isClaimed?' ✓ 受取済み':reachable?' 受け取れる！':' あと'+(r.count-col.owned)+'種')+'</span>';
   }).join('')+'</div>'+
   '<div class="section">図鑑</div><div class="grid">'+all.map(u=>{
     const own=ownedOf(u.id);
     return '<div class="ucard '+rarityClass(u.rarity)+'" style="'+rarityBorderStyle(u.rarity)+(own?'':';opacity:.55')+'">'+
     unitFaceHtml(u)+
     '<div class="nm">'+(own?esc(u.name):'？？？')+'</div><div class="st">'+esc(rarityInfo(u.rarity).label)+
     '<br>攻撃 '+fmt(u.atk)+' HP '+fmt(u.hp)+'<br>価値 '+curHtml('gem',unitValue(u))+
     ((own&&own.shiny)?'<br>シャイニー':'')+(own?'':'<br>未所持')+'</div></div>';
   }).join('')+'</div>';
  $('colClaim').onclick=()=>act('claimCollection',{},'collection','コレクション報酬を受け取った');
};

/* ===== Stage 11: 交換所 / 期間限定BOX ===== */
function exchangeHtml(){
  if(!flagOn('gachaExchange'))return '';
  const g=(S.catalog&&S.catalog.gacha)||{};
  const prices=g.exchangePrices||{};
  const excluded=g.exchangeExcluded||[];
  const shards=(S.profile&&S.profile.shards)||0;
  const pity=(S.profile&&S.profile.pity)||0;
  const pityAt=g.pityAt||50;
  const list=Object.values(units()).filter(u=>!excluded.includes(u.id)&&prices[u.rarity]!=null)
    .sort((a,b)=>prices[b.rarity]-prices[a.rarity]);
  return '<div class="section">◆ 交換所（欠片で欲しいユニットと交換）</div>'+
    '<div class="boxCard"><div class="row"><span class="chip">所持 '+curHtml('shard',shards)+'</span>'+
    '<span class="chip">天井 '+esc(pity)+' / '+esc(pityAt)+' 回（あと'+esc(Math.max(0,pityAt-pity))+'回でLegend以上確定）</span>'+
    '<span class="chip">交換回数 '+esc((S.profile&&S.profile.gachaExchangeCount)||0)+' 回</span></div>'+
    '<p class="small muted">被りユニットはショップの「被りをシャードに交換」で欠片にできる。価格はレアリティ固定で、交換はサーバーで1回だけ確定する。</p>'+
    '<div class="exchangeGrid">'+list.map(u=>{
      const price=prices[u.rarity];const own=ownedOf(u.id);
      const afford=shards>=price;
      return '<div class="exchangeRow"><div class="row"><div class="grow">'+
        '<b style="color:'+esc(rarityInfo(u.rarity).color)+'">'+esc(u.name)+'</b> '+
        '<span class="small muted">['+esc(rarityInfo(u.rarity).label)+']</span>'+
        '<div class="small muted">'+(own?'所持 ×'+esc(own.count||1):'未所持')+'</div></div>'+
        '<div style="text-align:right">'+curHtml('shard',price)+'<br>'+
        '<button class="btn small '+(afford?'gold':'')+'" data-exchange="'+esc(u.id)+'"'+(afford?'':' disabled')+'>交換する</button>'+
        '</div></div></div>';
    }).join('')+'</div></div>';
}
function limitedBoxesHtml(boxes){
  if(!flagOn('limitedBox'))return '';
  const ids=['aurora','void'].filter(id=>boxes[id]);
  if(!ids.length)return '';
  const pity=(S.profile&&S.profile.pity)||0;
  return '<div class="section">◆ 期間限定BOX（週替わり）</div>'+
    '<div class="row" style="margin-bottom:8px"><span class="chip">天井カウンター '+esc(pity)+' 回（召喚ゲートと共通）</span></div>'+
    ids.map(id=>{
      const box=boxes[id];
      const pu=box.pickupUnitId?unitOf(box.pickupUnitId):null;
      const head='<h3>'+esc(box.name)+' '+(box.active
        ?'<span class="fomoChip">開催中 '+esc(fmtRemain((box.endsAt||0)-serverNowMs()))+'</span>'
        :'<span class="chip">次回 '+esc(fmtDateJST(box.startsAt))+' から</span>')+'</h3>'+
        (pu?'<div class="small">ピックアップ: <b style="color:'+esc(rarityInfo(pu.rarity).color)+'">'+esc(pu.name)+'</b></div>':'')+
        '<div class="row" style="margin:6px 0">価格 '+curHtml('gem',box.priceGems)+
        ' <span class="small muted">終了 '+esc(fmtDateJST(box.endsAt))+'</span></div>'+
        '<div class="section" style="font-size:13px">中身と確率</div>'+
        '<div class="contentsList">'+contentsHtml(box.contents)+'</div>';
      if(!box.active)
        return '<div class="boxCard" style="opacity:.65">'+head+
          '<div class="row" style="margin-top:12px"><button class="btn" disabled>期間外</button></div></div>';
      return '<div class="boxCard limitedBoxCard">'+head+
        '<div class="row" style="margin-top:12px">'+
        '<button class="btn primary" data-openbox="'+esc(box.id)+'" data-count="1">1個開ける</button>'+
        '<button class="btn gold" data-openbox="'+esc(box.id)+'" data-count="10">10個開ける</button>'+
        '</div></div>';
    }).join('');
}

/* ===== Stage 14: 動画チャンネル入口（未公開要素を公開済みとは言わない） ===== */
function youtubeHtml(){
  if(!flagOn('shortsLink'))return '';
  const yt=(S.catalog&&S.catalog.youtube)||{};
  if(!yt.url)return '';
  return '<div class="ytCard"><div class="ytPlay"></div><div class="grow" style="flex:1;min-width:0">'+
    '<div style="font-weight:900;font-size:17px">公式チャンネル「'+esc(yt.channelName||'じーえす')+'」</div>'+
    '<div class="small muted">NEON DEFENSEの開発・実プレイ動画はこちらから見られる。</div></div>'+
    '<a class="btn gold" href="'+esc(yt.url)+'" target="_blank" rel="noopener noreferrer" '+
    'style="text-decoration:none">動画を見る</a></div>';
}

/* ===== Stage 12: マイホーム / ペット ===== */
function furnitureDef(id){return ((S.catalog&&S.catalog.furniture)||[]).find(f=>f.id===id)||null;}
function homeRoomHtml(view,editable){
  const grid=(S.catalog&&S.catalog.homeGrid)||{w:8,h:6};
  const placed=(view&&view.home&&view.home.placed)||[];
  const showcase=(view&&view.home&&view.home.showcase)||[];
  let cells='';
  for(let y=0;y<grid.h;y++)for(let x=0;x<grid.w;x++)
    cells+='<button class="homeCell" data-cell="'+x+','+y+'" aria-label="マス '+x+','+y+'"></button>';
  const furn=placed.map((pl,i)=>{
    const def=furnitureDef(pl.id);if(!def)return '';
    const left=4+pl.x/grid.w*92,top=36+pl.y/grid.h*60;
    const w=def.w/grid.w*92-0.6,h=def.h/grid.h*60-1;
    return '<div class="homeFurn" data-furn-idx="'+i+'" title="'+esc(def.name)+(editable?'（タップで片付ける）':'')+'" '+
      'style="left:'+left+'%;top:'+top+'%;width:'+w+'%;height:'+h+'%;background:'+esc(def.color)+'">'+
      esc(def.name)+'</div>';
  }).join('');
  const wall=showcase.map(id=>{
    const u=unitOf(id);if(!u)return '';
    return '<div class="homeShowcase">'+unitFaceHtml(u)+
      '<div class="small" style="font-weight:900;color:'+esc(rarityInfo(u.rarity).color)+'">'+esc(u.name)+'</div>'+
      '<div class="small muted">推し展示</div></div>';
  }).join('');
  return '<div class="homeRoom"><div class="homeWall">'+
    (wall||'<div class="small muted" style="background:rgba(10,17,34,.7);padding:6px 10px;border-radius:8px">推し展示はまだない（下で選べる）</div>')+
    '</div><div class="homeFloor" style="grid-template-columns:repeat('+grid.w+',1fr);grid-template-rows:repeat('+grid.h+',1fr)">'+
    cells+'</div>'+furn+'</div>';
}
PANEL_RENDER.home=function(body){
  const p=S.profile||{};
  if(!flagOn('home')&&!flagOn('pet')){
    body.innerHTML='<p class="muted">マイホーム/ペットは現在停止中です。</p>';return;
  }
  const tab=S.homeTab==='pet'?'pet':'home';
  let html='<div class="tabs" style="max-width:420px;margin-bottom:14px">'+
    '<button data-hometab="home"'+(tab==='home'?' class="on"':'')+'>マイホーム</button>'+
    '<button data-hometab="pet"'+(tab==='pet'?' class="on"':'')+'>ペット</button></div>';
  if(tab==='pet'){body.innerHTML=html+petHtml(p);bindHomeTabs(body);bindPetButtons(body);return;}
  const visit=S.homeVisit||null;
  const myHome=p.home||{furniture:{},placed:[],showcase:[],code:''};
  const view=visit||{ownerName:p.displayName,isMine:true,home:myHome};
  html+='<div class="row" style="margin-bottom:10px">'+
    '<span class="chip">'+esc(view.ownerName||'')+' のホーム'+(view.isMine?'（自分）':'（訪問中）')+'</span>'+
    (view.isMine?'<span class="chip">ホームコード '+esc(myHome.code||'-')+'</span>':'')+
    '<span class="chip">'+curHtml('coin',p.coins)+'</span>'+
    (visit?'<button class="btn small primary" id="homeBack">自分のホームに戻る</button>':'')+
    '</div>'+homeRoomHtml(view,!!view.isMine);
  if(view.isMine){
    const furnList=(S.catalog&&S.catalog.furniture)||[];
    const placedCount={};
    (myHome.placed||[]).forEach(pl=>{placedCount[pl.id]=(placedCount[pl.id]||0)+1;});
    html+='<div class="section">家具（買う・選んでマスをタップで配置、置いた家具タップで片付け）</div>'+
      '<div class="furnGrid">'+furnList.map(def=>{
        const owned=(myHome.furniture||{})[def.id]||0;
        const left=owned-(placedCount[def.id]||0);
        return '<div class="furnCard'+(S.homeSelFurn===def.id?' sel':'')+'">'+
          '<div class="furnSwatch" style="background:'+esc(def.color)+'"></div>'+
          '<div style="font-weight:900">'+esc(def.name)+'</div>'+
          '<div class="small muted">'+esc(def.desc)+'（'+def.w+'x'+def.h+'）</div>'+
          '<div class="small">所持 '+owned+' / 置ける '+left+'</div>'+
          '<div class="row" style="justify-content:center;margin-top:6px">'+
          '<button class="btn small gold" data-buyfurn="'+esc(def.id)+'">'+curHtml('coin',def.price)+' 購入</button>'+
          '<button class="btn small" data-selfurn="'+esc(def.id)+'"'+(left>0?'':' disabled')+'>置く</button>'+
          '</div></div>';
      }).join('')+'</div>'+
      '<div class="section">推し展示（所持ユニットから最大3体）</div>'+
      '<div class="row">'+ownedUnitsSorted().slice(0,12).map(u=>{
        const on=(myHome.showcase||[]).includes(u.id);
        return '<button class="btn small '+(on?'primary':'')+'" data-showcase="'+esc(u.id)+'">'+
          (on?'展示中: ':'')+esc(u.name)+'</button>';
      }).join('')+'</div>'+
      '<div class="section">友達を招待 / 訪問</div>'+
      (S.homeInvite?'<div class="boxCard"><b>'+esc(S.homeInvite.fromName)+'</b> から招待が届いている '+
        '<button class="btn small primary" id="homeInviteGo">入る</button></div>':'')+
      '<div class="boxCard"><div class="row"><input id="homeCodeInp" class="inp" placeholder="ホームコード" style="width:170px;text-transform:uppercase">'+
      '<button class="btn primary" id="homeVisitGo">コードで訪問</button>'+
      '<span class="small muted">自分のコード '+esc(myHome.code||'-')+' を友達に教えると入れる</span></div>'+
      '<div class="section" style="font-size:13px">オンラインのプレイヤーを招待</div>'+
      ((S.lobbyPlayers||[]).filter(pl=>pl.sid!==S.mySid).length
        ?(S.lobbyPlayers||[]).filter(pl=>pl.sid!==S.mySid).map(pl=>
          '<div class="questRow"><div class="grow"><b>'+esc(pl.displayName||'Player')+'</b></div>'+
          '<button class="btn small primary" data-homeinvite="'+esc(pl.sid)+'">ホームに招待</button></div>').join('')
        :'<p class="small muted">今オンラインの他のプレイヤーはいない。ホームコード共有でも招待できる。</p>')+
      '</div>'+youtubeHtml();
  }
  body.innerHTML=html;
  bindHomeTabs(body);
  const back=$('homeBack');
  if(back)back.onclick=()=>{S.homeVisit=null;renderPanel('home');};
  if(!view.isMine)return;
  body.querySelectorAll('[data-buyfurn]').forEach(b=>{
    b.onclick=()=>act('buyFurniture',{furnitureId:b.dataset.buyfurn},'home','家具を購入した！');
  });
  body.querySelectorAll('[data-selfurn]').forEach(b=>{
    b.onclick=()=>{S.homeSelFurn=b.dataset.selfurn;SE.click();renderPanel('home');};
  });
  const sendPlaced=placed=>{
    emitCb('placeFurniture',{placed:placed}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'配置できない');SE.error();}
      else{SE.click();if(res.profile){S.profile=res.profile;updateProfileUI();}}
      renderPanel('home');
    });
  };
  body.querySelectorAll('[data-cell]').forEach(c=>{
    c.onclick=()=>{
      if(!S.homeSelFurn){toast('先に家具の「置く」を選んでね');return;}
      const parts=c.dataset.cell.split(',').map(Number);
      sendPlaced((myHome.placed||[]).concat([{id:S.homeSelFurn,x:parts[0],y:parts[1]}]));
    };
  });
  body.querySelectorAll('[data-furn-idx]').forEach(el=>{
    el.onclick=()=>{
      const idx=Number(el.dataset.furnIdx);
      sendPlaced((myHome.placed||[]).filter((_,i)=>i!==idx));
    };
  });
  body.querySelectorAll('[data-showcase]').forEach(b=>{
    b.onclick=()=>{
      let ids=[...(myHome.showcase||[])];
      if(ids.includes(b.dataset.showcase))ids=ids.filter(x=>x!==b.dataset.showcase);
      else{
        if(ids.length>=3){toast('推し展示は最大3体まで');return;}
        ids.push(b.dataset.showcase);
      }
      act('setShowcase',{ids:ids},'home','推し展示を更新した');
    };
  });
  const visitGo=$('homeVisitGo');
  if(visitGo)visitGo.onclick=()=>{
    const code=$('homeCodeInp').value.trim().toUpperCase();
    if(!code){toast('ホームコードを入れてね');return;}
    emitCb('homeInfo',{code:code}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'訪問できない');SE.error();return;}
      S.homeVisit=res.homeView;toast((res.homeView.ownerName||'')+' のホームに訪問中','reward');renderPanel('home');
    });
  };
  const inviteGo=$('homeInviteGo');
  if(inviteGo)inviteGo.onclick=()=>{
    emitCb('homeInfo',{code:S.homeInvite.code}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'訪問できない');SE.error();return;}
      S.homeVisit=res.homeView;S.homeInvite=null;renderPanel('home');
    });
  };
  body.querySelectorAll('[data-homeinvite]').forEach(b=>{
    b.onclick=()=>act('inviteHome',{targetSid:b.dataset.homeinvite},null,'ホームに招待した');
  });
};
function bindHomeTabs(body){
  body.querySelectorAll('[data-hometab]').forEach(b=>{
    b.onclick=()=>{S.homeTab=b.dataset.hometab;SE.click();renderPanel('home');};
  });
}
function petHtml(p){
  if(!flagOn('pet'))return '<p class="muted">ペットは現在停止中です。</p>';
  const pets=(S.catalog&&S.catalog.pets)||[];
  const stages=(S.catalog&&S.catalog.petStages)||[];
  const mine=p.pets||{owned:{},active:'',bonusPct:0};
  const feed=(S.catalog&&S.catalog.petFeed)||{coins:100,exp:10};
  return '<div class="row" style="margin-bottom:10px"><span class="chip">'+curHtml('coin',p.coins)+'</span>'+
    '<span class="chip">'+curHtml('shard',p.shards)+'</span>'+
    '<span class="chip">バトル支援: コイン +'+esc(mine.bonusPct||0)+'%（連れ歩き中）</span></div>'+
    '<p class="small muted">連れ歩きペットはロビーで後ろについてくる。バトル報酬コインが少し増え、経験値も貯まる。餌と進化で育てよう。</p>'+
    '<div class="petGrid">'+pets.map(def=>{
      const own=mine.owned[def.id];
      const stage=own?stages[own.stage]:null;
      const next=own&&stage&&stage.expNeed!=null?stage:null;
      return '<div class="petCard'+(mine.active===def.id?' active':'')+'">'+
        '<div class="petFace" style="background:'+esc(def.color)+'"><span class="eye l"></span><span class="eye r"></span></div>'+
        '<div style="font-weight:900;font-size:16px">'+esc(def.name)+
        (own?' <span class="chip">'+esc(stage?stage.name:'')+'</span>':'')+'</div>'+
        '<div class="small muted">'+esc(def.desc)+'</div>'+
        (own
          ?'<div class="small">経験値 '+esc(own.exp)+(next?' / 進化まで '+esc(next.expNeed):'（究極体）')+
            '<br>支援 コイン +'+esc(stage?stage.coinBonusPct:0)+'%</div>'+
            '<div class="row" style="justify-content:center;margin-top:8px">'+
            (mine.active===def.id
              ?'<button class="btn small" data-petactive="">連れ歩き解除</button>'
              :'<button class="btn small primary" data-petactive="'+esc(def.id)+'">連れ歩く</button>')+
            '<button class="btn small" data-petfeed="'+esc(def.id)+'">餌 '+curHtml('coin',feed.coins)+'</button>'+
            (next?'<button class="btn small gold" data-petevolve="'+esc(def.id)+'"'+
              (own.exp>=next.expNeed&&p.shards>=next.shardCost?'':' disabled')+'>進化 '+curHtml('shard',next.shardCost)+'</button>':'')+
            '</div>'
          :'<div class="row" style="justify-content:center;margin-top:8px">'+
            '<button class="btn small gold" data-petadopt="'+esc(def.id)+'">迎える '+curHtml('coin',def.price)+'</button></div>')+
        '</div>';
    }).join('')+'</div>';
}
function bindPetButtons(body){
  body.querySelectorAll('[data-petadopt]').forEach(b=>{
    b.onclick=()=>act('adoptPet',{petId:b.dataset.petadopt},'home','ペットを迎えた！ロビーでついてくるよ');
  });
  body.querySelectorAll('[data-petactive]').forEach(b=>{
    b.onclick=()=>act('setActivePet',{petId:b.dataset.petactive},'home','連れ歩きペットを変更した');
  });
  body.querySelectorAll('[data-petfeed]').forEach(b=>{
    b.onclick=()=>act('feedPet',{petId:b.dataset.petfeed},'home','餌をあげた');
  });
  body.querySelectorAll('[data-petevolve]').forEach(b=>{
    b.onclick=()=>act('evolvePet',{petId:b.dataset.petevolve},'home','ペットが進化した！');
  });
}

/* ===== Stage 13: ミニゲーム広場 ===== */
PANEL_RENDER.minigame=function(body){
  const p=S.profile||{};
  if(!flagOn('minigame')){
    body.innerHTML='<p class="muted">ミニゲーム広場は現在停止中です。</p>';return;
  }
  const games=(S.catalog&&S.catalog.minigames)||[];
  const mg=p.minigame||{points:0,plays:{},dailyPointCap:300,dailyPlays:5,cooldownLeftMs:0,totalPoints:0};
  const cap=mg.dailyPointCap||300;
  body.innerHTML=
    '<div class="row" style="margin-bottom:10px">'+
    '<span class="chip">今日のポイント '+esc(mg.points||0)+' / '+esc(cap)+'</span>'+
    '<span class="chip">累計 '+esc(mg.totalPoints||0)+' ポイント</span>'+
    (mg.cooldownLeftMs>0?'<span class="fomoChip">クールダウン中 あと'+esc(Math.ceil(mg.cooldownLeftMs/1000))+'秒</span>':'')+
    '</div>'+
    '<div class="bar" style="margin-bottom:12px"><i style="width:'+clamp((mg.points||0)/cap*100,0,100)+'%"></i></div>'+
    '<p class="small muted">ポイントはコイン（1ポイント=2コイン）と欠片に交換されて受け取れる。1日'+esc(cap)+'ポイントまで、各ゲーム1日'+esc(mg.dailyPlays||5)+'回まで。記録はサーバーで検証する。</p>'+
    '<div class="miniGrid">'+games.map(g=>{
      const plays=(mg.plays||{})[g.id]||0;
      const left=Math.max(0,(mg.dailyPlays||5)-plays);
      return '<div class="miniCard"><div style="font-weight:900;font-size:17px">'+esc(g.name)+'</div>'+
        '<div class="small muted">'+esc(g.desc)+'</div>'+
        '<div class="small">最大 '+esc(g.maxPoints)+'ポイント / 今日あと '+esc(left)+' 回</div>'+
        '<button class="btn primary" data-ministart="'+esc(g.id)+'" style="margin-top:8px"'+
        (left>0&&mg.cooldownLeftMs<=0?'':' disabled')+'>遊ぶ</button></div>';
    }).join('')+'</div>'+
    '<div id="miniStageWrap"></div>'+youtubeHtml();
  body.querySelectorAll('[data-ministart]').forEach(b=>{
    b.onclick=()=>startMinigame(b.dataset.ministart);
  });
};
function miniFinish(payload){
  emitCb('minigameFinish',payload).then(res=>{
    if(res&&res.ok===false){toast(res.error||'記録できなかった');SE.error();}
    else{
      toast('ミニゲーム '+res.points+'ポイント獲得！','reward');SE.coin();
      if(res.profile){S.profile=res.profile;updateProfileUI();}
    }
    S.mini=null;renderPanel('minigame');
  });
}
function startMinigame(gameId){
  emitCb('minigameStart',{gameId:gameId}).then(res=>{
    if(res&&res.ok===false){toast(res.error||'開始できない');SE.error();renderPanel('minigame');return;}
    if(res.profile){S.profile=res.profile;updateProfileUI();}
    const wrap=$('miniStageWrap');if(!wrap)return;
    SE.click();
    if(gameId==='quiz')renderMiniQuiz(wrap,res);
    else if(gameId==='target')renderMiniTarget(wrap,res);
    else renderMiniRace(wrap,res);
    wrap.scrollIntoView({behavior:'smooth',block:'nearest'});
  });
}
function renderMiniQuiz(wrap,res){
  const answers=new Array(res.questions.length).fill(-1);
  wrap.innerHTML='<div class="section">ネオンクイズ</div>'+res.questions.map((q,qi)=>
    '<div class="boxCard"><div style="font-weight:900">Q'+(qi+1)+'. '+esc(q.q)+'</div>'+
    q.choices.map((c,ci)=>'<button class="btn quizChoice" data-quiz="'+qi+','+ci+'">'+esc(c)+'</button>').join('')+
    '</div>').join('')+
    '<button class="btn gold" id="quizSubmit" style="padding:12px 28px">回答する</button>';
  wrap.querySelectorAll('[data-quiz]').forEach(b=>{
    b.onclick=()=>{
      const parts=b.dataset.quiz.split(',').map(Number);
      answers[parts[0]]=parts[1];SE.click();
      wrap.querySelectorAll('[data-quiz]').forEach(x=>{
        const xp=x.dataset.quiz.split(',').map(Number);
        if(xp[0]===parts[0])x.classList.toggle('sel',xp[1]===parts[1]);
      });
    };
  });
  $('quizSubmit').onclick=()=>{
    if(answers.includes(-1)){toast('全部の問題に答えてね');return;}
    miniFinish({sessionId:res.sessionId,answers:answers});
  };
}
function renderMiniTarget(wrap,res){
  const targets=res.targets||[];
  let idx=0;const hitTimes=[];const t0=performance.now();
  wrap.innerHTML='<div class="section">的当て（<span id="miniTargetCount">0</span> / '+targets.length+'）</div>'+
    '<div class="miniStage" id="miniStage"></div>';
  const stage=$('miniStage');
  const showNext=()=>{
    stage.innerHTML='';
    if(idx>=targets.length){miniFinish({sessionId:res.sessionId,hitTimes:hitTimes});return;}
    const t=targets[idx];
    const el=document.createElement('button');
    el.className='miniTarget';el.id='miniTargetEl';
    el.style.left=t.x+'%';el.style.top=t.y+'%';
    el.setAttribute('aria-label','的');
    el.onclick=()=>{
      hitTimes.push(Math.round(performance.now()-t0));
      idx++;SE.hit&&SE.hit();
      const c=$('miniTargetCount');if(c)c.textContent=idx;
      showNext();
    };
    stage.appendChild(el);
  };
  showNext();
}
function renderMiniRace(wrap,res){
  const spots=[[12,72],[30,34],[50,66],[70,30],[88,58]];
  let idx=0;const times=[];const t0=performance.now();
  wrap.innerHTML='<div class="section">チェックポイントレース（1から順にタップ）</div>'+
    '<div class="miniStage" id="miniStage">'+spots.map((sp,i)=>
      '<button class="miniCheckpoint" data-checkpoint="'+i+'" style="left:'+sp[0]+'%;top:'+sp[1]+'%">'+(i+1)+'</button>'
    ).join('')+'</div>';
  wrap.querySelectorAll('[data-checkpoint]').forEach(b=>{
    b.onclick=()=>{
      const i=Number(b.dataset.checkpoint);
      if(i!==idx){toast('次は '+(idx+1)+' 番だよ');SE.error();return;}
      times.push(Math.round(performance.now()-t0));
      b.classList.add('done');idx++;SE.click();
      if(idx>=spots.length)miniFinish({sessionId:res.sessionId,checkpointTimes:times});
    };
  });
}
