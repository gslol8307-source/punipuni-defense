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
  if(e.code==='KeyH')document.body.classList.toggle('uiHidden');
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
const cnv=renderer.domElement;
cnv.addEventListener('pointerdown',e=>{
  if(S.mode==='login')return;
  if(e.pointerType==='touch'&&e.clientX<innerWidth*0.42)return; // left = stick zone
  dragId=e.pointerId;dragX=downX=e.clientX;dragY=downY=e.clientY;
  downT=now();downBtn=e.button;
  cnv.setPointerCapture(e.pointerId);
});
cnv.addEventListener('pointermove',e=>{
  updateGhost(e.clientX,e.clientY);
  if(dragId!==e.pointerId)return;
  const dx=e.clientX-dragX,dy=e.clientY-dragY;
  dragX=e.clientX;dragY=e.clientY;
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

/* virtual stick with identifier tracking (multitouch safe) */
const stickBase=$('stickBase'),stickKnob=$('stickKnob');
function stickSet(dx,dy){
  const max=44,len=Math.hypot(dx,dy);
  if(len>max){dx*=max/len;dy*=max/len;}
  stickKnob.style.transform='translate(calc(-50% + '+dx+'px),calc(-50% + '+dy+'px))';
  stickVec.x=dx/max;stickVec.y=dy/max;
}
stickBase.addEventListener('touchstart',e=>{
  e.preventDefault();
  if(stickId!==null)return;
  const t=e.changedTouches[0];stickId=t.identifier;
  const r=stickBase.getBoundingClientRect();
  stickSet(t.clientX-(r.left+r.width/2),t.clientY-(r.top+r.height/2));
},{passive:false});
addEventListener('touchmove',e=>{
  if(stickId===null)return;
  for(const t of e.changedTouches){
    if(t.identifier!==stickId)continue;
    const r=stickBase.getBoundingClientRect();
    stickSet(t.clientX-(r.left+r.width/2),t.clientY-(r.top+r.height/2));
  }
},{passive:true});
function stickEnd(e){
  for(const t of e.changedTouches){
    if(t.identifier===stickId){stickId=null;stickVec={x:0,y:0};stickSet(0,0);}
  }
}
addEventListener('touchend',stickEnd);
addEventListener('touchcancel',stickEnd);
$('jumpBtn').addEventListener('touchstart',e=>{e.preventDefault();tryJump();},{passive:false});
$('interactBtn').addEventListener('touchstart',e=>{e.preventDefault();interact();},{passive:false});
/* ---------- fullscreen ---------- */
(function(){
  const btn=$('fsBtn');if(!btn)return;
  const doc=document,root=doc.documentElement;
  function fsEl(){return doc.fullscreenElement||doc.webkitFullscreenElement||null;}
  function sync(){btn.textContent=fsEl()?'✕ 全画面終了':'⛶ 全画面';}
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
  updateParticles(dt);updateRings(dt);updateLines(dt);updateDmg(dt);
  updateFacilities();
  if(S.panel==='loadout')renderPreview(dt);
  /* movement sync ~8/s */
  moveTimer+=dt;
  if(moveTimer>=1/8){
    moveTimer=0;
    if(S.socket&&S.profile&&(S.mode==='lobby'||S.mode==='battle')){
      const payload={x:+player.pos.x.toFixed(2),z:+player.pos.z.toFixed(2),
        ry:+player.ry.toFixed(3),anim:player.anim};
      S.socket.emit(S.mode==='lobby'?'lobbyMove':'battleMove',payload);
    }
  }
  renderer.render(scene,camera);
}

