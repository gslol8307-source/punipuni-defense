/* ================= battle visuals ================= */
const enemyMeshes=new Map(),towerMeshes=new Map(),dying=[];
let bannerTimer=null,lastBossKey='',lastWaveShown=0,lastDungeonEventKey='',lastArmorKey='';
const MODE_LABEL={normal:'通常',story:'ストーリー',endless:'エンドレス',bossrush:'ボスRush',challenge:'デイリー',raid:'レイド',pvp:'ランク対戦',legacy:'レガシー',dungeon:'協力ダンジョン'};
function showBattleBanner(main,sub,cls,ms){
  const b=$('battleBanner');if(!b)return;
  b.className=cls||'';
  b.querySelector('.bbMain').textContent=main;
  b.querySelector('.bbSub').textContent=sub||'';
  b.classList.remove('hidden');
  b.classList.remove('bbIn');void b.offsetWidth;b.classList.add('bbIn');
  clearTimeout(bannerTimer);
  bannerTimer=setTimeout(()=>b.classList.add('hidden'),ms||2200);
}
/* ---- 連続撃破コンボ / 危機表示 ----
   バナー(WARNING等)を上書きしない専用要素。CSS追加なしで済むよう
   インラインスタイルで作り、pointer-eventsは切って操作を邪魔しない */
let comboCount=0,comboUntil=0,comboTimer=null,comboEl=null;
let crisisEl=null,crisisLevel=0,crisisKey='',maxLivesSeen=0;
let leakFlashUntil=0,lastCoreRingAt=0,lastShakeFxAt=0;
function fxHudEl(id,css){
  let el=document.getElementById(id);
  if(!el){el=document.createElement('div');el.id=id;el.style.cssText=css;
    el.innerHTML='<div class="fxMain"></div><div class="fxSub"></div>';
    document.body.appendChild(el);}
  return el;
}
function comboLabel(n){
  return n>=50?'無双':n>=30?'圧倒':n>=20?'猛攻':n>=10?'連撃':n>=5?'好調':'';
}
function noteKillFx(x,z){
  const t=now();
  comboCount=(t<comboUntil)?comboCount+1:1;
  comboUntil=t+3.2;
  clearTimeout(comboTimer);
  comboTimer=setTimeout(()=>{comboCount=0;if(comboEl)comboEl.style.opacity='0';},3250);
  const milestone=comboCount===5||comboCount===10||comboCount===20||
    comboCount===30||comboCount===50||(comboCount>50&&comboCount%25===0);
  if(comboCount>=3){
    if(!comboEl)comboEl=fxHudEl('comboPop',
      'position:fixed;right:16px;top:29%;z-index:63;text-align:right;pointer-events:none;'+
      'opacity:0;transition:opacity .25s,transform .12s;transform-origin:right center');
    comboEl.querySelector('.fxMain').textContent=comboCount+' COMBO';
    comboEl.querySelector('.fxMain').style.cssText=
      'font-size:clamp(24px,4.5vw,38px);font-weight:900;letter-spacing:.06em;color:#fde047;'+
      'text-shadow:0 0 18px rgba(253,224,71,.9),0 3px 3px rgba(0,0,0,.75)';
    comboEl.querySelector('.fxSub').textContent=comboLabel(comboCount);
    comboEl.querySelector('.fxSub').style.cssText=
      'font-size:15px;font-weight:900;letter-spacing:.3em;color:#fef3c7;'+
      'text-shadow:0 0 12px rgba(251,191,36,.9),0 2px 2px rgba(0,0,0,.8)';
    comboEl.style.opacity='1';
    if(milestone){
      comboEl.style.transform='scale(1.22)';
      setTimeout(()=>{if(comboEl)comboEl.style.transform='scale(1)';},130);
      SE.combo(comboCount);
      dmgPopup(x,2.6,z,comboCount+' COMBO','combo');
      spawnRing(x,z,0xfde047,2.2,0.55,0.12,{opacity:0.85});
    }
  }
  return comboCount;
}
function resetComboFx(){
  comboCount=0;comboUntil=0;clearTimeout(comboTimer);
  if(comboEl)comboEl.style.opacity='0';
}
function pathEndPoint(state){
  const p=state&&state.path;
  if(!p||!p.length)return null;
  const last=p[p.length-1];
  return Array.isArray(last)?{x:last[0],z:last[1]}:{x:last.x,z:last.z};
}
/* ライフ低下と突破直前を、ビネットの脈動+警告表示+コアの赤リングで知らせる。
   syncBattle(10Hz)から呼ばれるので、DOM書き込みは変化時と脈動1要素だけ */
