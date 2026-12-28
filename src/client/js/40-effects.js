/* ================= particles & effects ================= */
let particleCap=700;
const PMAX=900;
const pGeo=new THREE.BufferGeometry();
const pPos=new Float32Array(PMAX*3),pCol=new Float32Array(PMAX*3);
const pVel=new Float32Array(PMAX*3),pLife=new Float32Array(PMAX),pGrav=new Float32Array(PMAX);
pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));
pGeo.setAttribute('color',new THREE.BufferAttribute(pCol,3));
for(let i=0;i<PMAX;i++)pPos[i*3+1]=-100;
/* round soft sprite instead of square points */
const pSprite=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=64;
  const g=cv.getContext('2d');
  const rg=g.createRadialGradient(32,32,2,32,32,30);
  rg.addColorStop(0,'rgba(255,255,255,1)');rg.addColorStop(0.42,'rgba(255,255,255,.85)');
  rg.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=rg;g.fillRect(0,0,64,64);
  return new THREE.CanvasTexture(cv);})();
const points=new THREE.Points(pGeo,new THREE.PointsMaterial({
  size:0.21,map:pSprite,vertexColors:true,transparent:true,opacity:0.95,
  depthWrite:false,blending:THREE.AdditiveBlending}));
points.frustumCulled=false;fxLayer.add(points);
let pCursor=0,pAlive=0;
function fxAmt(){return typeof fxScale==='function'?fxScale():1;}
/* opts: {dirX,dirZ,spread} で方向性のある火花(ノックバック方向など) */
function spawnParticles(x,y,z,color,count,speed,life,up,grav,opts){
  if(fxAmt()<=0.02)return;
  const c=new THREE.Color(color);
  count=Math.round(count*(particleCap/700)*fxAmt());
  const dir=opts&&(opts.dirX||opts.dirZ)?Math.atan2(opts.dirZ,opts.dirX):null;
  const spread=opts&&opts.spread!=null?opts.spread:0.7;
  for(let n=0;n<count;n++){
    if(pAlive>=particleCap)break;
    const i=pCursor;pCursor=(pCursor+1)%PMAX;
    if(pLife[i]<=0)pAlive++;
    pPos[i*3]=x;pPos[i*3+1]=y;pPos[i*3+2]=z;
    const a=dir==null?Math.random()*Math.PI*2:dir+(Math.random()-0.5)*spread;
    const e=(Math.random()-0.5)*Math.PI;
    const sp=speed*(0.35+Math.random()*0.85);
    pVel[i*3]=Math.cos(a)*Math.cos(e)*sp;
    pVel[i*3+1]=Math.sin(e)*sp+(up||0);
    pVel[i*3+2]=Math.sin(a)*Math.cos(e)*sp;
    const v=0.75+Math.random()*0.45;
    pCol[i*3]=c.r*v;pCol[i*3+1]=c.g*v;pCol[i*3+2]=c.b*v;
    pLife[i]=life*(0.55+Math.random()*0.8);
    pGrav[i]=grav==null?5.5:grav;
  }
}
function updateParticles(dt){
  for(let i=0;i<PMAX;i++){
    if(pLife[i]<=0)continue;
    pLife[i]-=dt;
    if(pLife[i]<=0){pPos[i*3+1]=-100;pAlive=Math.max(0,pAlive-1);continue;}
    pVel[i*3+1]-=pGrav[i]*dt;
    pPos[i*3]+=pVel[i*3]*dt;pPos[i*3+1]+=pVel[i*3+1]*dt;pPos[i*3+2]+=pVel[i*3+2]*dt;
    if(pPos[i*3+1]<0.03){pPos[i*3+1]=0.03;pVel[i*3+1]*=-0.35;}
  }
  pGeo.attributes.position.needsUpdate=true;
  pGeo.attributes.color.needsUpdate=true;
}
/* expanding rings pool. opts:{delay,opacity} 遅延で二重リングの時間差を作る */
const rings=[];
function spawnRing(x,z,color,maxR,dur,y,opts){
  if(fxAmt()<=0.02)return;
  let r=rings.find(r=>!r.active);
  if(!r){
    if(rings.length>=28)return;
    const mesh=new THREE.Mesh(geo('ringFx',()=>new THREE.RingGeometry(0.86,1,36)),
      new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.8,
        side:THREE.DoubleSide,depthWrite:false}));
    mesh.rotation.x=-Math.PI/2;fxLayer.add(mesh);
    r={mesh,active:false,t:0};rings.push(r);
  }
  r.active=true;r.t=0;r.dur=dur||0.45;r.maxR=maxR||2;
  r.delay=(opts&&opts.delay)||0;
  r.opacity0=((opts&&opts.opacity)||0.85)*(0.45+0.55*fxAmt());
  r.mesh.visible=r.delay<=0;r.mesh.position.set(x,y||0.06,z);
  r.mesh.material.color.setHex(color);
  r.mesh.material.opacity=r.opacity0;
  r.mesh.scale.set(0.2,0.2,1);
}
function updateRings(dt){
  rings.forEach(r=>{
    if(!r.active)return;
    if(r.delay>0){r.delay-=dt;if(r.delay>0)return;r.mesh.visible=true;}
    r.t+=dt;const f=r.t/r.dur;
    if(f>=1){r.active=false;r.mesh.visible=false;return;}
    /* 最初に速く広がって減速する(衝撃波らしく、戦況を長く隠さない) */
    const rad=0.2+r.maxR*(1-Math.pow(1-f,2.2));
    r.mesh.scale.set(rad,rad,1);
    r.mesh.material.opacity=r.opacity0*(1-f);
  });
}
/* lightning / tracer lines pool */
const lines=[];
function spawnLine(pointsArr,color,dur,opacity){
  if(fxAmt()<=0.02)return;
  let l=lines.find(l=>!l.active);
  if(!l){
    if(lines.length>=48)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(12*3),3));
    const mesh=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.95}));
    mesh.frustumCulled=false;fxLayer.add(mesh);
    l={mesh,active:false,t:0};lines.push(l);
  }
  const attr=l.mesh.geometry.attributes.position;
  const n=Math.min(pointsArr.length,12);
  for(let i=0;i<n;i++)attr.setXYZ(i,pointsArr[i].x,pointsArr[i].y,pointsArr[i].z);
  l.mesh.geometry.setDrawRange(0,n);
  attr.needsUpdate=true;
  l.opacity0=(opacity==null?0.95:opacity)*(0.5+0.5*fxAmt());
  l.mesh.material.color.setHex(color);l.mesh.material.opacity=l.opacity0;
  l.mesh.visible=true;l.active=true;l.t=0;l.dur=dur||0.16;
}
function spawnLightning(x,z,color,height){
  const pts=[];let px=x,pz=z;
  const h=height||5,seg=7;
  for(let i=0;i<=seg;i++){
    pts.push(new THREE.Vector3(px,h*(1-i/seg),pz));
    px=x+(Math.random()-0.5)*0.55;pz=z+(Math.random()-0.5)*0.55;
  }
  pts[seg].set(x,0.4,z);
  spawnLine(pts,color||0xfde047,0.18);
  /* 枝分かれを1本だけ足して「電気」らしく(低エフェクト時は省略) */
  if(fxAmt()>0.4){
    const mid=pts[3],dir=Math.random()<0.5?-1:1,branch=[mid.clone()];
    for(let i=1;i<=3;i++)branch.push(new THREE.Vector3(
      mid.x+dir*i*0.38+(Math.random()-0.5)*0.3,mid.y-i*(h/seg)*0.9,mid.z+(Math.random()-0.5)*0.5));
    spawnLine(branch,color||0xfde047,0.13,0.6);
  }
}
function updateLines(dt){
  lines.forEach(l=>{
    if(!l.active)return;
    l.t+=dt;
    if(l.t>=l.dur){l.active=false;l.mesh.visible=false;return;}
    l.mesh.material.opacity=l.opacity0*(1-l.t/l.dur);
  });
}
/* damage popups (HTML projected)
   階層: crit/drop/combo(大・長め) > kill/heavy > 通常(小・速く消える)。
   専用CSSが無いclsはインラインで色/大きさだけ付け、再利用時に必ず戻す */
