/* ================= player controller ================= */
const player={
  pos:new THREE.Vector3(3.4,0,17),vel:new THREE.Vector3(),vy:0,
  ry:Math.PI,anim:'idle',emote:null,emoteUntil:0,grounded:true,
  mesh:null,squash:0,phase:Math.random()*6,
};
const cam={yaw:Math.PI,pitch:0.42,dist:10.5};
function setPlayerMesh(skinId,displayName,isAdmin,color){
  if(player.mesh){entityLayer.remove(player.mesh);}
  const c=(typeof color==='number')?color:skinColor(skinId);
  player.mesh=buildAvatar(c,{glow:lighten(c,0.3)});
  const tag=nameTag(displayName||'YOU',isAdmin,'#22d3ee');
  tag.position.y=2.45;player.mesh.add(tag);
  player.mesh.position.copy(player.pos);
  entityLayer.add(player.mesh);
}
const keys={};
let stickVec={x:0,y:0},stickId=null;
function currentAnim(){
  if(player.emote&&now()<player.emoteUntil)return player.emote;
  if(!player.grounded)return 'jump';
  const sp=Math.hypot(player.vel.x,player.vel.z);
  if(sp>6.2)return 'run';
  if(sp>0.6)return 'walk';
  return 'idle';
}
function doEmote(kind){
  player.emote=kind;player.emoteUntil=now()+2.6;
  if(S.socket&&S.profile)S.socket.emit('emote',{kind:kind});
  SE.click();
}
function tryJump(){
  if(player.grounded&&S.mode!=='login'){
    player.vy=7.6;player.grounded=false;SE.jump();
  }
}
function updatePlayer(dt){
  const inputLocked=S.panel||document.querySelector('.overlay')||S.mode==='login';
  let ix=0,iz=0;
  if(!inputLocked){
    if(keys['KeyW']||keys['ArrowUp'])iz+=1;
    if(keys['KeyS']||keys['ArrowDown'])iz-=1;
    if(keys['KeyA']||keys['ArrowLeft'])ix-=1;
    if(keys['KeyD']||keys['ArrowRight'])ix+=1;
    ix+=stickVec.x;iz+=-stickVec.y;
  }
  const mag=Math.hypot(ix,iz);
  if(mag>1){ix/=mag;iz/=mag;}
  const dash=keys['ShiftLeft']||keys['ShiftRight']||mag>0.92&&stickId!==null&&Math.hypot(stickVec.x,stickVec.y)>0.92;
  const maxSpeed=dash?9.2:5.4;
  const sin=Math.sin(cam.yaw),cos=Math.cos(cam.yaw);
  /* camera-relative: forward on ground = direction camera looks */
  const fx=-Math.sin(cam.yaw),fz=-Math.cos(cam.yaw);
  const rx=Math.cos(cam.yaw),rz=-Math.sin(cam.yaw);
  const tx=(fx*iz+rx*ix)*maxSpeed,tz=(fz*iz+rz*ix)*maxSpeed;
  const accel=player.grounded?11:3.2;
  player.vel.x=lerp(player.vel.x,tx,1-Math.exp(-accel*dt));
  player.vel.z=lerp(player.vel.z,tz,1-Math.exp(-accel*dt));
  if(Math.hypot(player.vel.x,player.vel.z)>0.4&&mag>0.08){
    const targetRy=Math.atan2(player.vel.x,player.vel.z);
    player.ry=angLerp(player.ry,targetRy,1-Math.exp(-13*dt));
  }
  player.pos.x+=player.vel.x*dt;
  player.pos.z+=player.vel.z*dt;
  /* gravity / jump */
  if(!player.grounded||player.pos.y>0){
    player.vy-=21*dt;
    player.pos.y+=player.vy*dt;
    if(player.pos.y<=0){
      player.pos.y=0;player.vy=0;player.grounded=true;player.squash=1;
      spawnParticles(player.pos.x,0.1,player.pos.z,0x7dd3fc,8,1.6,0.4,0.6);
    }
  }
  /* collisions: circles + bounds */
  colliders.forEach(c=>{
    const dx=player.pos.x-c.x,dz=player.pos.z-c.z;
    const d=Math.hypot(dx,dz),min=c.r+0.42;
    if(d<min&&d>0.001&&player.pos.y<2.2){
      player.pos.x=c.x+dx/d*min;player.pos.z=c.z+dz/d*min;
    }
  });
  player.pos.x=clamp(player.pos.x,bounds.minX,bounds.maxX);
  player.pos.z=clamp(player.pos.z,bounds.minZ,bounds.maxZ);
  player.anim=currentAnim();
  if(player.mesh){
    player.mesh.position.copy(player.pos);
    let extraRot=0;
    if(player.anim==='spin'&&player.emote){
      const remain=player.emoteUntil-now();
      extraRot=(2.6-remain)/2.6*Math.PI*4;
      player.mesh.position.y=player.pos.y+Math.abs(Math.sin((2.6-remain)*4.8))*0.55;
    }
    player.mesh.rotation.y=player.ry+extraRot;
    player.squash=Math.max(0,player.squash-dt*5);
    const sq=1-Math.sin(player.squash*Math.PI)*0.14;
    player.mesh.scale.set(2-sq>1.12?1.12:1+(1-sq)*0.7,sq,1+(1-sq)*0.7);
    animateHumanoid(player.mesh,now(),player.anim==='spin'?'jump':player.anim,
      Math.hypot(player.vel.x,player.vel.z),player.phase);
  }
}
function updateCamera(dt,t){
  if(S.mode==='login'){
    const a=t*0.07;
    camera.position.set(Math.sin(a)*34,13+Math.sin(t*0.23)*2.5,Math.cos(a)*34);
    camera.lookAt(0,3.5,-4);
    return;
  }
  const target=new THREE.Vector3(player.pos.x,player.pos.y+1.75,player.pos.z);
  let desired;
  if(S.mode==='battle'&&S.camMode==='top'){
    desired=new THREE.Vector3(player.pos.x,30,player.pos.z+11);
    camera.position.lerp(desired,1-Math.exp(-5*dt));
    camera.lookAt(player.pos.x,0,player.pos.z-1);
  }else{
    const cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch);
    desired=new THREE.Vector3(
      target.x+Math.sin(cam.yaw)*cp*cam.dist,
      target.y+sp*cam.dist,
      target.z+Math.cos(cam.yaw)*cp*cam.dist);
    /* pull camera in before entering colliders / ground */
    for(let f=1;f>=0.25;f-=0.125){
      const p=target.clone().lerp(desired,f);
      let blocked=p.y<0.45;
      if(!blocked)for(const c of colliders){
        if(Math.hypot(p.x-c.x,p.z-c.z)<c.r*0.85&&p.y<7){blocked=true;break;}
      }
      if(!blocked){desired=p;break;}
      if(f<=0.25)desired=p;
    }
    desired.y=Math.max(desired.y,0.45);
    camera.position.lerp(desired,1-Math.exp(-14*dt));
    camera.lookAt(target);
  }
  if(shakeT>0){
    shakeT-=dt;
    const a=shakeAmp*(shakeT/0.28);
    camera.position.x+=(Math.random()-0.5)*a;
    camera.position.y+=(Math.random()-0.5)*a;
    if(shakeT<=0)shakeAmp=0;
  }
}