function updateCrisisFx(state){
  const lives=state.lives,phase=String(state.phase||'');
  if(lives!=null&&lives>maxLivesSeen)maxLivesSeen=lives;
  let level=0,imminent=false,nearest=1e9;
  if(lives!=null&&lives>0&&maxLivesSeen>0){
    if(lives<=3||lives<=maxLivesSeen*0.15)level=2;
    else if(lives<=6||lives<=maxLivesSeen*0.3)level=1;
  }
  const end=pathEndPoint(state);
  if(end&&phase==='wave'){
    (state.enemies||[]).forEach(en=>{
      const d=Math.hypot(en.x-end.x,en.z-end.z);
      if(d<nearest)nearest=d;
    });
    if(nearest<5.5){imminent=true;level=Math.max(level,nearest<3?2:1);}
  }
  if(lives!=null&&lives<=0)level=2;
  /* ビネット脈動(突破フラッシュ中はそちらを優先) */
  const v=$('leakVignette');
  if(v&&now()>=leakFlashUntil){
    if(level>0&&phase==='wave'){
      const pulse=0.5+0.5*Math.sin(now()*6.2);
      v.style.opacity=String(level===2?0.45+0.4*pulse:0.22+0.22*pulse);
    }else v.style.opacity='';
  }
  if(level!==crisisLevel){
    crisisLevel=level;
    const livesEl=$('bLives');
    if(livesEl&&livesEl.parentElement){
      livesEl.parentElement.style.color=level===2?'#fb7185':level===1?'#fda4af':'';
      livesEl.parentElement.style.textShadow=level?'0 0 12px rgba(244,63,94,.95)':'';
      livesEl.parentElement.style.fontWeight=level?'900':'';
    }
  }
  const key=imminent?'imminent':level===2?'crisis':'';
  if(key!==crisisKey){
    crisisKey=key;
    if(key){
      if(!crisisEl)crisisEl=fxHudEl('crisisPop',
        'position:fixed;left:16px;top:29%;z-index:63;text-align:left;pointer-events:none;'+
        'opacity:0;transition:opacity .2s');
      crisisEl.querySelector('.fxMain').textContent=
        key==='imminent'?'突破直前！':'ライフ危機';
      crisisEl.querySelector('.fxMain').style.cssText=
        'display:inline-block;font-size:clamp(20px,3.6vw,30px);font-weight:900;letter-spacing:.14em;'+
        'color:#fda4af;text-shadow:0 0 20px rgba(244,63,94,.95),0 3px 3px rgba(0,0,0,.8)';
      crisisEl.querySelector('.fxSub').textContent=
        key==='imminent'?'コア付近の敵を止めろ':'残りライフ '+(lives==null?'-':lives);
      crisisEl.querySelector('.fxSub').style.cssText=
        'font-size:13px;font-weight:800;letter-spacing:.16em;color:#ffe4e6;'+
        'text-shadow:0 2px 6px rgba(0,0,0,.85)';
      crisisEl.style.opacity='1';
    }else if(crisisEl)crisisEl.style.opacity='0';
  }
  if(imminent&&end){
    SE.crisis(); /* SE側で4.5秒スロットル */
    if(now()-lastCoreRingAt>0.9){
      lastCoreRingAt=now();
      spawnRing(end.x,end.z,0xf43f5e,2.6,0.8,0.1,{opacity:0.9});
    }
  }
}
function clearCrisisFx(){
  crisisLevel=0;crisisKey='';maxLivesSeen=0;leakFlashUntil=0;
  if(crisisEl)crisisEl.style.opacity='0';
  const v=$('leakVignette');if(v){v.style.opacity='';v.classList.remove('on');}
  const livesEl=$('bLives');
  if(livesEl&&livesEl.parentElement){
    livesEl.parentElement.style.color='';
    livesEl.parentElement.style.textShadow='';
    livesEl.parentElement.style.fontWeight='';
  }
}
/* ファームのWave収入を金色の玉+数字で見せる(役割の読み分け) */
function farmIncomeFx(){
  let shown=0,any=false;
  towerMeshes.forEach(rec=>{
    const farm=rec.data&&rec.data.farm;
    if(!farm||shown>=12)return;
    shown++;any=true;
    const from=new THREE.Vector3(rec.data.x,1.25,rec.data.z);
    const to=new THREE.Vector3(rec.data.x,3.1,rec.data.z);
    spawnProjectile(from,to,0xfbbf24,{shape:'farm',dur:0.75,muzzle:false});
    if(shown<=8)dmgPopup(rec.data.x,2.2,rec.data.z,'+'+fmt(farm),'farm');
  });
  if(any)SE.coin();
}
let ghost=null,ghostPos=null,ghostValid=false;
function clearBattleEntities(){
  enemyMeshes.forEach(e=>entityLayer.remove(e.mesh));enemyMeshes.clear();
  towerMeshes.forEach(e=>entityLayer.remove(e.mesh));towerMeshes.clear();
  dying.forEach(d=>entityLayer.remove(d.mesh));dying.length=0;
  resetComboFx();clearCrisisFx();
  S._lastLives=null;lastWaveShown=0;lastBossKey='';lastArmorKey='';
  cancelPlacing();selectTower(null);
}
function syncBattle(state){
  S.battle=state;
  const pathKey=JSON.stringify(state.path||[])+'|'+state.stage+'|'+(state.islandId||'');
  if(pathKey!==battlePathKey)buildBattleArena(state.path,state.stage,state.islandId);
  /* HUD */
  $('bWave').textContent=(state.wave||0)+(state.finalWave?'/'+state.finalWave:'')+(state.mode&&state.mode!=='normal'?' '+(MODE_LABEL[state.mode]||state.mode):'');
  if(S._lastLives!=null&&state.lives!=null&&state.lives<S._lastLives&&state.phase==='wave'){
    const v=$('leakVignette');
    leakFlashUntil=now()+0.45;
    if(v){v.style.opacity='';v.classList.add('on');
      setTimeout(()=>v.classList.remove('on'),420);}
    const end=pathEndPoint(state);
    if(end){spawnRing(end.x,end.z,0xf43f5e,3.2,0.7,0.1,{opacity:0.95});
      spawnParticles(end.x,1.1,end.z,0xf43f5e,18,3.4,0.6,3.0);}
    SE.leak();screenShake(0.18);toast('コアに突破された！ ライフ '+state.lives);
  }
  S._lastLives=state.lives;
  updateCrisisFx(state);
  $('bLives').textContent=state.lives==null?'-':state.lives;
  $('bMoneyWrap').innerHTML=curHtml('coin',state.myMoney);
  $('bRoom').textContent=(state.islandName?state.islandName+' ':'')+(state.roomCode?('ROOM '+state.roomCode):'');
  if(state.boss&&state.boss.maxHp>0){
    $('bossBar').classList.remove('hidden');
    $('bossName').textContent='◆ '+(state.boss.name||'BOSS')+' ◆';
    if(state.boss.color)$('bossName').style.color=state.boss.color;
    const bossSub=$('bossSub');
    if(bossSub)bossSub.textContent=(state.boss.epithet?state.boss.epithet+'　':'')+
      (state.boss.weakLabel?'弱点: '+state.boss.weakLabel+'（+25%）　':'')+
      (state.boss.armorBroken?'装甲破壊済み ― 被ダメージ上昇中':'装甲あり ― HP50%で破壊');
    $('bossFill').style.width=clamp(state.boss.hp/state.boss.maxHp*100,0,100)+'%';
    if(state.boss.color)$('bossFill').style.background='linear-gradient(90deg,'+state.boss.color+',#fb7185)';
    const armorKey=(state.wave||0)+':'+(state.boss.name||'');
    if(state.boss.armorBroken&&armorKey!==lastArmorKey){
      lastArmorKey=armorKey;
      showBattleBanner('装甲破壊！',(state.boss.name||'BOSS')+' の被ダメージ上昇','clear',1800);
      const bossEn=(state.enemies||[]).find(en=>String(en.kind||'').includes('titan'));
      if(bossEn)killBurst(bossEn.x,1.5,bossEn.z,0xfbbf24,1);
      SE.heavy();screenShake(0.18);
    }
    const bossKey=(state.wave||0)+':'+(state.boss.name||'');
    if(bossKey!==lastBossKey&&String(state.phase||'')==='wave'){
      lastBossKey=bossKey;
      document.body.classList.add('bossWarnEdge');setTimeout(()=>document.body.classList.remove('bossWarnEdge'),2600);
      showBattleBanner('WARNING',(state.boss.name||'BOSS')+(state.boss.epithet?'（'+state.boss.epithet+'）':'')+' 接近 ― Wave '+(state.wave||'')+(state.boss.weakLabel?' 弱点:'+state.boss.weakLabel:''),'boss',2600);
      const bossEn=(state.enemies||[]).find(en=>String(en.kind||'').includes('titan'));
      const bx=bossEn?bossEn.x:(state.path&&state.path[0]?state.path[0][0]:player.pos.x);
      const bz=bossEn?bossEn.z:(state.path&&state.path[0]?state.path[0][1]:player.pos.z);
      spawnRing(bx,bz,0xf43f5e,4.2,0.9,0.1,{opacity:0.95});
      spawnRing(bx,bz,0xfda4af,2.8,0.8,0.18,{delay:0.16,opacity:0.85});
      spawnParticles(bx,1.6,bz,0xf43f5e,30,4.4,0.85,4.0);
      spawnLightning(bx,bz,0xf43f5e,6);
      SE.bossWarn();screenShake(0.22);
    }
  }else{$('bossBar').classList.add('hidden');if(String(state.phase||'')!=='wave')lastBossKey='';}
  /* phase transitions */
  const phase=String(state.phase||'');
  if(S.prevPhase&&S.prevPhase!==phase){
    if(/wave|battle|fight/i.test(S.prevPhase)&&/clear|build|ready|wait/i.test(phase)&&(state.lives||0)>0){
      const isFinal=state.finalWave&&(state.wave||0)>=state.finalWave;
      const comboNote=comboCount>=10?'　'+comboCount+' COMBO達成！':'';
      showBattleBanner(isFinal?'FINAL WAVE CLEAR!':'WAVE '+(state.wave||'')+' CLEAR!',
        'ボーナス獲得 ― 次のWaveに備えよう'+comboNote,'clear',2200);
      SE.waveClear();
      spawnRing(player.pos.x,player.pos.z,0x34d399,5.5,0.85);
      spawnRing(player.pos.x,player.pos.z,0xfbbf24,3.6,0.7,0.16,{delay:0.13});
      spawnRing(player.pos.x,player.pos.z,0x22d3ee,2.2,0.6,0.24,{delay:0.26,opacity:0.8});
      spawnParticles(player.pos.x,1.6,player.pos.z,0x34d399,26,3.4,0.95,3.6,2.4);
      spawnParticles(player.pos.x,1.6,player.pos.z,0xfbbf24,18,2.8,0.95,4.0,2.4);
      spawnParticles(player.pos.x,1.9,player.pos.z,0xa5f3fc,14,2.4,0.9,3.4,2.0);
      flyCurrency('coin',10,{x:innerWidth/2,y:innerHeight*0.42});
    }
    if(phase==='wave'&&(state.wave||0)!==lastWaveShown){
      const isBossWave=(state.wave||0)%10===0||state.mode==='bossrush'||state.mode==='raid'||state.mode==='dungeon'&&(state.wave||0)>=5;
      const dgEv=state.dungeon&&state.dungeon.event;
      if(dgEv&&dgEv.id!=='boss'){
        showBattleBanner(dgEv.id==='trap'?'罠発動！':'隠し部屋発見！',
          'ダンジョン Wave '+(state.wave||'')+'/'+(state.finalWave||5)+' ― '+dgEv.label,
          dgEv.id==='trap'?'boss':'clear',2200);
        if(dgEv.id==='trap')SE.bossWarn();else SE.gachaHigh();
      }else if(isBossWave){
        showBattleBanner('BOSS WAVE','強敵接近 ― 集中砲火の準備を','boss',1700);
        SE.waveStart();
      }else{
        showBattleBanner('WAVE '+(state.wave||''),'迎撃開始','wave',1300);
        SE.waveStart();
      }
      farmIncomeFx();
      lastWaveShown=state.wave||0;
    }
    if(/over|lose|defeat/i.test(phase)&&!S.battleOverShown){
      S.battleOverShown=true;showGameOver(!!state.won,state);
    }
    if(/victory|win|complete/i.test(phase)&&!S.battleOverShown){
      S.battleOverShown=true;showGameOver(true,state);
    }
  }
  S.prevPhase=phase;
  /* enemies */
  /* 直前スナップショットでHP>0のまま倒れた敵も撃破として扱うための照合用 */
  const killedPts=(state.hits||[]).filter(h=>h.killed);
  const seenE=new Set();
  (state.enemies||[]).forEach(en=>{
    seenE.add(en.id);
    let rec=enemyMeshes.get(en.id);
    if(!rec){
      const mesh=buildEnemyModel(en.kind,en.bossColor||null);
      mesh.position.set(en.x,0,en.z);
      const bar=hpBar(en.kind&&String(en.kind).toLowerCase().includes('titan')?2.4:1.05);
      bar.position.y=mesh.userData.headY+0.35;mesh.add(bar);
      entityLayer.add(mesh);
      rec={mesh:mesh,bar:bar,tx:en.x,tz:en.z,ang:en.ang||0,hp:en.hp,maxHp:en.maxHp,
           phase:Math.random()*6,flash:0,slow:0,kind:en.kind,bossName:en.bossName||null,knock:0,knockX:0,knockZ:0,squash:0};
      if(String(en.kind||'').includes('titan')){
        spawnRing(en.x,en.z,0xf43f5e,3.6,0.85);
        spawnRing(en.x,en.z,0xfde047,2.4,0.7,0.16,{delay:0.14,opacity:0.85});
        spawnParticles(en.x,1.4,en.z,0xf43f5e,32,4.4,0.85,3.8);
        spawnLightning(en.x,en.z,0xf43f5e,5.5);
      }
      mesh.userData.baseScale=mesh.scale.x||1;
      enemyMeshes.set(en.id,rec);
    }
    if(en.hp<rec.hp){
      rec.flash=1;rec.squash=1;
      const dmgFrac=rec.maxHp>0?(rec.hp-en.hp)/rec.maxHp:0;
      rec.knock=Math.min(1,0.35+dmgFrac*6);
      rec.knockX=Math.sin(rec.ang);rec.knockZ=Math.cos(rec.ang);
    }
    rec.tx=en.x;rec.tz=en.z;rec.ang=en.ang||0;rec.hp=en.hp;rec.maxHp=en.maxHp;
    rec.slow=en.slow?1:0;
    setHpBar(rec.bar,en.maxHp>0?en.hp/en.maxHp:0);
  });
  enemyMeshes.forEach((rec,id)=>{
    if(!seenE.has(id)){
      enemyMeshes.delete(id);
      const wasKilled=rec.hp<=0||killedPts.some(h=>
        Math.hypot(h.x-rec.mesh.position.x,h.z-rec.mesh.position.z)<1.8);
      if(wasKilled){
        dying.push({mesh:rec.mesh,t:0});
        const kindStr=String(rec.kind||'');
        const isTitan=kindStr.includes('titan')||!!rec.bossName;
        const isElite=!isTitan&&/brute|armored|healer/.test(kindStr);
        const tier=isTitan?2:isElite?1:0;
        const burstColor=isTitan?0xf43f5e:kindStr.includes('healer')?0x34d399:
          kindStr.includes('armored')?0x94a3b8:kindStr.includes('brute')?0xfb923c:0xa855f7;
        const combo=noteKillFx(rec.mesh.position.x,rec.mesh.position.z);
        killBurst(rec.mesh.position.x,0.95,rec.mesh.position.z,burstColor,tier);
        if(isTitan){
          screenShake(0.3);SE.kill(combo,true);
          showBattleBanner('BOSS DOWN!',(rec.bossName||'タイタン')+' 撃破 ― 報酬獲得','clear',2200);
          dmgPopup(rec.mesh.position.x,2.6,rec.mesh.position.z,'BOSS撃破!','boss');
          flyCurrency('coin',12,{x:innerWidth/2,y:innerHeight*0.4});
        }else if(isElite){
          screenShake(0.1);SE.kill(combo);SE.boom();
          dmgPopup(rec.mesh.position.x,2.0,rec.mesh.position.z,'撃破!','kill');
        }else SE.kill(combo);
        /* 通常敵は粒子+音+コンボ表示で手応えを出し、文字は出さず見やすさを守る */
      }else entityLayer.remove(rec.mesh);
    }
  });
  /* towers */
  const seenT=new Set();
  (state.towers||[]).forEach(tw=>{
    seenT.add(tw.id);
    let rec=towerMeshes.get(tw.id);
    if(!rec||rec.unitId!==tw.unitId){
      if(rec)entityLayer.remove(rec.mesh);
      const u=unitOf(tw.unitId)||{id:tw.unitId,name:tw.unitId};
      const mesh=buildUnitModel(u);
      if(tw.equip&&tw.equip.length)applyEquipVisual(mesh,tw.equip);
      mesh.position.set(tw.x,0,tw.z);
      mesh.traverse(o=>{o.userData.towerId=tw.id;});
      const base=new THREE.Mesh(new THREE.CylinderGeometry(0.62,0.72,0.16,18),
        mat(tw.ownerSid===S.mySid?0x0e4a63:0x3b2d5c));
      base.position.y=0.08;mesh.add(base);
      const bar=hpBar(1.0);bar.position.y=2.35*(u.scale||1);mesh.add(bar);
      entityLayer.add(mesh);
      rec={mesh:mesh,bar:bar,unitId:tw.unitId,data:tw,phase:Math.random()*6,
           recoil:0,flash:0,lvShown:0,pips:null};
      towerMeshes.set(tw.id,rec);
      spawnRing(tw.x,tw.z,0x22d3ee,1.6,0.5);
      spawnParticles(tw.x,0.4,tw.z,0x22d3ee,14,2.4,0.5,2.6);
    }
    if(tw.hp<rec.data.hp)rec.flash=1;
    rec.data=tw;
    rec.mesh.position.x=tw.x;rec.mesh.position.z=tw.z;
    setHpBar(rec.bar,tw.maxHp>0?tw.hp/tw.maxHp:0);
    if(rec.lvShown!==(tw.lv||1)){
      rec.lvShown=tw.lv||1;
      if(rec.pips)rec.mesh.remove(rec.pips);
      rec.pips=new THREE.Group();
      for(let i=0;i<Math.min(rec.lvShown,8);i++){
        addSph(rec.pips,0.07,(i-(Math.min(rec.lvShown,8)-1)/2)*0.19,0.32,0.62,glowMat(0xfbbf24));
      }
      rec.mesh.add(rec.pips);
      const sc=1+0.05*((tw.lv||1)-1);rec.mesh.scale.set(sc,sc,sc);
      if(tw.shiny)spawnRing(tw.x,tw.z,0xfde047,1.8,0.8);
    }
  });
  towerMeshes.forEach((rec,id)=>{
    if(!seenT.has(id)){
      towerMeshes.delete(id);
      dying.push({mesh:rec.mesh,t:0});
      if(S.selectedTower===id)selectTower(null);
    }
  });
  syncRemotes(state.players||[]);
  /* hits -> effects + damage numbers */
  (state.hits||[]).forEach(hit=>applyHitFx(hit,state));
  renderPlaceBar();
  if(S.selectedTower)renderTowerPanel();
}
/* 攻撃種別の判定: hit.kindを優先し、単体攻撃だけunit roleで補う
   (狙撃/ファーム等はサーバーkindがsingleになるため) */
