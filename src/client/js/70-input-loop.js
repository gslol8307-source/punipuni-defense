/* ================= input ================= */
const isTouch=('ontouchstart'in window)||navigator.maxTouchPoints>0;
if(isTouch)document.body.classList.add('touch');
addEventListener('keydown',e=>{
  const tag=(document.activeElement&&document.activeElement.tagName)||'';
  const typing=tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT';
  if(e.code==='Enter'&&document.activeElement===$('chatInp')){sendChat();return;}
  if(typing)return;
  keys[e.code]=true;
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  if(e.code==='Space')tryJump();
  if(e.code==='KeyE')interact();
  if(e.code==='ShiftLeft'&&e.repeat===false&&keys['ControlLeft']){S.settings.shiftLock=!S.settings.shiftLock;saveSettings();toast('視点固定 '+(S.settings.shiftLock?'ON':'OFF'));} if(e.code==='KeyH')document.body.classList.toggle('uiHidden');
  if(e.code==='Escape'){
    if(S.placing)cancelPlacing();
    else if(S.panel)closePanel();
    else if(S.selectedTower)selectTower(null);
  }
  if(S.mode==='battle'&&/^Digit[1-4]$/.test(e.code)){
    const idx=Number(e.code.slice(5))-1;
    const loadout=(S.profile&&S.profile.loadout)||[];
    if(loadout[idx])startPlacing(loadout[idx]);
  }
});
addEventListener('keyup',e=>{keys[e.code]=false;});
addEventListener('blur',()=>{Object.keys(keys).forEach(k=>keys[k]=false);});

/* camera drag (mouse anywhere on canvas; touch right half) + click detection */
let dragId=null,dragX=0,dragY=0,downX=0,downY=0,downT=0,downBtn=0;
const pinchPts=new Map(); // touchId -> {x,y}; camera-zone fingers only, never the stick finger
const cnv=renderer.domElement;
cnv.addEventListener('pointerdown',e=>{
  if(S.mode==='login')return;
  if(e.pointerType==='touch'&&e.clientX<innerWidth*0.42)return; // left = stick zone
  if(dragId!==null)return; // second finger never steals the camera drag (pinch handles it)
  dragId=e.pointerId;dragX=downX=e.clientX;dragY=downY=e.clientY;
  downT=now();downBtn=e.button;
  try{cnv.setPointerCapture(e.pointerId);}catch(_){}
});
cnv.addEventListener('pointermove',e=>{
  updateGhost(e.clientX,e.clientY);
  if(dragId!==e.pointerId)return;
  const dx=e.clientX-dragX,dy=e.clientY-dragY;
  dragX=e.clientX;dragY=e.clientY;
  if(pinchPts.size>=2)return; // pinching: zoom only, no rotation jump
  const sens=0.0052*S.settings.sens;
  cam.yaw-=dx*sens;
  cam.pitch=clamp(cam.pitch+dy*sens*0.8,-0.12,1.25);
});
cnv.addEventListener('pointerup',e=>{
  if(dragId!==e.pointerId)return;
  dragId=null;
  const moved=Math.hypot(e.clientX-downX,e.clientY-downY);
  if(moved<6&&now()-downT<0.45&&S.mode==='battle'&&!S.panel){
    if(downBtn===2){if(S.placing)cancelPlacing();}
    else battleClick(e.clientX,e.clientY);
  }
});
cnv.addEventListener('pointercancel',()=>{dragId=null;});
cnv.addEventListener('contextmenu',e=>e.preventDefault());
cnv.addEventListener('wheel',e=>{
  if(S.mode==='login')return;
  cam.dist=clamp(cam.dist+e.deltaY*0.014,4.5,19);
},{passive:true});