/* remote players (lobby & battle share sync) */
const remotes=new Map(); // sid -> {mesh,tx,tz,try,anim,name,skin}
function syncRemotes(list){
  const seen=new Set();
  (list||[]).forEach(p=>{
    if(!p||p.sid===S.mySid)return;
    seen.add(p.sid);
    let r=remotes.get(p.sid);
    const skinKey=String(p.skin||'')+'|'+String(p.color||'')+'|'+(p.displayName||'')+'|'+(p.isAdmin?1:0);
    if(!r||r.skinKey!==skinKey){
      if(r)entityLayer.remove(r.mesh);
      const c=(typeof p.color==='number')?p.color:
        (typeof p.color==='string'&&p.color?parseInt(p.color.replace('#',''),16):skinColor(p.skin));
      const mesh=buildAvatar(isNaN(c)?0x2563eb:c,{glow:0xf9a8d4});
      const tag=nameTag(p.displayName||'Player',p.isAdmin,'#f9a8d4');
      tag.position.y=2.45;mesh.add(tag);
      mesh.position.set(p.x||0,0,p.z||0);
      entityLayer.add(mesh);
      r={mesh:mesh,tx:p.x||0,tz:p.z||0,try:p.ry||0,anim:p.anim||'idle',
         phase:Math.random()*6,emoteUntil:0,skinKey:skinKey,name:p.displayName};
      remotes.set(p.sid,r);
    }
    r.tx=p.x||0;r.tz=p.z||0;r.try=p.ry||0;
    if(p.anim)r.anim=p.anim;
    r.name=p.displayName;
  });
  remotes.forEach((r,sid)=>{
    if(!seen.has(sid)){entityLayer.remove(r.mesh);remotes.delete(sid);}
  });
}
function updateRemotes(dt,t){
  /* Phase 2: 同時表示上限（近い順。低画質はさらに絞る） */
  const cap=S.settings.quality==='low'?12:24;
  if(remotes.size>cap){
    const sorted=[...remotes.values()].sort((a,b)=>
      Math.hypot(a.mesh.position.x-player.pos.x,a.mesh.position.z-player.pos.z)-
      Math.hypot(b.mesh.position.x-player.pos.x,b.mesh.position.z-player.pos.z));
    sorted.forEach((r,i)=>{r.mesh.visible=i<cap;});
  }else remotes.forEach(r=>{r.mesh.visible=true;});
  remotes.forEach(r=>{
    const m=r.mesh;
    const k=1-Math.exp(-10*dt);
    const px=m.position.x,pz=m.position.z;
    m.position.x=lerp(m.position.x,r.tx,k);
    m.position.z=lerp(m.position.z,r.tz,k);
    const moved=Math.hypot(m.position.x-px,m.position.z-pz)/Math.max(dt,0.001);
    let anim=r.anim;
    if(anim==='idle'&&moved>0.8)anim=moved>6?'run':'walk';
    if((anim==='walk'||anim==='run')&&moved<0.25)anim='idle';
    m.rotation.y=angLerp(m.rotation.y,r.try,k);
    let y=0;
    if(anim==='spin'){m.rotation.y+=dt*9;y=Math.abs(Math.sin(t*5+r.phase))*0.5;}
    if(anim==='jump')y=Math.abs(Math.sin(t*5.5+r.phase))*0.7;
    m.position.y=y;
    animateHumanoid(m,t,anim==='spin'?'jump':anim,moved,r.phase);
  });
}
function clearRemotes(){
  remotes.forEach(r=>entityLayer.remove(r.mesh));
  remotes.clear();
}

/* facility prompt */
let nearFacility=null,playAreaInside=false;
function updateFacilities(){
  if(S.mode!=='lobby'||S.panel){$('prompt').classList.add('hidden');nearFacility=null;return;}
  let best=null,bestD=1e9;
  facilities.forEach(f=>{
    const d=Math.hypot(player.pos.x-f.x,player.pos.z-f.z);
    if(d<f.r&&d<bestD){best=f;bestD=d;}
  });
  nearFacility=best;
  if(best&&best.auto){
    if(!playAreaInside){playAreaInside=true;openPanel('play');}
    $('prompt').classList.add('hidden');
    return;
  }
  if(!best||best.action!=='play')playAreaInside=!!(best&&best.auto);
  if(best){
    $('promptTxt').textContent=best.label+' を開く';
    $('prompt').classList.remove('hidden');
  }else $('prompt').classList.add('hidden');
}
function interact(){
  if(S.mode!=='lobby')return;
  if(nearFacility&&!S.panel){SE.click();openPanel(nearFacility.action);}
}
$('prompt').addEventListener('click',interact);

