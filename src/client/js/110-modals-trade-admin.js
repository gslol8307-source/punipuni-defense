/* ================= modals ================= */
function closeModal(){$('modalWrap').innerHTML='';}
function showSimpleModal(title,html){
  closeModal();
  const div=document.createElement('div');
  div.className='overlay';
  div.innerHTML='<div class="sheet" style="width:min(440px,94vw);text-align:center">'+
    '<h2>'+title+'</h2><div style="line-height:1.9">'+html+'</div>'+
    '<button class="btn primary" id="modalOk" style="margin-top:16px;padding:11px 34px">OK</button></div>';
  $('modalWrap').appendChild(div);
  $('modalOk').onclick=()=>{SE.click();closeModal();};
}
function showInvite(fromName,roomCode){
  closeModal();
  const div=document.createElement('div');
  div.className='overlay';
  div.innerHTML='<div class="sheet" style="width:min(440px,94vw);text-align:center">'+
    '<h2>◆ バトル招待</h2>'+
    '<p><b>'+esc(fromName||'プレイヤー')+'</b> から招待が届きました</p>'+
    '<p class="muted">ルームコード: <b style="color:var(--text)">'+esc(roomCode||'')+'</b></p>'+
    '<div class="row" style="justify-content:center;margin-top:16px">'+
    '<button class="btn primary" id="inviteAccept">参加する</button>'+
    '<button class="btn" id="inviteDecline">辞退</button></div></div>';
  $('modalWrap').appendChild(div);
  SE.announce();
  $('inviteAccept').onclick=()=>{
    closeModal();
    S.playSel.roomCode=roomCode||'';
    joinBattle(roomCode||'');
  };
  $('inviteDecline').onclick=()=>{SE.click();closeModal();};
}