/* ===== Roblox-like dynamic stick: touch left half, stick appears there ===== */
const stickBase=$('stickBase'),stickKnob=$('stickKnob');
let stickCx=0,stickCy=0;
function stickRadius(){return 62*(S.settings.stickSize||1);}
function stickShow(x,y){
  const r=stickRadius();
  stickBase.style.width=stickBase.style.height=(r*2)+'px';
  stickBase.style.left=(x-r)+'px';stickBase.style.top=(y-r)+'px';
  stickBase.style.bottom='auto';
  stickKnob.style.width=stickKnob.style.height=(r*0.86)+'px';
  stickBase.classList.add('on');
}
function stickSet(dx,dy){
  const max=stickRadius()*0.72,len=Math.hypot(dx,dy);
  if(len>max){dx*=max/len;dy*=max/len;}
  stickKnob.style.transform='translate(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px))';
  /* dead zone + rescale: resting thumb drift no longer creeps, and the
     first real push starts gently instead of jumping */
  const raw=Math.hypot(dx,dy)/max,dead=0.10;
  const mag=raw<=dead?0:Math.min(1,(raw-dead)/(1-dead));
  const k=raw>0?mag/raw:0;
  stickVec.x=(dx/max)*k;stickVec.y=(dy/max)*k;
}
function stickHide(){stickId=null;stickVec={x:0,y:0};stickSet(0,0);stickBase.classList.remove('on');}
addEventListener('touchstart',e=>{
  if(S.mode==='login'||S.panel)return;
  /* NEONプラットフォーム画面（HUB/RUN/ARENA/STRIKE）ではDEFENSE用
     スティックを出さない（STRIKEのスティックと競合していた） */
  const pfScr=document.getElementById('pfScr');
  if(pfScr&&!pfScr.classList.contains('hidden'))return;
  const hubScr=document.getElementById('hubScr');
  if(hubScr&&!hubScr.classList.contains('hidden'))return;
  for(const t of e.changedTouches){
    if(stickId===null&&t.clientX<innerWidth*0.45&&t.clientY>70){
      stickId=t.identifier;stickCx=t.clientX;stickCy=t.clientY;
      stickShow(stickCx,stickCy);stickSet(0,0);
    }
  }
},{passive:true});
addEventListener('touchmove',e=>{
  if(stickId===null)return;
  for(const t of e.changedTouches){
    if(t.identifier!==stickId)continue;
    stickSet(t.clientX-stickCx,t.clientY-stickCy);
  }
},{passive:true});
function stickEnd(e){
  for(const t of e.changedTouches)if(t.identifier===stickId)stickHide();
}
addEventListener('touchend',stickEnd);
addEventListener('touchcancel',stickEnd);
/* pinch zoom: only two fingers that started on the canvas in the camera
   zone (right side). The stick finger and UI-button fingers are excluded,
   so moving with the stick while dragging the camera never zooms. */
