/* ================= NEON platform Ver.1.0: HUB / RUN / ARENA / STRIKE =================
 * 共通アカウント（既存プロフィール）で全ゲームを遊ぶ。対戦はサーバー権威
 * 20Hzスナップショットを補間描画。絵文字は使わずSVGアイコンのみ。 */
const PF={hubData:null,game:null,room:null,state:null,prevState:null,stateAt:0,prevAt:0,
  inputTimer:null,raf:0,keys:{},latency:null,ended:null,run:null,strike3d:null,
  pred:null,localShotAt:0,localDashAt:0,localSlideAt:0};
const PF_ICONS={
  bolt:'<svg viewBox="0 0 48 48"><path d="M27 3L9 28h11l-3 17 20-27H25z" fill="currentColor"/></svg>',
  shield:'<svg viewBox="0 0 48 48"><path d="M24 3l16 6v13c0 11-7 19-16 23C15 41 8 33 8 22V9z" fill="none" stroke="currentColor" stroke-width="4"/><path d="M16 24l6 6 11-12" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>',
  star:'<svg viewBox="0 0 48 48"><path d="M24 4l6 13 14 2-10 10 2.5 14L24 36l-12.5 7L14 29 4 19l14-2z" fill="currentColor"/></svg>',
  wave:'<svg viewBox="0 0 48 48"><path d="M3 18c7-8 14-8 21 0s14 8 21 0M3 32c7-8 14-8 21 0s14 8 21 0" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/></svg>',
  flame:'<svg viewBox="0 0 48 48"><path d="M24 3c3 9 13 13 13 24a13 13 0 1 1-26 0c0-6 3-10 6-14 1 4 3 6 5 7-1-6 0-12 2-17z" fill="currentColor"/></svg>',
  gem:'<svg viewBox="0 0 48 48"><path d="M14 6h20l9 12-19 24L5 18z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M5 18h38M24 18v24" stroke="currentColor" stroke-width="3"/></svg>',
  crown:'<svg viewBox="0 0 48 48"><path d="M6 36L3 14l13 9L24 8l8 15 13-9-3 22z" fill="currentColor"/><rect x="7" y="39" width="34" height="4" rx="2" fill="currentColor"/></svg>',
  moon:'<svg viewBox="0 0 48 48"><path d="M38 31A17 17 0 1 1 17 10a13.5 13.5 0 0 0 21 21z" fill="currentColor"/></svg>',
  defense:'<svg viewBox="0 0 48 48"><path d="M10 42V16l7-5v-6h5v6h4v-6h5v6l7 5v26h-9V30a5 5 0 0 0-10 0v12z" fill="currentColor"/></svg>',
  run:'<svg viewBox="0 0 48 48"><circle cx="32" cy="8" r="5" fill="currentColor"/><path d="M28 15l-8 8 6 6-3 13M20 23l-9 4M26 29l9 5 2 9M27 16l9 5 7-2" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arena:'<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="24" cy="24" r="6" fill="currentColor"/><path d="M24 2v10M24 36v10M2 24h10M36 24h10" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>',
  strike:'<svg viewBox="0 0 48 48"><path d="M4 30h24l4-6h12v6h-9l-3 12h-7l2-9H13l-2 5H5z" fill="currentColor"/><rect x="17" y="18" width="10" height="5" rx="2" fill="currentColor"/></svg>',
};
function pfIcon(name,cls){return '<span class="pfIc '+(cls||'')+'">'+(PF_ICONS[name]||PF_ICONS.bolt)+'</span>';}
function pfGames(){return (S.profile&&S.profile.platform&&S.profile.platform.games)||[
  {id:'defense',title:'NEON DEFENSE',sub:'ネオン要塞',accent:'#22d3ee',desc:'協力3Dタワーディフェンス'},
  {id:'run',title:'NEON RUN',sub:'ネオンラン',accent:'#a78bfa',desc:'障害物を避けて走るアクション'},
  {id:'arena',title:'NEON ARENA',sub:'ネオンアリーナ',accent:'#f472b6',desc:'2〜4人2D対戦'},
  {id:'strike',title:'NEON STRIKE',sub:'ネオンストライク',accent:'#facc15',desc:'オンラインFPS'}];}
function pfStatsLine(id){
  const pf=S.profile&&S.profile.platform;if(!pf)return '';
  if(id==='defense')return '最高Wave '+(S.profile.bestWave||0)+' / Lv'+(S.profile.level||1);
  if(id==='run')return 'ベスト '+fmt(pf.run.bestScore)+' / '+pf.run.plays+'回プレイ';
  if(id==='arena')return 'レート '+pf.arena2.rating+' / '+pf.arena2.wins+'勝 '+pf.arena2.kills+'撃破';
  return 'レート '+pf.strike.rating+' / '+pf.strike.wins+'勝 '+pf.strike.kills+'キル';
}
function hideGameHud(){
  ['modeLabel','topBar','rail','chatBox','settingsBtn','battleHud','placeBar','camBtn','leaveBtn','bossBar','towerPanel','prompt']
    .forEach(id=>{const e=$(id);if(e)e.classList.add('hidden');});
  document.body.classList.remove('battleMode');
}
function showDefenseHud(){
  ['modeLabel','topBar','rail','chatBox','settingsBtn'].forEach(id=>{const e=$(id);if(e)e.classList.remove('hidden');});
  $('hubBtn').classList.remove('hidden');
}
function showHub(){
  if(S.mode==='battle')leaveBattle();
  pfCloseGame(true);
  S.mode='hub';PF.game=null;
  hideGameHud();
  $('hubBtn').classList.add('hidden');
  $('hubScr').classList.remove('hidden');
  if(AudioSys.ctx)startBgm('hub');
  renderHub();
  emitCb('pfHub',{}).then(res=>{
    if(res&&res.ok){PF.hubData=res;if(res.profile){S.profile=res.profile;updateProfileUI();}
      if(S.mode==='hub')renderHub();}
  });
  /* 遅延表示用ping */
  const t0=performance.now();
  if(S.socket)S.socket.emit('clientPing',()=>{PF.latency=Math.round(performance.now()-t0);
    const el=$('pfLatency');if(el)el.textContent='遅延 '+PF.latency+'ms';});
}
function renderHub(){
  const p=S.profile;if(!p)return;
  const pf=p.platform||{icon:'bolt',recent:[],notifications:[],unread:0,achievements:[]};
  const hd=PF.hubData||{};
  const xpPct=p.xpNeed?Math.round((p.xpInLevel||0)/p.xpNeed*100):0;
  const games=pfGames();
  const recent=(pf.recent||[]).map(r=>games.find(g=>g.id===r.game)).filter(Boolean);
  const claimable=(pf.achievements||[]).filter(a=>a.earned&&!a.claimed).length;
  $('hubScr').innerHTML=
  '<div class="hubWrap">'+
    '<header class="hubHead">'+
      '<div class="hubLogo">NEON<span>HUB</span></div>'+
      '<div class="hubHeadBtns">'+
        '<span class="hubLatency" id="pfLatency">'+(PF.latency!=null?'遅延 '+PF.latency+'ms':'')+'</span>'+
        '<button class="btn small" data-hub="notify">通知'+(pf.unread?' <b class="hubBadge">'+pf.unread+'</b>':'')+'</button>'+
        '<button class="btn small" data-hub="friends">フレンド</button>'+
        '<button class="btn small" data-hub="ranking">ランキング</button>'+
        '<button class="btn small" data-hub="ach">実績・称号'+(claimable?' <b class="hubBadge">'+claimable+'</b>':'')+'</button>'+
        '<button class="btn small" data-hub="settings">設定</button>'+
      '</div>'+
    '</header>'+
    '<section class="hubProfile">'+
      '<button class="hubAvatar" data-hub="icon" title="アイコン変更">'+pfIcon(pf.icon,'big')+'</button>'+
      '<div class="hubProfMain">'+
        '<div class="hubName">'+esc(p.displayName||'-')+(p.isAdmin?' <span class="hubAdmin">ADMIN</span>':'')+'</div>'+
        '<div class="hubSub">ID: '+esc(p.id||'guest')+' / '+esc(p.title||'')+(p.isGuest?' / ゲスト（セーブされません）':'')+'</div>'+
        '<div class="hubXp"><span>Lv'+(p.level||1)+'</span><div class="hubXpBar"><i style="width:'+xpPct+'%"></i></div>'+
        '<span class="hubSub">XP '+(p.xpInLevel||0)+' / '+(p.xpNeed||100)+'</span></div>'+
      '</div>'+
      '<div class="hubCurrencies">'+curHtml('coin',p.coins)+curHtml('gem',p.gems)+curHtml('shard',p.shards)+'</div>'+
      '<button class="btn" data-hub="profile">プロフィール</button>'+
    '</section>'+
    (recent.length?'<section class="hubRecent"><h3>最近プレイしたゲーム</h3><div class="hubRecentRow">'+
      recent.map(g=>'<button class="hubRecentChip" style="--acc:'+g.accent+'" data-play="'+g.id+'">'+
        pfIcon(g.id)+esc(g.title)+'</button>').join('')+'</div></section>':'')+
    '<section class="hubGames">'+games.map(g=>
      '<article class="hubCard" style="--acc:'+g.accent+'">'+
        '<div class="hubCardArt">'+pfIcon(g.id,'huge')+'<div class="hubCardGlow"></div></div>'+
        '<h2>'+esc(g.title)+'</h2><div class="hubCardSub">'+esc(g.sub)+'</div>'+
        '<p>'+esc(g.desc)+'</p>'+
        '<div class="hubCardStats">'+esc(pfStatsLine(g.id))+'</div>'+
        '<button class="btn primary big hubPlay" data-play="'+g.id+'">プレイ</button>'+
      '</article>').join('')+
    '</section>'+
    '<section class="hubCols">'+
      '<div class="hubBox"><h3>フレンド</h3>'+hubFriendsHtml(hd)+'</div>'+
      '<div class="hubBox"><h3>ランキング（DEFENSE）</h3>'+hubRankingHtml((hd.rankings||{}).defense,'Wave')+'</div>'+
      '<div class="hubBox"><h3>お知らせ</h3>'+hubNotifyHtml(pf)+'</div>'+
    '</section>'+
    '<footer class="hubFoot">NEON Ver.1.0 / 共通アカウントで全ゲームの通貨・レベル・実績がつながります</footer>'+
  '</div>';
  $('hubScr').querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>{SE.click();pfLaunch(b.dataset.play);});
  $('hubScr').querySelectorAll('[data-hub]').forEach(b=>b.onclick=()=>{SE.click();hubAction(b.dataset.hub);});
  bindHubFriendButtons($('hubScr'));
}
function hubFriendsHtml(hd){
  const fr=hd.friends||[],req=hd.reqIn||[];
  if(!fr.length&&!req.length)
    return '<p class="hubSub">まだフレンドがいません。「フレンド」からIDで申請できます。</p>';
  return req.map(f=>'<div class="hubRow"><span>'+pfIcon(f.icon)+esc(f.displayName)+
      ' <small>申請中</small></span><span><button class="btn small primary" data-faccept="'+esc(f.id)+'">承認</button> '+
      '<button class="btn small" data-fdecline="'+esc(f.id)+'">拒否</button></span></div>').join('')+
    fr.map(f=>'<div class="hubRow"><span><i class="pfDot '+(f.online?'on':'')+'"></i>'+pfIcon(f.icon)+
      esc(f.displayName)+' <small>Lv'+f.level+(f.online?' / オンライン':' / オフライン')+'</small></span></div>').join('');
}
function hubRankingHtml(list,unit){
  if(!list||!list.length)return '<p class="hubSub">まだ記録がありません。最初の記録を作ろう。</p>';
  return list.slice(0,5).map((r,i)=>'<div class="hubRow"><span>'+(i+1)+'. '+pfIcon(r.icon)+
    esc(r.displayName)+'</span><b>'+fmt(r.score)+' '+unit+'</b></div>').join('');
}
function hubNotifyHtml(pf){
  const list=(pf.notifications||[]).slice(0,5);
  if(!list.length)return '<p class="hubSub">新しいお知らせはありません。</p>';
  return list.map(n=>'<div class="hubRow"><span>'+(n.read?'':'<b class="hubBadge">NEW</b> ')+esc(n.text)+'</span></div>').join('');
}
function bindHubFriendButtons(root){
  root.querySelectorAll('[data-faccept]').forEach(b=>b.onclick=()=>pfFriendRespond(b.dataset.faccept,true));
  root.querySelectorAll('[data-fdecline]').forEach(b=>b.onclick=()=>pfFriendRespond(b.dataset.fdecline,false));
  root.querySelectorAll('[data-fremove]').forEach(b=>b.onclick=()=>{
    emitCb('pfFriendRemove',{id:b.dataset.fremove}).then(res=>{
      if(res&&res.ok){PF.hubData=res;S.profile=res.profile;renderHub();hubAction('friends');}});});
}
function pfFriendRespond(id,accept){
  emitCb('pfFriendRespond',{id:id,accept:accept}).then(res=>{
    if(res&&res.ok){PF.hubData=res;S.profile=res.profile;updateProfileUI();renderHub();
      toast(accept?'フレンドになった！':'申請を拒否した');}
    else toast((res&&res.error)||'失敗した');
  });
}
function hubAction(kind){
  if(kind==='settings'){openPanel('settings');return;}
  if(kind==='profile'){openPanel('profile');return;}
  if(kind==='notify'){
    const pf=S.profile.platform||{notifications:[]};
    showSimpleModal('通知',(pf.notifications||[]).length
      ? pf.notifications.map(n=>'<div class="hubRow"><span>'+esc(n.text)+'</span><small>'+
        new Date(n.at).toLocaleString('ja-JP')+'</small></div>').join('')
      : 'お知らせはありません。');
    emitCb('pfNotifyRead',{}).then(res=>{if(res&&res.ok){S.profile=res.profile;renderHub();}});
    return;
  }
  if(kind==='icon'){
    const icons=(S.profile.platform&&S.profile.platform.icons)||['bolt'];
    showSimpleModal('アイコン変更','<div class="pfIconPick">'+icons.map(i=>
      '<button class="pfIconBtn" data-icon="'+i+'">'+pfIcon(i,'big')+'</button>').join('')+'</div>');
    document.querySelectorAll('[data-icon]').forEach(b=>b.onclick=()=>{
      emitCb('pfSetIcon',{icon:b.dataset.icon}).then(res=>{
        if(res&&res.ok){S.profile=res.profile;closeModal();renderHub();}});});
    return;
  }
  if(kind==='friends'){
    const hd=PF.hubData||{};
    showSimpleModal('フレンド',
      '<div class="hubRow"><input id="pfFriendId" class="inp" placeholder="相手のプレイヤーID" maxlength="16">'+
      '<button class="btn primary" id="pfFriendSend">申請</button></div>'+
      '<h4>申請が届いている</h4>'+hubFriendsHtml({friends:[],reqIn:hd.reqIn||[]})+
      '<h4>フレンド一覧</h4>'+((hd.friends||[]).length
        ? hd.friends.map(f=>'<div class="hubRow"><span><i class="pfDot '+(f.online?'on':'')+'"></i>'+
          pfIcon(f.icon)+esc(f.displayName)+' <small>'+esc(f.id)+' / Lv'+f.level+'</small></span>'+
          '<button class="btn small danger" data-fremove="'+esc(f.id)+'">解除</button></div>').join('')
        : '<p class="hubSub">まだフレンドがいません。</p>')+
      ((hd.reqOut||[]).length?'<h4>申請中</h4>'+hd.reqOut.map(f=>
        '<div class="hubRow"><span>'+esc(f.displayName)+' <small>'+esc(f.id)+'</small></span></div>').join(''):''));
    bindHubFriendButtons(document);
    const send=$('pfFriendSend');
    if(send)send.onclick=()=>{
      const id=$('pfFriendId').value.trim();
      if(!id)return;
      emitCb('pfFriendRequest',{id:id}).then(res=>{
        if(res&&res.ok){PF.hubData=res;S.profile=res.profile;closeModal();renderHub();toast('フレンド申請を送った');}
        else toast((res&&res.error)||'申請できなかった');});
    };
    return;
  }
  if(kind==='ranking'){
    const hd=PF.hubData||{rankings:{}};
    const tabs=[['defense','DEFENSE'],['run','RUN'],['arena','ARENA'],['strike','STRIKE']];
    showSimpleModal('ランキング',tabs.map(([g,label])=>
      '<h4>'+label+'</h4>'+hubRankingHtml((hd.rankings||{})[g],g==='defense'?'Wave':g==='run'?'点':'')).join(''));
    return;
  }
  if(kind==='ach'){
    const pf=S.profile.platform||{achievements:[]};
    showSimpleModal('実績・称号',
      '<p class="hubSub">現在の称号: <b>'+esc(S.profile.title||'')+'</b>（変更はプロフィール画面）</p>'+
      (pf.achievements||[]).map(a=>'<div class="hubRow"><span><b>'+esc(a.name)+'</b><br><small>'+
        esc(a.desc)+'（'+fmt(a.progress)+' / '+fmt(a.target)+'）</small></span>'+
        (a.claimed?'<span class="hubSub">受取済み</span>'
          :a.earned?'<button class="btn small primary" data-pfach="'+a.id+'">受け取る</button>'
          :'<span class="hubSub">未達成</span>')+'</div>').join(''));
    document.querySelectorAll('[data-pfach]').forEach(b=>b.onclick=()=>{
      emitCb('pfClaimAch',{id:b.dataset.pfach}).then(res=>{
        if(res&&res.ok){S.profile=res.profile;updateProfileUI();closeModal();renderHub();
          toast('実績報酬を受け取った');SE.coin();}
        else toast((res&&res.error)||'受け取れなかった');});});
    return;
  }
}
function pfLaunch(game){
  emitCb('pfPlay',{game:game}).then(res=>{if(res&&res.ok&&res.profile){S.profile=res.profile;updateProfileUI();}});
  if(game==='defense'){
    $('hubScr').classList.add('hidden');
    S.mode='lobby';
    showDefenseHud();
    $('modeSub').textContent='ロビー';
    buildLobby();
    if(AudioSys.ctx)startBgm('lobby');
    toast('NEON DEFENSEへようこそ');
    return;
  }
  pfOpenGame(game);
}
$('hubBtn').addEventListener('click',()=>{SE.click();showHub();});