const DMG_STYLE={
  combo:'color:#fde047;font-size:24px;text-shadow:0 0 16px rgba(253,224,71,.95),0 3px 3px rgba(0,0,0,.75)',
  farm:'color:#fcd34d;font-size:18px',
  shield:'color:#a5f3fc;font-size:15px;letter-spacing:.08em',
  heavy:'color:#fda4af;font-size:22px;text-shadow:0 0 14px rgba(244,63,94,.9),0 3px 3px rgba(0,0,0,.75)',
  boss:'color:#fda4af;font-size:24px;letter-spacing:.06em;text-shadow:0 0 18px rgba(244,63,94,.95),0 3px 3px rgba(0,0,0,.75)',
};
const dmgPool=[];
function dmgPopup(x,y,z,text,cls){
  let d=dmgPool.find(d=>!d.active);
  if(!d){
    if(dmgPool.length>=36)return;
    const el=document.createElement('div');el.className='dmgNum';
    $('dmgLayer').appendChild(el);
    d={el,active:false};dmgPool.push(d);
  }
  d.active=true;d.t=0;d.x=x+(Math.random()-0.5)*0.5;d.y=y;d.z=z;
  d.drift=(Math.random()-0.5)*0.35;
  d.rise=(cls==='farm')?1.0:(cls==='crit'||cls==='combo'||cls==='boss')?1.6:1.35;
  d.dur=(cls==='crit'||cls==='drop'||cls==='combo'||cls==='boss')?1.25:
        (cls==='kill'||cls==='heavy'||cls==='farm')?1.0:0.8;
  d.el.textContent=text;d.el.className='dmgNum '+(cls||'');
  d.el.style.cssText='display:block;left:-200px;top:-200px;'+(DMG_STYLE[cls]||'');
}
const projV=new THREE.Vector3();
function updateDmg(dt){
  dmgPool.forEach(d=>{
    if(!d.active)return;
    d.t+=dt;
    const dur=d.dur||0.85;
    if(d.t>dur){d.active=false;d.el.style.display='none';return;}
    projV.set(d.x+(d.drift||0)*d.t,d.y+d.t*(d.rise||1.35),d.z).project(camera);
    if(projV.z>1){d.el.style.display='none';return;}
    d.el.style.display='block';
    d.el.style.left=((projV.x*0.5+0.5)*innerWidth)+'px';
    d.el.style.top=((-projV.y*0.5+0.5)*innerHeight)+'px';
    d.el.style.opacity=String(clamp(1-Math.max(0,d.t-dur*0.55)/(dur*0.45),0,1));
  });
}
let shakeT=0,shakeAmp=0;
/* 軽い振動だけ: 上限で酔い/見づらさを防ぎ、fxScale=0では無効 */
function screenShake(amp,dur){
  amp=Math.min(0.34,amp||0)*fxAmt();
  if(amp<=0.005)return;
  shakeAmp=Math.max(shakeAmp,amp);
  shakeT=Math.max(shakeT,Math.min(0.28,dur||0.28)); /* 消費側がshakeT/0.28で減衰させる */
}