/* ---- gacha / box pull ---- */
let pulling=false;
function rarityRank(key){
  const order=Object.keys(rarities());
  const i=order.indexOf(key);
  return i<0?0:i;
}
function bestResultRarity(results){
  let best=null,bestRank=-1;
  (results||[]).forEach(r=>{
    const rank=rarityRank(r.rarity);
    if(rank>bestRank){bestRank=rank;best=r.rarity;}
  });
  return {rarity:best,rank:bestRank};
}
function doPull(event,payload){
  if(pulling)return;
  pulling=true;
  closeModal();
  const div=document.createElement('div');
  div.className='overlay';div.id='gachaOverlay';
  const g=(S.catalog&&S.catalog.gacha)||{};
  const pity=(S.profile&&S.profile.pity)||0,pityAt=g.pityAt||50;
  div.innerHTML='<div id="gachaGate"><span class="gateCore">◎</span></div>'+
    '<div id="gachaPullLabel" style="font-weight:900;letter-spacing:.2em;color:#a5f3fc">召喚中…</div>'+
    (event==='pullGacha'
      ?'<div class="pityBox gachaPity"><div class="pityHead"><span>天井カウンター</span>'+
       '<b>あと '+Math.max(0,pityAt-pity)+' 回でLegend以上確定</b></div>'+
       '<div class="pityTrack"><div class="pityFill" style="width:'+clamp(pity/pityAt*100,0,100)+'%"></div></div></div>'
      :'');
  $('modalWrap').appendChild(div);
  SE.gacha();
  const started=Date.now();
  emitCb(event,payload).then(res=>{
    const wait=Math.max(0,900-(Date.now()-started));
    setTimeout(()=>{
      if(!res||res.ok===false){
        pulling=false;closeModal();
        toast((res&&res.error)||'召喚に失敗しました');SE.error();
        return;
      }
      if(res.profile){S.profile=res.profile;updateProfileUI();}
      /* Stage 4 near-miss: gate light climbs rarity colors; an epic best
         flashes legend-gold twice before settling (near miss), a legend+
         best keeps escalating into the reveal. */
      const results=res.results||[];
      const best=bestResultRarity(results);
      const order=Object.keys(rarities());
      const legendRank=rarityRank('legend'),epicRank=rarityRank('epic');
      const gate=$('gachaGate'),label=$('gachaPullLabel');
      const setGate=(rarity,text)=>{
        if(!gate)return;
        const c=rarityInfo(rarity).color;
        gate.style.borderColor=c;
        gate.style.boxShadow='0 0 54px '+c+',inset 0 0 54px '+c;
        gate.style.color=c;
        if(text&&label){label.textContent=text;label.style.color=c;}
      };
      const finish=()=>{
        pulling=false;
        showPullResults(results);
        if(S.panel)renderPanel(S.panel);
      };
      if(!fxOn()||!gate){finish();return;}
      const steps=[];
      for(let r=0;r<=Math.min(best.rank,legendRank);r++)steps.push(order[r]);
      let delay=0;
      steps.forEach((rarity,i)=>{
        setTimeout(()=>{setGate(rarity,i===steps.length-1?'…！':'召喚中…');SE.tick();},delay);
        delay+=170;
      });
      if(best.rank===epicRank){
        /* near miss: legend color tease, then settle back to epic */
        setTimeout(()=>{setGate('legend','Legend…!?');SE.nearMiss();},delay+120);
        setTimeout(()=>{setGate('epic','ニアミス！ Epic確定');SE.tick();},delay+760);
        setTimeout(finish,delay+1180);
      }else if(best.rank>=legendRank){
        setTimeout(()=>{setGate(best.rarity,'高レアリティ確定！');SE.nearMiss();
          gate.classList.add('gateBurst');},delay+140);
        setTimeout(finish,delay+820);
      }else{
        setTimeout(finish,delay+260);
      }
    },wait);
  });
}
function showPullResults(results){
  closeModal();
  const hasFeatured=results.some(r=>r.featured);
  const hasHigh=results.some(r=>r.featured||isHighRarity(r.rarity));
  const div=document.createElement('div');
  div.className='overlay';div.id='gachaOverlay';
  if(hasHigh)div.style.background='rgba(2,2,10,0.96)';
  const featuredUnit=results.find(r=>r.featured);
  const g=(S.catalog&&S.catalog.gacha)||{};
  const pity=(S.profile&&S.profile.pity)||0,pityAt=g.pityAt||50;
  let html='';
  if(hasHigh)html+='<div class="gachaRays"></div>';
  if(featuredUnit){
    const u=unitOf(featuredUnit.unitId);
    html+='<div id="featuredBanner"> PICKUP '+(u?esc(u.name):'')+' </div>';
  }else if(hasHigh){
    html+='<div id="featuredBanner"> 高レアリティ出現！ </div>';
  }
  html+='<div id="gachaResults">'+results.map((r,i)=>{
    const u=unitOf(r.unitId)||{name:r.unitId,rarity:r.rarity};
    const rarity=r.rarity||u.rarity;
    const ri=rarityInfo(rarity);
    return '<div class="gcard '+rarityClass(rarity)+(r.featured?' featured':'')+
      (isHighRarity(rarity)?' gcardHigh':'')+'" '+
      'style="'+rarityBorderStyle(rarity)+';animation-delay:'+(i*0.13)+'s;--rar:'+esc(ri.color)+'">'+
      (r.isNew?'<span class="new">NEW!</span>':'')+
      unitFaceHtml(u)+
      '<div class="nm">'+esc(u.name)+'</div>'+
      '<div class="small" style="color:'+esc(ri.color)+';font-weight:800">'+esc(ri.label)+'</div>'+
      (r.shards?'<div class="shardGain">'+CUR_SVG.shard+'<small>シャード</small><b data-shard="'+r.shards+'">+0</b></div>':'')+
      (r.shiny?'<div class="small" style="color:#fde68a;font-weight:900">シャイニー</div>':'')+
      '</div>';
  }).join('')+'</div>'+
  '<div class="pityBox gachaPity"><div class="pityHead"><span>天井カウンター</span>'+
  '<b class="'+(pityAt-pity<=10?'pityNear':'')+'">あと '+Math.max(0,pityAt-pity)+' 回でLegend以上確定</b></div>'+
  '<div class="pityTrack"><div class="pityFill" style="width:'+clamp(pity/pityAt*100,0,100)+'%"></div></div>'+
  '<div class="small muted">'+pity+' / '+pityAt+' 回</div></div>'+
  '<button class="btn primary" id="gachaOk" style="padding:12px 42px;font-size:16px">OK</button>';
  div.innerHTML=html;
  $('modalWrap').appendChild(div);
  /* reward FX: shard count-up + fly to the currency bar, light + sound */
  const totalShards=results.reduce((a,r)=>a+(r.shards||0),0);
  div.querySelectorAll('[data-shard]').forEach((el,i)=>{
    setTimeout(()=>countUp(el,Number(el.dataset.shard),700,'+'),350+i*130);
  });
  if(totalShards>0)setTimeout(()=>flyCurrency('shard',Math.min(12,4+totalShards/8),
    {x:innerWidth/2,y:innerHeight*0.55}),650);
  if(hasHigh)SE.gachaHigh();
  else SE.coin();
  if(hasFeatured)screenShake(0.2);
  $('gachaOk').onclick=()=>{SE.click();closeModal();};
}