/* ===== ゲーム共通シェル（タイトル/チュートリアル/本編/結果/報酬） ===== */
function pfOpenGame(game){
  PF.game=game;PF.ended=null;PF.state=null;PF.prevState=null;
  $('hubScr').classList.add('hidden');
  hideGameHud();
  const scr=$('pfScr');scr.classList.remove('hidden');
  const g=pfGames().find(x=>x.id===game);
  scr.style.setProperty('--acc',g?g.accent:'#22d3ee');
  if(AudioSys.ctx)startBgm(game==='run'?'run':game==='arena'?'arena':'strike');
  if(game==='run')runTitle();
  else pfVersusTitle(game);
}
function pfCloseGame(silent){
  if(PF.inputTimer){clearInterval(PF.inputTimer);PF.inputTimer=null;}
  if(PF.raf){cancelAnimationFrame(PF.raf);PF.raf=0;}
  if(PF.room&&S.socket)S.socket.emit('pfRoomLeave',{});
  PF.room=null;PF.state=null;PF.run=null;
  if(document.pointerLockElement)document.exitPointerLock();
  $('pfScr').classList.add('hidden');$('pfScr').innerHTML='';
  if(!silent)showHub();
}
function pfShell(title,bodyHtml){
  $('pfScr').innerHTML='<div class="pfShell"><header class="pfHead">'+
    '<button class="btn small" id="pfBack">NEON HUBへ</button>'+
    '<div class="pfTitle">'+esc(title)+'</div>'+
    '<span class="hubLatency" id="pfLatency2">'+(PF.latency!=null?'遅延 '+PF.latency+'ms':'')+'</span></header>'+
    '<div class="pfBody">'+bodyHtml+'</div></div>';
  $('pfBack').onclick=()=>{SE.click();pfCloseGame();};
}
function pfResultHtml(title,rows,reward){
  return '<div class="pfResult"><h2>'+esc(title)+'</h2>'+
    rows.map(r=>'<div class="hubRow"><span>'+esc(r[0])+'</span><b>'+esc(r[1])+'</b></div>').join('')+
    (reward?'<div class="pfReward"><h3>報酬</h3>'+curHtml('coin',reward.coins||0,true)+
      (reward.gems?curHtml('gem',reward.gems,true):'')+(reward.xp?curHtml('xp',reward.xp,true):'')+'</div>':'')+
    '<div class="pfBtnRow"><button class="btn primary big" id="pfAgain">もう一度</button>'+
    '<button class="btn big" id="pfHome">NEON HUBへ</button></div></div>';
}
function bindResult(againFn){
  const a=$('pfAgain'),h=$('pfHome');
  if(a)a.onclick=()=>{SE.click();againFn();};
  if(h)h.onclick=()=>{SE.click();pfCloseGame();};
}