function hitKindOf(hit,u){
  const k=String(hit.kind||'').toLowerCase();
  if(k==='drop'||k==='shield'||k==='armorbreak')return k;
  if(/aoe|bomb|explos/.test(k))return 'aoe';
  if(/slow|ice|frost/.test(k))return 'slow';
  if(/chain|lightning|thunder/.test(k))return 'chain';
  if(/farm|coin|money/.test(k))return 'farm';
  const role=u?String(u.role||'').toLowerCase():'';
  if(role==='sniper')return 'sniper';
  if(role==='farm'||(u&&u.farm&&!u.atk))return 'farm';
  return 'single';
}
const HIT_FX_COLOR={aoe:0xfb923c,slow:0x7dd3fc,farm:0xfbbf24,shield:0x67e8f9,
  sniper:0xfda4af,armorbreak:0xfde047};
function applyHitFx(hit,state){
  const u=hit.unitId?unitOf(hit.unitId):null;
  const kind=hitKindOf(hit,u);
  const unitCol=u?unitColor(u):0xfbbf24;
  const color=kind==='chain'?(hit.unitId==='voltina'?0x38bdf8:0xfde047):
    (HIT_FX_COLOR[kind]||lighten(unitCol,0.25));
  const y=1.0;
  /* 強力攻撃: クリティカル/ボス級への一撃/高レアユニット */
  const highRare=!!(u&&typeof isHighRarity==='function'&&isHighRarity(u.rarity));
  const power=!!hit.crit||!!hit.bossName||highRare;
  /* rare drop: server-decided bonus battle money */
  if(kind==='drop'){
    dmgPopup(hit.x,2.3,hit.z,'RARE DROP +'+fmt(hit.dmg),'drop');
    spawnParticles(hit.x,1.3,hit.z,0xfbbf24,28,3.4,0.9,4.2,2.2);
    spawnRing(hit.x,hit.z,0xfbbf24,2.0,0.65);
    spawnRing(hit.x,hit.z,0xffffff,1.3,0.5,0.16,{delay:0.1,opacity:0.8});
    SE.drop();
    return;
  }
  if(kind==='shield'){
    dmgPopup(hit.x,y+1.0,hit.z,'GUARD','shield');
    impactBurst(hit.x,y+0.2,hit.z,color,false,'shield');
    SE.attack('shield');
    return;
  }
  if(kind==='armorbreak'){
    dmgPopup(hit.x,2.7,hit.z,'装甲破壊！','crit');
    impactBurst(hit.x,1.4,hit.z,0xfbbf24,true,'single');
    spawnRing(hit.x,hit.z,0xfbbf24,3.0,0.7);
    SE.heavy();screenShake(0.16);
  }
  if(hit.dmg&&S.settings.dmgNumbers!==false&&kind!=='farm'){
    if(hit.crit)dmgPopup(hit.x,y+0.95,hit.z,'CRIT '+fmt(hit.dmg),'crit');
    else dmgPopup(hit.x,y+0.7,hit.z,String(Math.round(hit.dmg)),
      kind==='aoe'?'aoe':kind==='slow'?'slow':kind==='chain'?'chain':
      hit.bossName?'heavy':'');
  }
  if(hit.crit){
    impactBurst(hit.x,y+0.2,hit.z,0xfde047,true,'single');
    SE.crit();
    if(now()-lastShakeFxAt>0.35){lastShakeFxAt=now();screenShake(0.08);}
  }
  /* find attacking tower for tracer + recoil */
  let best=null,bestD=1e9;
  towerMeshes.forEach(rec=>{
    if(hit.unitId&&rec.unitId!==hit.unitId)return;
    const d=Math.hypot(rec.data.x-hit.x,rec.data.z-hit.z);
    if(d<bestD){bestD=d;best=rec;}
  });
  if(best&&bestD<16){
    best.recoil=1;
    const from=new THREE.Vector3(best.data.x,1.55*(best.mesh.userData.baseScale||1),best.data.z);
    const to=new THREE.Vector3(hit.x,y,hit.z);
    if(kind==='chain'){
      const pts=[from];
      for(let i=1;i<5;i++){
        const p=from.clone().lerp(to,i/5);
        p.y+=Math.sin(i/5*Math.PI)*0.7+(Math.random()-0.5)*0.45;
        p.x+=(Math.random()-0.5)*0.45;p.z+=(Math.random()-0.5)*0.45;
        pts.push(p);
      }
      pts.push(to);
      spawnLine(pts,color,0.2);
      if(fxAmt()>0.4){ /* 枝分かれ1本 */
        const mid=pts[2];
        spawnLine([mid.clone(),new THREE.Vector3(
          mid.x+(Math.random()-0.5)*1.6,Math.max(0.4,mid.y-0.9),
          mid.z+(Math.random()-0.5)*1.6)],color,0.13,0.55);
      }
    }else if(kind==='aoe'){
      spawnProjectile(from,to,color,{shape:'aoe',arc:1.7,big:power,dur:0.32});
    }else if(kind==='slow'){
      spawnProjectile(from,to,color,{shape:'slow',arc:0.5,big:power});
    }else if(kind==='sniper'){
      spawnProjectile(from,to,color,{shape:'sniper',big:power});
      spawnLine([from,to],color,0.09,0.5);
    }else if(kind==='farm'){
      spawnProjectile(new THREE.Vector3(hit.x,1.2,hit.z),
        new THREE.Vector3(hit.x,3.0,hit.z),color,{shape:'farm',dur:0.7,muzzle:false});
    }else{ /* single / armorbreak */
      spawnProjectile(from,to,power?0xfde047:color,{shape:'single',big:power});
      /* 軌跡ラインは強力攻撃だけ(通常攻撃の線だらけで戦況を隠さない) */
      if(power)spawnLine([from,to],0xfde047,0.1,0.65);
    }
    best.mesh.rotation.y=Math.atan2(hit.x-best.data.x,hit.z-best.data.z);
  }
  /* 着弾: 種別ごとの形+音。critは上で特別演出済みなので通常分は軽く */
  if(kind==='aoe'){
    impactBurst(hit.x,0.6,hit.z,color,true,'aoe');
    spawnRing(hit.x,hit.z,color,(u&&u.aoe)||2.2,0.5,0.06,{opacity:0.75});
    SE.attack('aoe');
    if(now()-lastShakeFxAt>0.5){lastShakeFxAt=now();screenShake(power?0.14:0.09);}
  }else if(kind==='slow'){
    impactBurst(hit.x,0.8,hit.z,color,false,'slow');
    SE.attack('slow');
  }else if(kind==='chain'){
    spawnLightning(hit.x,hit.z,color,4.2);
    impactBurst(hit.x,0.9,hit.z,color,false,'chain');
    SE.attack('chain');
  }else if(kind==='farm'){
    impactBurst(hit.x,1.2,hit.z,color,false,'farm');
    dmgPopup(hit.x,2.1,hit.z,hit.dmg?('+'+fmt(hit.dmg)):'+COIN','farm');
    SE.coin();
  }else if(kind==='armorbreak'){
    SE.attack('single');
  }else{ /* single / sniper */
    if(!hit.crit)impactBurst(hit.x,y,hit.z,color,power,'single');
    SE.attack(kind);
    if(power&&!hit.crit&&now()-lastShakeFxAt>0.5){
      lastShakeFxAt=now();screenShake(0.06);
    }
  }
}
function updateBattleVisuals(dt,t){
  if(S.mode!=='battle'){
    /* バトル外にコンボ/危機表示を残さない(dying残骸のアニメは継続) */
    if(comboCount||crisisKey){resetComboFx();clearCrisisFx();}
  }
  enemyMeshes.forEach(rec=>{
    const m=rec.mesh,k=1-Math.exp(-12*dt);
    const px=m.position.x,pz=m.position.z;
    rec.knock=Math.max(0,(rec.knock||0)-dt*5.5);
    rec.squash=Math.max(0,(rec.squash||0)-dt*7);
    const kb=Math.sin(Math.min(1,rec.knock)*Math.PI)*0.34;
    m.position.x=lerp(m.position.x,rec.tx-(rec.knockX||0)*kb,k);
    m.position.z=lerp(m.position.z,rec.tz-(rec.knockZ||0)*kb,k);
    const sq=1-Math.sin(Math.min(1,rec.squash)*Math.PI)*0.13;
    const baseSc=m.userData.baseScale||1;
    m.scale.set(baseSc*(2-sq)*0.5+baseSc*0.5,baseSc*sq,baseSc*(2-sq)*0.5+baseSc*0.5);
    const speed=Math.hypot(m.position.x-px,m.position.z-pz)/Math.max(dt,0.001);
    m.rotation.y=angLerp(m.rotation.y,rec.ang,k);
    const hips=m.userData.hips;
    if(hips){
      const baseY=rec.kind&&String(rec.kind).toLowerCase().includes('drone')?1.05:
        String(rec.kind||'').toLowerCase().includes('titan')?1.5:
        String(rec.kind||'').toLowerCase().includes('raptor')?0.85:1.0;
      hips.position.y=baseY+Math.sin(t*(speed>0.3?9:2.4)+rec.phase)*(speed>0.3?0.07:0.05);
      hips.rotation.z=rec.flash>0?Math.sin(rec.flash*Math.PI)*-0.22:0;
      hips.rotation.x=rec.flash>0?Math.sin(rec.flash*Math.PI)*-0.18:0;
    }
    if(m.userData.legs)m.userData.legs.forEach((leg,i)=>{
      leg.rotation.x=Math.sin(t*9+rec.phase+(i?Math.PI:0))*(speed>0.3?0.6:0.05);
    });
    if(m.userData.arms)m.userData.arms.forEach((arm,i)=>{
      arm.rotation.x=Math.sin(t*9+rec.phase+(i?0:Math.PI))*(speed>0.3?0.45:0.06);
    });
    rec.flash=Math.max(0,rec.flash-dt*6);
    if(m.userData.flashMat){
      m.userData.flashMat.emissive=new THREE.Color(rec.flash>0.4?0xffffff:rec.slow?0x155e75:0x000000);
      m.userData.flashMat.emissiveIntensity=rec.flash>0.4?0.85:rec.slow?0.7:0;
    }
    if(rec.slow&&Math.random()<dt*7)
      spawnParticles(m.position.x,0.7,m.position.z,0x7dd3fc,2,0.7,0.6,1.2,1.5);
  });
  towerMeshes.forEach(rec=>{
    const m=rec.mesh;
    rec.recoil=Math.max(0,rec.recoil-dt*7);
    rec.flash=Math.max(0,rec.flash-dt*6);
    const p=m.userData.p;
    if(m.userData.kind==='girlmodel'){
      m.userData.strum=rec.recoil;
      animateHumanoid(m,t,'idle',0,rec.phase);
    }
    if(p){
      const attacking=rec.recoil>0.05;
      animateHumanoid(m,t,attacking?'idle':'idle',0,rec.phase);
      if(p.weapon){
        p.weapon.position.z=0.08-Math.sin(rec.recoil*Math.PI)*0.22;
        p.weapon.rotation.x=-Math.sin(rec.recoil*Math.PI)*0.35;
      }
      p.armR.rotation.x=-0.9-Math.sin(rec.recoil*Math.PI)*0.5;
      p.torso.rotation.x=-Math.sin(rec.flash*Math.PI)*0.16;
    }
    if(m.userData.flashMat){
      m.userData.flashMat.emissive=new THREE.Color(rec.flash>0.4?0xffffff:0x000000);
      m.userData.flashMat.emissiveIntensity=rec.flash>0.4?0.8:0;
    }
  });
  for(let i=dying.length-1;i>=0;i--){
    const d=dying[i];d.t+=dt;
    d.mesh.rotation.x=-Math.min(1,d.t*2.6)*Math.PI/2.2;
    d.mesh.position.y=-d.t*0.7;
    if(d.t>0.65){entityLayer.remove(d.mesh);dying.splice(i,1);}
  }
  if(ghost&&ghostPos){
    ghost.position.set(ghostPos.x,0,ghostPos.z);
    const ring=ghost.getObjectByName('rangeRing');
    if(ring)ring.material.color.setHex(ghostValid?0x22d3ee:0xf43f5e);
    ghost.traverse(o=>{
      if(o.isMesh&&o.material&&o.material.transparent&&o.name!=='rangeRing'&&o.name!=='aoeRing')
        o.material.opacity=ghostValid?0.55:0.3;
    });
  }
}