/* ================= trade ================= */
function showTradeIncoming(fromSid,fromName){
  closeModal();
  const div=document.createElement('div');
  div.className='overlay';
  div.innerHTML='<div class="sheet" style="width:min(440px,94vw);text-align:center">'+
    '<h2>◆ トレード申請</h2>'+
    '<p><b>'+esc(fromName||'プレイヤー')+'</b> からトレードの申請が届きました</p>'+
    '<div class="row" style="justify-content:center;margin-top:16px">'+
    '<button class="btn primary" id="tradeAccept">受諾する</button>'+
    '<button class="btn" id="tradeDecline">拒否</button></div></div>';
  $('modalWrap').appendChild(div);
  SE.announce();
  $('tradeAccept').onclick=()=>{
    closeModal();
    if(S.socket)S.socket.emit('tradeRespond',{accept:true});
  };
  $('tradeDecline').onclick=()=>{
    closeModal();
    if(S.socket)S.socket.emit('tradeRespond',{accept:false});
  };
}
function confirmStage(v){
  if(typeof v==='number')return v;
  return v?1:0;
}
function offerItemHtml(unitId,side,idx){
  const u=unitOf(unitId);
  if(!u)return '<div class="offerItem"><span>'+esc(unitId)+'</span></div>';
  const own=ownedOf(unitId);
  const st=effStats(u,own);
  const ri=rarityInfo(u.rarity);
  const inner='<span><b style="color:'+esc(ri.color)+'">'+esc(u.name)+'</b> '+
    '<span class="small muted">['+esc(ri.label)+'] 攻'+fmt(st.atk)+' HP'+fmt(st.hp)+'</span></span>'+
    (side==='mine'?'<span class="muted">✕</span>':'');
  if(side==='mine')
    return '<button class="offerItem" data-unoffer="'+idx+'" style="'+rarityBorderStyle(u.rarity)+'">'+inner+'</button>';
  return '<div class="offerItem" style="'+rarityBorderStyle(u.rarity)+'">'+inner+'</div>';
}
function renderTrade(){
  const st=S.trade;
  if(!st){closeModal();return;}
  const myOffer=st.myOffer||[],theirOffer=st.theirOffer||[];
  const myStage=confirmStage(st.myConfirm),theirStage=confirmStage(st.theirConfirm);
  const stageLabel=s=>s>=2?'最終決定済み ✓':s===1?'内容確認済み':'未確認';
  const owned=ownedUnitsSorted();
  const offerCount={};
  myOffer.forEach(id=>{offerCount[id]=(offerCount[id]||0)+1;});
  closeModal();
  const div=document.createElement('div');
  div.className='overlay';
  div.innerHTML='<div class="sheet"><h2>◆ トレード</h2>'+
    '<div class="tradeCols">'+
      '<div class="tradeSide"><h4>あなた</h4>'+
        (myOffer.length?myOffer.map((id,i)=>offerItemHtml(id,'mine',i)).join('')
          :'<div class="muted small">下の一覧からタップして投入</div>')+
        '<div class="small" style="margin-top:8px;color:'+(myStage?'var(--ok)':'var(--muted)')+'">'+
          stageLabel(myStage)+'</div></div>'+
      '<div class="tradeArrow">⇄</div>'+
      '<div class="tradeSide"><h4>'+esc(st.partnerName||'相手')+'</h4>'+
        (theirOffer.length?theirOffer.map(id=>offerItemHtml(id,'theirs')).join('')
          :'<div class="muted small">まだ投入されていません</div>')+
        '<div class="small" style="margin-top:8px;color:'+(theirStage?'var(--ok)':'var(--muted)')+'">'+
          stageLabel(theirStage)+'</div></div>'+
    '</div>'+
    '<div class="small muted">内容を変更すると、双方の確認がリセットされます。</div>'+
    '<div class="section">あなたの所持ユニット（タップで投入）</div>'+
    '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(128px,1fr));max-height:240px;overflow-y:auto">'+
      owned.map(u=>{
        const own=ownedOf(u.id);
        const left=(own.count||1)-(offerCount[u.id]||0);
        return '<button class="ucard '+rarityClass(u.rarity)+'" style="'+rarityBorderStyle(u.rarity)+
          (left<=0?';opacity:.4':'')+'" data-offer="'+esc(u.id)+'"'+(left<=0?' disabled':'')+'>'+
          '<div class="nm">'+esc(u.name)+'</div>'+
          '<div class="st">'+esc(rarityInfo(u.rarity).label)+'　残り ×'+left+'</div></button>';
      }).join('')+
    '</div>'+
    '<div class="row" style="justify-content:space-between;margin-top:16px">'+
      '<button class="btn danger" id="tradeCancelBtn">キャンセル</button>'+
      '<button class="btn '+(myStage===1?'gold':'primary')+'" id="tradeConfirmBtn"'+
        (myStage>=2?' disabled':'')+' style="padding:12px 30px">'+
        (myStage>=2?'最終決定済み':myStage===1?'最終決定':'内容確認')+'</button>'+
    '</div></div>';
  $('modalWrap').appendChild(div);
  div.querySelectorAll('[data-offer]').forEach(b=>{
    b.onclick=()=>{
      const next=myOffer.concat([b.dataset.offer]);
      if(S.socket)S.socket.emit('tradeUpdate',{offer:next});
      SE.click();
    };
  });
  div.querySelectorAll('[data-unoffer]').forEach(b=>{
    b.onclick=()=>{
      const next=myOffer.slice();
      next.splice(Number(b.dataset.unoffer),1);
      if(S.socket)S.socket.emit('tradeUpdate',{offer:next});
      SE.click();
    };
  });
  $('tradeCancelBtn').onclick=()=>{
    if(S.socket)S.socket.emit('tradeCancel');
    S.trade=null;closeModal();
  };
  $('tradeConfirmBtn').onclick=()=>{
    if(S.socket)S.socket.emit('tradeConfirm');
    SE.click();
  };
}