/* ================= NEON RUN ================= */
function runTitle(){
  const pf=S.profile.platform;
  pfShell('NEON RUN',
    '<div class="pfTitleScr">'+pfIcon('run','huge')+
    '<h1>NEON RUN</h1><p>障害物と敵ドローンを避けて走り続けよう。コインとアイテムを集めるほどスコアが伸びる。</p>'+
    '<div class="pfHow"><h3>遊び方</h3><ul>'+
    '<li>PC: ←→ / A・D でレーン移動、スペース / ↑ でジャンプ、↓ でスライディング</li>'+
    '<li>スマホ: 左右スワイプでレーン移動、上スワイプ / タップでジャンプ、下スワイプでスライディング</li>'+
    '<li>アイテム: 磁石（コイン吸引）、シールド（1回守る）、ブースト（加速＋無敵）</li>'+
    '<li>45秒ごとにボスイベント「レーザーゲート」が来る。光るレーンを避けよう</li>'+
    '<li>障害物のすぐ横をすり抜けると「ニアミス」ボーナス。コインを連続で取るとコンボでスコアアップ</li>'+
    '<li>ぶつかると終了。スコアとコインで共通通貨とXPがもらえる</li></ul></div>'+
    '<div class="hubCardStats">ベスト '+fmt(pf.run.bestScore)+' / 最長 '+pf.run.bestTime+'秒 / '+pf.run.plays+'回プレイ</div>'+
    '<button class="btn primary big" id="runStart">スタート</button></div>');
  $('runStart').onclick=()=>{SE.click();runStart();};
}
function runStart(){
  emitCb('runStart',{}).then(res=>{
    if(!res||!res.ok){toast((res&&res.error)||'開始できなかった');return;}
    pfShell('NEON RUN','<div class="pfStage"><canvas id="pfCanvas"></canvas>'+
      '<div class="pfHud" id="runHud"></div></div>');
    const cv=$('pfCanvas');
    const R=PF.run={seed:res.seed,sessionId:res.sessionId,t:0,dist:0,speed:14,lane:1,x:1,y:0,vy:0,
      sliding:0,score:0,coins:0,shield:false,magnet:0,boost:0,dead:false,last:performance.now(),
      ents:[],spawnT:0,bossT:45,boss:null,shake:0,flash:0,
      combo:0,comboT:0,nearMiss:0,popups:[],particles:[],best:(res.best&&res.best.score)||0,
      recordShown:false,milestone:1000,fovK:0,lean:0};
    R.popup=(text,col,big)=>{R.popups.push({text:text,col:col||'#fff',big:!!big,age:0});};
    R.burst=(lane,z,col,n)=>{if(!fxOn())return;
      const count=Math.round((n||10)*fxScale());
      for(let i=0;i<count;i++)R.particles.push({lane:lane+(Math.random()-0.5)*0.5,
        z:z,y:0.7+Math.random()*0.7,vx:(Math.random()-0.5)*2.4,vy:1+Math.random()*2.4,
        age:0,life:0.5+Math.random()*0.4,col:col});};
    let rngState=res.seed||1;
    const rnd=()=>{rngState=(rngState*1103515245+12345)%2147483648;return rngState/2147483648;};
    R.rnd=rnd;
    const moveLane=d=>{if(!R.dead){R.lane=clamp(R.lane+d,0,2);SE.tick();}};
    const jump=()=>{if(R.dead)return;if(R.y<=0.01){R.vy=8.6;R.sliding=0;SE.jump();}else R.jumpBuf=0.16;};
    const slide=()=>{if(!R.dead){R.sliding=0.55;if(R.y>0)R.vy=-14;}};
    R.keyHandler=e=>{
      if(PF.game!=='run')return;
      if(e.code==='ArrowLeft'||e.code==='KeyA')moveLane(-1);
      else if(e.code==='ArrowRight'||e.code==='KeyD')moveLane(1);
      else if(e.code==='ArrowUp'||e.code==='KeyW'||e.code==='Space'){e.preventDefault();jump();}
      else if(e.code==='ArrowDown'||e.code==='KeyS')slide();
    };
    addEventListener('keydown',R.keyHandler);
    /* Swipe fires as soon as it crosses the threshold (not on release),
       which removes a whole finger-lift of input lag. Tap still jumps. */
    let touchStart=null,swipeDone=false;
    const swipe=(dx,dy)=>{
      if(Math.abs(dx)>Math.abs(dy))moveLane(dx>0?1:-1);
      else if(dy<0)jump();else slide();
    };
    cv.addEventListener('touchstart',e=>{touchStart=e.changedTouches[0];swipeDone=false;},{passive:true});
    cv.addEventListener('touchmove',e=>{
      if(!touchStart||swipeDone)return;
      const t=e.changedTouches[0],dx=t.clientX-touchStart.clientX,dy=t.clientY-touchStart.clientY;
      if(Math.max(Math.abs(dx),Math.abs(dy))>=24){swipe(dx,dy);swipeDone=true;}
    },{passive:true});
    cv.addEventListener('touchend',e=>{
      if(!touchStart)return;
      if(!swipeDone){
        const t=e.changedTouches[0],dx=t.clientX-touchStart.clientX,dy=t.clientY-touchStart.clientY;
        if(Math.abs(dx)<24&&Math.abs(dy)<24)jump();else swipe(dx,dy);
      }
      touchStart=null;
    },{passive:true});
    const loop=()=>{
      if(PF.game!=='run'||!PF.run)return;
      PF.raf=requestAnimationFrame(loop);
      const nowMs=performance.now();
      const dt=Math.min(0.05,(nowMs-R.last)/1000);R.last=nowMs;
      if(!R.dead)runUpdate(R,dt);
      runDraw(cv,R);
      const hud=$('runHud');
      if(hud)hud.innerHTML='<span>SCORE '+fmt(R.score)+'</span><span>'+Math.floor(R.t)+'秒</span>'+
        '<span>'+curHtml('coin',R.coins)+'</span>'+
        (R.combo>=3?'<span class="pfTag combo">'+R.combo+'コンボ</span>':'')+
        (R.nearMiss?'<span class="pfTag">ニアミス '+R.nearMiss+'</span>':'')+
        (R.shield?'<span class="pfTag">シールド</span>':'')+
        (R.magnet>0?'<span class="pfTag">磁石</span>':'')+
        (R.boost>0?'<span class="pfTag">ブースト</span>':'')+
        (R.boss?'<span class="pfTag danger">レーザーゲート接近</span>':'');
    };
    loop();
  });
}
function runSpawn(R){
  const rnd=R.rnd,lane=Math.floor(rnd()*3),roll=rnd();
  const z=90;
  if(roll<0.42)R.ents.push({kind:'block',lane:lane,z:z,h:1});
  else if(roll<0.58)R.ents.push({kind:'bar',lane:lane,z:z,h:0.55}); /* ジャンプで越える */
  else if(roll<0.72)R.ents.push({kind:'drone',lane:lane,z:z,h:1.35}); /* スライディングで避ける */
  else if(roll<0.9){for(let i=0;i<5;i++)R.ents.push({kind:'coin',lane:lane,z:z+i*3.2,h:0.7});}
  else R.ents.push({kind:['magnet','shield','boost'][Math.floor(rnd()*3)],lane:lane,z:z,h:0.8});
}
function runUpdate(R,dt){
  R.t+=dt;
  R.comboT-=dt;if(R.comboT<=0)R.combo=0;
  R.fovK+=((clamp((R.speed-14)/30,0,1)+(R.boost>0?0.45:0))-R.fovK)*Math.min(1,dt*3);
  R.lean+=((R.lane-R.x)*0.5-R.lean)*Math.min(1,dt*8);
  for(const pp of R.popups)pp.age+=dt;
  R.popups=R.popups.filter(pp=>pp.age<1.15);
  for(const pt of R.particles){pt.age+=dt;pt.lane+=pt.vx*dt;pt.y+=pt.vy*dt;pt.vy-=6*dt;pt.z-=R.speed*dt*0.35;}
  R.particles=R.particles.filter(pt=>pt.age<pt.life);
  if(R.best>0&&!R.recordShown&&R.score>R.best){
    R.recordShown=true;R.popup('自己ベスト更新中！','#facc15',true);SE.waveClear();}
  if(R.score>=R.milestone){R.popup(fmt(R.milestone)+'点突破！','#67e8f9',true);
    SE.combo(R.milestone/100);R.milestone+=1000;}
  /* 走行トレイル粒子 */
  if(fxOn()&&Math.random()<fxScale()*0.9)
    R.particles.push({lane:R.x+(Math.random()-0.5)*0.24,z:0.4,y:0.12,
      vx:0,vy:0.4,age:0,life:0.4,col:R.boost>0?'#facc15':'#22d3ee'});
  R.speed=14+Math.min(22,R.t*0.32)+(R.boost>0?9:0);
  R.dist+=R.speed*dt;
  R.score+=Math.floor(R.speed*dt*4)+(R.boost>0?2:0);
  R.x+=(R.lane-R.x)*Math.min(1,dt*11);
  R.jumpBuf=Math.max(0,(R.jumpBuf||0)-dt);
  if(R.y>0||R.vy>0){R.y+=R.vy*dt;R.vy-=24*dt;
    if(R.y<=0){R.y=0;R.vy=0;
      if(R.jumpBuf>0){R.jumpBuf=0;R.vy=8.6;R.sliding=0;SE.jump();}}}
  R.sliding=Math.max(0,R.sliding-dt);
  R.magnet=Math.max(0,R.magnet-dt);R.boost=Math.max(0,R.boost-dt);
  R.spawnT-=dt;
  if(R.spawnT<=0){runSpawn(R);R.spawnT=Math.max(0.42,1.05-R.t*0.008)*(0.75+R.rnd()*0.6);}
  R.bossT-=dt;
  if(R.bossT<=0&&!R.boss){R.boss={lane:Math.floor(R.rnd()*3),z:95};SE.bossWarn();toast('レーザーゲート接近！光るレーンを避けろ');}
  if(R.boss){
    R.boss.z-=R.speed*dt;
    if(R.boss.z<1.2&&R.boss.z>-1.2&&Math.round(R.x)===R.boss.lane&&R.boost<=0)runHit(R);
    if(R.boss.z<-4){R.boss=null;R.bossT=45;R.score+=500;SE.waveClear();
      R.popup('ゲート突破 +500','#67e8f9',true);toast('ゲート突破！ +500');}
  }
  for(const e of R.ents){
    const prevZ=e.z;
    e.z-=R.speed*dt;
    /* ニアミス: 障害物が真横/頭上/足元をすり抜けた瞬間 */
    if(!e.done&&!e.nearChecked&&prevZ>0&&e.z<=0&&
       ['block','bar','drone'].includes(e.kind)&&R.boost<=0){
      e.nearChecked=true;
      const dx=Math.abs(e.lane-R.x);
      const grazed=(dx>0.5&&dx<1.08)||
        (dx<=0.5&&((e.kind==='bar'&&R.y>=0.75&&R.y<1.5)||
                    (e.kind==='drone'&&R.sliding>0)));
      if(grazed){R.nearMiss++;R.combo+=2;R.comboT=2.5;R.score+=50;
        R.popup('ニアミス +50','#f9a8d4');SE.whoosh();R.burst(R.x,0,'#f9a8d4',8);}
    }
    if(e.kind==='coin'&&R.magnet>0&&e.z<14)e.lane+=(R.x-e.lane)*dt*5;
    if(e.z<1.1&&e.z>-1.1&&Math.abs(e.lane-R.x)<0.55&&!e.done){
      e.done=true;
      if(e.kind==='coin'){R.coins++;R.combo++;R.comboT=2.5;
        const gain=25+Math.min(R.combo,20)*2;R.score+=gain;
        SE.coinCombo(R.combo);R.burst(e.lane,0,'#ffd23e',7);
        if(R.combo>0&&R.combo%10===0){R.popup(R.combo+'コンボ！','#facc15',true);SE.combo(R.combo);}}
      else if(e.kind==='magnet'){R.magnet=8;SE.drop();R.popup('磁石！','#f472b6',true);
        R.burst(e.lane,0,'#f472b6',16);toast('磁石！コインを引き寄せる');}
      else if(e.kind==='shield'){R.shield=true;SE.drop();R.popup('シールド！','#22d3ee',true);
        R.burst(e.lane,0,'#22d3ee',16);toast('シールド装備');}
      else if(e.kind==='boost'){R.boost=4;SE.gacha();R.popup('ブースト！','#facc15',true);
        R.burst(e.lane,0,'#facc15',22);SE.dash();toast('ブースト！無敵加速');}
      else if(e.kind==='bar'){if(R.y<0.75&&R.boost<=0)runHit(R);}
      else if(e.kind==='drone'){if(R.sliding<=0&&R.y<0.4&&R.boost<=0)runHit(R);}
      else if(R.boost<=0)runHit(R);
      else {R.score+=100;SE.boom();}
    }
  }
  R.ents=R.ents.filter(e=>e.z>-6&&!e.done);
  R.shake=Math.max(0,R.shake-dt*3);R.flash=Math.max(0,R.flash-dt*4);
}
function runHit(R){
  if(R.dead)return;
  if(R.shield){R.shield=false;R.shake=0.5;SE.shield?SE.shield():SE.boom();toast('シールドが守った！');return;}
  R.dead=true;R.shake=1;SE.boom();SE.defeat();
  removeEventListener('keydown',R.keyHandler);
  setTimeout(()=>runFinish(R),900);
}
function runFinish(R){
  emitCb('runFinish',{sessionId:R.sessionId,score:Math.floor(R.score),
    time:Math.floor(R.t),coins:R.coins}).then(res=>{
    if(!res||!res.ok){toast((res&&res.error)||'記録できなかった');pfCloseGame();return;}
    if(res.profile){S.profile=res.profile;updateProfileUI();}
    const r=res.result;
    pfShell('NEON RUN',pfResultHtml(r.isRecord?'自己ベスト更新！':'ラン終了',[
      ['スコア',fmt(r.score)],['生存時間',r.time+'秒'],['集めたコイン',r.coinsCollected+'枚'],
      ['ベストスコア',fmt(r.bestScore)],['最長生存',r.bestTime+'秒'],
    ],res.reward));
    SE.coin();
    bindResult(()=>runStart());
  });
}
function runDraw(cv,R){
  const stage=cv.parentElement;
  const W=stage.clientWidth,H=stage.clientHeight;
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  const c=cv.getContext('2d');
  const horizon=H*(0.34-0.045*R.fovK),cx=W/2+(R.x-1)*-W*0.012;
  const grad=c.createLinearGradient(0,0,0,H);
  grad.addColorStop(0,'#04061a');grad.addColorStop(0.38,'#0d173c');
  grad.addColorStop(0.62,'#1c1444');grad.addColorStop(1,'#0a0f2c');
  c.fillStyle=grad;c.fillRect(0,0,W,H);
  /* stars (twinkle) + moon with halo */
  for(let i=0;i<90;i++){
    const sx=(i*137)%W,sy=(i*89)%(H*0.42);
    c.globalAlpha=0.35+0.55*Math.abs(Math.sin(R.t*1.4+i));
    c.fillStyle=i%5?'#cfe9ff':'#f9a8d4';c.fillRect(sx,sy,i%7?2:3,i%7?2:3);
  }
  c.globalAlpha=1;
  const moonX=W*0.83,moonY=H*0.15;
  const halo=c.createRadialGradient(moonX,moonY,8,moonX,moonY,86);
  halo.addColorStop(0,'rgba(165,243,252,.34)');halo.addColorStop(1,'rgba(165,243,252,0)');
  c.fillStyle=halo;c.beginPath();c.arc(moonX,moonY,86,0,7);c.fill();
  c.beginPath();c.arc(moonX,moonY,25,0,7);c.fillStyle='#e8f4ff';c.fill();
  c.beginPath();c.arc(moonX-11,moonY-5,21,0,7);c.fillStyle='#0b1233';c.fill();
  const laneX=(lane,z)=>cx+(lane-1)*(W*(0.16+0.035*R.fovK))*(18/(18+z))+(R.x-1)*-W*0.02;
  const projY=z=>horizon+(H-horizon)*(18/(18+z))*0.92;
  const scale=z=>18/(18+z);
  const hGlow=c.createLinearGradient(0,horizon-70,0,horizon+26);
  hGlow.addColorStop(0,'rgba(56,120,220,0)');hGlow.addColorStop(0.72,'rgba(76,110,230,.34)');
  hGlow.addColorStop(1,'rgba(167,139,250,.20)');
  c.fillStyle=hGlow;c.fillRect(0,horizon-70,W,96);
  /* city skyline both sides, parallax by distance travelled */
  for(const side of[-1,1]){
    for(let i=0;i<9;i++){
      const z=((i*13-(R.dist*0.55%13))+117)%117;
      const s=scale(z),bx=laneX(side<0?-1.55:3.55,z),by=projY(z);
      const bw=W*0.11*s+8,bh=H*(0.30+((i*37)%10)*0.022)*s+10;
      c.fillStyle=side<0?'rgba(26,40,88,.95)':'rgba(38,28,88,.95)';
      c.fillRect(bx-bw/2,by-bh,bw,bh);
      c.strokeStyle=side<0?'rgba(34,211,238,.35)':'rgba(167,139,250,.35)';
      c.lineWidth=1;c.strokeRect(bx-bw/2,by-bh,bw,bh);
      c.fillStyle='rgba(253,230,138,.85)';
      const rows=Math.max(1,Math.floor(bh/16)),cols=Math.max(1,Math.floor(bw/13));
      for(let wy=0;wy<rows;wy++)for(let wx=0;wx<cols;wx++){
        if(((i+1)*(wx+3)*(wy+5))%4===0)continue;
        c.globalAlpha=0.55+(((i*7+wx*3+wy)%5)/9);
        c.fillRect(bx-bw/2+5+wx*13,by-bh+7+wy*16,5,7);
      }
      c.globalAlpha=1;
      c.fillStyle=side<0?'#22d3ee':'#a78bfa';
      c.fillRect(bx-bw/2,by-bh,bw,2.5);
    }
  }
  /* ground shoulders */
  c.fillStyle='rgba(8,13,34,.92)';
  c.beginPath();c.moveTo(0,H);c.lineTo(laneX(-0.7,0),H);c.lineTo(laneX(-0.7,90),horizon);
  c.lineTo(0,horizon);c.closePath();c.fill();
  c.beginPath();c.moveTo(W,H);c.lineTo(laneX(2.7,0),H);c.lineTo(laneX(2.7,90),horizon);
  c.lineTo(W,horizon);c.closePath();c.fill();
  /* road surface with centre sheen */
  c.beginPath();
  c.moveTo(laneX(-0.7,0),H);c.lineTo(laneX(-0.7,90),horizon);
  c.lineTo(laneX(2.7,90),horizon);c.lineTo(laneX(2.7,0),H);c.closePath();
  const roadGrad=c.createLinearGradient(0,horizon,0,H);
  roadGrad.addColorStop(0,'#131c42');roadGrad.addColorStop(0.55,'#0d1738');
  roadGrad.addColorStop(1,'#16224e');
  c.fillStyle=roadGrad;c.fill();
  /* moving lane dashes */
  for(const l of[0.5,1.5]){
    for(let i=0;i<11;i++){
      const z=((i*9-(R.dist%9))+99)%99,s=scale(z);
      c.strokeStyle='rgba(165,243,252,'+(0.16+0.5*s)+')';
      c.lineWidth=Math.max(1.5,5*s);
      c.beginPath();c.moveTo(laneX(l,z),projY(z));c.lineTo(laneX(l,z+3.4),projY(z+3.4));c.stroke();
    }
  }
  /* glowing road edges + light posts rushing past */
  for(const l of[-0.7,2.7]){
    c.strokeStyle=l<0?'rgba(34,211,238,.95)':'rgba(167,139,250,.95)';
    c.lineWidth=3.5;c.shadowColor=c.strokeStyle;c.shadowBlur=12;
    c.beginPath();c.moveTo(laneX(l,0),H);c.lineTo(laneX(l,90),horizon);c.stroke();
    c.shadowBlur=0;
    for(let i=0;i<7;i++){
      const z=((i*15-(R.dist%15))+105)%105,s=scale(z);
      const x=laneX(l,z),y=projY(z),ph=H*0.20*s;
      c.strokeStyle='rgba(148,197,255,.75)';c.lineWidth=Math.max(1.5,4*s);
      c.beginPath();c.moveTo(x,y);c.lineTo(x,y-ph);c.stroke();
      c.fillStyle=l<0?'#67e8f9':'#c4b5fd';c.shadowColor=c.fillStyle;c.shadowBlur=14*s+3;
      c.beginPath();c.arc(x,y-ph,Math.max(2,6*s),0,7);c.fill();c.shadowBlur=0;
    }
  }
  /* cross seams for speed */
  c.strokeStyle='rgba(129,140,248,.30)';c.lineWidth=2;
  for(let i=0;i<12;i++){
    const z=((i*8-(R.dist%8))+96)%96;
    c.beginPath();c.moveTo(laneX(-0.7,z),projY(z));c.lineTo(laneX(2.7,z),projY(z));c.stroke();
  }
  /* speed lines */
  if(fxOn()&&R.fovK>0.12){
    const n=Math.round((10+R.fovK*26)*fxScale());
    c.strokeStyle='rgba(165,243,252,'+(0.16+R.fovK*0.3)+')';c.lineWidth=2;
    for(let i=0;i<n;i++){
      const seed=(i*2654435761)%1000/1000;
      const ang=seed*Math.PI*2,rr=0.32+((seed*7+R.dist*0.045)%0.75);
      const x1=cx+Math.cos(ang)*W*rr,y1=H*0.46+Math.sin(ang)*H*rr;
      const len=26+R.fovK*90;
      c.beginPath();c.moveTo(x1,y1);
      c.lineTo(x1+Math.cos(ang)*len,y1+Math.sin(ang)*len*0.6);c.stroke();
    }
  }
  const ents=[...R.ents].sort((a,b)=>b.z-a.z);
  for(const e of ents){
    const x=laneX(e.lane,e.z),y=projY(e.z),s=scale(e.z);
    /* contact shadow */
    c.fillStyle='rgba(0,0,0,.38)';
    c.beginPath();c.ellipse(x,y+2,W*0.045*s+3,5*s+1.5,0,0,7);c.fill();
    if(e.kind==='coin'){
      const spin=Math.abs(Math.cos(R.t*5+e.z*0.4));
      const r=14*s,cy=y-32*s+Math.sin(R.t*3+e.z)*3*s;
      c.save();c.translate(x,cy);c.scale(Math.max(0.22,spin),1);
      c.beginPath();c.arc(0,0,r,0,7);
      const cg=c.createRadialGradient(-r*0.35,-r*0.35,r*0.15,0,0,r);
      cg.addColorStop(0,'#fef08a');cg.addColorStop(0.62,'#facc15');cg.addColorStop(1,'#b45309');
      c.fillStyle=cg;c.shadowColor='#facc15';c.shadowBlur=13*s+2;c.fill();c.shadowBlur=0;
      c.strokeStyle='#92400e';c.lineWidth=2.5*s;c.stroke();
      c.beginPath();c.arc(0,0,r*0.62,0,7);c.strokeStyle='rgba(146,64,14,.75)';c.stroke();
      c.fillStyle='#92400e';c.font='900 '+(r*0.95)+'px sans-serif';
      c.textAlign='center';c.textBaseline='middle';c.fillText('C',0,1);
      c.restore();
    }else if(e.kind==='block'){
      const w=W*0.13*s,h=H*0.24*s,dep=14*s;
      c.fillStyle='#1c1450'; /* side face */
      c.beginPath();c.moveTo(x+w/2,y);c.lineTo(x+w/2+dep,y-dep*0.6);
      c.lineTo(x+w/2+dep,y-h-dep*0.6);c.lineTo(x+w/2,y-h);c.closePath();c.fill();
      c.fillStyle='#43307e'; /* top face */
      c.beginPath();c.moveTo(x-w/2,y-h);c.lineTo(x-w/2+dep,y-h-dep*0.6);
      c.lineTo(x+w/2+dep,y-h-dep*0.6);c.lineTo(x+w/2,y-h);c.closePath();c.fill();
      const bg=c.createLinearGradient(x,y-h,x,y);
      bg.addColorStop(0,'#4c1d95');bg.addColorStop(1,'#241457');
      c.fillStyle=bg;c.fillRect(x-w/2,y-h,w,h);
      c.save();c.beginPath();c.rect(x-w/2,y-h,w,h);c.clip();
      c.fillStyle='rgba(244,114,182,.88)';
      for(let i=-2;i<7;i++){c.save();c.translate(x-w/2+i*w/4.4,y);
        c.rotate(-0.6);c.fillRect(0,-h,w/9,h*1.5);c.restore();}
      c.fillStyle='rgba(5,8,26,.42)';c.fillRect(x-w/2,y-h*0.34,w,h*0.34);
      c.restore();
      c.strokeStyle='#f472b6';c.lineWidth=Math.max(2,3.5*s);
      c.shadowColor='#ec4899';c.shadowBlur=10*s;c.strokeRect(x-w/2,y-h,w,h);c.shadowBlur=0;
      c.fillStyle='#fff';c.font='900 '+(30*s)+'px sans-serif';
      c.textAlign='center';c.textBaseline='middle';
      c.shadowColor='rgba(0,0,0,.8)';c.shadowBlur=6;
      c.fillText('!',x,y-h/2);c.shadowBlur=0;
    }else if(e.kind==='bar'){
      const w=W*0.13*s,top=y-58*s;
      c.strokeStyle='#0e7490';c.lineWidth=Math.max(3,7*s);c.lineCap='round';
      c.beginPath();c.moveTo(x-w/2+5*s,y);c.lineTo(x-w/2+5*s,top+12*s);
      c.moveTo(x+w/2-5*s,y);c.lineTo(x+w/2-5*s,top+12*s);c.stroke();
      const bg=c.createLinearGradient(x,top,x,top+30*s);
      bg.addColorStop(0,'#155e75');bg.addColorStop(1,'#083344');
      c.fillStyle=bg;
      c.beginPath();c.roundRect(x-w/2,top,w,30*s,7*s);c.fill();
      c.save();c.beginPath();c.roundRect(x-w/2,top,w,30*s,7*s);c.clip();
      c.fillStyle='rgba(103,232,249,.9)';
      for(let i=0;i<6;i+=2)c.fillRect(x-w/2+i*w/6,top,w/6,30*s);
      c.fillStyle='rgba(255,255,255,.20)';c.fillRect(x-w/2,top,w,8*s);
      c.restore();
      c.strokeStyle='#22d3ee';c.lineWidth=Math.max(2,3*s);
      c.shadowColor='#22d3ee';c.shadowBlur=10*s;
      c.beginPath();c.roundRect(x-w/2,top,w,30*s,7*s);c.stroke();c.shadowBlur=0;
    }else if(e.kind==='drone'){
      const yy=y-H*0.17*s+Math.sin(R.t*6+e.lane)*4*s;
      c.strokeStyle='rgba(196,181,253,.85)';c.lineWidth=Math.max(1.5,3*s);c.lineCap='round';
      const rot=Math.sin(R.t*46+e.lane)*16*s;
      for(const sd of[-1,1]){
        c.beginPath();c.moveTo(x+sd*24*s-rot,yy-15*s);c.lineTo(x+sd*24*s+rot,yy-15*s);c.stroke();
        c.beginPath();c.moveTo(x+sd*17*s,yy-6*s);c.lineTo(x+sd*24*s,yy-14*s);c.stroke();
      }
      const dg=c.createRadialGradient(x-8*s,yy-7*s,3,x,yy,30*s);
      dg.addColorStop(0,'#7c3aed');dg.addColorStop(1,'#2e1065');
      c.beginPath();c.ellipse(x,yy,28*s,16*s,0,0,7);c.fillStyle=dg;c.fill();
      c.strokeStyle='#a78bfa';c.lineWidth=Math.max(2,3*s);
      c.shadowColor='#8b5cf6';c.shadowBlur=12*s;c.stroke();c.shadowBlur=0;
      c.beginPath();c.arc(x,yy,8*s,0,7);c.fillStyle='#f43f5e';
      c.shadowColor='#f43f5e';c.shadowBlur=14*s;c.fill();c.shadowBlur=0;
      c.beginPath();c.arc(x-2.5*s,yy-2.5*s,2.6*s,0,7);c.fillStyle='#fff';c.fill();
      c.strokeStyle='rgba(244,63,94,.55)';c.lineWidth=Math.max(1.5,2.5*s);
      c.beginPath();c.moveTo(x-11*s,yy+13*s);c.lineTo(x-15*s,yy+24*s);
      c.moveTo(x+11*s,yy+13*s);c.lineTo(x+15*s,yy+24*s);c.stroke();
    }else{
      const col=e.kind==='magnet'?'#f472b6':e.kind==='shield'?'#22d3ee':'#facc15';
      const cy=y-44*s+Math.sin(R.t*3.4+e.z)*4*s;
      const pulse=1+Math.sin(R.t*5+e.z)*0.07;
      c.save();c.translate(x,cy);c.scale(pulse,pulse);
      c.beginPath();c.arc(0,0,21*s,0,7);
      const ig=c.createRadialGradient(-6*s,-7*s,3,0,0,21*s);
      ig.addColorStop(0,'rgba(30,41,82,.96)');ig.addColorStop(1,'rgba(5,8,26,.96)');
      c.fillStyle=ig;c.shadowColor=col;c.shadowBlur=16*s;c.fill();c.shadowBlur=0;
      c.strokeStyle=col;c.lineWidth=Math.max(2,4*s);c.stroke();
      c.strokeStyle=col;c.lineWidth=Math.max(2,4.5*s);c.lineCap='round';c.lineJoin='round';
      c.beginPath();
      if(e.kind==='magnet'){ /* horseshoe magnet */
        c.arc(0,-1*s,10*s,Math.PI,0);c.moveTo(-10*s,-1*s);c.lineTo(-10*s,10*s);
        c.moveTo(10*s,-1*s);c.lineTo(10*s,10*s);
      }else if(e.kind==='shield'){
        c.moveTo(0,-12*s);c.lineTo(10*s,-7*s);c.lineTo(10*s,2*s);
        c.quadraticCurveTo(10*s,10*s,0,13*s);c.quadraticCurveTo(-10*s,10*s,-10*s,2*s);
        c.lineTo(-10*s,-7*s);c.closePath();
      }else{ /* boost bolt */
        c.moveTo(3*s,-13*s);c.lineTo(-7*s,2*s);c.lineTo(0,2*s);
        c.lineTo(-3*s,13*s);c.lineTo(8*s,-3*s);c.lineTo(1*s,-3*s);c.closePath();
      }
      c.stroke();c.restore();
    }
  }
  if(R.boss){
    const z=R.boss.z,x=laneX(R.boss.lane,z),y=projY(z),s=scale(z);
    const w=W*0.15*s;
    const lg=c.createLinearGradient(x-w/2,0,x+w/2,0);
    lg.addColorStop(0,'rgba(244,63,94,.05)');lg.addColorStop(0.5,'rgba(244,63,94,.42)');
    lg.addColorStop(1,'rgba(244,63,94,.05)');
    c.fillStyle=lg;c.fillRect(x-w/2,horizon,w,y-horizon);
    c.strokeStyle='#fb7185';c.lineWidth=3;
    c.shadowColor='#f43f5e';c.shadowBlur=14;
    c.strokeRect(x-w/2,horizon,w,y-horizon);c.shadowBlur=0;
    c.fillStyle='rgba(5,8,26,.85)';
    c.beginPath();c.roundRect(x-46,horizon+8,92,26,8);c.fill();
    c.strokeStyle='#f43f5e';c.lineWidth=1.5;c.stroke();
    c.fillStyle='#fff';c.font='900 15px sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.fillText('LASER',x,horizon+22);
  }
  for(const pt of R.particles){
    const x=laneX(pt.lane,Math.max(0,pt.z)),y=projY(Math.max(0,pt.z))-pt.y*H*0.13*scale(Math.max(0,pt.z));
    c.globalAlpha=Math.max(0,1-pt.age/pt.life);
    c.fillStyle=pt.col;c.shadowColor=pt.col;c.shadowBlur=7;
    c.beginPath();c.arc(x,y,3.4*scale(Math.max(0,pt.z))+1,0,7);c.fill();
  }
  c.globalAlpha=1;c.shadowBlur=0;
  /* player: hooded runner with jacket, visor, shoes and shadow */
  const px=laneX(R.x,0),py=H*0.94-R.y*H*0.16;
  const air=R.y>0,bob=air?0:Math.abs(Math.sin(R.t*11))*7;
  const slide=R.sliding>0;
  c.fillStyle='rgba(0,0,0,.45)';
  c.beginPath();c.ellipse(px,H*0.945,44-(R.y*26),10-(R.y*4),0,0,7);c.fill();
  c.save();c.translate(px+(R.shake?(Math.random()-0.5)*14*R.shake:0),py-bob);
  c.rotate(R.lean*0.16);
  if(R.boost>0){c.shadowColor='#facc15';c.shadowBlur=28;}
  else if(R.shield){c.shadowColor='#22d3ee';c.shadowBlur=20;}
  const sw=air?9:Math.sin(R.t*11)*21;
  c.lineCap='round';c.lineJoin='round';
  if(slide){
    const jg=c.createLinearGradient(0,-40,0,0);
    jg.addColorStop(0,'#38bdf8');jg.addColorStop(1,'#0369a1');
    c.fillStyle=jg;c.beginPath();c.ellipse(-4,-20,46,19,-0.12,0,7);c.fill();
    c.strokeStyle='#f472b6';c.lineWidth=5;
    c.beginPath();c.moveTo(-40,-27);c.lineTo(26,-33);c.stroke();
    c.beginPath();c.arc(38,-34,16,0,7);c.fillStyle='#f2c9a4';c.fill();
    c.beginPath();c.arc(34,-40,16,Math.PI*0.95,Math.PI*1.95);c.fillStyle='#1e2a52';c.fill();
    c.strokeStyle='#164e8a';c.lineWidth=10;
    c.beginPath();c.moveTo(18,-12);c.lineTo(48,-4);c.stroke();
    c.fillStyle='#f8fafc';c.beginPath();c.ellipse(54,-4,11,6,0,0,7);c.fill();
  }else{
    /* legs + shoes */
    c.strokeStyle='#1d3a6e';c.lineWidth=12;
    c.beginPath();c.moveTo(-8,-30);c.lineTo(-8+sw*0.72,-13);c.lineTo(-8+sw,-2);c.stroke();
    c.beginPath();c.moveTo(8,-30);c.lineTo(8-sw*0.72,-13);c.lineTo(8-sw,-2);c.stroke();
    c.fillStyle='#f8fafc';
    c.beginPath();c.ellipse(-6+sw,-2,11,6,0,0,7);c.fill();
    c.beginPath();c.ellipse(10-sw,-2,11,6,0,0,7);c.fill();
    c.fillStyle='#f472b6';
    c.fillRect(-15+sw,-6,17,3.5);c.fillRect(1-sw,-6,17,3.5);
    /* arms */
    c.strokeStyle='#0284c7';c.lineWidth=10;
    c.beginPath();c.moveTo(-17,-68);c.lineTo(-29,-48-sw*0.42);c.stroke();
    c.beginPath();c.moveTo(17,-68);c.lineTo(29,-48+sw*0.42);c.stroke();
    c.fillStyle='#f2c9a4';
    c.beginPath();c.arc(-30,-46-sw*0.42,6.5,0,7);c.fill();
    c.beginPath();c.arc(30,-46+sw*0.42,6.5,0,7);c.fill();
    /* jacket torso */
    const jg=c.createLinearGradient(-22,-84,22,-24);
    jg.addColorStop(0,'#38bdf8');jg.addColorStop(0.55,'#0284c7');jg.addColorStop(1,'#075985');
    c.fillStyle=jg;
    c.beginPath();c.roundRect(-22,-84,44,60,17);c.fill();
    c.strokeStyle='rgba(165,243,252,.85)';c.lineWidth=2.5;c.stroke();
    c.strokeStyle='#f472b6';c.lineWidth=5;
    c.beginPath();c.moveTo(-21,-48);c.lineTo(21,-54);c.stroke();
    c.strokeStyle='rgba(255,255,255,.75)';c.lineWidth=3;
    c.beginPath();c.moveTo(0,-82);c.lineTo(0,-27);c.stroke();
    /* head: hair cap + visor band (seen from behind) */
    c.beginPath();c.arc(0,-100,17,0,7);c.fillStyle='#f2c9a4';c.fill();
    c.beginPath();c.arc(0,-104,17.5,Math.PI*0.92,Math.PI*2.08);c.fillStyle='#1e2a52';c.fill();
    c.fillStyle='#1e2a52';c.fillRect(-17,-106,34,13);
    c.fillStyle='#22d3ee';c.shadowColor='#22d3ee';c.shadowBlur=9;
    c.fillRect(-17,-97,34,4);c.shadowBlur=0;
  }
  c.restore();
  if(R.shield&&!slide){
    c.strokeStyle='rgba(103,232,249,.75)';c.lineWidth=2.5;
    c.shadowColor='#22d3ee';c.shadowBlur=14;
    c.beginPath();c.ellipse(px,py-bob-56,48,66,0,0,7);c.stroke();c.shadowBlur=0;
  }
  R.popups.forEach((pp,i)=>{
    const k=pp.age/1.15,yy=H*0.3-i*34-k*46;
    c.globalAlpha=k<0.75?1:1-(k-0.75)/0.25;
    c.fillStyle=pp.col;c.textAlign='center';c.textBaseline='middle';
    c.font='900 '+(pp.big?34:22)+'px sans-serif';
    c.shadowColor='rgba(0,0,0,.85)';c.shadowBlur=9;
    c.fillText(pp.text,cx,yy);c.shadowBlur=0;
  });
  c.globalAlpha=1;
  /* vignette */
  const vg=c.createRadialGradient(W/2,H/2,Math.min(W,H)*0.42,W/2,H/2,Math.max(W,H)*0.78);
  vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.42)');
  c.fillStyle=vg;c.fillRect(0,0,W,H);
  if(R.flash>0){c.fillStyle='rgba(244,63,94,'+(R.flash*0.3)+')';c.fillRect(0,0,W,H);}
}
/* ================= NEON ARENA / STRIKE 共通 ================= */
function pfVersusTitle(game){
  const isArena=game==='arena';
  const pf=S.profile.platform;
  const st=isArena?pf.arena2:pf.strike;
  pfShell(isArena?'NEON ARENA':'NEON STRIKE',
    '<div class="pfTitleScr">'+pfIcon(game,'huge')+
    '<h1>'+(isArena?'NEON ARENA':'NEON STRIKE')+'</h1>'+
    '<p>'+(isArena?'2〜4人のリアルタイム2D対戦。制限時間内に撃破数を競おう。'
      :'オンラインFPS。チーム対戦とデスマッチ、射撃練習場つき。')+'</p>'+
    '<div class="pfHow"><h3>遊び方</h3><ul>'+
    (isArena
      ?'<li>PC: WASD移動、マウスで照準、クリック長押しで射撃、1〜3で武器切替</li>'+
       '<li>スマホ: 左半分スティック移動、右半分を触って照準＋射撃</li>'+
       '<li>武器: ブラスター（速射）/ スキャッター（散弾）/ レールガン（高威力）</li>'+
       '<li>倒されても3秒で復活。終了時の順位と撃破数で報酬</li>'
      :'<li>PC: WASD移動、Spaceジャンプ、マウスで照準（画面クリックで照準固定）、左クリック射撃、右クリック長押しで照準（ADS）、Shiftダッシュ、Ctrl/Cスライディング、Rリロード、1〜4武器切替。感度はHUBの設定でPC/スマホ別・ADS倍率まで調整できます</li>'+
       '<li>スマホ: 左スティック移動、右ドラッグ照準、FIRE長押し射撃（押したままドラッグでも照準）、照準ボタンはタップでON/OFF、ジャンプ/ダッシュ/スライド/リロード/武器ボタン。横画面がおすすめ</li>'+
       '<li>武器: ライフル / SMG / スナイパー / ショットガン。頭に当てるとヘッドショットで大ダメージ、連続キルでコンボ表示</li>'+
       '<li>チーム対戦は味方を撃ってもダメージなし。倒されても3秒で復活</li>')+
    '</ul></div>'+
    '<div class="hubCardStats">レート '+st.rating+' / '+st.wins+'勝 '+st.losses+'敗 / '+
      st.kills+(isArena?'撃破':'キル')+' / '+st.plays+'戦</div>'+
    '<div class="pfBtnCol">'+
      '<button class="btn primary big" id="pfQuick">自動マッチング</button>'+
      '<div class="pfBtnRow"><button class="btn" id="pfCreate">ルーム作成</button>'+
      '<input id="pfRoomCode" class="inp pfCodeInp" placeholder="ルームコード" maxlength="6">'+
      '<button class="btn" id="pfJoin">コードで参加</button></div>'+
      (isArena
        ?'<button class="btn" id="pfPractice">CPUと練習（1人）</button>'
        :'<div class="pfBtnRow"><button class="btn" id="pfModeTeam">チーム対戦で作成</button>'+
         '<button class="btn" id="pfModeDm">デスマッチで作成</button>'+
         '<button class="btn" id="pfPractice">射撃練習場</button></div>')+
      '<div class="pfBtnRow"><label>マップ <select id="pfMapSel" class="inp pfSel">'+
        (isArena?'<option value="0">ネオンプラザ</option><option value="1">クロスゲート</option>'
                :'<option value="0">ネオンヤード</option><option value="1">リアクター</option>')+
      '</select></label></div>'+
    '</div></div>');
  const mapIdx=()=>Number(($('pfMapSel')||{}).value)||0;
  $('pfQuick').onclick=()=>{SE.click();pfEnterRoom(game,'pfQuickMatch',{game:game,mapIdx:mapIdx()});};
  $('pfCreate').onclick=()=>{SE.click();pfEnterRoom(game,'pfRoomCreate',{game:game,mapIdx:mapIdx()});};
  $('pfJoin').onclick=()=>{SE.click();
    pfEnterRoom(game,'pfRoomJoin',{game:game,code:$('pfRoomCode').value.trim()});};
  $('pfPractice').onclick=()=>{SE.click();
    pfEnterRoom(game,'pfRoomCreate',{game:game,practice:true,mapIdx:mapIdx()});};
  if(!isArena){
    $('pfModeTeam').onclick=()=>{SE.click();
      pfEnterRoom(game,'pfRoomCreate',{game:game,mode:'team',mapIdx:mapIdx()});};
    $('pfModeDm').onclick=()=>{SE.click();
      pfEnterRoom(game,'pfRoomCreate',{game:game,mode:'dm',mapIdx:mapIdx()});};
  }
}
function pfEnterRoom(game,event,payload){
  emitCb(event,payload).then(res=>{
    if(!res||!res.ok){toast((res&&res.error)||'ルームに入れなかった');SE.error();return;}
    PF.room={code:res.code,game:game,practice:res.practice,mode:res.mode,
      weapons:res.weapons,maps:res.maps};
    PF.state=res.state;PF.prevState=null;PF.stateAt=performance.now();PF.ended=null;
    const me0=res.state&&res.state.players.find(p=>p.sid===S.mySid);
    PF.initialAim=me0?me0.yaw:0;
    PF.pred=me0?pfPredInit(me0):null;PF.localShotAt=0;
    pfVersusStage(game);
    toast('ルーム '+res.code+(res.practice?'（練習）':''));
  });
}
function pfVersusStage(game){
  const isArena=game==='arena';
  pfShell(isArena?'NEON ARENA':'NEON STRIKE',
    '<div class="pfStage"><canvas id="pfCanvas"></canvas>'+
    '<div class="pfHud" id="pfHud"></div>'+
    '<div class="pfCross hidden" id="pfCross"></div>'+
    '<div class="pfHitmark hidden" id="pfHitmark"></div>'+
    '<div class="pfPopup hidden" id="pfPopup"></div>'+
    '<div class="pfHurt" id="pfHurt"></div>'+
    '<div class="pfTouchBtns">'+
      '<button class="pfTouchBtn" id="pfFireBtn">FIRE</button>'+
      (isArena?'':'<button class="pfTouchBtn small" id="pfJumpBtn">ジャンプ</button><button class="pfTouchBtn small" id="pfAdsBtn">照準</button><button class="pfTouchBtn small" id="pfDashBtn">ダッシュ</button><button class="pfTouchBtn small" id="pfSlideBtn">スライド</button><button class="pfTouchBtn small" id="pfReloadBtn">RELOAD</button>')+
      '<button class="pfTouchBtn small" id="pfWeaponBtn">武器</button>'+
    '</div>'+
    '<div class="pfStick hidden" id="pfStick"><i></i></div>'+
    '</div>');
  const cv=$('pfCanvas');
  const inp=PF.input={mx:0,mz:0,aim:(PF.initialAim!=null?PF.initialAim:0),pitch:0,fire:false,weapon:0,ads:false,dash:false,slide:false,jump:false};
  PF.keys={};
  const sendInput=()=>{
    if(!S.socket||!PF.room)return;
    S.socket.emit('pfInput',{mx:inp.mx,mz:inp.mz,aim:inp.aim,pitch:inp.pitch,
      fire:inp.fire,weapon:inp.weapon,ads:!!inp.ads,dash:!!inp.dash,slide:!!inp.slide,jump:!!inp.jump});
  };
  if(PF.inputTimer)clearInterval(PF.inputTimer);
  PF.inputTimer=setInterval(sendInput,50); /* 20Hz */
  /* キーボード */
  PF.keyDown=e=>{
    if(PF.game!==game)return;
    PF.keys[e.code]=true;
    if(/^Digit[1-4]$/.test(e.code))inp.weapon=clamp(Number(e.code.slice(5))-1,0,3);
    if(!isArena&&(e.code==='ShiftLeft'||e.code==='ShiftRight'))inp.dash=true;
    if(!isArena&&(e.code==='ControlLeft'||e.code==='ControlRight'||e.code==='KeyC'))inp.slide=true;
    if(!isArena&&e.code==='Space')inp.jump=true;
    if(e.code==='KeyR'&&S.socket)S.socket.emit('pfInput',{...inp,reload:true});
    if(['ArrowUp','ArrowDown','Space'].includes(e.code))e.preventDefault();
  };
  PF.keyUp=e=>{PF.keys[e.code]=false;
    if(e.code==='ShiftLeft'||e.code==='ShiftRight')inp.dash=false;
    if(e.code==='ControlLeft'||e.code==='ControlRight'||e.code==='KeyC')inp.slide=false;
    if(e.code==='Space')inp.jump=false;};
  addEventListener('keydown',PF.keyDown);addEventListener('keyup',PF.keyUp);
  /* マウス */
  let mouseAim=null;
  cv.addEventListener('mousemove',e=>{
    const r=cv.getBoundingClientRect();
    if(isArena){mouseAim={x:e.clientX-r.left,y:e.clientY-r.top};}
    else if(document.pointerLockElement===cv){
      const sens=0.0022*(S.settings.strikeMouseSens||1)*(inp.ads?(S.settings.strikeAdsSens==null?0.6:S.settings.strikeAdsSens):1);
      /* 前方=(sin,cos)ではaimを減らすと画面右を向く（増やすと左右反転していた） */
      inp.aim-=e.movementX*sens;
      inp.pitch=clamp(inp.pitch-e.movementY*sens,-1.2,1.2);
    }
  });
  cv.addEventListener('contextmenu',e=>e.preventDefault());
  cv.addEventListener('mousedown',e=>{
    if(!isArena&&document.pointerLockElement!==cv&&matchMedia('(pointer:fine)').matches){
      cv.requestPointerLock&&cv.requestPointerLock();return;
    }
    if(!isArena&&e.button===2){inp.ads=true;return;}
    inp.fire=true;
  });
  addEventListener('mouseup',e=>{
    if(e&&e.button===2)inp.ads=false;else inp.fire=false;
  });
  /* タッチ: 左スティック + 右照準/射撃 */
  const stick=$('pfStick');
  let stickTouch=null,aimTouch=null,lastAim=null;
  cv.addEventListener('touchstart',e=>{
    for(const t of e.changedTouches){
      if(t.clientX<innerWidth*0.45&&!stickTouch){
        stickTouch={id:t.identifier,x:t.clientX,y:t.clientY};
        stick.classList.remove('hidden');
        stick.style.left=(t.clientX-55)+'px';stick.style.top=(t.clientY-55)+'px';
      }else if(!aimTouch&&t.clientX>=innerWidth*0.45){
        /* 照準は右側で始まった指だけ。左側の2本目を照準にしない */
        aimTouch={id:t.identifier,x:t.clientX,y:t.clientY};
        lastAim={x:t.clientX,y:t.clientY};
        if(isArena)inp.fire=true;
      }
    }
    e.preventDefault();
  },{passive:false});
  cv.addEventListener('touchmove',e=>{
    for(const t of e.changedTouches){
      if(stickTouch&&t.identifier===stickTouch.id){
        let dx=(t.clientX-stickTouch.x)/50,dy=(t.clientY-stickTouch.y)/50;
        const len=Math.hypot(dx,dy);if(len>1){dx/=len;dy/=len;}
        if(len<0.14){dx=0;dy=0;} /* デッドゾーン */
        PF.touchMove={mx:dx,mz:dy};
        stick.firstElementChild.style.transform='translate('+(dx*34)+'px,'+(dy*34)+'px)';
      }else if(aimTouch&&t.identifier===aimTouch.id){
        if(isArena){const r=cv.getBoundingClientRect();
          mouseAim={x:t.clientX-r.left,y:t.clientY-r.top};}
        else if(lastAim){
          const sens=0.0038*(S.settings.strikeTouchSens||1)*(inp.ads?(S.settings.strikeAdsSens==null?0.6:S.settings.strikeAdsSens):1);
          inp.aim-=(t.clientX-lastAim.x)*sens;
          inp.pitch=clamp(inp.pitch-(t.clientY-lastAim.y)*sens,-1.2,1.2);
          lastAim={x:t.clientX,y:t.clientY};
        }
      }
    }
    e.preventDefault();
  },{passive:false});
  const touchEnd=e=>{
    for(const t of e.changedTouches){
      if(stickTouch&&t.identifier===stickTouch.id){
        stickTouch=null;PF.touchMove=null;stick.classList.add('hidden');
        stick.firstElementChild.style.transform='';
      }
      if(aimTouch&&t.identifier===aimTouch.id){aimTouch=null;if(isArena)inp.fire=false;}
    }
  };
  cv.addEventListener('touchend',touchEnd);cv.addEventListener('touchcancel',touchEnd);
  /* ボタンは長押しスクロール/ズーム/メニューを出さない */
  document.querySelectorAll('.pfTouchBtn').forEach(b=>{
    b.addEventListener('contextmenu',e=>e.preventDefault());
  });
  const fireBtn=$('pfFireBtn');
  let fireTouch=null;
  fireBtn.addEventListener('touchstart',e=>{
    inp.fire=true;fireBtn.classList.add('on');
    const t=e.changedTouches[0];
    if(t)fireTouch={id:t.identifier,x:t.clientX,y:t.clientY};
    e.preventDefault();
  },{passive:false});
  fireBtn.addEventListener('touchmove',e=>{
    /* FIREを押したままドラッグしても照準できる（商用FPS式） */
    if(isArena||!fireTouch)return;
    for(const t of e.changedTouches){
      if(t.identifier!==fireTouch.id)continue;
      const sens=0.0038*(S.settings.strikeTouchSens||1)*(inp.ads?(S.settings.strikeAdsSens==null?0.6:S.settings.strikeAdsSens):1);
      inp.aim-=(t.clientX-fireTouch.x)*sens;
      inp.pitch=clamp(inp.pitch-(t.clientY-fireTouch.y)*sens,-1.2,1.2);
      fireTouch.x=t.clientX;fireTouch.y=t.clientY;
    }
    e.preventDefault();
  },{passive:false});
  const fireEnd=e=>{inp.fire=false;fireTouch=null;fireBtn.classList.remove('on');if(e)e.preventDefault();};
  fireBtn.addEventListener('touchend',fireEnd,{passive:false});
  fireBtn.addEventListener('touchcancel',fireEnd,{passive:false});
  fireBtn.addEventListener('mousedown',()=>{inp.fire=true;});
  const adsBtn=$('pfAdsBtn');
  if(adsBtn){
    /* タッチはタップでON/OFF（長押しだと照準ドラッグと両立しない）、
       マウスは長押し */
    adsBtn.addEventListener('touchstart',e=>{
      inp.ads=!inp.ads;adsBtn.classList.toggle('on',inp.ads);e.preventDefault();
    },{passive:false});
    adsBtn.addEventListener('mousedown',()=>{inp.ads=true;adsBtn.classList.add('on');});
    adsBtn.addEventListener('mouseup',()=>{inp.ads=false;adsBtn.classList.remove('on');});
  }
  [['pfDashBtn','dash'],['pfSlideBtn','slide'],['pfJumpBtn','jump']].forEach(([id,key])=>{
    const b=$(id);if(!b)return;
    b.addEventListener('touchstart',e=>{inp[key]=true;b.classList.add('on');e.preventDefault();},{passive:false});
    const end=e=>{inp[key]=false;b.classList.remove('on');if(e)e.preventDefault();};
    b.addEventListener('touchend',end,{passive:false});
    b.addEventListener('touchcancel',end,{passive:false});
    b.addEventListener('mousedown',()=>{inp[key]=true;});
    b.addEventListener('mouseup',()=>{inp[key]=false;});
    b.addEventListener('mouseleave',()=>{inp[key]=false;});
  });
  const doReload=()=>{if(S.socket)S.socket.emit('pfInput',{...inp,reload:true});SE.reload();};
  const reloadBtn=$('pfReloadBtn');
  if(reloadBtn){
    reloadBtn.addEventListener('touchstart',e=>{doReload();e.preventDefault();},{passive:false});
    reloadBtn.onclick=doReload;
  }
  const doWeapon=()=>{
    const n=(PF.room.weapons||[]).length||3;
    inp.weapon=(inp.weapon+1)%n;SE.tick();
    toast('武器: '+((PF.room.weapons[inp.weapon]||{}).name||''));
  };
  $('pfWeaponBtn').addEventListener('touchstart',e=>{doWeapon();e.preventDefault();},{passive:false});
  $('pfWeaponBtn').onclick=doWeapon;
  if(!isArena)$('pfCross').classList.remove('hidden');
  const loop=()=>{
    if(PF.game!==game||!PF.room)return;
    PF.raf=requestAnimationFrame(loop);
    /* 移動入力（キーボード優先、次にタッチ） */
    const k=PF.keys;
    let mx=(k.KeyD||k.ArrowRight?1:0)-(k.KeyA||k.ArrowLeft?1:0);
    let mz=(k.KeyS||k.ArrowDown?1:0)-(k.KeyW||k.ArrowUp?1:0);
    if(!mx&&!mz&&PF.touchMove){mx=PF.touchMove.mx;mz=PF.touchMove.mz;}
    if(isArena){inp.mx=mx;inp.mz=mz;}
    else{inp.mx=mx;inp.mz=mz;} /* strike: mzは前後（W=-1）としてサーバー解釈 */
    pfPredict(game);
    if(isArena&&mouseAim&&PF.state){
      const me=PF.pred?{...PF.state.players.find(p=>p.sid===S.mySid),x:PF.pred.x,z:PF.pred.z}
        :PF.state.players.find(p=>p.sid===S.mySid);
      if(me){
        const r=cv.getBoundingClientRect(),W=r.width,H=r.height;
        const zoom=Math.min(W/38,H/26);
        const camX=W/zoom>=36?0:Math.max(-18+W/2/zoom,Math.min(18-W/2/zoom,me.x));
        const camZ=H/zoom>=24?0:Math.max(-12+H/2/zoom,Math.min(12-H/2/zoom,me.z));
        const sx=W/2+(me.x-camX)*zoom,sy=H/2+(me.z-camZ)*zoom;
        const target=Math.atan2(mouseAim.x-sx,mouseAim.y-sy);
        let diff=((target-inp.aim+Math.PI*3)%(Math.PI*2))-Math.PI;
        const turn=clamp(0.35*(S.settings.arenaSens||1),0.05,1);
        inp.aim+=diff*turn;
      }
    }
    if(isArena)arenaDraw(cv);
    else strikeDraw(cv);
    pfVersusHud(game);
  };
  loop();
}
/* ===== クライアント予測（自分のキャラだけ） =====
   入力送信とサーバーtickは20Hzのまま。自分の移動/ジャンプ/ダッシュ/スライドは
   入力した瞬間にローカルで反映し、サーバーsnapshotが来たら大きくズレた分だけ
   滑らかに補正する（命中・ダメージ・キルはサーバー権威のまま）。
   照準（aim/pitch）はもともとローカル入力を直接描画に使っている。 */
