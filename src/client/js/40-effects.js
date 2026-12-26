/* ================= particles & effects ================= */
let particleCap=700;
const PMAX=900;
const pGeo=new THREE.BufferGeometry();
const pPos=new Float32Array(PMAX*3),pCol=new Float32Array(PMAX*3);
const pVel=new Float32Array(PMAX*3),pLife=new Float32Array(PMAX),pGrav=new Float32Array(PMAX);
pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));
pGeo.setAttribute('color',new THREE.BufferAttribute(pCol,3));
for(let i=0;i<PMAX;i++)pPos[i*3+1]=-100;
const points=new THREE.Points(pGeo,new THREE.PointsMaterial({
  size:0.14,vertexColors:true,transparent:true,opacity:0.95,depthWrite:false}));
points.frustumCulled=false;fxLayer.add(points);
let pCursor=0,pAlive=0;
function spawnParticles(x,y,z,color,count,speed,life,up,grav){
  const c=new THREE.Color(color);
  count=Math.round(count*(particleCap/700)*(typeof fxScale==='function'?fxScale():1));
  for(let n=0;n<count;n++){
    if(pAlive>=particleCap)break;
    const i=pCursor;pCursor=(pCursor+1)%PMAX;
    if(pLife[i]<=0)pAlive++;
    pPos[i*3]=x;pPos[i*3+1]=y;pPos[i*3+2]=z;
    const a=Math.random()*Math.PI*2,e=(Math.random()-0.5)*Math.PI;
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
/* expanding rings pool */
const rings=[];
function spawnRing(x,z,color,maxR,dur,y){
  let r=rings.find(r=>!r.active);
  if(!r){
    if(rings.length>=24)return;
    const mesh=new THREE.Mesh(geo('ringFx',()=>new THREE.RingGeometry(0.86,1,36)),
      new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.8,
        side:THREE.DoubleSide,depthWrite:false}));
    mesh.rotation.x=-Math.PI/2;fxLayer.add(mesh);
    r={mesh,active:false,t:0};rings.push(r);
  }
  r.active=true;r.t=0;r.dur=dur||0.45;r.maxR=maxR||2;
  r.mesh.visible=true;r.mesh.position.set(x,y||0.06,z);
  r.mesh.material.color.setHex(color);
}
function updateRings(dt){
  rings.forEach(r=>{
    if(!r.active)return;
    r.t+=dt;const f=r.t/r.dur;
    if(f>=1){r.active=false;r.mesh.visible=false;return;}
    const rad=0.2+r.maxR*f;
    r.mesh.scale.set(rad,rad,1);
    r.mesh.material.opacity=0.85*(1-f);
  });
}
/* lightning / tracer lines pool */
const lines=[];
function spawnLine(pointsArr,color,dur){
  let l=lines.find(l=>!l.active);
  if(!l){
    if(lines.length>=40)return;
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
  l.mesh.material.color.setHex(color);l.mesh.material.opacity=0.95;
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
}
function updateLines(dt){
  lines.forEach(l=>{
    if(!l.active)return;
    l.t+=dt;
    if(l.t>=l.dur){l.active=false;l.mesh.visible=false;return;}
    l.mesh.material.opacity=0.95*(1-l.t/l.dur);
  });
}
/* damage popups (HTML projected) */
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
  d.dur=(cls==='crit'||cls==='drop')?1.25:0.85;
  d.el.textContent=text;d.el.className='dmgNum '+(cls||'');
  d.el.style.display='block';
}
const projV=new THREE.Vector3();
function updateDmg(dt){
  dmgPool.forEach(d=>{
    if(!d.active)return;
    d.t+=dt;
    const dur=d.dur||0.85;
    if(d.t>dur){d.active=false;d.el.style.display='none';return;}
    projV.set(d.x,d.y+d.t*1.35,d.z).project(camera);
    if(projV.z>1){d.el.style.display='none';return;}
    d.el.style.display='block';
    d.el.style.left=((projV.x*0.5+0.5)*innerWidth)+'px';
    d.el.style.top=((-projV.y*0.5+0.5)*innerHeight)+'px';
    d.el.style.opacity=String(clamp(1-Math.max(0,d.t-dur*0.55)/(dur*0.45),0,1));
  });
}
let shakeT=0,shakeAmp=0;
function screenShake(amp){amp*=typeof fxScale==='function'?fxScale():1;if(amp<=0)return;shakeAmp=Math.max(shakeAmp,amp);shakeT=0.28;}


/* ===== Stage 4: projectile tracers + impact bursts =====
   Pooled glowing orbs that fly tower -> enemy with a particle trail,
   so attacks read as shots instead of instant lines. */
const projectiles=[];
const projGeoCache={};
function spawnProjectile(from,to,color,opts){
  opts=opts||{};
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
  pr.active=true;pr.t=0;
  pr.dur=opts.dur||clamp(from.distanceTo(to)/26,0.12,0.34);
  pr.arc=opts.arc||0;pr.color=color;
  pr.from.copy(from);pr.to.copy(to);
  pr.mesh.visible=true;pr.mesh.position.copy(from);
  pr.mesh.material.color.setHex(lighten(color,0.45));
  pr.halo.material.color.setHex(color);
  const sc=opts.big?1.7:1;pr.mesh.scale.setScalar(sc);
  spawnParticles(from.x,from.y,from.z,color,3,0.9,0.22,0.4,0); /* muzzle flash */
}
function updateProjectiles(dt){
  projectiles.forEach(pr=>{
    if(!pr.active)return;
    pr.t+=dt;const f=pr.t/pr.dur;
    if(f>=1){pr.active=false;pr.mesh.visible=false;return;}
    pr.mesh.position.lerpVectors(pr.from,pr.to,f);
    if(pr.arc)pr.mesh.position.y+=Math.sin(f*Math.PI)*pr.arc;
    if(Math.random()<0.75)
      spawnParticles(pr.mesh.position.x,pr.mesh.position.y,pr.mesh.position.z,
        pr.color,1,0.25,0.3,0.15,0);
  });
}
/* layered impact: core burst + sparks + ring */
function impactBurst(x,y,z,color,big){
  spawnParticles(x,y,z,lighten(color,0.4),big?22:11,big?4.4:3.0,0.5,2.4);
  spawnParticles(x,y+0.15,z,0xffffff,big?8:4,1.8,0.3,1.4,2);
  spawnRing(x,z,color,big?2.4:1.25,big?0.55:0.4);
  if(big)spawnRing(x,z,0xffffff,1.4,0.4,0.14);
}