/* ================= admin ================= */
let adminData=null,adminSelItem=null,adminSearch='';
PANEL_RENDER.admin=function(body){
  if(!S.profile||!S.profile.isAdmin){
    body.innerHTML='<p class="muted">管理者権限がありません。</p>';return;
  }
  if(!adminData){
    body.innerHTML='<p class="muted">読み込み中…</p>';
    emitCb('adminList').then(res=>{
      adminData=res||{items:[],online:[],history:[]};
      if(S.panel==='admin')renderPanel('admin');
    });
    return;
  }
  const items=(adminData.items||[]).filter(it=>{
    if(!adminSearch)return true;
    const q=adminSearch.toLowerCase();
    return String(it.name||'').toLowerCase().includes(q)||
           String(it.id||'').toLowerCase().includes(q)||
           String(it.type||'').toLowerCase().includes(q);
  });
  body.innerHTML=
    '<div class="row"><button class="btn small" id="adminReload">↻ 再読み込み</button>'+
    '<span class="muted small">オンライン '+((adminData.online||[]).length)+' 人</span></div>'+
    '<div class="section">アイテム / ボックス一覧</div>'+
    '<input id="adminSearchInp" class="inp" placeholder="検索（名前・ID・種別）" value="'+esc(adminSearch)+'" style="margin-bottom:10px">'+
    '<div style="max-height:230px;overflow-y:auto;border:1px solid var(--line);border-radius:12px;padding:8px">'+
      (items.length?items.map(it=>
        '<button class="offerItem" data-adminitem="'+esc(it.id)+'"'+
        (adminSelItem===it.id?' style="border-color:var(--gold)"':'')+'>'+
        '<span><b>'+esc(it.name||it.id)+'</b> <span class="small muted">'+esc(it.id)+'</span></span>'+
        '<span class="chip">'+esc(it.type||'')+'</span></button>').join('')
        :'<div class="muted small">該当アイテムなし</div>')+
    '</div>'+
    '<div class="section">配布</div>'+
    '<div class="boxCard">'+
      '<div class="row"><span class="muted small">選択中:</span><b id="adminSelLabel">'+
        esc(adminSelItem||'（上の一覧から選択）')+'</b></div>'+
      '<div class="row" style="margin-top:10px">'+
        '<input id="adminTarget" class="inp" placeholder="対象プレイヤーID" style="width:200px">'+
        '<input id="adminQty" class="inp" type="number" min="1" value="1" style="width:100px" title="数量">'+
        '<button class="btn primary" id="adminGrantBtn">直接配布</button>'+
      '</div>'+
      '<div class="row" style="margin-top:12px">'+
        '<input id="adminChance" class="inp" type="number" min="0" max="100" value="10" style="width:110px" title="確率%">'+
        '<span class="muted small">% の確率でオンライン全員へ</span>'+
        '<button class="btn gold" id="adminChanceBtn">確率配布</button>'+
      '</div>'+
      '<div class="row" style="margin-top:12px">'+
        '<input id="adminRandomCount" class="inp" type="number" min="1" value="3" style="width:110px" title="人数">'+
        '<span class="muted small">人をランダムに選んで配布</span>'+
        '<button class="btn gold" id="adminRandomBtn">ランダム配布</button>'+
      '</div>'+
    '</div>'+
    '<div class="section">全体アナウンス</div>'+
    '<div class="row"><input id="adminAnnounceInp" class="inp" placeholder="アナウンス文" style="flex:1;min-width:200px">'+
    '<button class="btn primary" id="adminAnnounceBtn">送信</button></div>'+
    '<div class="section">オンライン一覧</div>'+
    ((adminData.online||[]).length
      ?(adminData.online||[]).map(o=>
        '<button class="offerItem" data-adminonline="'+esc(o.id||'')+'">'+
        '<span><b>'+esc(o.displayName||o.id)+'</b> <span class="small muted">'+esc(o.id||'')+'</span></span>'+
        '<span class="muted small">IDを入力欄へ</span></button>').join('')
      :'<p class="muted small">オンラインのプレイヤーがいません。</p>')+
    '<div class="section">配布履歴</div>'+
    ((adminData.history||[]).length
      ?'<div class="contentsList" style="max-height:200px;overflow-y:auto">'+
        (adminData.history||[]).slice().reverse().map(h=>{
          if(typeof h==='string')return '<div>'+esc(h)+'</div>';
          return '<div>'+esc(h.at?new Date(h.at).toLocaleString('ja-JP'):'')+
            '　<b>'+esc(h.itemId||h.item||'')+'</b> ×'+esc(h.qty||1)+
            '　→ '+esc(h.targetId||h.target||h.mode||'')+
            (h.by?'　<span class="muted small">by '+esc(h.by)+'</span>':'')+'</div>';
        }).join('')+'</div>'
      :'<p class="muted small">履歴はありません。</p>');
  $('adminReload').onclick=()=>{
    adminData=null;renderPanel('admin');
  };
  $('adminSearchInp').oninput=e=>{
    adminSearch=e.target.value;
    const pos=e.target.selectionStart;
    renderPanel('admin');
    const inp=$('adminSearchInp');
    if(inp){inp.focus();inp.setSelectionRange(pos,pos);}
  };
  body.querySelectorAll('[data-adminitem]').forEach(b=>{
    b.onclick=()=>{adminSelItem=b.dataset.adminitem;SE.click();renderPanel('admin');};
  });
  body.querySelectorAll('[data-adminonline]').forEach(b=>{
    b.onclick=()=>{$('adminTarget').value=b.dataset.adminonline;SE.click();};
  });
  const needItem=()=>{
    if(!adminSelItem){toast('アイテムを選択してください');SE.error();return false;}
    return true;
  };
  const qty=()=>Math.max(1,Math.floor(Number($('adminQty').value)||1));
  const afterGrant=(res,label)=>{
    if(res&&res.ok===false){toast(res.error||label+'に失敗');SE.error();}
    else{toast(label+'完了','reward');SE.coin();adminData=null;renderPanel('admin');}
  };
  $('adminGrantBtn').onclick=()=>{
    if(!needItem())return;
    const targetId=$('adminTarget').value.trim();
    if(!targetId){toast('対象プレイヤーIDを入力してください');SE.error();return;}
    emitCb('adminGrant',{targetId:targetId,itemId:adminSelItem,qty:qty()})
      .then(res=>afterGrant(res,'直接配布'));
  };
  $('adminChanceBtn').onclick=()=>{
    if(!needItem())return;
    const chance=clamp(Number($('adminChance').value)||0,0,100);
    emitCb('adminGrantChance',{itemId:adminSelItem,qty:qty(),chance:chance})
      .then(res=>afterGrant(res,'確率配布'));
  };
  $('adminRandomBtn').onclick=()=>{
    if(!needItem())return;
    const count=Math.max(1,Math.floor(Number($('adminRandomCount').value)||1));
    emitCb('adminGrantRandom',{itemId:adminSelItem,qty:qty(),count:count})
      .then(res=>afterGrant(res,'ランダム配布'));
  };
  $('adminAnnounceBtn').onclick=()=>{
    const text=$('adminAnnounceInp').value.trim();
    if(!text){toast('アナウンス文を入力してください');return;}
    emitCb('adminAnnounce',{text:text}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'送信に失敗');SE.error();}
      else{toast('アナウンスを送信した');$('adminAnnounceInp').value='';}
    });
  };
};

