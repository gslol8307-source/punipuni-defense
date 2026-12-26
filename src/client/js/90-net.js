/* ================= networking ================= */
function serverUrl(){
  const q=new URLSearchParams(location.search).get('server');
  return q||window.GAME_SERVER_URL||undefined;
}
const OP_EVENTS=new Set(['upgradeUnit','evolveUnit','pullGacha','openBox','exchangeGinger','exchangeSantaFarm','claimQuest','claimBattlePass','buySkin','redeemCode','claimMail','sendGift','claimAfk','claimCollection','claimBeginner','rollTrait','exchangeDupes','clanCreate','clanDonate','marketBuy','claimRankingReward','redeemInvite','pullEquipGacha','enhanceEquip','dismantleEquip','adminGrant','adminGrantChance','adminGrantRandom','adminMail','claimStoryReward','claimSeasonReward','claimLoginMilestone','claimFreeBox','claimWorldEvent','auctionCreate','auctionBid','auctionBuyNow','auctionCancel','claimClanWarReward','arenaMatch','exchangeUnit','buyFurniture','adoptPet','feedPet','evolvePet','minigameFinish']);
function emitCb(event,payload){
  /* Phase 1: 通貨操作にはopIdを付け、二重送信・再送で二重付与/二重消費しない */
  if(OP_EVENTS.has(event)&&payload&&typeof payload==='object'&&!payload.opId)
    payload={...payload,opId:'op_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,12)};
  return new Promise(resolve=>{
    if(!S.socket||!S.socket.connected){resolve({ok:false,error:'未接続'});return;}
    let done=false;
    const timer=setTimeout(()=>{if(!done){done=true;resolve({ok:false,error:'応答なし'});pingCheck();}},12000);
    const cb=res=>{if(!done){done=true;clearTimeout(timer);resolve(res||{ok:true});}};
    /* payload省略時も必ずオブジェクトを送る（省略するとサーバー側でackがpayload扱いになり応答が返らない） */
    S.socket.emit(event,payload===undefined?{}:payload,cb);
  });
}
let connectGen=0;
/* このタブ固有のID。再接続時に「自分の前の接続」と「別の画面」をサーバーが区別できるようにする */
let _tabIdCache=null;
function tabId(){
  if(_tabIdCache)return _tabIdCache;
  try{
    let id=sessionStorage.getItem('neonTabId');
    if(!id){id=Math.random().toString(36).slice(2)+Date.now().toString(36);sessionStorage.setItem('neonTabId',id);}
    _tabIdCache=id;
  }catch(e){
    /* Apps Scriptのiframe等でsessionStorageが使えない場合はこの画面だけのIDにする */
    _tabIdCache=Math.random().toString(36).slice(2)+Date.now().toString(36);
  }
  return _tabIdCache;
}
/* 見た目は接続中でも実際は死んでいる接続（スマホ画面切替・回線切替）を検知して静かに繋ぎ直す */
let pingChecking=false;
function pingCheck(){
  const sk=S.socket;
  window.__neonSocket=sk; /* Phase 0: テスト/デバッグ用ハンドル */
  if(!sk||!sk.connected||pingChecking)return;
  pingChecking=true;
  let done=false;
  const timer=setTimeout(()=>{
    if(done)return;done=true;pingChecking=false;
    if(S.socket===sk&&sk.connected){try{sk.disconnect();}catch(e){}try{sk.connect();}catch(e){}}
  },4000);
  try{
    sk.emit('clientPing',()=>{
      if(done)return;done=true;pingChecking=false;clearTimeout(timer);
    });
  }catch(e){done=true;pingChecking=false;clearTimeout(timer);}
}
function connect(forcePolling){
  const gen=++connectGen;
  const qTransport=new URLSearchParams(location.search).get('transport');
  const pollingOnly=!!forcePolling||qTransport==='polling'||!!window.GAME_FORCE_POLLING;
  S.pollingOnly=pollingOnly;
  const prev=S.socket;
  if(prev){
    try{prev.removeAllListeners();}catch(e){}
    try{prev.disconnect();}catch(e){}
  }
  S.socket=io(serverUrl(),{
    transports:pollingOnly?['polling']:['polling','websocket'],
    rememberUpgrade:false,
    reconnection:true,reconnectionAttempts:Infinity,
    reconnectionDelay:500,reconnectionDelayMax:3000,randomizationFactor:0.5,
    timeout:10000,forceNew:true,auth:{protocolVersion:PROTOCOL_VERSION,release:RELEASE},
  });
  const sk=S.socket;
  const isCurrent=()=>gen===connectGen&&S.socket===sk;
  let fellBack=false,errCount=0,watchTimer=null,sessionReplaced=false,everConnected=false,sessionRetry=0;
  const clearWatch=()=>{if(watchTimer){clearTimeout(watchTimer);watchTimer=null;}};
  const fallback=()=>{
    if(!isCurrent()||sessionReplaced||pollingOnly||fellBack||sk.connected)return;
    fellBack=true;clearWatch();
    $('connState').textContent='接続方式を切り替え中…';
    connect(true);
  };
  const recreate=()=>{
    if(!isCurrent()||sessionReplaced||sk.connected)return;
    clearWatch();
    $('connState').textContent='再接続中…';
    connect(pollingOnly);
  };
  /* 繋がらないまま固まったら、方式切替/作り直しで必ず復旧を試みる */
  const armWatchdog=()=>{
    clearWatch();
    watchTimer=setTimeout(()=>{
      if(!isCurrent()||sessionReplaced||sk.connected)return;
      if(!pollingOnly)fallback();
      else recreate();
    },pollingOnly?30000:(everConnected?15000:10000));
  };
  armWatchdog();
  const restoreSession=()=>{
    const wasMode=S.mode;
    const wasBattle=wasMode==='battle';
    const roomCode=(S.battle&&S.battle.roomCode)||S.playSel.roomCode||'';
    if(S.battle){
      if(S.battle.stage)S.playSel.stage=S.battle.stage;
      if(S.battle.islandId)S.playSel.islandId=S.battle.islandId;
      if(S.battle.difficulty)S.playSel.difficulty=S.battle.difficulty;
    }
    const after=()=>{
      if(wasBattle&&roomCode&&S.profile){
        S.playSel.roomCode=roomCode;
        joinBattle(roomCode);
      }
    };
    const token=localStorage.getItem('neonToken');
    if(token){
      if(!S.profile)$('connState').textContent='自動ログイン中…';
      emitCb('tokenLogin',{token:token,tabId:tabId()}).then(res=>{
        if(!isCurrent())return;
        if(res&&res.ok){sessionRetry=0;onAuth(res,!!S.profile);after();}
        else if(res&&res.code==='SESSION_ACTIVE'&&sessionRetry<6){
          sessionRetry++;
          setTimeout(()=>{if(isCurrent()&&sk.connected)restoreSession();},1500);
        }
        else if(res&&res.code==='SESSION_ACTIVE'){
          sessionReplaced=true;clearWatch();
          try{sk.io.opts.reconnection=false;}catch(e){}
          $('connState').textContent='別の画面でログイン中のため切断しました';
          toast('別の画面でログイン中です。この画面は切断しました');
          try{sk.disconnect();}catch(e){}
        }
        else{
          localStorage.removeItem('neonToken');
          if(!S.profile){
            $('connState').textContent=pollingOnly?'接続済み（互換モード）':'接続済み';
            $('loginErr').textContent='';
          }
        }
      });
    }else if(S.profile&&S.profile.isGuest){
      /* ゲストはトークンが無いので、再接続時に必ず入り直す（未認証のまま固まる防止） */
      emitCb('guest',{displayName:S.profile.displayName||undefined,tabId:tabId()}).then(res=>{
        if(!isCurrent())return;
        if(res&&res.ok){onAuth(res,true);after();}
      });
    }
  };
  sk.on('serverInfo',info=>{
    if(!isCurrent()||!info)return;
    if(info.flags)Object.assign(FLAGS,info.flags);
    S.serverRelease=info.release||null;
    if(info.protocolVersion&&info.protocolVersion!==PROTOCOL_VERSION){
      /* プロトコル不一致: 古い画面のまま遊ばせず、一度だけ静かに再読み込み */
      try{
        if(!sessionStorage.getItem('neonProtoReload')){
          sessionStorage.setItem('neonProtoReload','1');
          location.reload();
        }
      }catch(e){}
    }
  });
  sk.on('connect',()=>{
    if(!isCurrent())return;
    everConnected=true;
    errCount=0;clearWatch();
    S.mySid=sk.id;
    $('connState').textContent=pollingOnly?'接続済み（互換モード）':'接続済み';
    perfMark('connected');
    restoreSession();
  });
  sk.on('sessionReplaced',data=>{
    if(!isCurrent())return;
    /* 同じアカウントで別の画面がログインした。この画面は再接続して奪い返さない */
    sessionReplaced=true;clearWatch();
    try{sk.io.opts.reconnection=false;}catch(e){}
    $('connState').textContent='別の画面でログインしたため切断しました';
    toast((data&&data.msg)||'別の画面でログインしたため、この画面は切断しました');
    try{sk.disconnect();}catch(e){}
  });
  sk.on('disconnect',reason=>{
    if(!isCurrent())return;
    if(sessionReplaced){
      $('connState').textContent='別の画面でログインしたため切断しました';
      return;
    }
    $('connState').textContent='切断されました。再接続中…';
    if(S.profile)setTimeout(()=>{
      if(isCurrent()&&!sessionReplaced&&!sk.connected)
        toast('サーバーから切断されました。再接続中…');
    },8000);
    /* サーバー側切断ではSocket.IOは自動再接続しないので、手動で繋ぎ直す */
    if(reason==='io server disconnect'||reason==='io client disconnect'){
      setTimeout(()=>{if(isCurrent()&&!sk.connected)sk.connect();},600);
    }
    armWatchdog();
  });
  sk.on('connect_error',()=>{
    if(!isCurrent())return;
    errCount++;
    $('connState').textContent='サーバーに接続できません（再試行中…）';
    if(!pollingOnly&&errCount>=3)fallback();
    else if(pollingOnly&&errCount>=8)recreate();
  });
  sk.on('catalog',cat=>{
    const wasXmas=!!(S.catalog&&S.catalog.xmasActive);
    S.catalog=cat;noteServerNow(cat&&cat.serverNow);
    if(S.mode!=='battle'&&!!cat.xmasActive!==wasXmas)buildLobby();
    if(S.mode==='login')buildLobby();
    updateProfileUI();
    if(S.panel)renderPanel(S.panel);
  });
  sk.on('profileUpdate',data=>{
    if(data&&data.profile){S.profile=data.profile;noteServerNow(data.profile.season&&data.profile.season.serverNow);updateProfileUI();
      if(S.panel&&['loadout','shop','event','quests','pass','profile','collection','ranking'].includes(S.panel))
        renderPanel(S.panel);
      renderPlaceBar();
    }
  });
  sk.on('lobbyState',data=>{
    if(S.mode!=='lobby')return;
    S.lobbyPlayers=(data&&data.players)||[];
    syncRemotes(S.lobbyPlayers);
    if(S.panel==='online')renderPanel('online');
  });
  sk.on('battleState',state=>{
    /* ロビー帰還直後に遅れて届いた旧ルームの状態でバトル画面に戻らない */
    if(S.mode!=='battle'&&S.leftBattleAt&&Date.now()-S.leftBattleAt<3000)return;
    if(S.mode!=='battle')enterBattleMode(state);
    syncBattle(state);
  });
  sk.on('chatMsg',data=>{
    if(data)addChat((data.title?'〈'+data.title+'〉':'')+(data.name||'?'),data.msg||'');
  });
  sk.on('notice',data=>{if(data&&data.msg)toast(data.msg);});
  sk.on('auctionUpdate',()=>{
    if(S.panel==='market'&&S.marketTab==='auction'
      &&!(document.activeElement&&/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)))
      renderPanel('market');
  });
  sk.on('reward',data=>{
    if(!data)return;
    if(S.mode==='battle'){S._battleRewards=S._battleRewards||{};['coins','gems','shards','ginger'].forEach(k=>{S._battleRewards[k]=(S._battleRewards[k]||0)+(data[k]||0);});}
    /* Stage 4: shared reward FX (SVG icons + count-up + fly to bar).
       Reason text is escaped inside rewardToast. */
    rewardToast(data.reason||'報酬',
      {coin:data.coins,gem:data.gems,shard:data.shards,token:data.ginger,xp:data.xp});
    SE.coin();
  });
  sk.on('announce',data=>{
    if(data&&data.text)showAnnounce(data.text,data.from);
  });
  sk.on('worldEvent',data=>{
    if(data&&data.active)toast('ワールドイベント発生中！ イベント画面から受け取ろう','reward');
    if(S.panel==='event')renderPanel('event');
  });
  sk.on('emote',data=>{
    if(!data)return;
    const r=remotes.get(data.sid);
    if(r)r.anim=data.kind;
  });
  sk.on('inviteReceived',data=>{
    if(!data)return;
    showInvite(data.fromName,data.roomCode);
  });
  /* Stage 12: ホーム招待（ホーム画面から入れる） */
  sk.on('homeInvite',data=>{
    if(!data)return;
    S.homeInvite={fromName:data.fromName||'プレイヤー',code:data.code||''};
    toast((data.fromName||'プレイヤー')+' のマイホームに招待された（ホーム画面から入れる）','reward');
    SE.coin();
    if(S.panel==='home')renderPanel('home');
  });
  /* trade */
  sk.on('tradeIncoming',data=>{
    if(!data)return;
    showTradeIncoming(data.fromSid,data.fromName);
  });
  sk.on('tradeState',data=>{
    S.trade=data;
    renderTrade();
  });
  sk.on('tradeDone',data=>{
    S.trade=null;closeModal();
    const received=(data&&data.received)||[];
    showSimpleModal('◆ トレード成立！',
      received.length
        ?'受け取ったユニット:<br>'+received.map(id=>{
            const u=unitOf(id);return '<b>'+esc(u?u.name:id)+'</b>';}).join('<br>')
        :'トレードが完了しました。');
    SE.gacha();
  });
  sk.on('tradeCancelled',()=>{
    if(S.trade){S.trade=null;closeModal();toast('トレードがキャンセルされました');}
  });
}
function onAuth(res,silent){
  perfMark('lobby');
  if(res.token)localStorage.setItem('neonToken',res.token);
  if(res.profile)S.profile=res.profile;
  const first=S.mode==='login';
  S.mode='lobby';
  document.body.classList.remove('loginMode');
  $('loginScr').classList.add('hidden');
  ['modeLabel','topBar','rail','chatBox','settingsBtn'].forEach(id=>{const e=$(id);if(e)e.classList.remove('hidden');});
  $('modeSub').textContent='ロビー';
  if(first){
    buildLobby();
    player.pos.set(3.4,0,17);player.ry=Math.PI;cam.yaw=0;cam.pitch=0.42;
    clearRemotes();clearBattleEntities();
  }
  if(player.mesh)player.mesh.visible=true;
  setPlayerMesh(S.profile&&S.profile.skin,S.profile&&S.profile.displayName,
    S.profile&&S.profile.isAdmin,null,S.profile&&S.profile.title);
  updateProfileUI();
  if(res.loginBonus&&!silent){
    const b=res.loginBonus;
    const parts=[];
    if(b.coins)parts.push(curHtml('coin',b.coins,true));
    if(b.gems)parts.push(curHtml('gem',b.gems,true));
    if(b.ginger)parts.push(curHtml('token',b.ginger,true));
    showSimpleModal('◆ ログインボーナス（'+esc(b.day||1)+'日目）',
      (parts.join('<br>')||'ボーナスを受け取りました')+
      (b.streak?'<br>連続ログイン <b>'+esc(b.streak)+'日</b>！ 明日もログインで継続':'')+
      (b.seasonPoints?'<br>シーズンポイント +'+esc(b.seasonPoints)+'pt':'')+
      (b.milestone?'<br><b>節目報酬（連続'+esc(b.milestone.days)+'日）が受け取れる！</b> イベント画面へ':'') );
    SE.gacha();
    if(b.coins)flyCurrency('coin',10,{x:innerWidth/2,y:innerHeight*0.55});
    if(b.gems)setTimeout(()=>flyCurrency('gem',8,{x:innerWidth/2,y:innerHeight*0.55}),250);
  }else if(first){
    toast('ようこそ、'+((S.profile&&S.profile.displayName)||'')+'！');
  }
  if(AudioSys.ctx)startBgm('lobby');
  /* NEON Ver.1.0: ログイン直後はNEON HUBから始める */
  if(typeof pfBindSocket==='function')pfBindSocket();
  if(first&&typeof showHub==='function'&&flagOn('platform'))showHub();
  else if(S.mode==='hub'&&typeof renderHub==='function')renderHub();
}
let _lastKnownLevel=null;
function updateProfileUI(){
  const p=S.profile;if(!p)return;
  const lv=p.level||1;
  if(_lastKnownLevel!=null&&lv>_lastKnownLevel&&typeof showLevelUp==='function')showLevelUp(lv);
  _lastKnownLevel=lv;
  $('curCoins').textContent=fmt(p.coins);
  $('curGems').textContent=fmt(p.gems);
  $('curShards').textContent=fmt(p.shards);
  const xmas=!!(S.catalog&&S.catalog.xmasActive);
  $('curGingerWrap').classList.toggle('hidden',!xmas&&!(p.ginger>0));
  $('curGinger').textContent=fmt(p.ginger);
  $('profLv').textContent='Lv'+(p.level||1);
  $('profName').textContent=(p.isAdmin?'★ ':'')+(p.displayName||'-')+(p.title?' 〈'+p.title+'〉':'');
  $('profName').title=(p.displayName||'')+(p.title?' 〈'+p.title+'〉':'');
  $('adminBtn').classList.toggle('hidden',!p.isAdmin);
  const claimable=(p.quests||[]).some(q=>!q.claimed&&(q.progress||0)>=(q.target||1))
    ||!!(p.season&&p.season.claimable&&p.season.claimable.length)
    ||!!(p.freeBox&&p.freeBox.ready)
    ||!!(p.worldEvent&&p.worldEvent.active&&!p.worldEvent.claimed)
    ||!!(p.login&&p.login.claimableMilestone);
  $('questBadge').classList.toggle('hidden',!claimable);
  const nameKey=p.displayName+'|'+(p.title||'');
  if(player.mesh&&player.mesh.userData.nameShown!==nameKey){
    player.mesh.userData.nameShown=nameKey;
    setPlayerMesh(p.skin,p.displayName,p.isAdmin,null,p.title);
    if(player.mesh)player.mesh.userData.nameShown=nameKey;
  }
}
function enterBattleMode(state){
  S.mode='battle';
  document.body.classList.add('battleMode');
  S.battleOverShown=false;S.prevPhase=null;lastPlaceBarKey='';S._battleRewards={};S._lastLives=null;
  closePanel();closeModal();
  clearRemotes();clearBattleEntities();
  if(state&&state.path)buildBattleArena(state.path,state.stage,state.islandId);
  const b=bounds;
  player.pos.set((b.minX+b.maxX)/2,0,b.maxZ-3);
  player.vel.set(0,0,0);player.ry=Math.PI;cam.yaw=0;
  $('modeSub').textContent='バトル'+(state&&state.roomCode?' / ROOM '+state.roomCode:'');
  ['battleHud','placeBar','camBtn','leaveBtn'].forEach(id=>$(id).classList.remove('hidden'));
  $('prompt').classList.add('hidden');
  if(AudioSys.ctx)startBgm('battle');
}
function leaveBattle(){
  if(S.socket)S.socket.emit('leaveBattle');
  S.mode='lobby';S.battle=null;S.prevPhase=null;S.leftBattleAt=Date.now();
  document.body.classList.remove('battleMode');
  closeModal();clearRemotes();clearBattleEntities();
  buildLobby();
  player.pos.set(3.4,0,17);player.vel.set(0,0,0);player.ry=Math.PI;cam.yaw=0;
  playAreaInside=false;
  $('modeSub').textContent='ロビー';
  ['battleHud','placeBar','camBtn','leaveBtn','bossBar','towerPanel']
    .forEach(id=>$(id).classList.add('hidden'));
  if(AudioSys.ctx)startBgm('lobby');
  toast('ロビーに戻りました');
}
function joinBattle(roomCode){
  const stages=(S.catalog&&S.catalog.stages)||[];
  const diffs=(S.catalog&&S.catalog.difficulties)||[];
  const stage=S.playSel.stage||(stages[0]&&stages[0].id);
  const difficulty=S.playSel.difficulty||(diffs[0]&&diffs[0].id);
  return emitCb('enterBattle',{stage:stage,islandId:flagOn('worldMap')?(S.playSel.islandId||null):null,storyChapter:S.playSel.storyChapter||null,difficulty:difficulty,mode:S.playSel.mode||'normal',roomCode:roomCode||''})
    .then(res=>{
      if(res&&res.ok===false){toast(res.error||'バトルに入れませんでした');SE.error();return res;}
      closePanel();
      if(S.mode!=='battle')enterBattleMode(null);
      toast('バトル開始！');
      return res;
    });
}
$('leaveBtn').addEventListener('click',leaveBattle);
$('camBtn').addEventListener('click',()=>{
  S.camMode=S.camMode==='follow'?'top':'follow';
  $('camBtn').textContent='カメラ: '+(S.camMode==='follow'?'追従':'俯瞰');
  SE.click();
});
function sendChat(){
  const inp=$('chatInp');const msg=inp.value.trim();
  if(!msg)return;
  inp.value='';
  if(S.socket)S.socket.emit('chat',{msg:msg});
  inp.blur();
}
$('chatInp').addEventListener('keydown',e=>{
  if(e.code==='Enter'){e.preventDefault();sendChat();}
  e.stopPropagation();
});