function pfPredInit(me){
  return {x:me.x,z:me.z,y:me.y||0,vy:0,alive:me.alive,lastAt:performance.now(),
    dashUntil:0,dashReadyAt:0,slideUntil:0,slideReadyAt:0,slideYaw:me.yaw||0,err:0};
}
function pfPredCollide(pred,walls,hw,hh,radius){
  pred.x=clamp(pred.x,-hw+radius,hw-radius);
  pred.z=clamp(pred.z,-hh+radius,hh-radius);
  for(const w of walls||[]){
    if(!(pred.x>w[0]-radius&&pred.x<w[0]+w[2]+radius&&pred.z>w[1]-radius&&pred.z<w[1]+w[3]+radius))continue;
    const left=Math.abs(pred.x-(w[0]-radius)),right=Math.abs(pred.x-(w[0]+w[2]+radius));
    const top=Math.abs(pred.z-(w[1]-radius)),bot=Math.abs(pred.z-(w[1]+w[3]+radius));
    const m=Math.min(left,right,top,bot);
    if(m===left)pred.x=w[0]-radius;
    else if(m===right)pred.x=w[0]+w[2]+radius;
    else if(m===top)pred.z=w[1]-radius;
    else pred.z=w[1]+w[3]+radius;
  }
}
function pfPredict(game){
  const st=PF.state,inp=PF.input;
  if(!st||!inp)return;
  const me=st.players.find(p=>p.sid===S.mySid);
  if(!me)return;
  const now=performance.now();
  if(!PF.pred)PF.pred=pfPredInit(me);
  const pred=PF.pred;
  const dt=clamp((now-pred.lastAt)/1000,0,0.05);
  pred.lastAt=now;
  /* 死亡→復活・入室直後はサーバー位置へ即同期 */
  if(!me.alive||(me.alive&&!pred.alive)){
    pred.x=me.x;pred.z=me.z;pred.y=me.y||0;pred.vy=0;pred.alive=me.alive;
    return;
  }
  pred.alive=true;
  const isArena=game==='arena';
  if(isArena){
    pred.x+=inp.mx*7.2*dt;pred.z+=inp.mz*7.2*dt;
    pfPredCollide(pred,st.map.walls,18,12,0.55);
  }else{
    const sin=Math.sin(inp.aim),cos=Math.cos(inp.aim);
    const fx=sin,fz=cos,rx=-cos,rz=sin;
    if(inp.jump&&(pred.y||0)<=0)pred.vy=7.4;
    if((pred.y||0)>0||pred.vy>0){
      pred.y=(pred.y||0)+pred.vy*dt;pred.vy-=21*dt;
      if(pred.y<=0){pred.y=0;pred.vy=0;}
    }
    const moving=Math.abs(inp.mx)>0.1||Math.abs(inp.mz)>0.1;
    if(inp.dash&&moving&&now>=pred.dashReadyAt&&!inp.ads){
      pred.dashUntil=now+350;pred.dashReadyAt=now+2500;
      PF.dashFxUntil=now+420;PF.localDashAt=now;SE.dash();
    }
    if(inp.slide&&moving&&now>=pred.slideReadyAt&&!inp.ads){
      pred.slideUntil=now+600;pred.slideReadyAt=now+2200;pred.slideYaw=inp.aim;
      PF.slideFxUntil=now+650;PF.localSlideAt=now;SE.slide();
    }
    const dashing=now<pred.dashUntil,sliding=now<pred.slideUntil;
    let sp=inp.ads?3.6:6.4;
    if(dashing)sp=12.5;
    if(sliding){
      const slideSp=11*Math.max(0.25,(pred.slideUntil-now)/600);
      pred.x+=Math.sin(pred.slideYaw)*slideSp*dt;
      pred.z+=Math.cos(pred.slideYaw)*slideSp*dt;
    }else{
      pred.x+=(fx*-inp.mz+rx*inp.mx)*sp*dt;
      pred.z+=(fz*-inp.mz+rz*inp.mx)*sp*dt;
    }
    pfPredCollide(pred,st.map.walls,22,22,0.5);
  }
  /* 射撃の手応えは撃った瞬間にローカルで（判定はサーバー） */
  if(inp.fire&&me.alive){
    const w=PF.room&&PF.room.weapons?PF.room.weapons[inp.weapon]:null;
    const rate=w?w.rate:150;
    const canFire=game==='arena'||((me.ammo==null||me.ammo>0)&&!me.reloading);
    if(w&&canFire&&now-PF.localShotAt>=rate){
      PF.localShotAt=now;
      SE.gun(w.id);
      if(game==='strike'){
        PF.recoil=Math.min(1.6,(PF.recoil||0)+(w.id==='sniper'||w.id==='shotgun'?1.3:0.55));
        PF.muzzleUntil=now+45;
      }
    }
  }
}
/* snapshot到着時の補正: 小さいズレは予測を信じ、大きいズレだけ寄せる */
function pfPredReconcile(st){
  const pred=PF.pred;if(!pred||!st)return;
  const me=st.players.find(p=>p.sid===S.mySid);
  if(!me)return;
  if(!me.alive||(me.alive&&!pred.alive)){
    pred.x=me.x;pred.z=me.z;pred.y=me.y||0;pred.vy=0;pred.alive=me.alive;pred.err=0;
    return;
  }
  const dx=me.x-pred.x,dz=me.z-pred.z;
  const err=Math.hypot(dx,dz);
  pred.err=err;
  if(err>3){pred.x=me.x;pred.z=me.z;}
  else if(err>1.1){pred.x+=dx*0.55;pred.z+=dz*0.55;}
  else if(err>0.55){pred.x+=dx*0.22;pred.z+=dz*0.22;}
}
function pfInterpPlayers(){
  const cur=PF.state,prev=PF.prevState;
  if(!cur)return [];
  if(!prev)return cur.players;
  const t=clamp((performance.now()-PF.stateAt)/50,0,1);
  const prevMap={};prev.players.forEach(p=>prevMap[p.sid]=p);
  return cur.players.map(p=>{
    const q=prevMap[p.sid];
    if(p.sid===S.mySid&&PF.pred&&p.alive){
      const now=performance.now();
      return {...p,x:PF.pred.x,z:PF.pred.z,y:PF.pred.y||0,
        dashing:now<PF.pred.dashUntil||p.dashing,
        sliding:now<PF.pred.slideUntil||p.sliding};
    }
    if(!q||p.sid===S.mySid)return p;
    return {...p,x:q.x+(p.x-q.x)*t,z:q.z+(p.z-q.z)*t,y:(q.y||0)+((p.y||0)-(q.y||0))*t,
      yaw:q.yaw+(((p.yaw-q.yaw+Math.PI*3)%(Math.PI*2))-Math.PI)*t};
  });
}
function pfVersusHud(game){
  const hud=$('pfHud');if(!hud||!PF.state)return;
  const st=PF.state,me=st.players.find(p=>p.sid===S.mySid);
  const w=PF.room&&PF.room.weapons?PF.room.weapons[PF.input.weapon]:null;
  const board=[...st.players].sort((a,b)=>b.kills-a.kills)
    .map(p=>esc(p.name)+' '+p.kills+'/'+p.deaths).join('　');
  hud.innerHTML='<span>'+esc(st.map.name)+'</span><span>残り '+st.remainSec+'秒</span>'+
    '<span>ルーム '+esc(st.code)+'</span>'+
    (me?'<span>HP '+me.hp+'</span><span>'+(w?esc(w.name):'')+
      (game==='strike'?' '+me.ammo+(me.reloading?' リロード中':''):'')+'</span>':'')+
    '<span class="pfBoard">'+board+'</span>';
}
function arenaDraw(cv){
  const stage=cv.parentElement,W=stage.clientWidth,H=stage.clientHeight;
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  const c=cv.getContext('2d'),st=PF.state;
  const bg=c.createRadialGradient(W/2,H/2,60,W/2,H/2,Math.max(W,H)*0.75);
  bg.addColorStop(0,'#101a40');bg.addColorStop(0.62,'#0a1130');bg.addColorStop(1,'#04061a');
  c.fillStyle=bg;c.fillRect(0,0,W,H);
  if(!st)return;
  const players=pfInterpPlayers();
  const me=players.find(p=>p.sid===S.mySid)||players[0];
  if(!me)return;
  const zoom=Math.min(W/38,H/26);
  const camX=W/zoom>=36?0:Math.max(-18+W/2/zoom,Math.min(18-W/2/zoom,me.x));
  const camZ=H/zoom>=24?0:Math.max(-12+H/2/zoom,Math.min(12-H/2/zoom,me.z));
  const toX=x=>W/2+(x-camX)*zoom,toY=z=>H/2+(z-camZ)*zoom;
  const nowMs=performance.now();
  /* arena floor: panelled surface inside the border, darker outside */
  c.fillStyle='rgba(3,6,18,.72)';
  c.fillRect(0,0,W,toY(-12));c.fillRect(0,toY(12),W,H-toY(12));
  c.fillRect(0,toY(-12),toX(-18),24*zoom);c.fillRect(toX(18),toY(-12),W-toX(18),24*zoom);
  const floor=c.createLinearGradient(toX(-18),toY(-12),toX(18),toY(12));
  floor.addColorStop(0,'#16224e');floor.addColorStop(0.5,'#101a3e');floor.addColorStop(1,'#1a1444');
  c.fillStyle=floor;c.fillRect(toX(-18),toY(-12),36*zoom,24*zoom);
  for(let gx=-18;gx<18;gx+=3)for(let gz=-12;gz<12;gz+=3){
    if(((gx/3)+(gz/3))%2===0){c.fillStyle='rgba(165,243,252,.045)';
      c.fillRect(toX(gx),toY(gz),3*zoom,3*zoom);}
  }
  c.strokeStyle='rgba(34,211,238,.16)';c.lineWidth=1;
  for(let gx=-18;gx<=18;gx+=3){c.beginPath();c.moveTo(toX(gx),toY(-12));c.lineTo(toX(gx),toY(12));c.stroke();}
  for(let gz=-12;gz<=12;gz+=3){c.beginPath();c.moveTo(toX(-18),toY(gz));c.lineTo(toX(18),toY(gz));c.stroke();}
  /* centre emblem */
  c.strokeStyle='rgba(103,232,249,.34)';c.lineWidth=2.5;
  c.beginPath();c.arc(toX(0),toY(0),3.4*zoom,0,7);c.stroke();
  c.strokeStyle='rgba(244,114,182,.30)';
  c.beginPath();c.arc(toX(0),toY(0),2.3*zoom,0,7);c.stroke();
  c.save();c.translate(toX(0),toY(0));c.rotate(nowMs/4200);
  c.strokeStyle='rgba(165,243,252,.4)';c.lineWidth=3;c.lineCap='round';
  for(let i=0;i<4;i++){c.rotate(Math.PI/2);
    c.beginPath();c.moveTo(0,-3.4*zoom);c.lineTo(0,-2.75*zoom);c.stroke();}
  c.restore();
  /* border with corner posts */
  c.strokeStyle='#22d3ee';c.lineWidth=3.5;
  c.shadowColor='#22d3ee';c.shadowBlur=13;
  c.strokeRect(toX(-18),toY(-12),36*zoom,24*zoom);c.shadowBlur=0;
  for(const cxp of[-18,18])for(const czp of[-12,12]){
    c.fillStyle='#0e2a4a';c.beginPath();c.arc(toX(cxp),toY(czp),9,0,7);c.fill();
    c.strokeStyle='#67e8f9';c.lineWidth=2.5;c.stroke();
    c.fillStyle='#a5f3fc';c.beginPath();c.arc(toX(cxp),toY(czp),3,0,7);c.fill();
  }
  /* walls: drop shadow, bevelled top face, panel lines, glowing rim */
  for(const w of st.map.walls){
    const x=toX(w[0]),y=toY(w[1]),ww=w[2]*zoom,hh=w[3]*zoom,lift=Math.min(13,zoom*0.42);
    c.fillStyle='rgba(0,0,0,.48)';
    c.beginPath();c.roundRect(x+5,y+8,ww,hh,6);c.fill();
    const wg=c.createLinearGradient(x,y-lift,x,y+hh);
    wg.addColorStop(0,'#33438a');wg.addColorStop(0.24,'#25336e');wg.addColorStop(1,'#17224e');
    c.fillStyle=wg;c.beginPath();c.roundRect(x,y-lift,ww,hh+lift,6);c.fill();
    c.fillStyle='rgba(165,243,252,.16)';
    c.beginPath();c.roundRect(x,y-lift,ww,lift,6);c.fill();
    c.strokeStyle='rgba(129,140,248,.28)';c.lineWidth=1;
    const panels=Math.max(1,Math.round(Math.max(ww,hh)/46));
    for(let i=1;i<panels;i++){
      c.beginPath();
      if(ww>=hh){c.moveTo(x+ww*i/panels,y-lift+3);c.lineTo(x+ww*i/panels,y+hh-3);}
      else{c.moveTo(x+3,y-lift+(hh+lift)*i/panels);c.lineTo(x+ww-3,y-lift+(hh+lift)*i/panels);}
      c.stroke();
    }
    c.strokeStyle='#818cf8';c.lineWidth=2;
    c.shadowColor='rgba(129,140,248,.8)';c.shadowBlur=7;
    c.beginPath();c.roundRect(x,y-lift,ww,hh+lift,6);c.stroke();c.shadowBlur=0;
    c.strokeStyle='rgba(103,232,249,.85)';c.lineWidth=2;
    c.beginPath();c.moveTo(x+4,y-lift+1.5);c.lineTo(x+ww-4,y-lift+1.5);c.stroke();
  }
  /* bullets with trails */
  for(const b of st.bullets){
    const bx=toX(b.x),by=toY(b.z);
    const vx=b.vx||0,vz=b.vz||0,sp=Math.hypot(vx,vz)||1;
    const trail=(b.kind==='rail'?30:19);
    const tg=c.createLinearGradient(bx-vx/sp*trail,by-vz/sp*trail,bx,by);
    const col=b.kind==='rail'?'250,204,21':b.kind==='scatter'?'249,168,212':'103,232,249';
    tg.addColorStop(0,'rgba('+col+',0)');tg.addColorStop(1,'rgba('+col+',.9)');
    c.strokeStyle=tg;c.lineWidth=b.kind==='rail'?5:3.5;c.lineCap='round';
    c.beginPath();c.moveTo(bx-vx/sp*trail,by-vz/sp*trail);c.lineTo(bx,by);c.stroke();
    c.beginPath();c.arc(bx,by,b.kind==='rail'?5:3.6,0,7);
    c.fillStyle='#fff';c.shadowColor='rgb('+col+')';c.shadowBlur=12;c.fill();c.shadowBlur=0;
  }
  for(const p of players){
    if(!p.alive)continue;
    const x=toX(p.x),y=toY(p.z),mine=p.sid===S.mySid;
    const col=mine?'#22d3ee':p.bot?'#a78bfa':'#f472b6';
    const r=0.55*zoom;
    c.fillStyle='rgba(0,0,0,.46)';
    c.beginPath();c.ellipse(x,y+r*0.82,r*1.02,r*0.34,0,0,7);c.fill();
    if(p.spawnProtect||p.protect){
      c.strokeStyle='rgba(103,232,249,'+(0.55+0.35*Math.sin(nowMs/140))+')';
      c.lineWidth=2.5;c.beginPath();c.arc(x,y,r*1.45,0,7);c.stroke();
    }
    c.save();c.translate(x,y);c.rotate(-p.yaw+Math.PI);
    /* gun, length by weapon */
    const wlen=(p.weapon===2?1.25:p.weapon===1?0.78:0.95)*zoom;
    c.fillStyle='#0b1226';
    c.beginPath();c.roundRect(-4.5,-r-wlen+7,9,wlen,3.5);c.fill();
    c.strokeStyle=col;c.lineWidth=1.6;c.stroke();
    c.fillStyle=col;c.fillRect(-2,-r-wlen+7,4,7);
    if(p.weapon===1){c.fillRect(-7,-r-wlen+16,14,4);}
    /* shoulders / body with gradient and rim */
    const bod=c.createRadialGradient(-r*0.35,-r*0.4,r*0.15,0,0,r*1.15);
    bod.addColorStop(0,'#ffffff');bod.addColorStop(0.28,col);
    bod.addColorStop(1,mine?'#0369a1':p.bot?'#5b21b6':'#9d174d');
    c.fillStyle=bod;c.shadowColor=col;c.shadowBlur=mine?17:10;
    c.beginPath();c.arc(0,0,r,0,7);c.fill();c.shadowBlur=0;
    c.strokeStyle='rgba(255,255,255,.75)';c.lineWidth=2;c.stroke();
    /* helmet + visor facing aim */
    c.beginPath();c.arc(0,-r*0.12,r*0.56,0,7);c.fillStyle='#e8f4ff';c.fill();
    c.beginPath();c.arc(0,-r*0.12,r*0.56,Math.PI*1.08,Math.PI*1.92);
    c.lineTo(0,-r*0.12);c.closePath();c.fillStyle='#16224e';c.fill();
    c.fillStyle=col;c.shadowColor=col;c.shadowBlur=8;
    c.beginPath();c.roundRect(-r*0.42,-r*0.62,r*0.84,r*0.20,r*0.1);c.fill();c.shadowBlur=0;
    /* team stripe */
    c.strokeStyle=col;c.lineWidth=Math.max(2.5,r*0.16);c.lineCap='round';
    c.beginPath();c.arc(0,0,r*0.82,Math.PI*0.22,Math.PI*0.78);c.stroke();
    c.restore();
    /* name plate + HP */
    c.font='800 12px sans-serif';c.textAlign='center';c.textBaseline='middle';
    const tw=c.measureText(p.name).width+16;
    c.fillStyle='rgba(4,8,20,.78)';
    c.beginPath();c.roundRect(x-tw/2,y-r-30,tw,17,8);c.fill();
    c.strokeStyle=mine?'rgba(103,232,249,.8)':'rgba(148,163,184,.4)';c.lineWidth=1;c.stroke();
    c.fillStyle='#fff';c.fillText(p.name,x,y-r-21);
    c.fillStyle='rgba(3,7,18,.85)';
    c.beginPath();c.roundRect(x-23,y-r-11,46,7,3.5);c.fill();
    const hpw=44*clamp(p.hp/100,0,1);
    if(hpw>1){
      c.fillStyle=p.hp>50?'#34d399':p.hp>25?'#fbbf24':'#f43f5e';
      c.beginPath();c.roundRect(x-22,y-r-10,hpw,5,2.5);c.fill();
      c.fillStyle='rgba(255,255,255,.35)';c.fillRect(x-22,y-r-10,hpw,2);
    }
  }
  if(me&&!me.alive){
    c.fillStyle='rgba(2,4,12,.58)';c.fillRect(0,0,W,H);
    c.fillStyle='#fff';c.font='900 30px sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.shadowColor='rgba(244,63,94,.8)';c.shadowBlur=16;
    c.fillText('復活まで…',W/2,H/2);c.shadowBlur=0;
  }
  const vg=c.createRadialGradient(W/2,H/2,Math.min(W,H)*0.44,W/2,H/2,Math.max(W,H)*0.8);
  vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.40)');
  c.fillStyle=vg;c.fillRect(0,0,W,H);
}
function strikePanelTexture(base,accent){
  const cv=document.createElement('canvas');cv.width=cv.height=256;
  const g=cv.getContext('2d');
  const grad=g.createLinearGradient(0,0,0,256);
  grad.addColorStop(0,base);grad.addColorStop(1,'#0a1128');
  g.fillStyle=grad;g.fillRect(0,0,256,256);
  g.strokeStyle='rgba(0,0,0,.5)';g.lineWidth=4;g.strokeRect(2,2,252,252);
  g.strokeStyle='rgba(255,255,255,.13)';g.lineWidth=2;g.strokeRect(7,7,242,242);
  g.beginPath();g.moveTo(128,0);g.lineTo(128,256);g.moveTo(0,128);g.lineTo(256,128);
  g.strokeStyle='rgba(0,0,0,.34)';g.lineWidth=3;g.stroke();
  g.fillStyle=accent;g.globalAlpha=0.85;g.fillRect(0,18,256,7);g.globalAlpha=1;
  g.fillStyle='rgba(255,255,255,.10)';
  [[18,42],[226,42],[18,226],[226,226]].forEach(pt=>{
    g.beginPath();g.arc(pt[0],pt[1],6,0,7);g.fill();});
  let seed=987654;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  for(let i=0;i<220;i++){g.fillStyle=rnd()<0.5?'rgba(255,255,255,.05)':'rgba(0,0,0,.14)';
    g.fillRect(rnd()*256,rnd()*256,2,2);}
  const tx=new THREE.CanvasTexture(cv);
  tx.wrapS=tx.wrapT=THREE.RepeatWrapping;tx.encoding=THREE.sRGBEncoding;
  return tx;
}
function strikeScene(cv){
  if(PF.strike3d&&PF.strike3d.canvas===cv)return PF.strike3d;
  const renderer=new THREE.WebGLRenderer({canvas:cv,antialias:S.settings.quality!=='low'});
  renderer.setPixelRatio(S.settings.quality==='low'?1:Math.min(2,devicePixelRatio||1));
  renderer.outputEncoding=THREE.sRGBEncoding;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.16;
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x070b1d);
  scene.fog=new THREE.Fog(0x0a1130,34,92);
  const camera=new THREE.PerspectiveCamera(74,1,0.1,220);
  scene.add(new THREE.HemisphereLight(0xbfe3ff,0x241a42,1.02));
  const sun=new THREE.DirectionalLight(0xfff2d9,1.05);
  sun.position.set(20,32,12);scene.add(sun);
  const rim=new THREE.DirectionalLight(0xf472b6,0.36);
  rim.position.set(-24,16,-20);scene.add(rim);
  /* gradient sky + stars + distant towers so the horizon is not a void */
  const skyCv=document.createElement('canvas');skyCv.width=4;skyCv.height=256;
  const sg=skyCv.getContext('2d'),sgrad=sg.createLinearGradient(0,0,0,256);
  sgrad.addColorStop(0,'#02041a');sgrad.addColorStop(0.45,'#0b173e');
  sgrad.addColorStop(0.78,'#251a52');sgrad.addColorStop(1,'#13405e');
  sg.fillStyle=sgrad;sg.fillRect(0,0,4,256);
  const skyTx=new THREE.CanvasTexture(skyCv);skyTx.encoding=THREE.sRGBEncoding;
  const sky=new THREE.Mesh(new THREE.SphereGeometry(150,24,14),
    new THREE.MeshBasicMaterial({map:skyTx,side:THREE.BackSide,fog:false,depthWrite:false}));
  sky.renderOrder=-10;scene.add(sky);
  const starN=360,starPos=new Float32Array(starN*3);
  for(let i=0;i<starN;i++){
    const a=Math.random()*Math.PI*2,e=Math.random()*Math.PI*0.44+0.1,r=140;
    starPos[i*3]=Math.cos(a)*Math.cos(e)*r;
    starPos[i*3+1]=Math.sin(e)*r;starPos[i*3+2]=Math.sin(a)*Math.cos(e)*r;
  }
  const starGeo=new THREE.BufferGeometry();
  starGeo.setAttribute('position',new THREE.BufferAttribute(starPos,3));
  scene.add(new THREE.Points(starGeo,new THREE.PointsMaterial({
    color:0xcfe9ff,size:1.15,sizeAttenuation:false,transparent:true,opacity:0.85,fog:false})));
  const towerMat=new THREE.MeshStandardMaterial({
    map:strikePanelTexture('#141f45','#22d3ee'),roughness:0.9});
  for(let i=0;i<22;i++){
    const a=i/22*Math.PI*2,r=58+((i*29)%17),h=13+((i*37)%22);
    const t=new THREE.Mesh(new THREE.BoxGeometry(7+((i*13)%6),h,7),towerMat);
    t.position.set(Math.cos(a)*r,h/2-1,Math.sin(a)*r);t.rotation.y=-a;scene.add(t);
    const beacon=new THREE.Mesh(new THREE.SphereGeometry(0.34,8,6),
      new THREE.MeshBasicMaterial({color:i%3?0x22d3ee:0xf472b6}));
    beacon.position.set(Math.cos(a)*r,h-0.6,Math.sin(a)*r);scene.add(beacon);
  }
  /* floor: panelled texture, centre emblem, glowing boundary */
  const floorTex=strikePanelTexture('#16224c','#164e63');floorTex.repeat.set(11,11);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(46,46),
    new THREE.MeshStandardMaterial({map:floorTex,roughness:0.86,metalness:0.12}));
  floor.rotation.x=-Math.PI/2;scene.add(floor);
  const emblem=new THREE.Mesh(new THREE.RingGeometry(3.1,3.42,48),
    new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.5,depthWrite:false}));
  emblem.rotation.x=-Math.PI/2;emblem.position.y=0.025;scene.add(emblem);
  const emblem2=new THREE.Mesh(new THREE.RingGeometry(1.9,2.08,40),
    new THREE.MeshBasicMaterial({color:0xf472b6,transparent:true,opacity:0.42,depthWrite:false}));
  emblem2.rotation.x=-Math.PI/2;emblem2.position.y=0.026;scene.add(emblem2);
  const wallMat=new THREE.MeshStandardMaterial({
    map:strikePanelTexture('#1a2854','#22d3ee'),roughness:0.78,metalness:0.18});
  [[0,-22.5,46,1],[0,22.5,46,1],[-22.5,0,1,46],[22.5,0,1,46]].forEach(w=>{
    const m=new THREE.Mesh(new THREE.BoxGeometry(w[2],5.4,w[3]),wallMat);
    m.position.set(w[0],2.7,w[1]);scene.add(m);
    const trim=new THREE.Mesh(new THREE.BoxGeometry(w[2],0.16,w[3]+0.1),
      new THREE.MeshBasicMaterial({color:0x22d3ee}));
    trim.position.set(w[0],5.48,w[1]);scene.add(trim);
  });
  PF.strike3d={canvas:cv,renderer:renderer,scene:scene,camera:camera,
    mapKey:null,boxGroup:null,playerMeshes:{},targetMeshes:{},tracerLines:[]};
  return PF.strike3d;
}
function strikeDispose(obj){
  obj.traverse(o=>{
    if(o.geometry)o.geometry.dispose();
    const ms=Array.isArray(o.material)?o.material:(o.material?[o.material]:[]);
    ms.forEach(m=>{if(m.map)m.map.dispose();m.dispose&&m.dispose();});
  });
}
function strikeBuildMap(S3,st){
  const key=st.map.id;
  if(S3.mapKey===key)return;
  S3.mapKey=key;
  if(S3.boxGroup){S3.scene.remove(S3.boxGroup);strikeDispose(S3.boxGroup);}
  const grp=new THREE.Group();
  const mats=[
    ['#22336e','#22d3ee'],['#33205e','#a78bfa'],['#123c4e','#34d399'],
  ].map(pair=>new THREE.MeshStandardMaterial({
    map:strikePanelTexture(pair[0],pair[1]),roughness:0.66,metalness:0.24}));
  const edgeMat=new THREE.LineBasicMaterial({color:0x9be9ff,transparent:true,opacity:0.75});
  const trimMats=[0x22d3ee,0xa78bfa,0x34d399].map(col=>
    new THREE.MeshBasicMaterial({color:col}));
  st.map.walls.forEach((b,i)=>{
    const geo=new THREE.BoxGeometry(b[2],b[4],b[3]);
    const m=new THREE.Mesh(geo,mats[i%3]);
    m.position.set(b[0]+b[2]/2,b[4]/2,b[1]+b[3]/2);
    grp.add(m);
    const e=new THREE.LineSegments(new THREE.EdgesGeometry(geo),edgeMat);
    e.position.copy(m.position);grp.add(e);
    /* glowing top trim + corner posts: silhouette reads at a glance */
    const trim=new THREE.Mesh(new THREE.BoxGeometry(b[2]+0.08,0.13,b[3]+0.08),trimMats[i%3]);
    trim.position.set(m.position.x,b[4]+0.05,m.position.z);grp.add(trim);
    const blob=new THREE.Mesh(new THREE.CircleGeometry(Math.max(b[2],b[3])*0.62,22),
      new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.34,depthWrite:false}));
    blob.rotation.x=-Math.PI/2;blob.position.set(m.position.x,0.02,m.position.z);
    blob.scale.set(b[2]/Math.max(b[2],b[3]),b[3]/Math.max(b[2],b[3]),1);grp.add(blob);
  });
  S3.boxGroup=grp;S3.scene.add(grp);
}
function strikePlayerMesh(S3,p){
  let m=S3.playerMeshes[p.sid];
  if(m)return m;
  const grp=new THREE.Group();
  const col=p.team===0?0x22d3ee:0xf472b6;
  const dark=p.team===0?0x0e4a63:0x6d1239;
  const suit=new THREE.MeshStandardMaterial({color:col,emissive:col,emissiveIntensity:0.20,roughness:0.52,metalness:0.2});
  const darkMat=new THREE.MeshStandardMaterial({color:dark,roughness:0.7,metalness:0.15});
  const skin=new THREE.MeshStandardMaterial({color:0xf2c9a4,roughness:0.62});
  const add=(geo,material,x,y,z,rx,rz)=>{
    const o=new THREE.Mesh(geo,material);o.position.set(x,y,z);
    if(rx)o.rotation.x=rx;if(rz)o.rotation.z=rz;grp.add(o);return o;};
  /* legs + boots */
  [-1,1].forEach(sd=>{
    add(new THREE.CylinderGeometry(0.13,0.16,0.78,10),darkMat,sd*0.17,0.46,0);
    add(new THREE.BoxGeometry(0.20,0.13,0.34),
      new THREE.MeshStandardMaterial({color:0x111827,roughness:0.6}),sd*0.17,0.07,0.06);
    add(new THREE.BoxGeometry(0.21,0.05,0.35),
      new THREE.MeshBasicMaterial({color:col}),sd*0.17,0.145,0.06);
  });
  /* torso: chest plate, belt, backpack light */
  add(new THREE.CylinderGeometry(0.34,0.42,0.86,14),suit,0,1.22,0);
  add(new THREE.BoxGeometry(0.52,0.46,0.16),darkMat,0,1.34,0.30);
  add(new THREE.BoxGeometry(0.40,0.09,0.05),
    new THREE.MeshBasicMaterial({color:col}),0,1.44,0.39);
  add(new THREE.CylinderGeometry(0.43,0.43,0.14,14),darkMat,0,0.84,0);
  add(new THREE.BoxGeometry(0.42,0.56,0.18),darkMat,0,1.28,-0.36);
  add(new THREE.BoxGeometry(0.10,0.40,0.05),
    new THREE.MeshBasicMaterial({color:col}),0,1.28,-0.46);
  /* arms reaching to the gun */
  add(new THREE.CylinderGeometry(0.105,0.12,0.62,9),suit,0.40,1.30,0.20,1.05,-0.35);
  add(new THREE.CylinderGeometry(0.105,0.12,0.58,9),suit,-0.36,1.28,0.24,1.2,0.5);
  add(new THREE.SphereGeometry(0.105,10,8),skin,0.30,1.34,0.48);
  add(new THREE.SphereGeometry(0.105,10,8),skin,-0.16,1.30,0.52);
  /* head: helmet, visor, crest light */
  add(new THREE.SphereGeometry(0.27,16,12),skin,0,1.86,0);
  const helmet=add(new THREE.SphereGeometry(0.295,16,10,0,Math.PI*2,0,Math.PI*0.58),darkMat,0,1.90,0);
  helmet.rotation.x=-0.12;
  add(new THREE.BoxGeometry(0.40,0.13,0.10),
    new THREE.MeshStandardMaterial({color:0x0b1226,emissive:col,emissiveIntensity:0.85,roughness:0.3}),
    0,1.88,0.235);
  add(new THREE.BoxGeometry(0.07,0.16,0.34),
    new THREE.MeshBasicMaterial({color:col}),0,2.16,-0.02);
  /* gun */
  const gunMat=new THREE.MeshStandardMaterial({color:0x151d2e,roughness:0.42,metalness:0.55});
  add(new THREE.BoxGeometry(0.10,0.15,0.78),gunMat,0.24,1.38,0.52);
  add(new THREE.CylinderGeometry(0.035,0.035,0.34,8),gunMat,0.24,1.42,1.02,Math.PI/2);
  add(new THREE.BoxGeometry(0.05,0.16,0.10),gunMat,0.24,1.52,0.58);
  add(new THREE.BoxGeometry(0.11,0.05,0.30),
    new THREE.MeshBasicMaterial({color:0xfacc15}),0.24,1.47,0.78);
  add(new THREE.BoxGeometry(0.08,0.24,0.12),gunMat,0.24,1.18,0.42,0.28);
  /* contact shadow + team ring */
  const blob=new THREE.Mesh(new THREE.CircleGeometry(0.58,22),
    new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.46,depthWrite:false}));
  blob.rotation.x=-Math.PI/2;blob.position.y=0.02;grp.add(blob);
  const ring=new THREE.Mesh(new THREE.RingGeometry(0.56,0.68,28),
    new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:0.8,depthWrite:false,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2;ring.position.y=0.03;grp.add(ring);
  /* name plate */
  const cnv=document.createElement('canvas');cnv.width=256;cnv.height=56;
  const g=cnv.getContext('2d');g.font='900 30px sans-serif';g.textAlign='center';
  g.fillStyle='rgba(4,8,20,.72)';
  if(g.roundRect){g.beginPath();g.roundRect(18,6,220,42,12);g.fill();}
  else g.fillRect(18,6,220,42);
  g.strokeStyle=p.team===0?'#22d3ee':'#f472b6';g.lineWidth=3;g.stroke();
  g.fillStyle='#fff';g.textBaseline='middle';g.fillText(p.name,128,29);
  const spr=new THREE.Sprite(new THREE.SpriteMaterial({
    map:new THREE.CanvasTexture(cnv),transparent:true,depthTest:false}));
  spr.scale.set(2.2,0.48,1);spr.position.y=2.48;grp.add(spr);
  S3.scene.add(grp);
  S3.playerMeshes[p.sid]=grp;
  return grp;
}
function strikeDraw(cv){
  const stage=cv.parentElement,W=stage.clientWidth,H=stage.clientHeight;
  const S3=strikeScene(cv),st=PF.state;
  if(cv.width!==W||cv.height!==H){S3.renderer.setSize(W,H,false);S3.camera.aspect=W/H;
    S3.camera.updateProjectionMatrix();}
  if(!st){S3.renderer.render(S3.scene,S3.camera);return;}
  strikeBuildMap(S3,st);
  const players=pfInterpPlayers();
  const me=players.find(p=>p.sid===S.mySid);
  const seen={};
  for(const p of players){
    seen[p.sid]=true;
    const m=strikePlayerMesh(S3,p);
    m.visible=p.alive&&p.sid!==S.mySid;
    m.position.set(p.x,p.y||0,p.z);
    m.rotation.y=p.yaw;
  }
  for(const sid of Object.keys(S3.playerMeshes))
    if(!seen[sid]){S3.scene.remove(S3.playerMeshes[sid]);strikeDispose(S3.playerMeshes[sid]);delete S3.playerMeshes[sid];}
  /* 練習ターゲット */
  const seenT={};
  for(const t of st.targets||[]){
    seenT[t.id]=true;
    let m=S3.targetMeshes[t.id];
    if(!m){
      m=new THREE.Group();
      const ring=new THREE.Mesh(new THREE.TorusGeometry(0.85,0.13,10,28),
        new THREE.MeshStandardMaterial({color:0xfacc15,emissive:0xf59e0b,emissiveIntensity:0.7}));
      m.add(ring);
      const core=new THREE.Mesh(new THREE.SphereGeometry(0.3,14,10),
        new THREE.MeshStandardMaterial({color:0xf43f5e,emissive:0xf43f5e,emissiveIntensity:0.8}));
      m.add(core);
      const inner=new THREE.Mesh(new THREE.TorusGeometry(0.52,0.06,8,24),
        new THREE.MeshStandardMaterial({color:0xffffff,emissive:0x67e8f9,emissiveIntensity:0.55}));
      m.add(inner);
      const stand=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.09,2.6,8),
        new THREE.MeshStandardMaterial({color:0x1e293b,roughness:0.55,metalness:0.4}));
      stand.position.y=-1.75;m.add(stand);
      const foot=new THREE.Mesh(new THREE.CylinderGeometry(0.42,0.5,0.14,14),
        new THREE.MeshStandardMaterial({color:0x111c36,roughness:0.7}));
      foot.position.y=-3.0;m.add(foot);
      S3.scene.add(m);S3.targetMeshes[t.id]=m;
    }
    m.position.set(t.x,t.y,t.z);m.rotation.y=performance.now()/700;
  }
  for(const id of Object.keys(S3.targetMeshes))
    if(!seenT[id]){S3.scene.remove(S3.targetMeshes[id]);strikeDispose(S3.targetMeshes[id]);delete S3.targetMeshes[id];}
  /* トレーサー */
  for(const l of S3.tracerLines){S3.scene.remove(l);l.geometry.dispose();l.material.dispose();}
  S3.tracerLines=[];
  for(const t of st.tracers||[]){
    const geo=new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(t.x1,t.y1,t.z1),new THREE.Vector3(t.x2,t.y2,t.z2)]);
    const line=new THREE.Line(geo,new THREE.LineBasicMaterial({
      color:t.team===0?0x67e8f9:0xf9a8d4,transparent:true,opacity:0.9}));
    S3.scene.add(line);S3.tracerLines.push(line);
  }
  if(me){
    const inp=PF.input;
    const nowMs=performance.now();
    S3.slideK=(S3.slideK||0)+(((me.sliding||performance.now()<(PF.slideFxUntil||0))?1:0)-(S3.slideK||0))*0.22;
    S3.dashK=(S3.dashK||0)+(((me.dashing||performance.now()<(PF.dashFxUntil||0))?1:0)-(S3.dashK||0))*0.22;
    const moving=Math.abs(inp.mx)>0.1||Math.abs(inp.mz)>0.1;
    const bob=moving&&me.alive?Math.sin(nowMs/(me.dashing?95:150))*0.035*(me.dashing?1.7:1):0;
    const eyeY=1.62+(me.y||0)-0.52*S3.slideK+bob;
    S3.camera.position.set(me.x,eyeY,me.z);
    const recoil=(PF.recoil||0);
    const look=new THREE.Vector3(
      me.x+Math.sin(inp.aim)*Math.cos(inp.pitch+recoil*0.012),
      eyeY+Math.sin(inp.pitch+recoil*0.012),
      me.z+Math.cos(inp.aim)*Math.cos(inp.pitch+recoil*0.012));
    S3.camera.lookAt(look);
    if(S3.slideK>0.03)S3.camera.rotateZ(0.06*S3.slideK);
    /* 自分の武器（簡易ビューモデル） */
    if(!S3.viewGun){
      S3.viewGun=new THREE.Group();
      const gunMat=new THREE.MeshStandardMaterial({color:0x1a2438,roughness:0.38,metalness:0.62});
      const gunDark=new THREE.MeshStandardMaterial({color:0x0c1322,roughness:0.5,metalness:0.5});
      const accent=new THREE.MeshBasicMaterial({color:0x22d3ee});
      const part=(geo,material,x,y,z,rx)=>{
        const o=new THREE.Mesh(geo,material);o.position.set(x,y,z);
        if(rx)o.rotation.x=rx;S3.viewGun.add(o);return o;};
      part(new THREE.BoxGeometry(0.075,0.115,0.52),gunMat,0,0,-0.08);          /* receiver */
      part(new THREE.BoxGeometry(0.06,0.075,0.34),gunDark,0,0.012,-0.48);       /* handguard */
      part(new THREE.CylinderGeometry(0.02,0.02,0.24,8),gunDark,0,0.03,-0.74,Math.PI/2); /* barrel */
      part(new THREE.BoxGeometry(0.055,0.07,0.09),gunMat,0,0.035,-0.88);        /* muzzle brake */
      part(new THREE.BoxGeometry(0.082,0.02,0.30),accent,0,0.045,-0.46);        /* side light strip */
      part(new THREE.BoxGeometry(0.02,0.09,0.05),gunDark,0,0.10,-0.62);         /* front sight */
      part(new THREE.BoxGeometry(0.07,0.10,0.13),gunMat,0,0.105,0.02);          /* rear sight block */
      part(new THREE.CylinderGeometry(0.032,0.032,0.10,10),
        new THREE.MeshStandardMaterial({color:0x0b1226,emissive:0x67e8f9,emissiveIntensity:0.9}),
        0,0.105,-0.06,Math.PI/2);                                               /* optic lens */
      part(new THREE.BoxGeometry(0.065,0.20,0.10),gunDark,0,-0.145,-0.16,0.24); /* magazine */
      part(new THREE.BoxGeometry(0.06,0.17,0.09),gunDark,0,-0.125,0.10,0.42);   /* grip */
      part(new THREE.BoxGeometry(0.07,0.10,0.24),gunMat,0,-0.01,0.30);          /* stock */
      part(new THREE.BoxGeometry(0.078,0.028,0.16),
        new THREE.MeshBasicMaterial({color:0xfacc15}),0,0.062,-0.20);           /* top accent */
      S3.muzzle=new THREE.Mesh(new THREE.SphereGeometry(0.085,10,8),
        new THREE.MeshBasicMaterial({color:0xfde68a,transparent:true,opacity:0.95}));
      S3.muzzle.position.set(0,0.035,-0.96);S3.muzzle.visible=false;
      S3.viewGun.add(S3.muzzle);
      S3.camera.add(S3.viewGun);S3.scene.add(S3.camera);
      S3.viewGun.scale.set(0.55,0.55,0.55);S3.viewGun.position.set(0.2,-0.2,-0.6);
    }
    S3.viewGun.visible=me.alive;
    PF.recoil=Math.max(0,(PF.recoil||0)-0.14);
    S3.viewGun.position.z=-0.6+(PF.recoil||0)*0.07;
    S3.viewGun.rotation.x=(PF.recoil||0)*0.09;
    if(S3.muzzle)S3.muzzle.visible=fxOn()&&(PF.muzzleUntil||0)>performance.now();
  const adsT=inp.ads?1:0;S3.adsK=(S3.adsK||0)+(adsT-(S3.adsK||0))*0.25;
  /* 縦画面は横視野が狭くなるので縦FOVを広げて補う */
  const baseFov=S3.camera.aspect<0.8?96:S3.camera.aspect<1.2?84:75;
  S3.camera.fov=baseFov-20*S3.adsK+9*(S3.dashK||0)+6*(S3.slideK||0);S3.camera.updateProjectionMatrix();
  const gunBob=(Math.abs(inp.mx)>0.1||Math.abs(inp.mz)>0.1)&&!inp.ads
    ?Math.sin(performance.now()/160)*0.012:0;
  S3.viewGun.position.x=0.2*(1-S3.adsK)+gunBob;
  S3.viewGun.position.y=-0.2+0.06*S3.adsK+Math.abs(gunBob)*0.7-0.1*(S3.slideK||0);
  }
  S3.renderer.render(S3.scene,S3.camera);
  if(me&&!me.alive){
    const hud=$('pfHud');
    if(hud&&!hud.dataset.dead){hud.dataset.dead='1';toast('倒された…3秒で復活');}
  }else if($('pfHud'))delete $('pfHud').dataset.dead;
}
function pfShowHitmark(head){
  const el=$('pfHitmark');if(!el)return;
  el.className='pfHitmark'+(head?' head':'');
  el.classList.remove('hidden');
  clearTimeout(el._t);el._t=setTimeout(()=>el.classList.add('hidden'),head?260:150);
}
function pfShowPopup(text,col){
  const el=$('pfPopup');if(!el)return;
  el.textContent=text;el.style.color=col||'#fff';
  el.classList.remove('hidden','pfPopAnim');void el.offsetWidth;
  el.classList.add('pfPopAnim');
  clearTimeout(el._t);el._t=setTimeout(()=>el.classList.add('hidden'),1100);
}
function pfShowHurt(){
  const el=$('pfHurt');if(!el)return;
  el.style.opacity=fxOn()?'0.85':'0.4';
  clearTimeout(el._t);el._t=setTimeout(()=>{el.style.opacity='0';},180);
}
/* サーバーからの対戦状態・終了 */
function pfBindSocket(){
  if(!S.socket||S.socket.__pfBound)return;
  S.socket.__pfBound=true;
  S.socket.on('pfState',st=>{
    if(!PF.room||st.code!==PF.room.code)return;
    PF.prevState=PF.state;PF.prevAt=PF.stateAt;
    PF.state=st;PF.stateAt=performance.now();
    pfPredReconcile(st);
    for(const e of st.events||[]){
      if(e.type==='shot'&&e.sid===S.mySid){
        /* 射撃音/反動/マズルはローカル予測で出した分と二重にしない */
        if(performance.now()-(PF.localShotAt||0)>500){
          SE.gun(e.weapon);
          PF.recoil=Math.min(1.6,(PF.recoil||0)+(e.weapon==='sniper'||e.weapon==='shotgun'?1.3:0.55));
          PF.muzzleUntil=performance.now()+45;
        }}
      else if(e.type==='hitmark'&&e.sid===S.mySid){
        SE.hitmark(e.head);pfShowHitmark(e.head);
        if(e.head)pfShowPopup('HEADSHOT','#facc15');}
      else if(e.type==='hit'&&e.sid===S.mySid){SE.hurt();pfShowHurt();}
      else if(e.type==='dash'&&e.sid===S.mySid){if(performance.now()-(PF.localDashAt||0)>600)SE.dash();PF.dashFxUntil=performance.now()+420;}
      else if(e.type==='slide'&&e.sid===S.mySid){if(performance.now()-(PF.localSlideAt||0)>600)SE.slide();PF.slideFxUntil=performance.now()+650;}
      else if(e.type==='kill'&&e.by===S.mySid){
        const nowMs=performance.now();
        PF.killCombo=(nowMs-(PF.lastKillAt||0)<4000)?(PF.killCombo||0)+1:1;
        PF.lastKillAt=nowMs;
        SE.killCombo(PF.killCombo);pfShowHitmark(true);
        pfShowPopup(PF.killCombo>=4?'ランページ！':PF.killCombo===3?'トリプルキル！'
          :PF.killCombo===2?'ダブルキル！':'キル！',
          PF.killCombo>=2?'#f472b6':'#fff');}
      else if(e.type==='targetDown'&&e.sid===S.mySid){
        SE.coinCombo(6);pfShowHitmark(false);pfShowPopup('ターゲット破壊！','#facc15');}
    }
  });
  S.socket.on('pfEnded',data=>{
    if(!PF.room||data.code!==PF.room.code)return;
    PF.ended=data;
    if(data.profile){S.profile=data.profile;updateProfileUI();}
    if(PF.inputTimer){clearInterval(PF.inputTimer);PF.inputTimer=null;}
    if(PF.raf){cancelAnimationFrame(PF.raf);PF.raf=0;}
    if(document.pointerLockElement)document.exitPointerLock();
    const game=data.game,isArena=game==='arena';
    const rows=data.results.players.map((p,i)=>[
      (i+1)+'位 '+p.name+(p.bot?'（CPU）':'')+(game==='strike'&&data.results.winnerTeam!=null
        ?' / '+(p.team===0?'シアンチーム':'ピンクチーム'):''),
      p.kills+(isArena?'撃破':'キル')+' / '+p.deaths+'デス']);
    const title=data.results.practice?'練習終了'
      :data.reward.win?'勝利！':data.reward.draw?'引き分け':'敗北';
    if(data.reward.win)SE.victory();else if(!data.results.practice)SE.defeat();else SE.coin();
    pfShell(isArena?'NEON ARENA':'NEON STRIKE',
      pfResultHtml(title,rows,data.reward));
    PF.room=null;PF.pred=null;
    bindResult(()=>pfVersusTitle(game));
  });
}