let pinchD=0;
addEventListener('touchstart',e=>{
  if(S.mode==='login'||S.panel)return;
  for(const t of e.changedTouches){
    if(t.identifier===stickId)continue; // stick finger: never a pinch finger
    if(e.target!==cnv)continue; // buttons/panels: not camera fingers
    if(t.clientX<innerWidth*0.42)continue; // stick zone
    pinchPts.set(t.identifier,{x:t.clientX,y:t.clientY});
  }
  pinchD=0; // re-baseline whenever the finger set changes
},{passive:true});
addEventListener('touchmove',e=>{
  for(const t of e.changedTouches){
    const p=pinchPts.get(t.identifier);
    if(p){p.x=t.clientX;p.y=t.clientY;}
  }
  if(pinchPts.size===2){
    const [a,b]=[...pinchPts.values()];
    const d=Math.hypot(a.x-b.x,a.y-b.y);
    if(pinchD>0)cam.dist=clamp(cam.dist-(d-pinchD)*0.045,4.5,19);
    pinchD=d;
  }else pinchD=0;
},{passive:true});
function pinchEnd(e){
  for(const t of e.changedTouches)pinchPts.delete(t.identifier);
  pinchD=0;
}
addEventListener('touchend',pinchEnd);
addEventListener('touchcancel',pinchEnd);
function bindHold(id,down,up){
  const el=$(id);if(!el)return;
  el.addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();el.classList.add('held');down();},{passive:false});
  const end=e=>{el.classList.remove('held');if(up)up();};
  el.addEventListener('touchend',end);el.addEventListener('touchcancel',end);
  el.addEventListener('mousedown',e=>{el.classList.add('held');down();});
  el.addEventListener('mouseup',end);el.addEventListener('mouseleave',end);
}
bindHold('jumpBtn',()=>tryJump());
bindHold('interactBtn',()=>interact());
bindHold('dashBtn',()=>{dashHeld=true;},()=>{dashHeld=false;});
(function(){
  const el=$('shiftBtn');if(!el)return;
  const sync=()=>el.classList.toggle('held',!!S.settings.shiftLock);
  el.addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();
    S.settings.shiftLock=!S.settings.shiftLock;saveSettings();SE.click();sync();},{passive:false});
  el.addEventListener('click',()=>{if(!isTouch){S.settings.shiftLock=!S.settings.shiftLock;saveSettings();SE.click();sync();}});
  sync();
})();
/* ---------- fullscreen ---------- */
(function(){
  const btn=$('fsBtn');if(!btn)return;
  const doc=document,root=doc.documentElement;
  function fsEl(){return doc.fullscreenElement||doc.webkitFullscreenElement||null;}
  function sync(){btn.textContent=fsEl()?'全画面終了':'全画面';}
  btn.addEventListener('click',()=>{
    try{
      if(fsEl()){
        const ex=doc.exitFullscreen||doc.webkitExitFullscreen;
        if(ex)ex.call(doc);
      }else{
        const req=root.requestFullscreen||root.webkitRequestFullscreen;
        if(!req){toast('この環境では全画面にできません');return;}
        const p=req.call(root);
        if(p&&p.catch)p.catch(()=>toast('この環境では全画面にできません'));
      }
    }catch(e){toast('この環境では全画面にできません');}
    SE.click();
  });
  doc.addEventListener('fullscreenchange',sync);
  doc.addEventListener('webkitfullscreenchange',sync);
  sync();
})();


/* ================= main loop ================= */
let lastT=performance.now(),moveTimer=0;
function loop(){
  requestAnimationFrame(loop);
  const tms=performance.now();
  let dt=(tms-lastT)/1000;lastT=tms;
  dt=Math.min(dt,0.08);
  const t=tms/1000;
  worldAnims.forEach(fn=>fn(t,dt));
  updateSnow(dt,t);
  if(S.mode!=='login')updatePlayer(dt);
  else if(player.mesh){player.mesh.visible=false;}
  updateCamera(dt,t);
  updateRemotes(dt,t);
  updateBattleVisuals(dt,t);
  updateParticles(dt);updateRings(dt);updateLines(dt);updateDmg(dt);updateProjectiles(dt);
  updateFacilities();
  if(S.panel==='loadout')renderPreview(dt);
  /* movement sync ~8/s */
  moveTimer+=dt;
  if(moveTimer>=1/8){
    moveTimer=0;
    if(S.socket&&S.profile&&(S.mode==='lobby'||S.mode==='battle')){
      const payload={x:+player.pos.x.toFixed(2),z:+player.pos.z.toFixed(2),
        ry:+player.ry.toFixed(3),anim:player.anim};
      const sig=payload.x+','+payload.z+','+payload.ry+','+payload.anim;
      if(sig!==window.__lastMoveSig||now()-(window.__lastMoveAt||0)>=1){window.__lastMoveSig=sig;window.__lastMoveAt=now();S.socket.emit(S.mode==='lobby'?'lobbyMove':'battleMove',payload);}
    }
  }
  renderer.render(scene,camera);
}