/* ---- placement ---- */
function startPlacing(unitId){
  if(S.mode!=='battle')return;
  if(S.placing===unitId){cancelPlacing();return;}
  cancelPlacing();
  S.placing=unitId;
  const u=unitOf(unitId);if(!u)return;
  ghost=buildUnitModel(u);
  ghost.traverse(o=>{
    if(o.isMesh){
      o.material=o.material.clone();
      o.material.transparent=true;o.material.opacity=0.55;o.material.depthWrite=false;
    }
  });
  const range=u.range||4;
  const ring=new THREE.Mesh(new THREE.RingGeometry(range-0.09,range,48),
    new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.75,
      side:THREE.DoubleSide,depthWrite:false}));
  ring.name='rangeRing';ring.rotation.x=-Math.PI/2;ring.position.y=0.07;
  ghost.add(ring);
  const fill=new THREE.Mesh(new THREE.CircleGeometry(range,48),
    new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.08,depthWrite:false}));
  fill.name='rangeRing';fill.rotation.x=-Math.PI/2;fill.position.y=0.06;
  ghost.add(fill);
  if(u.aoe){
    const aoe=new THREE.Mesh(new THREE.RingGeometry(u.aoe-0.07,u.aoe,36),
      new THREE.MeshBasicMaterial({color:0xfb923c,transparent:true,opacity:0.85,
        side:THREE.DoubleSide,depthWrite:false}));
    aoe.name='aoeRing';aoe.rotation.x=-Math.PI/2;aoe.position.y=0.09;
    ghost.add(aoe);
  }
  ghost.position.copy(player.pos);
  entityLayer.add(ghost);
  ghostPos={x:Math.round(player.pos.x),z:Math.round(player.pos.z)};
  SE.click();renderPlaceBar();
  toast(u.name+' を配置: 位置を決めて「決定」/ キャンセル可');
  const pc=$('placeConfirm');if(pc)pc.classList.remove('hidden');
}
function cancelPlacing(){
  S.placing=null;ghostPos=null;
  const pc=$('placeConfirm');if(pc)pc.classList.add('hidden');
  if(ghost){entityLayer.remove(ghost);ghost=null;}
  if(S.mode==='battle')renderPlaceBar();
}
const raycaster=new THREE.Raycaster();
function groundPoint(clientX,clientY){
  const nx=(clientX/innerWidth)*2-1,ny=-(clientY/innerHeight)*2+1;
  raycaster.setFromCamera(new THREE.Vector2(nx,ny),camera);
  const o=raycaster.ray.origin,d=raycaster.ray.direction;
  if(Math.abs(d.y)<0.0001)return null;
  const f=-o.y/d.y;if(f<0)return null;
  return {x:o.x+d.x*f,z:o.z+d.z*f};
}
function updateGhost(clientX,clientY){
  if(!S.placing||S.mode!=='battle')return;
  const p=groundPoint(clientX,clientY);if(!p)return;
  ghostPos={x:Math.round(p.x),z:Math.round(p.z)};
  ghostValid=placementValid(ghostPos.x,ghostPos.z);
}
function placementValid(x,z){
  if(x<bounds.minX+0.5||x>bounds.maxX-0.5||z<bounds.minZ+0.5||z>bounds.maxZ-0.5)return false;
  const path=(S.battle&&S.battle.path)||[];
  /* match server onPath (<3.2) and tower spacing (<3) so the ghost
     never shows green where the server will reject placement */
  if(path.length>1&&distToPath(x,z,path)<3.2)return false;
  let ok=true;
  towerMeshes.forEach(rec=>{
    if(Math.hypot(rec.data.x-x,rec.data.z-z)<3)ok=false;
  });
  const u=unitOf(S.placing);
  if(u&&S.battle&&(S.battle.myMoney||0)<(u.cost||0))ok=false;
  return ok;
}