/* ===== projectile tracers + impact bursts =====
   プール方式のまま、攻撃種別で弾の「形」を読み分けられるようにする:
   single=細長い矢 / sniper=更に細長く速い / aoe=大きな砲弾(弧) /
   slow=縦長の氷晶 / farm=ゆっくり上昇する金色の玉 / crit=一回り大きい */
const projectiles=[];
const projGeoCache={};
const PROJ_SHAPE={
  single:{sx:0.72,sy:0.72,sz:2.3,trail:0.55,speed:30},
  sniper:{sx:0.5,sy:0.5,sz:3.4,trail:0.8,speed:46},
  aoe:{sx:1.55,sy:1.55,sz:1.55,trail:0.9,speed:20},
  slow:{sx:0.8,sy:1.9,sz:0.8,trail:0.85,speed:22},
  farm:{sx:1.15,sy:1.15,sz:1.15,trail:0.5,speed:7},
  orb:{sx:1,sy:1,sz:1,trail:0.7,speed:26},
};
function spawnProjectile(from,to,color,opts){
  opts=opts||{};
  if(fxAmt()<=0.02)return;
  let pr=projectiles.find(q=>!q.active);
  if(!pr){
    if(projectiles.length>=42)return;
    const mesh=new THREE.Mesh(sphGeo(0.13),
      new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.95,depthWrite:false}));
    const halo=new THREE.Mesh(sphGeo(0.24),
      new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.28,depthWrite:false}));
    mesh.add(halo);mesh.frustumCulled=false;fxLayer.add(mesh);
    pr={mesh,halo,active:false,t:0,from:new THREE.Vector3(),to:new THREE.Vector3()};
    projectiles.push(pr);
  }
  const shape=PROJ_SHAPE[opts.shape]||PROJ_SHAPE.orb;
  pr.active=true;pr.t=0;pr.shape=opts.shape||'orb';
  pr.dur=opts.dur||clamp(from.distanceTo(to)/shape.speed,0.1,0.4);
  pr.arc=opts.arc||0;pr.color=color;pr.trail=shape.trail;
  pr.from.copy(from);pr.to.copy(to);
  pr.mesh.visible=true;pr.mesh.position.copy(from);
  pr.mesh.material.color.setHex(lighten(color,0.45));
  pr.halo.material.color.setHex(color);
  pr.halo.material.opacity=pr.shape==='aoe'?0.4:0.26;
  const sc=opts.big?1.65:1;
  pr.baseScale={x:shape.sx*sc,y:shape.sy*sc,z:shape.sz*sc};
  pr.mesh.scale.set(pr.baseScale.x,pr.baseScale.y,pr.baseScale.z);
  if(pr.shape==='single'||pr.shape==='sniper')pr.mesh.lookAt(to);
  else pr.mesh.rotation.set(0,0,0);
  if(opts.muzzle!==false)
    spawnParticles(from.x,from.y,from.z,color,3,0.9,0.2,0.4,0); /* muzzle flash */
}
function updateProjectiles(dt){
  projectiles.forEach(pr=>{
    if(!pr.active)return;
    pr.t+=dt;const f=pr.t/pr.dur;
    if(f>=1){pr.active=false;pr.mesh.visible=false;return;}
    pr.mesh.position.lerpVectors(pr.from,pr.to,f);
    if(pr.arc)pr.mesh.position.y+=Math.sin(f*Math.PI)*pr.arc;
    if(pr.shape==='aoe'||pr.shape==='farm'){ /* 脈動で重さ/生成感を出す */
      const p=1+Math.sin(pr.t*22)*0.14,b=pr.baseScale;
      pr.mesh.scale.set(b.x*p,b.y*p,b.z*p);
    }else if(pr.shape==='slow')pr.mesh.rotation.y+=dt*9;
    if(Math.random()<(pr.trail||0.7)*fxAmt())
      spawnParticles(pr.mesh.position.x,pr.mesh.position.y,pr.mesh.position.z,
        pr.color,1,0.22,pr.shape==='slow'?0.5:0.3,pr.shape==='farm'?0.7:0.12,
        pr.shape==='slow'?1.2:0);
  });
}
/* 着弾: 小さく速く。kindで形を変える
   single=鋭い火花 / aoe=爆発+二重リング / slow=氷の粉が舞って落ちる /
   chain=電気の火花 / farm=金色が上昇 / crit系は白い芯+金リング */