function synergyToast(res){
  const act=res&&res.synergy&&res.synergy.activated;
  if(act&&act.length){
    const defs=(S.catalog&&S.catalog.synergies)||[];
    act.forEach(id=>{const d=defs.find(x=>x.id===id);
      toast('シナジー発動！ '+(d?d.name+'（'+(d.bonusText||'')+'）':id),'reward');});
    if(typeof SE!=='undefined'&&SE.combo)SE.combo(act.length+2);
  }
  const unl=res&&res.unlocked;
  if(unl&&unl.length)unl.forEach(u=>toast('強化で変化！ '+u,'reward'));
}
function battleClick(clientX,clientY){
  if(S.placing){
    updateGhost(clientX,clientY);
    if(!ghostPos)return;
    if(!placementValid(ghostPos.x,ghostPos.z)){toast('そこには配置できない');SE.error();return;}
    const unitId=S.placing,x=ghostPos.x,z=ghostPos.z;
    emitCb('placeUnit',{unitId:unitId,x:x,z:z}).then(res=>{
      if(res&&res.ok!==false){SE.place();synergyToast(res);cancelPlacing();}
      else{toast((res&&res.error)||'配置に失敗');SE.error();}
    });
    return;
  }
  /* tower select */
  const nx=(clientX/innerWidth)*2-1,ny=-(clientY/innerHeight)*2+1;
  raycaster.setFromCamera(new THREE.Vector2(nx,ny),camera);
  const meshes=[];
  towerMeshes.forEach(rec=>rec.mesh.traverse(o=>{if(o.isMesh)meshes.push(o);}));
  const hits=raycaster.intersectObjects(meshes,false);
  if(hits.length&&hits[0].object.userData.towerId!=null){
    selectTower(hits[0].object.userData.towerId);
  }else selectTower(null);
}
function selectTower(id){
  S.selectedTower=id;
  renderTowerPanel();
}
function renderTowerPanel(){
  const panel=$('towerPanel');
  const rec=S.selectedTower!=null?towerMeshes.get(S.selectedTower):null;
  if(!rec){panel.classList.add('hidden');panel.innerHTML='';return;}
  const tw=rec.data,u=unitOf(tw.unitId)||{name:tw.unitId};
  const mine=tw.ownerSid===S.mySid;
  panel.classList.remove('hidden');
  panel.innerHTML=
    '<h4>'+esc(u.name)+'</h4>'+
    '<div class="small muted">Lv '+esc(tw.lv||1)+' / '+esc(tw.ownerName||'')+(mine?'（自分）':'')+'</div>'+
    '<div class="small" style="margin:7px 0;line-height:1.7">攻撃 '+fmt(Math.round(tw.atk*(tw.synMul||1)))+
    (tw.synMul&&tw.synMul!==1?'（シナジー×'+esc(tw.synMul)+'）':'')+
    (tw.qualTier?'　<span style="color:#67e8f9;font-weight:800">質的変化 Tier'+esc(tw.qualTier)+'</span>':'')+
    (u.roleLabel?'<br>'+esc(u.roleLabel):'')+
    '　HP '+fmt(tw.hp)+'/'+fmt(tw.maxHp)+'<br>射程 '+esc(tw.range||'-')+
    (tw.aoe?'　AoE '+esc(tw.aoe):'')+(tw.farm?'<br>生成 '+curHtml('coin',tw.farm)+'/Wave':'')+
    ((tw.equip&&tw.equip.length)?'<br>装備: '+tw.equip.map(e=>iconHtml(e.icon,e.color,16)+esc(e.name)+' Lv'+esc(e.lv)).join(' / '):'')+'</div>'+
    (mine
      ?'<div class="row"><button class="btn primary small" data-branch="power">◆攻撃強化</button>'+
       '<button class="btn small" data-branch="range">◎射程強化</button>'+
       '<button class="btn small" data-branch="speed">»速度強化</button></div>'+
       '<div class="row" style="margin-top:6px">'+
       '<button class="btn danger small" id="twSell">売却</button>'+
       '<button class="btn small" id="twClose">閉じる</button></div>'
      :'<button class="btn small" id="twClose">閉じる</button>');
  const close=$('twClose');if(close)close.onclick=()=>selectTower(null);
  panel.querySelectorAll('[data-branch]').forEach(up=>{up.onclick=()=>{
    emitCb('upgradeTower',{towerId:tw.id,branch:up.dataset.branch}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'強化できない');SE.error();}
      else{SE.coin();toast('タワーを強化した');synergyToast(res);renderTowerPanel();}
    });
  };});
  const sell=$('twSell');
  if(sell)sell.onclick=()=>{
    emitCb('sellTower',{towerId:tw.id}).then(res=>{
      if(res&&res.ok===false){toast(res.error||'売却できない');SE.error();}
      else{SE.coin();selectTower(null);}
    });
  };
}
let lastPlaceBarKey='';
function renderPlaceBar(){
  const bar=$('placeBar');
  if(S.mode!=='battle'){bar.classList.add('hidden');return;}
  bar.classList.remove('hidden');
  const loadout=((S.profile&&S.profile.loadout)||[]).filter(id=>unitOf(id));
  const money=(S.battle&&S.battle.myMoney)||0;
  const phase=String((S.battle&&S.battle.phase)||'');
  const speed=(S.battle&&S.battle.speed)||1;
  const prepLeft=(S.battle&&typeof S.battle.prepLeft==='number')?S.battle.prepLeft:null;
  const key=loadout.join(',')+'|'+money+'|'+S.placing+'|'+phase+'|'+speed+'|'+prepLeft+'|'+((S.battle&&S.battle.autoSkip)?1:0)+'|'+((S.battle&&S.battle.wave)||0);
  if(key===lastPlaceBarKey)return;
  lastPlaceBarKey=key;
  let html='';
  loadout.forEach((id,i)=>{
    const u=unitOf(id);
    const placed=((S.battle&&S.battle.towers)||[]).filter(t=>t.unitId===id&&t.ownerSid===S.mySid).length;
    const cap=u.placeLimit||4;
    const cost=Math.round((u.cost||0)*(1+0.15*placed));
        const eqIcons=equipBonusOf(id).list.map(e=>iconHtml(e.icon,e.color,14)).join('');
    html+='<button class="placeCard'+(S.placing===id?' sel':'')+'" data-place="'+esc(id)+'"'+
      ' style="'+rarityBorderStyle(u.rarity)+'"'+
      ((money<cost||placed>=cap)?' disabled':'')+'>'+
      (typeof unitThumbUrl==='function'&&unitThumbUrl(u)
        ?'<img class="thumb" alt="" src="'+unitThumbUrl(u)+'">'
        :'<div class="dot" style="background:'+colorCss(unitColor(u))+'"></div>')+
      '<div class="nm">'+(i+1)+'. '+esc(u.name)+(eqIcons?' '+eqIcons:'')+'</div>'+
      '<div class="cost">'+curHtml('coin',cost)+' '+placed+'/'+cap+'</div></button>';
  });
  if(!loadout.length)html+='<span class="bstat small">編成が空です（ロビーの編成から設定）</span>';
  const waveLabel=phase==='build'
    ?'▶▶ スキップ'+(prepLeft!==null?'（あと'+prepLeft+'秒）':'')
    :(phase==='over'?'終了':'◆ WAVE中…');
  html+='<div id="waveBtns">'+
    '<button class="btn primary" id="startWaveBtn"'+(phase==='build'?'':' disabled')+'>'+waveLabel+'</button>'+
    '<button class="btn" id="speedBtn">'+speed+'倍速 ⇄</button>'+' '+
    '<button class="btn'+((S.battle&&S.battle.autoSkip)?' primary':'')+'" id="autoSkipBtn">自動開始 '+
    ((S.battle&&S.battle.autoSkip)?'ON':'OFF')+'</button></div>';
  bar.innerHTML=html;
  bar.querySelectorAll('[data-place]').forEach(b=>{
    b.onclick=()=>startPlacing(b.dataset.place);
  });
  $('startWaveBtn').onclick=()=>{
    if(S.socket)S.socket.emit('startWave');
    SE.click();
  };
  $('autoSkipBtn').onclick=()=>{
    if(S.socket)S.socket.emit('setAutoSkip',{on:!(S.battle&&S.battle.autoSkip)});SE.click();};
  $('speedBtn').onclick=()=>{
    const next=speed>=3?1:speed+1;
    if(S.socket)S.socket.emit('setSpeed',{speed:next});
    SE.click();
  };
}
function showGameOver(win,state){
  closeModal();
  const wrap=$('modalWrap');
  const div=document.createElement('div');
  div.className='overlay';div.id='gameOver';
  const rewards=S._battleRewards||{};
  const rewardHtml=Object.keys(rewards).filter(k=>rewards[k]>0)
    .map(k=>curHtml(k==='coins'?'coin':k==='gems'?'gem':k==='shards'?'shard':'token',rewards[k])).join('　');
  div.innerHTML='<div class="sheet" style="text-align:center"><h2 style="font-size:34px;letter-spacing:.1em;color:'+(win?'#6ee7b7':'#fda4af')+'">'+(win?'VICTORY!':'GAME OVER')+'</h2>'+
    '<p class="muted">到達 WAVE: <b style="color:var(--text)">'+esc(state.wave||0)+(state.finalWave?' / '+esc(state.finalWave):'')+'</b>'+
    '　モード: '+esc(MODE_LABEL[state.mode]||state.mode||'通常')+
    (state.islandName?'<br>'+esc(state.islandName):'')+
    '<br>撃破数: <b style="color:var(--text)">'+fmt(state.myKills||0)+'</b>　残りライフ: <b style="color:var(--text)">'+esc(state.lives==null?'-':state.lives)+'</b></p>'+
    (rewardHtml?'<div class="section">獲得報酬</div><div style="font-size:17px">'+rewardHtml+'</div>':'<p class="muted small">報酬は自動で付与されました</p>')+
    '<div class="row" style="justify-content:center;margin-top:16px">'+
    '<button class="btn primary" id="goLobby">ロビーへ戻る</button>'+
    '<button class="btn" id="goStay">このまま見る</button></div></div>';
  wrap.appendChild(div);
  resetComboFx();clearCrisisFx();
  if(win){
    SE.stageClear();
    spawnRing(player.pos.x,player.pos.z,0xfde047,6.5,1.0);
    spawnRing(player.pos.x,player.pos.z,0x34d399,4.4,0.85,0.16,{delay:0.16});
    spawnRing(player.pos.x,player.pos.z,0x22d3ee,2.8,0.7,0.26,{delay:0.32,opacity:0.85});
    [0xfde047,0x34d399,0x22d3ee,0xf472b6].forEach((c,i)=>
      spawnParticles(player.pos.x,1.8,player.pos.z,c,20,3.2+i*0.4,1.1,4.2,2.2));
    flyCurrency('coin',16,{x:innerWidth/2,y:innerHeight*0.4});
    flyCurrency('gem',8,{x:innerWidth/2,y:innerHeight*0.46});
  }else{
    SE.defeat();screenShake(0.2);
    const v=$('leakVignette');
    if(v){v.classList.add('on');setTimeout(()=>v.classList.remove('on'),900);}
  }
  $('goLobby').onclick=()=>{leaveBattle();};
  $('goStay').onclick=()=>{div.remove();};
}


const placeOkEl=$('placeOk'),placeCancelEl=$('placeCancel');
if(placeOkEl)placeOkEl.onclick=()=>{
  if(!S.placing||!ghostPos)return;
  if(!placementValid(ghostPos.x,ghostPos.z)){toast('そこには配置できない');SE.error();return;}
  const unitId=S.placing,x=ghostPos.x,z=ghostPos.z;
  emitCb('placeUnit',{unitId:unitId,x:x,z:z}).then(res=>{
    if(res&&res.ok!==false){SE.place();synergyToast(res);spawnRing(x,z,0x22d3ee,2.2,0.5);cancelPlacing();}
    else{toast((res&&res.error)||'配置に失敗');SE.error();}
  });
};
if(placeCancelEl)placeCancelEl.onclick=()=>{SE.click();cancelPlacing();};