function impactBurst(x,y,z,color,big,kind){
  const k=kind||(big?'aoe':'single');
  if(k==='aoe'){
    spawnParticles(x,y,z,lighten(color,0.35),24,4.6,0.5,2.8);
    spawnParticles(x,y+0.2,z,0xffffff,8,2.0,0.28,1.6,2);
    spawnParticles(x,0.35,z,0x78716c,8,2.2,0.7,1.8,2.5); /* 土煙 */
    spawnRing(x,z,color,2.5,0.5);
    if(fxAmt()>0.35)spawnRing(x,z,0xffffff,1.5,0.42,0.14,{delay:0.07,opacity:0.7});
  }else if(k==='slow'){
    spawnParticles(x,y,z,0xbae6fd,15,2.1,0.8,2.2,1.6);
    spawnParticles(x,y+0.25,z,0xffffff,6,1.1,0.55,1.2,1);
    spawnRing(x,z,0x7dd3fc,1.45,0.6,0.06,{opacity:0.75});
  }else if(k==='chain'){
    spawnParticles(x,y,z,color,15,3.8,0.32,1.6,2.5);
    spawnParticles(x,y+0.2,z,0xffffff,5,2.4,0.2,1.2,1);
    spawnRing(x,z,color,1.15,0.32,0.1,{opacity:0.8});
  }else if(k==='farm'){
    spawnParticles(x,y,z,0xfcd34d,13,1.3,0.9,3.2,1.2);
    spawnRing(x,z,0xfbbf24,1.3,0.55,0.06,{opacity:0.7});
  }else if(k==='shield'){
    spawnParticles(x,y+0.2,z,0xa5f3fc,10,2.4,0.4,1.6,2);
    spawnRing(x,z,0x67e8f9,1.2,0.45,y,{opacity:0.85});
  }else{ /* single / sniper / crit */
    spawnParticles(x,y,z,lighten(color,0.4),big?17:9,big?4.0:3.1,0.36,2.0);
    spawnParticles(x,y+0.12,z,0xffffff,big?8:3,1.7,0.24,1.2,2);
    spawnRing(x,z,big?0xfde047:color,big?1.7:0.95,big?0.45:0.32,0.08,
      {opacity:big?0.9:0.65});
    if(big&&fxAmt()>0.35)spawnRing(x,z,0xffffff,1.05,0.36,0.16,{delay:0.06,opacity:0.75});
  }
}
/* 撃破: tier 0=通常 / 1=強敵 / 2=ボス。粒子+リング(+ボスは光柱)で手応え */
function killBurst(x,y,z,color,tier){
  const t=tier||0;
  spawnParticles(x,y,z,lighten(color,0.3),t===2?42:t===1?26:15,
    t===2?5.2:t===1?4.2:3.3,t===2?0.9:0.65,t===2?4.4:3.2,3.2);
  spawnParticles(x,y+0.3,z,0xffffff,t===2?14:t===1?8:4,2.2,0.4,2.2,2);
  spawnRing(x,z,color,t===2?3.6:t===1?2.3:1.5,t===2?0.75:0.5);
  if(t>=1&&fxAmt()>0.3)
    spawnRing(x,z,0xfde047,t===2?2.4:1.5,0.55,0.16,{delay:0.09,opacity:0.85});
  if(t===2){
    spawnLine([new THREE.Vector3(x,0.2,z),new THREE.Vector3(x,5.2,z)],0xfde047,0.55,0.9);
    if(fxAmt()>0.35)spawnLightning(x,z,0xfda4af,5.5);
  }
}
