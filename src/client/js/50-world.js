/* ================= world building ================= */
let colliders=[];          // {x,z,r}
let facilities=[];         // {x,z,r,label,action}
let worldAnims=[];         // fn(t,dt)
let snowPoints=null,snowVel=null;
let bounds={minX:-40,maxX:40,minZ:-40,maxZ:40};
function clearWorld(){
  world.traverse(o=>{ /* GPUリソース破棄（共有geo/matはキャッシュ側を残す） */
    if(o.geometry&&!Object.values(geoCache).includes(o.geometry))o.geometry.dispose();
    const ms=Array.isArray(o.material)?o.material:(o.material?[o.material]:[]);
    ms.forEach(m=>{if(Object.values(matCache).includes(m))return;
      if(m.map&&m.map.isCanvasTexture)m.map.dispose(); m.dispose&&m.dispose();});
  });
  while(world.children.length)world.remove(world.children[0]);
  colliders=[];facilities=[];worldAnims=[];snowPoints=null;
}
function groundTexture(base,line,xmas){
  const cv=document.createElement('canvas');cv.width=cv.height=256;
  const g=cv.getContext('2d');
  const grad=g.createLinearGradient(0,0,256,256);
  grad.addColorStop(0,base);grad.addColorStop(1,xmas?'#1a2c4e':'#0c1528');
  g.fillStyle=grad;g.fillRect(0,0,256,256);
  g.strokeStyle=line;g.lineWidth=2;
  g.strokeRect(1,1,254,254);
  g.globalAlpha=0.5;g.lineWidth=1;
  g.beginPath();g.moveTo(128,0);g.lineTo(128,256);g.moveTo(0,128);g.lineTo(256,128);g.stroke();
  g.globalAlpha=1;
  g.fillStyle=xmas?'rgba(219,234,254,0.30)':'rgba(56,189,248,0.12)';
  let seed=1234567;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  for(let i=0;i<70;i++)g.fillRect(rnd()*256,rnd()*256,3,3);
  g.fillStyle='rgba(255,255,255,0.05)';
  for(let i=0;i<16;i++)g.fillRect(rnd()*256,rnd()*256,14,2);
  /* pavement slabs: bevel highlight + shadow so the floor is not one flat
     blue sheet; speckles break up tiling repetition */
  g.strokeStyle='rgba(255,255,255,0.10)';g.lineWidth=2;
  g.strokeRect(3,3,250,250);g.beginPath();g.moveTo(131,0);g.lineTo(131,256);
  g.moveTo(0,131);g.lineTo(256,131);g.stroke();
  g.strokeStyle='rgba(0,0,0,0.38)';g.lineWidth=3;
  g.strokeRect(0,0,256,256);g.beginPath();g.moveTo(125,0);g.lineTo(125,256);
  g.moveTo(0,125);g.lineTo(256,125);g.stroke();
  for(let i=0;i<260;i++){g.fillStyle=rnd()<0.5?'rgba(165,243,252,0.07)':'rgba(0,0,0,0.16)';
    g.fillRect(rnd()*256,rnd()*256,2,2);}
  g.fillStyle='rgba(34,211,238,0.20)';
  [[10,10],[238,10],[10,238],[238,238]].forEach(c=>g.fillRect(c[0],c[1],8,8));
  const tx=new THREE.CanvasTexture(cv);
  tx.wrapS=tx.wrapT=THREE.RepeatWrapping;tx.encoding=THREE.sRGBEncoding;
  return tx;
}
function makeGround(size,xmas,centerX,centerZ){
  const tx=groundTexture(xmas?'#22345a':'#101a30',xmas?'#425f8a':'#1e3a5f',xmas);
  tx.repeat.set(size/4,size/4);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(size,size),
    new THREE.MeshStandardMaterial({map:tx,roughness:0.92,metalness:0.05}));
  m.rotation.x=-Math.PI/2;m.position.set(centerX||0,0,centerZ||0);
  world.add(m);return m;
}
function road(x,z,w,d,ry,color){
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),
    new THREE.MeshStandardMaterial({color:color||0x0a1729}));
  m.rotation.x=-Math.PI/2;if(ry)m.rotation.z=ry;
  m.position.set(x,0.015,z);world.add(m);
  const edgeMat=new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.55});
  const dashMat=new THREE.MeshBasicMaterial({color:0xa5f3fc,transparent:true,opacity:0.30});
  const cosr=Math.cos(ry||0),sinr=Math.sin(ry||0);
  [-1,1].forEach(sd=>{
    const edge=new THREE.Mesh(new THREE.PlaneGeometry(0.14,d),edgeMat);
    edge.rotation.x=-Math.PI/2;if(ry)edge.rotation.z=ry;
    edge.position.set(x+sd*(w/2-0.1)*cosr,0.03,z-sd*(w/2-0.1)*sinr);world.add(edge);
  });
  for(let i=0;i<Math.floor(d/3);i++){
    const off=-d/2+1.5+i*3;
    const dash=new THREE.Mesh(new THREE.PlaneGeometry(0.16,1.3),dashMat);
    dash.rotation.x=-Math.PI/2;if(ry)dash.rotation.z=ry;
    dash.position.set(x+off*sinr,0.032,z+off*cosr);world.add(dash);
  }
  return m;
}
function building(x,z,w,d,h,color,sign,signColor,ry,sub){
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry||0;world.add(g);
  const accent=new THREE.Color(signColor).getHex();
  addBox(g,w,h,d,0,h/2,0,mat(color));
  /* Stage 4 facade: plinth, corner pillars, floor bands, framed windows,
     striped awning, roof parapet in accent-tinted tone (shared mats). */
  addBox(g,w+0.36,0.5,d+0.36,0,0.25,0,mat(darken(color,0.5)));            // plinth
  addBox(g,w+0.4,0.12,d+0.4,0,0.56,0,glowMat(accent));                    // plinth light line
  [-1,1].forEach(sd=>{
    addBox(g,0.34,h,0.34,sd*(w/2-0.05),h/2,d/2-0.05,mat(lighten(color,0.16))); // corner pillars
    addBox(g,0.10,h*0.92,0.10,sd*(w/2+0.06),h/2,d/2+0.06,glowMat(accent));     // neon edge
    addBox(g,0.30,h,0.30,sd*(w/2-0.05),h/2,-d/2+0.05,mat(darken(color,0.7)));
  });
  const rows=Math.max(1,Math.floor(h/2.4));
  for(let j=1;j<=rows;j++)
    addBox(g,w+0.14,0.13,d+0.14,0,Math.min(h-0.4,0.75+j*2.3),0,mat(lighten(color,0.22))); // floor bands
  addBox(g,w+0.5,0.35,d+0.5,0,h+0.15,0,mat(darken(accent,0.42)));         // roof in sign tone
  addBox(g,w+0.56,0.14,d+0.56,0,h+0.36,0,glowMat(accent));
  addBox(g,w*0.5,0.5,d*0.45,0,h+0.62,-d*0.12,mat(darken(color,0.6)));     // rooftop block
  addBox(g,w*0.52,0.10,d*0.47,0,h+0.90,-d*0.12,glowMat(accent));
  /* door with frame, step and striped awning */
  addBox(g,w*0.40,h*0.46,0.12,0,h*0.23,d/2+0.03,mat(darken(color,0.45)));
  addBox(g,w*0.34,h*0.42,0.16,0,h*0.21,d/2+0.06,glowMat(0x164e63));
  addBox(g,0.07,h*0.42,0.05,0,h*0.21,d/2+0.15,glowMat(accent));           // door center light
  addBox(g,w*0.46,0.16,0.7,0,0.08,d/2+0.4,mat(0x2b4566));                 // step
  const awnCols=Math.max(4,Math.floor(w*0.62/0.55));
  for(let i=0;i<awnCols;i++){
    const strip=addBox(g,w*0.62/awnCols,0.07,1.25,
      -w*0.31+(i+0.5)*(w*0.62/awnCols),h*0.47,d/2+0.62,i%2?mat(0xf1f5f9):mat(accent));
    strip.rotation.x=0.34;
  }
  addBox(g,w*0.66,0.10,0.12,0,h*0.47-0.22,d/2+1.18,glowMat(accent));     // awning edge light
  const winWarm=glowMat(0xfde68a),winCool=glowMat(0x7dd3fc),winDark=mat(0x16283f);
  const cols=Math.max(2,Math.floor(w/1.6));
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    if(j===0&&Math.abs(i-(cols-1)/2)<0.6)continue;
    const wx=-w/2+(i+0.5)*(w/cols),wy=1.7+j*2.3;
    if(wy>h-1.5)continue;
    addBox(g,0.88,1.11,0.05,wx,wy,d/2+0.025,mat(0x0b1626));               // window frame
    const pick=(i*7+j*13)%5;
    addBox(g,0.72,0.95,0.06,wx,wy,d/2+0.045,pick<3?winWarm:pick===3?winCool:winDark);
    addBox(g,0.72,0.07,0.07,wx,wy,d/2+0.05,mat(0x0b1626));                // mullion
  }
  /* side windows so buildings are not blank from the street angle */
  [-1,1].forEach(sd=>{
    for(let j=0;j<rows;j++){
      const wy=1.7+j*2.3;if(wy>h-1.5)continue;
      addBox(g,0.06,0.95,0.72,sd*(w/2+0.04),wy,0,(j+ (sd>0?1:0))%3?winWarm:winDark);
    }
  });
  addSign(g,sign,signColor,Math.min(w*0.92,7.5),0,h-0.9,d/2+0.24,0,sub);
  colliders.push({x:x,z:z,r:Math.max(w,d)*0.58});
  return g;
}
const lampHaloMat=new THREE.MeshBasicMaterial({color:0xbfe9ff,transparent:true,opacity:0.16,depthWrite:false});
function lamp(x,z,color){
  const g=new THREE.Group();g.position.set(x,0,z);world.add(g);
  addCyl(g,0.20,0.26,0.35,0,0.18,0,mat(0x1e293b),10);
  addCyl(g,0.06,0.09,3.1,0,1.55,0,mat(0x334155),8);
  addCyl(g,0.10,0.10,0.10,0,2.2,0,glowMat(color||0x7dd3fc),10);
  addSph(g,0.21,0,3.25,0,glowMat(color||0x7dd3fc));
  const halo=new THREE.Mesh(sphGeo(0.52),lampHaloMat);
  halo.position.y=3.25;g.add(halo);
  addCone(g,0.34,0.3,0,3.5,0,mat(0x1e293b),8);
  const pool=new THREE.Mesh(geo('lampPool',()=>new THREE.CircleGeometry(1.5,20)),
    new THREE.MeshBasicMaterial({color:color||0x7dd3fc,transparent:true,opacity:0.10,depthWrite:false}));
  pool.rotation.x=-Math.PI/2;pool.position.y=0.045;g.add(pool);
  colliders.push({x:x,z:z,r:0.35});
}
function crystal(x,z,s,color){
  const c=new THREE.Mesh(geo('octaBig',()=>new THREE.OctahedronGeometry(1)),
    mat(color,color,0.55));
  c.position.set(x,s*0.75,z);c.scale.set(s*0.55,s,s*0.55);
  c.rotation.y=Math.random()*3;world.add(c);
  const baseY=c.position.y,ph=Math.random()*6;
  worldAnims.push(t=>{c.position.y=baseY+Math.sin(t*1.3+ph)*0.12;c.rotation.y+=0.003;});
  colliders.push({x:x,z:z,r:s*0.6});
}
function neonTree(x,z,s,xmas){
  const g=new THREE.Group();g.position.set(x,0,z);g.scale.setScalar(s);world.add(g);
  addCyl(g,0.22,0.3,1.1,0,0.55,0,mat(0x5b3a1e),8);
  const green=mat(xmas?0x166534:0x14532d);
  const greenHi=mat(xmas?0x1d7a40:0x1a6b3c);
  addCone(g,1.9,2.6,0,2.2,0,green,12);
  addCone(g,1.45,2.2,0,3.6,0,greenHi,12);
  addCone(g,0.95,1.8,0,4.9,0,green,12);
  addCone(g,0.5,1.0,0,5.7,0,greenHi,10);
  const trim=new THREE.Mesh(geo('treeTrim',()=>new THREE.TorusGeometry(1.55,0.045,6,28)),
    glowMat(xmas?0xfbbf24:0x22d3ee));
  trim.rotation.x=Math.PI/2;trim.position.y=1.35;g.add(trim);
  if(xmas){
    const cols=[0xf43f5e,0xfbbf24,0x38bdf8,0xa855f7,0x34d399];
    for(let i=0;i<34;i++){
      const yy=1.3+Math.random()*4.2,rr=2.0-(yy-1.2)*0.33,a=Math.random()*Math.PI*2;
      addSph(g,0.11,Math.cos(a)*rr,yy,Math.sin(a)*rr,glowMat(cols[i%cols.length]));
    }
    const star=addSph(g,0.3,0,6.05,0,glowMat(0xfde047));
    worldAnims.push(t=>{star.scale.setScalar(1+Math.sin(t*3)*0.18);});
    addBox(g,0.7,0.7,0.7,1.3,0.35,0.6,mat(0xdc2626));
    addBox(g,0.55,0.55,0.55,-1.2,0.28,0.9,mat(0x2563eb));
    addBox(g,0.5,0.5,0.5,0.4,0.25,1.5,mat(0x16a34a));
  }
  colliders.push({x:x,z:z,r:1.1*s});
  return g;
}
function stars(){
  /* gradient sky dome + horizon glow (one draw call, BackSide) */
  const skyCv=document.createElement('canvas');skyCv.width=4;skyCv.height=256;
  const sg=skyCv.getContext('2d'),sgrad=sg.createLinearGradient(0,0,0,256);
  sgrad.addColorStop(0,'#03061a');sgrad.addColorStop(0.42,'#0a1434');
  sgrad.addColorStop(0.72,'#17224e');sgrad.addColorStop(0.92,'#2a1b52');
  sgrad.addColorStop(1,'#123a5c');sg.fillStyle=sgrad;sg.fillRect(0,0,4,256);
  const skyTx=new THREE.CanvasTexture(skyCv);skyTx.encoding=THREE.sRGBEncoding;
  const sky=new THREE.Mesh(new THREE.SphereGeometry(190,24,14),
    new THREE.MeshBasicMaterial({map:skyTx,side:THREE.BackSide,fog:false,depthWrite:false}));
  sky.renderOrder=-10;world.add(sky);
  const n=420,pos=new Float32Array(n*3);
  for(let i=0;i<n;i++){
    const a=Math.random()*Math.PI*2,e=Math.random()*Math.PI*0.46+0.08,r=170;
    pos[i*3]=Math.cos(a)*Math.cos(e)*r;
    pos[i*3+1]=Math.sin(e)*r;
    pos[i*3+2]=Math.sin(a)*Math.cos(e)*r;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const p=new THREE.Points(g,new THREE.PointsMaterial({color:0xcfe9ff,size:1.1,sizeAttenuation:false,transparent:true,opacity:0.85}));
  world.add(p);
  const moon=addSph(world,5.5,-86,72,-140,mat(0xb9d4ee,0x7fb2dd,0.35));
  moon.scale.z=0.25;
}
function cityRing(xmas){
  const winTex=(()=>{const cv=document.createElement('canvas');cv.width=64;cv.height=128;
    const g=cv.getContext('2d');g.fillStyle='#0b1428';g.fillRect(0,0,64,128);
    for(let i=0;i<70;i++){g.fillStyle=Math.random()<0.6?'#fde68a':'#38bdf8';
      g.globalAlpha=0.35+Math.random()*0.65;
      g.fillRect(4+Math.random()*52,4+Math.random()*116,5,7);}
    const t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;return t;})();
  const m=new THREE.MeshStandardMaterial({map:winTex,roughness:0.9});
  for(let i=0;i<30;i++){
    const a=i/30*Math.PI*2,r=64+Math.random()*16,h=10+Math.random()*24;
    const b=new THREE.Mesh(boxGeo(7+Math.random()*6,h,7),m);
    b.position.set(Math.cos(a)*r,h/2,Math.sin(a)*r);
    b.rotation.y=-a;world.add(b);
    if(xmas)addBox(world,8,0.5,8,Math.cos(a)*r,h+0.2,Math.sin(a)*r,mat(0xe0f2fe));
  }
}
function makeSnow(){
  const n=S.settings.quality==='low'?350:900;
  const pos=new Float32Array(n*3);snowVel=new Float32Array(n);
  for(let i=0;i<n;i++){
    pos[i*3]=(Math.random()-0.5)*95;pos[i*3+1]=Math.random()*30;pos[i*3+2]=(Math.random()-0.5)*95;
    snowVel[i]=1.1+Math.random()*1.6;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  snowPoints=new THREE.Points(g,new THREE.PointsMaterial({
    color:0xffffff,size:0.085,transparent:true,opacity:0.65,depthWrite:false}));
  snowPoints.frustumCulled=false;world.add(snowPoints);
}
function updateSnow(dt,t){
  if(!snowPoints)return;
  const pos=snowPoints.geometry.attributes.position;
  for(let i=0;i<pos.count;i++){
    let y=pos.getY(i)-snowVel[i]*dt;
    if(y<0)y=30;
    pos.setY(i,y);
    pos.setX(i,pos.getX(i)+Math.sin(t*1.4+i)*dt*0.55);
  }
  pos.needsUpdate=true;
}

function buildLobby(){
  clearWorld();
  const xmas=!!(S.catalog&&S.catalog.xmasActive);
  scene.background.setHex(xmas?0x12203d:0x0a1024);
  scene.fog.color.setHex(xmas?0x12203d:0x0a1024);
  bounds={minX:-41,maxX:41,minZ:-41,maxZ:41};
  makeGround(96,xmas);
  stars();cityRing(xmas);
  /* plaza + roads */
  const plaza=new THREE.Mesh(new THREE.CircleGeometry(11,40),
    new THREE.MeshStandardMaterial({color:xmas?0x1a2c4c:0x12233f}));
  plaza.rotation.x=-Math.PI/2;plaza.position.y=0.02;world.add(plaza);
  const plazaRing=new THREE.Mesh(new THREE.RingGeometry(10.6,11.05,48),
    new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.8,side:THREE.DoubleSide}));
  plazaRing.rotation.x=-Math.PI/2;plazaRing.position.y=0.04;world.add(plazaRing);
  worldAnims.push(t=>{plazaRing.material.opacity=0.55+Math.sin(t*2.2)*0.3;});
  /* Stage 4: plaza inlay rings + radial spokes, visible on first screen */
  [8.6,6.4].forEach((r,i)=>{
    const ring=new THREE.Mesh(new THREE.RingGeometry(r-0.09,r+0.09,48),
      new THREE.MeshBasicMaterial({color:i?0xf472b6:0x38bdf8,transparent:true,opacity:0.5,side:THREE.DoubleSide,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.position.y=0.035;world.add(ring);
  });
  for(let i=0;i<8;i++){
    const a=i/8*Math.PI*2;
    const spoke=new THREE.Mesh(new THREE.PlaneGeometry(5.4,0.16),
      new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.35,depthWrite:false}));
    spoke.rotation.x=-Math.PI/2;spoke.rotation.z=-a;
    spoke.position.set(Math.cos(a)*7.6,0.035,Math.sin(a)*7.6);world.add(spoke);
  }
  const core=addSph(world,0.85,0,3.4,0,mat(0x164e63,0x22d3ee,0.85));
  addCyl(world,0.5,0.85,2.4,0,1.2,0,mat(0x1e293b),8);
  addCyl(world,1.15,1.35,0.35,0,0.18,0,mat(0x0f2c46),16);
  worldAnims.push(t=>{core.position.y=3.4+Math.sin(t*1.6)*0.22;core.rotation.y=t*0.9;});
  colliders.push({x:0,z:0,r:1.7});
  road(0,-19,7,20);road(0,19,7,20);road(-19,0,20,7);road(19,0,20,7);
  road(-15,-15,20,6,Math.PI/4);road(15,-15,20,6,-Math.PI/4);
  road(-15,15,20,6,-Math.PI/4);road(15,15,20,6,Math.PI/4);

  /* PLAY portal (north) */
  const portal=new THREE.Group();portal.position.set(0,0,-30);world.add(portal);
  addBox(portal,1.1,8.5,1.1,-4.2,4.25,0,mat(0x1e293b));
  addBox(portal,1.1,8.5,1.1,4.2,4.25,0,mat(0x1e293b));
  addBox(portal,9.6,1.2,1.2,0,8.9,0,mat(0x1e293b));
  addBox(portal,9.7,0.22,1.3,0,9.6,0,glowMat(0xf472b6));
  const disc=new THREE.Mesh(new THREE.CircleGeometry(3.6,36),
    new THREE.MeshBasicMaterial({color:0xec4899,transparent:true,opacity:0.4,side:THREE.DoubleSide,depthWrite:false}));
  disc.position.set(0,4.3,0);portal.add(disc);
  const ring=new THREE.Mesh(geo('portalRing',()=>new THREE.TorusGeometry(3.7,0.17,10,44)),glowMat(0xf472b6));
  ring.position.set(0,4.3,0);portal.add(ring);
  worldAnims.push(t=>{ring.rotation.z=t*0.7;disc.material.opacity=0.3+Math.sin(t*3)*0.14;});
  addSign(portal,'WORLD MAP','#f472b6',7.2,0,10.9,0.4,0,'ワールドゲート');
  const plat=new THREE.Mesh(new THREE.CircleGeometry(6.4,36),
    new THREE.MeshBasicMaterial({color:0xf472b6,transparent:true,opacity:0.16,depthWrite:false}));
  plat.rotation.x=-Math.PI/2;plat.position.set(0,0.05,-26.5);world.add(plat);
  colliders.push({x:-4.2,z:-30,r:0.9},{x:4.2,z:-30,r:0.9});
  facilities.push({x:0,z:-26.5,r:6.2,label:'ワールドゲート（マップ）',action:'play',auto:true});

  /* summon gate / gacha (west) */
  const gate=new THREE.Group();gate.position.set(-32,0,-2);gate.rotation.y=Math.PI/2;world.add(gate);
  addCyl(gate,0.55,0.8,7.5,-3.4,3.75,0,mat(0x312e81),8);
  addCyl(gate,0.55,0.8,7.5,3.4,3.75,0,mat(0x312e81),8);
  addSph(gate,0.62,-3.4,7.9,0,glowMat(0xa855f7));
  addSph(gate,0.62,3.4,7.9,0,glowMat(0xa855f7));
  const gring=new THREE.Mesh(geo('gateRing',()=>new THREE.TorusGeometry(3.1,0.24,10,44)),glowMat(0xa855f7));
  gring.position.y=4.1;gate.add(gring);
  const gdisc=new THREE.Mesh(new THREE.CircleGeometry(2.95,36),
    new THREE.MeshBasicMaterial({color:0xa855f7,transparent:true,opacity:0.34,side:THREE.DoubleSide,depthWrite:false}));
  gdisc.position.y=4.1;gate.add(gdisc);
  worldAnims.push(t=>{gring.rotation.z=-t*0.55;gdisc.material.opacity=0.26+Math.sin(t*2.6)*0.12;});
  addSign(gate,'召喚ゲート','#c084fc',6.6,0,9.3,0.3,0,'ガチャ');
  colliders.push({x:-32,z:-2,r:3.4});
  facilities.push({x:-27.5,z:-2,r:4.6,label:'召喚ゲート（ガチャ）',action:'gacha'});

  /* shop (east) */
  building(32,-14,10,7.5,8.5,0x14304d,'ショップ','#fbbf24',-Math.PI/2,'ボックス / スキン');
  facilities.push({x:27.2,z:-14,r:4.8,label:'ショップ',action:'shop'});
  /* HQ / quests (northwest) */
  const hq=building(-28,-28,9,8,15,0x16283f,'司令部','#38bdf8',Math.PI/4,'クエスト');
  addCyl(hq,0.07,0.07,5,0,17.5,0,mat(0x64748b),6);
  const beacon=addSph(hq,0.3,0,20.1,0,glowMat(0xf43f5e));
  worldAnims.push(t=>{beacon.material=glowMat(Math.sin(t*4)>0?0xf43f5e:0x7f1d2d);});
  facilities.push({x:-23,z:-23,r:4.8,label:'司令部（クエスト）',action:'quests'});
  /* ranking hologram tower (northeast) */
  const rt=new THREE.Group();rt.position.set(27,0,-27);world.add(rt);
  addCyl(rt,2.6,3.4,9,0,4.5,0,mat(0x1c2f4d),10);
  addCyl(rt,3.5,3.5,0.5,0,9.2,0,glowMat(0x0ea5e9),18);
  const holo=new THREE.Mesh(coneGeo(2.5,5.5,20),
    new THREE.MeshBasicMaterial({color:0x38bdf8,transparent:true,opacity:0.20,depthWrite:false,side:THREE.DoubleSide}));
  holo.position.y=12.4;rt.add(holo);
  const trophy=addSph(rt,0.85,0,13.6,0,mat(0xfbbf24,0xf59e0b,0.65));
  trophy.scale.y=1.25;
  worldAnims.push(t=>{trophy.rotation.y=t*1.4;trophy.position.y=13.6+Math.sin(t*1.8)*0.25;
    holo.material.opacity=0.15+Math.sin(t*2.4)*0.07;});
  addSign(rt,'ランキング','#38bdf8',6.4,0,7.4,3.1,-Math.PI/4);
  colliders.push({x:27,z:-27,r:3.6});
  facilities.push({x:22.4,z:-22.4,r:4.8,label:'ランキング塔',action:'ranking'});
  /* trade plaza (southeast) */
  const tp=new THREE.Group();tp.position.set(27,0,20);world.add(tp);
  const tplat=new THREE.Mesh(new THREE.CircleGeometry(6,36),
    new THREE.MeshStandardMaterial({color:xmas?0x22334f:0x1a2c4e}));
  tplat.rotation.x=-Math.PI/2;tplat.position.y=0.03;tp.add(tplat);
  [-3.6,3.6].forEach(x=>{
    addBox(tp,0.7,5.4,0.7,x,2.7,-3.4,mat(0x274060));
    addSph(tp,0.4,x,5.7,-3.4,glowMat(0x34d399));
  });
  addBox(tp,8,0.8,0.8,0,5.7,-3.4,mat(0x274060));
  addSign(tp,'トレード広場','#34d399',6.2,0,7.3,-3.2,0,'プレイヤーと交換');
  const scale1=addSph(tp,0.55,-1.8,3.6,0,glowMat(0x34d399));
  const scale2=addSph(tp,0.55,1.8,3.6,0,glowMat(0xfbbf24));
  worldAnims.push(t=>{scale1.position.y=3.6+Math.sin(t*2)*0.3;scale2.position.y=3.6-Math.sin(t*2)*0.3;});
  colliders.push({x:23.4,z:16.6,r:0.7},{x:30.6,z:16.6,r:0.7});
  facilities.push({x:27,z:20,r:5.2,label:'トレード広場（オンライン一覧）',action:'online'});
  /* xmas tree / event (southwest) */
  neonTree(-24,15,xmas?1.55:1.05,xmas);
  addSign(world,xmas?'クリスマスイベント':'イベント',xmas?'#f43f5e':'#fbbf24',6.6,-24,xmas?11.4:8.2,15.4,Math.PI/5,
    xmas?'限定ボックス開催中':'');
  facilities.push({x:-20.5,z:14,r:5,label:xmas?'クリスマスイベント':'イベント',action:'event'});
  /* loadout / armory (south) */
  building(15,32,10,7.5,7,0x1d2b4d,'編成庫','#22d3ee',Math.PI,'ユニット編成');
  facilities.push({x:15,z:27.4,r:4.8,label:'編成庫（編成）',action:'loadout'});
  building(-15,32,10,7.5,9.5,0x241d42,'バトルパス','#c084fc',Math.PI,'報酬を受け取る');
  facilities.push({x:-15,z:27.4,r:4.8,label:'バトルパス',action:'pass'});

  if(flagOn('townLobby'))buildTown(xmas);

  /* decorations */
  [[-12,-12],[12,-12],[-12,12],[12,12],[-5,-21],[5,-21],[-21,5],[21,-5]]
    .forEach((p,i)=>lamp(p[0],p[1],[0x7dd3fc,0xf9a8d4,0xfde68a][i%3]));
  crystal(-17,-6,1.3,0x22d3ee);crystal(17,-6,1.2,0xa855f7);crystal(-6,17,1.0,0x34d399);
  crystal(6,-17,1.2,0xf472b6);crystal(-17,12,1.0,0x38bdf8);crystal(17,12,1.1,0xfbbf24);
  neonTree(-38,-38,0.9,xmas);neonTree(38,-38,0.9,xmas);neonTree(38,38,0.9,xmas);
  /* point lights (few) */
  [[0,7,-26,0xf472b6],[-26,7,-5,0xa855f7],[26,7,-5,0xfbbf24],[0,8,0,0x22d3ee]].forEach(L=>{
    const pl=new THREE.PointLight(L[3],0.85,34);pl.position.set(L[0],L[1],L[2]);world.add(pl);
  });
  if(xmas)makeSnow();
}


/* ================= Phase 2: town lobby =================
 * 中央広場を中心にしたコンパクトな街。歩行は強制せず、左レール等の
 * 直接入口は従来どおり。機能フラグ townLobby=0 で旧ロビーに戻る。
 * 影は使わず（blob影のみ）・共有マテリアル/ジオメトリで描画負荷を抑える。 */
function townStall(x,z,ry,color,sign){
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;world.add(g);
  addBox(g,3.2,1.05,1.5,0,0.55,0,mat(0x3b2a1c));                 // counter
  addBox(g,3.3,0.12,1.6,0,1.13,0,mat(0x6b4a2b));
  [-1.45,1.45].forEach(px=>{addCyl(g,0.06,0.06,2.5,px,1.25,0.62,mat(0x475569),6);
    addCyl(g,0.06,0.06,2.5,px,1.25,-0.62,mat(0x475569),6);});
  for(let i=0;i<6;i++){                                          // striped awning
    const s=addBox(g,0.62,0.07,2.1,-1.55+i*0.62,2.62,0,i%2?mat(0xf8fafc):mat(color));
    s.rotation.x=0.22;
  }
  const goods=[0xf43f5e,0xfbbf24,0x34d399,0x38bdf8,0xa855f7];
  for(let i=0;i<5;i++)addSph(g,0.21,-1.2+i*0.6,1.42,0.25,glowMat(goods[i]));
  addBox(g,0.62,0.62,0.62,-1.9,0.31,0.5,mat(0x7c5a36));          // crates
  addBox(g,0.5,0.5,0.5,-1.85,0.87,0.45,mat(0x96703f));
  addCyl(g,0.3,0.34,0.75,1.95,0.38,0.4,mat(0x5b3a1e),10);        // barrel
  for(let i=0;i<6;i++)addSph(g,0.075,-1.35+i*0.54,2.32,0.95,
    glowMat([0xfde68a,0xf9a8d4,0x7dd3fc][i%3]));
  if(sign){addSign(g,sign,'#fde68a',2.7,0,3.25,0.55,0);addSign(g,sign,'#fde68a',2.7,0,3.25,-0.55,Math.PI);}
  colliders.push({x:x,z:z,r:1.9});
  return g;
}
function townHouse(x,z,ry,w,h,color,sign,signColor){
  const g=building(x,z,w,6.5,h,color,sign,signColor,ry);
  const awn=addBox(g,w*0.7,0.09,1.5,0,2.65,3.9,mat(new THREE.Color(signColor).getHex()));
  awn.rotation.x=0.3;
  addBox(g,w*0.72,0.1,0.12,0,2.42,4.6,glowMat(new THREE.Color(signColor).getHex()));
  return g;
}
function townNpc(x,z,ry,color,glow,name,walk){
  const m=buildAvatar(color,{glow:glow,polish:true});
  m.position.set(x,0,z);m.rotation.y=ry;world.add(m);
  const tag=nameTag(name,false,'#fde68a');tag.position.y=2.35;tag.scale.set(1.35,0.34,1);m.add(tag);
  const ph=Math.random()*6;
  if(walk){
    worldAnims.push(t=>{
      const f=(Math.sin(t*0.32+ph)+1)/2;
      const nx=lerp(walk[0],walk[2],f),nz=lerp(walk[1],walk[3],f);
      m.rotation.y=Math.atan2((walk[2]-walk[0])*(Math.cos(t*0.32+ph)>=0?1:-1),
        (walk[3]-walk[1])*(Math.cos(t*0.32+ph)>=0?1:-1));
      m.position.set(nx,0,nz);
      animateHumanoid(m,t,'walk',1.6,ph);
    });
  }else{
    worldAnims.push(t=>animateHumanoid(m,t,'idle',0,ph));
  }
  return m;
}
function townBillboard(x,z,ry,xmas){
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;world.add(g);
  [-2.6,2.6].forEach(px=>addBox(g,0.45,6.4,0.45,px,3.2,0,mat(0x1e293b)));
  addBox(g,7.6,4.3,0.35,0,7.6,0,mat(0x0b1428));
  addBox(g,7.8,0.18,0.45,0,9.85,0,glowMat(0x22d3ee));
  const cv=document.createElement('canvas');cv.width=640;cv.height=360;
  const tex=new THREE.CanvasTexture(cv);tex.encoding=THREE.sRGBEncoding;
  const screen=new THREE.Mesh(new THREE.PlaneGeometry(7.1,4.0),
    new THREE.MeshBasicMaterial({map:tex}));
  screen.position.set(0,7.6,0.2);g.add(screen);
  function draw(lines){
    const c=cv.getContext('2d');
    c.fillStyle='#071228';c.fillRect(0,0,640,360);
    c.strokeStyle='#22d3ee';c.lineWidth=8;c.strokeRect(8,8,624,344);
    c.textAlign='center';
    c.shadowColor='#22d3ee';c.shadowBlur=16;c.fillStyle='#ffffff';
    c.font='900 54px "Segoe UI","Hiragino Sans",sans-serif';
    c.fillText('NEON TOWN',320,72);
    c.shadowBlur=0;c.font='700 34px "Segoe UI","Hiragino Sans",sans-serif';
    c.fillStyle=xmas?'#fda4af':'#fde68a';
    c.fillText(xmas?'クリスマスイベント開催中':'イベント開催中',320,128);
    c.font='700 32px "Segoe UI","Hiragino Sans",sans-serif';c.fillStyle='#bae6fd';
    lines.slice(0,3).forEach((ln,i)=>c.fillText(ln,320,196+i*52));
    tex.needsUpdate=true;
  }
  draw(['ランキング読み込み中…']);
  if(typeof emitCb==='function'){
    emitCb('leaderboard').then(list=>{
      if(!Array.isArray(list)||!list.length){draw(['ランキングに挑戦しよう','最高WAVEを更新しよう']);return;}
      draw(list.slice(0,3).map((r,i)=>(i+1)+'位 '+String(r.displayName||'Player').slice(0,12)+'  WAVE '+(r.bestWave||0)));
    }).catch(()=>draw(['ランキングに挑戦しよう']));
  }
  colliders.push({x:x,z:z,r:2.2});
  return g;
}
function buildTown(xmas){
  const low=S.settings.quality==='low';
  /* --- entrance arch over the south street (first screen) --- */
  const arch=new THREE.Group();arch.position.set(0,0,10.5);world.add(arch);
  [-4.6,4.6].forEach(px=>{
    addBox(arch,0.9,7.4,0.9,px,3.7,0,mat(0x1c2f4d));
    addBox(arch,1.1,0.5,1.1,px,7.55,0,glowMat(0x22d3ee));
    addSph(arch,0.3,px,8.1,0,glowMat(0xf472b6));
    colliders.push({x:px,z:10.5,r:0.8});
  });
  addBox(arch,10.4,1.15,1.0,0,7.25,0,mat(0x16283f));
  addBox(arch,10.5,0.16,1.1,0,7.9,0,glowMat(0xf472b6));
  addSign(arch,'NEON TOWN','#22d3ee',6.4,0,7.25,0.56,0,'ネオンタウンへようこそ');
  addSign(arch,'NEON TOWN','#22d3ee',6.4,0,7.25,-0.56,Math.PI,'ネオンタウンへようこそ');
  /* Stage 4: hanging lanterns + side banners on the entrance arch */
  const lanternCols=[0xf472b6,0xfbbf24,0x22d3ee,0x34d399,0xa855f7];
  const lanterns=[];
  for(let i=0;i<7;i++){
    const lx=-3.6+i*1.2;
    addCyl(arch,0.015,0.015,0.55,lx,6.45,0,mat(0x475569),5);
    const lan=addSph(arch,0.21,lx,6.05,0,glowMat(lanternCols[i%5]));
    lan.scale.y=1.25;lanterns.push({m:lan,ph:i*0.9,x:lx});
  }
  worldAnims.push(t=>{lanterns.forEach(L=>{
    L.m.position.x=L.x+Math.sin(t*1.8+L.ph)*0.09;
    L.m.position.y=6.05+Math.sin(t*2.3+L.ph)*0.05;});});
  [-4.6,4.6].forEach((px,i)=>{
    const banner=addBox(arch,0.85,3.4,0.06,px,4.6,0.52,mat(lanternCols[i?0:2],lanternCols[i?0:2],0.35));
    addBox(arch,0.85,0.28,0.07,px,6.15,0.52,glowMat(0xfde68a));
    const ph=i*2.1;
    worldAnims.push(t=>{banner.rotation.y=Math.sin(t*2.2+ph)*0.16;});
  });

  /* --- fountain around the plaza core --- */
  const basin=new THREE.Mesh(new THREE.CylinderGeometry(4.4,4.7,0.55,28,1,true),
    mat(0x24405f));
  basin.position.y=0.28;world.add(basin);
  const rim=new THREE.Mesh(geo('fountainRim',()=>new THREE.TorusGeometry(4.4,0.16,8,36)),
    mat(0x2e5075));
  rim.rotation.x=Math.PI/2;rim.position.y=0.58;world.add(rim);
  const water=new THREE.Mesh(new THREE.CircleGeometry(4.35,28),
    new THREE.MeshBasicMaterial({color:0x0e7490,transparent:true,opacity:0.75}));
  water.rotation.x=-Math.PI/2;water.position.y=0.5;world.add(water);
  const jets=[];
  const jetMat=new THREE.MeshBasicMaterial({color:0x7dd3fc,transparent:true,opacity:0.85});
  for(let i=0;i<(low?10:18);i++){
    const s=new THREE.Mesh(sphGeo(0.055),jetMat);world.add(s);
    jets.push({m:s,a:i/(low?10:18)*Math.PI*2,ph:Math.random()});
  }
  worldAnims.push(t=>{
    water.material.opacity=0.65+Math.sin(t*2.4)*0.12;
    jets.forEach(j=>{
      const f=(t*0.55+j.ph)%1;
      const r=0.7+f*3.1;
      j.m.position.set(Math.cos(j.a)*r,3.1+Math.sin(f*Math.PI)*1.5-f*2.6,Math.sin(j.a)*r);
    });
  });
  for(let i=0;i<12;i++){
    const a=i/12*Math.PI*2;
    addSph(world,0.09,Math.cos(a)*4.4,0.72,Math.sin(a)*4.4,
      glowMat([0x22d3ee,0xf472b6,0xfbbf24][i%3]));
  }
  const waterRing=new THREE.Mesh(new THREE.RingGeometry(2.2,2.38,36),
    new THREE.MeshBasicMaterial({color:0x7dd3fc,transparent:true,opacity:0.55,side:THREE.DoubleSide,depthWrite:false}));
  waterRing.rotation.x=-Math.PI/2;waterRing.position.y=0.53;world.add(waterRing);
  worldAnims.push(t=>{const sc=1+Math.sin(t*2.6)*0.16;waterRing.scale.set(sc,sc,1);
    waterRing.material.opacity=0.4+Math.sin(t*2.6)*0.2;});
  colliders.push({x:0,z:0,r:4.9});

  /* --- banners + benches + planters around the plaza --- */
  const flagCols=[0x22d3ee,0xf472b6,0xfbbf24,0x34d399,0xa855f7];
  for(let i=0;i<8;i++){
    const a=i/8*Math.PI*2+Math.PI/8,x=Math.cos(a)*9.6,z=Math.sin(a)*9.6;
    const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=-a+Math.PI/2;world.add(g);
    addCyl(g,0.06,0.08,5.2,0,2.6,0,mat(0x475569),8);
    addSph(g,0.15,0,5.35,0,glowMat(flagCols[i%5]));
    const flag=addBox(g,1.5,0.85,0.05,0.78,4.75,0,mat(flagCols[i%5],flagCols[i%5],0.35));
    const ph=i*1.3;
    worldAnims.push(t=>{flag.rotation.y=Math.sin(t*2.6+ph)*0.35;flag.scale.x=1+Math.sin(t*3.4+ph)*0.08;});
    colliders.push({x:x,z:z,r:0.35});
    if(i%2===0){ /* bench + planter */
      const bx=Math.cos(a)*8.2,bz=Math.sin(a)*8.2;
      const b=new THREE.Group();b.position.set(bx,0,bz);b.rotation.y=-a-Math.PI/2;world.add(b);
      addBox(b,1.9,0.12,0.55,0,0.48,0,mat(0x6b4a2b));
      addBox(b,1.9,0.5,0.1,0,0.85,-0.26,mat(0x5b3a1e));
      [-0.8,0.8].forEach(px=>addBox(b,0.12,0.48,0.5,px,0.24,0,mat(0x334155)));
    }
  }

  /* --- exhibit pedestals: regular units on display --- */
  const exhibits=[['blast',-7.6,-7.6],['nova',7.6,-7.6],['railgun_ace',-7.6,7.6],['midas',7.6,7.6]];
  exhibits.forEach(([id,x,z],i)=>{
    addCyl(world,1.15,1.35,0.5,x,0.25,z,mat(0x1c2f4d),14);
    addCyl(world,1.2,1.2,0.12,x,0.56,z,glowMat(flagCols[i%5]),14);
    const u=S.catalog&&S.catalog.units&&S.catalog.units[id];
    if(u){
      const m=buildUnitModel(u);
      m.scale.multiplyScalar(1.45);
      m.position.set(x,0.62,z);m.rotation.y=Math.atan2(-x,-z);
      world.add(m);
      const baseY=0.62,ph=i*1.7;
      worldAnims.push(t=>{m.rotation.y+=0.006;m.position.y=baseY+Math.sin(t*1.5+ph)*0.07;});
      addSign(world,u.name,'#fde68a',3.0,x,3.6,z,Math.atan2(-x,-z));
    }
    colliders.push({x:x,z:z,r:1.5});
  });

  /* --- new facility buildings (walk-in entrances) --- */
  townHouse(-32,13,Math.PI/2,10,9,0x1d2b4d,'クラン会館','#34d399');
  facilities.push({x:-27.2,z:13,r:4.8,label:'クラン会館',action:'clan'});
  townHouse(32,-1,-Math.PI/2,10,8,0x2b2140,'マーケット','#fbbf24');
  facilities.push({x:27.2,z:-1,r:4.8,label:'マーケット',action:'market'});
  townHouse(-14,-32,0,9,7.5,0x14304d,'郵便局','#38bdf8');
  facilities.push({x:-14,z:-27.4,r:4.8,label:'郵便局（郵便）',action:'mail'});
  townHouse(14,-32,0,9,8.5,0x241d42,'図鑑ホール','#a855f7');
  facilities.push({x:14,z:-27.4,r:4.8,label:'図鑑ホール（図鑑）',action:'collection'});
  townHouse(-33,-12,Math.PI/2,9,7,0x2b2a1c,'装備工房','#f59e0b');
  facilities.push({x:-28,z:-12,r:4.8,label:'装備工房（装備）',action:'equipment'});

  /* --- arena entrance (Stage 10: アリーナパネルへ。出撃導線はワールドゲートで維持) --- */
  const arena=new THREE.Group();arena.position.set(0,0,34);world.add(arena);
  [-3.6,3.6].forEach(px=>{addBox(arena,0.9,6,0.9,px,3,0,mat(0x2b2140));
    addSph(arena,0.32,px,6.4,0,glowMat(0xf43f5e));colliders.push({x:px,z:34,r:0.8});});
  addBox(arena,8.4,1.0,0.9,0,5.9,0,mat(0x1c2f4d));
  addSign(arena,'アリーナ','#f43f5e',6.4,0,5.9,-0.52,Math.PI,'オート対戦');
  facilities.push({x:0,z:30.5,r:4.4,label:'アリーナ（オート対戦）',action:'arena'});
  /* Stage 13: ミニゲーム広場オープン（レース/的当て/クイズ） */
  const mg=new THREE.Mesh(new THREE.CircleGeometry(5.6,30),
    new THREE.MeshStandardMaterial({color:xmas?0x22334f:0x1a2c4e}));
  mg.rotation.x=-Math.PI/2;mg.position.set(-33,0.03,33);world.add(mg);
  const mgRing=new THREE.Mesh(new THREE.RingGeometry(4.9,5.25,36),
    new THREE.MeshBasicMaterial({color:0x34d399,transparent:true,opacity:0.8,side:THREE.DoubleSide,depthWrite:false}));
  mgRing.rotation.x=-Math.PI/2;mgRing.position.set(-33,0.06,33);world.add(mgRing);
  addSign(world,'ミニゲーム広場','#34d399',6.2,-33,6.4,33,Math.PI/4,'レース / 的当て / クイズ');
  addCyl(world,0.09,0.09,6,-33,3,33,mat(0x475569),8);
  colliders.push({x:-33,z:33,r:0.5});
  [[-36.5,30,0xf43f5e],[-29.5,30,0xfbbf24],[-33,36.5,0x38bdf8]].forEach(([x,z,col])=>{
    addCyl(world,0.55,0.7,1.1,x,0.55,z,mat(0x1c2f4d),10);
    addSph(world,0.42,x,1.55,z,glowMat(col));
    colliders.push({x:x,z:z,r:0.8});
  });
  facilities.push({x:-29,z:29,r:4.2,label:'ミニゲーム広場',action:'minigame'});

  /* Stage 12: マイホーム入口（東通り。既存施設と重ならない位置） */
  townHouse(34,9,-Math.PI/2,8,7,0x2b2140,'マイホーム','#f9a8d4');
  facilities.push({x:30,z:8.5,r:3.4,label:'マイホーム（ホーム/ペット）',action:'home'});

  /* --- street houses (deterministic row, no random layout) --- */
  const houses=[
    [-19,-19,Math.PI/4,'ネオン横丁','#22d3ee',0x16283f,6],
    [19,-19,-Math.PI/4,'武器屋','#f59e0b',0x2b2a1c,6.5],
    [-20,22,Math.PI/2,'カフェ・ルナ','#f9a8d4',0x2b2140,5.5],
    [26,32,Math.PI,'道具屋','#34d399',0x14304d,6],
  ];
  houses.slice(0,low?2:4).forEach(([x,z,ry,sign,col,body,h])=>
    townHouse(x,z,ry,6.5,h,body,sign,col));

  /* --- market stalls flanking the south street --- */
  townStall(-9.6,16.5,Math.PI/2,0xf43f5e,'屋台');
  townStall(9.6,16.5,-Math.PI/2,0x0ea5e9,'屋台');
  townStall(-9.6,22.5,Math.PI/2,0x34d399,'露店');
  townStall(9.6,22.5,-Math.PI/2,0x38bdf8,'露店');

  /* --- string lights across the south street --- */
  if(!low){
    const bulbCols=[0xfde68a,0xf9a8d4,0x7dd3fc,0x6ee7b7];
    [10.5,16.5,22.5].forEach((z,row)=>{
      for(let i=0;i<=12;i++){
        const f=i/12,x=lerp(-6,6,f),y=5.4-Math.sin(f*Math.PI)*0.9;
        addSph(world,0.07,x,y,z,glowMat(bulbCols[(i+row)%4]));
      }
    });
  }

  /* --- NPCs --- */
  townNpc(-4.6,15.6,Math.PI/2,0xdb2777,0xf9a8d4,'案内係ミオ');
  townNpc(4.8,20.4,-Math.PI/2,0x0369a1,0x38bdf8,'屋台のケン');
  townNpc(-25.8,10.4,Math.PI/2,0x047857,0x34d399,'クラン受付');
  townNpc(25.8,-3.4,-Math.PI/2,0xb45309,0xfbbf24,'商人ゴルド');
  townNpc(0,0,0,0x6d28d9,0xa855f7,'巡回ロボ',[-14,-6.2,14,-6.2]);
  townNpc(0,0,0,0x0f766e,0x2dd4bf,'配達員リン',[6.2,-16,6.2,10]);

  /* --- billboard with live ranking --- */
  townBillboard(22,-10,-Math.PI/4,xmas).scale.setScalar(0.6);

  /* --- crosswalk stripes on the four roads --- */
  [[0,-12.5,0],[0,12.5,0],[-12.5,0,1],[12.5,0,1]].forEach(([x,z,side])=>{
    for(let i=-2;i<=2;i++){
      const s=new THREE.Mesh(new THREE.PlaneGeometry(side?0.55:5.6,side?5.6:0.55),
        new THREE.MeshBasicMaterial({color:0xe2e8f0,transparent:true,opacity:0.35}));
      s.rotation.x=-Math.PI/2;
      s.position.set(x+(side?i*1.1:0),0.045,z+(side?0:i*1.1));
      world.add(s);
    }
  });
}

/* ---- battle arena ---- */
let battlePathKey='';
function pathBounds(path){
  let minX=1e9,maxX=-1e9,minZ=1e9,maxZ=-1e9;
  (path||[]).forEach(p=>{minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0]);
    minZ=Math.min(minZ,p[1]);maxZ=Math.max(maxZ,p[1]);});
  if(minX>maxX){minX=-16;maxX=16;minZ=-11;maxZ=11;}
  return {minX:minX-6,maxX:maxX+6,minZ:minZ-6,maxZ:maxZ+6};
}
function buildBattleArena(path,stageId,islandId){
  const island=(S.catalog&&S.catalog.islands||[]).find(i=>i.id===(islandId||(S.battle&&S.battle.islandId)));
  clearWorld();
  const stage=(S.catalog&&S.catalog.stages||[]).find(s=>s.id===stageId);
  const label=String(stageId||'')+' '+((stage&&stage.name)||'');
  const xmas=/xmas|christmas|クリスマス/i.test(label)||!!(S.catalog&&S.catalog.xmasActive&&/xmas/i.test(label));
  const voidStage=/void|ヴォイド|深淵/i.test(label);
  scene.background.setHex(voidStage?0x150a2a:xmas?0x16263f:0x0a1428);
  scene.fog.color.copy(scene.background);
  const b=pathBounds(path);bounds=b;
  const w=b.maxX-b.minX,d=b.maxZ-b.minZ,cx=(b.minX+b.maxX)/2,cz=(b.minZ+b.maxZ)/2;
  const size=Math.max(w,d)+26;
  makeGround(size,xmas,cx,cz);
  stars();
  /* placement grid */
  const grid=new THREE.GridHelper(Math.max(w,d),Math.round(Math.max(w,d)),0x155e75,0x14304d);
  grid.position.set(cx,0.025,cz);
  grid.material.transparent=true;grid.material.opacity=0.32;
  world.add(grid);
  /* path ribbon */
  const pathMat=new THREE.MeshStandardMaterial({color:xmas?0x5b7fb8:voidStage?0x2a1845:0x1d2f52});
  const edgeMat=new THREE.MeshBasicMaterial({color:island?new THREE.Color(island.color).getHex():(voidStage?0xa855f7:0x22d3ee),transparent:true,opacity:0.75});
  const pts=(path&&path.length>1)?path:[[-16,0],[16,0]];
  for(let i=0;i<pts.length-1;i++){
    const [x1,z1]=pts[i],[x2,z2]=pts[i+1];
    const len=Math.hypot(x2-x1,z2-z1),ang=Math.atan2(z2-z1,x2-x1);
    const seg=new THREE.Mesh(new THREE.PlaneGeometry(len+1.7,1.9),pathMat);
    seg.rotation.x=-Math.PI/2;seg.rotation.z=-ang;
    seg.position.set((x1+x2)/2,0.04,(z1+z2)/2);world.add(seg);
    [-1.02,1.02].forEach(off=>{
      const e=new THREE.Mesh(new THREE.PlaneGeometry(len+1.7,0.13),edgeMat);
      e.rotation.x=-Math.PI/2;e.rotation.z=-ang;
      e.position.set((x1+x2)/2-Math.sin(ang)*off,0.055,(z1+z2)/2+Math.cos(ang)*off);
      world.add(e);
    });
    const arrows=Math.floor(len/3);
    for(let j=1;j<=arrows;j++){
      const f=j/(arrows+1);
      const ar=addCone(world,0.34,0.8,lerp(x1,x2,f),0.09,lerp(z1,z2,f),edgeMat,3);
      ar.rotation.x=Math.PI/2;ar.rotation.z=0;ar.rotation.y=-ang+Math.PI;
      ar.scale.y=1;ar.rotation.order='YXZ';
    }
  }
  /* spawn portal + base crystal */
  const sp=pts[0],ep=pts[pts.length-1];
  const sring=new THREE.Mesh(geo('spawnRing',()=>new THREE.TorusGeometry(1.7,0.16,10,36)),glowMat(0xf43f5e));
  sring.position.set(sp[0],1.9,sp[1]);world.add(sring);
  const sdisc=new THREE.Mesh(new THREE.CircleGeometry(1.55,30),
    new THREE.MeshBasicMaterial({color:0xf43f5e,transparent:true,opacity:0.35,side:THREE.DoubleSide,depthWrite:false}));
  sdisc.position.copy(sring.position);world.add(sdisc);
  addSign(world,'敵出現','#fb7185',3.6,sp[0],4.3,sp[1],0);
  worldAnims.push(t=>{sring.rotation.z=t*1.1;sdisc.material.opacity=0.26+Math.sin(t*4)*0.12;});
  const base=addSph(world,1.05,ep[0],2.1,ep[1],mat(0x164e63,0x22d3ee,0.8));
  base.scale.y=1.5;
  addCyl(world,0.8,1.3,1.5,ep[0],0.75,ep[1],mat(0x1e293b),8);
  addSign(world,'要塞コア','#22d3ee',3.8,ep[0],4.6,ep[1],0);
  worldAnims.push(t=>{base.position.y=2.1+Math.sin(t*1.7)*0.18;base.rotation.y=t*0.8;});
  colliders.push({x:ep[0],z:ep[1],r:1.5});
  /* decorations away from path */
  let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  for(let i=0;i<44;i++){
    const x=b.minX+rnd()*w,z=b.minZ+rnd()*d;
    if(distToPath(x,z,pts)<2.6)continue;
    if(xmas&&i%2===0)neonTree(x,z,0.55+rnd()*0.4,true);
    else if(i%3===0)crystal(x,z,0.7+rnd()*0.9,[0x22d3ee,0xa855f7,0xf472b6][i%3]);
    else{
      const rock=new THREE.Mesh(geo('rock',()=>new THREE.DodecahedronGeometry(0.55)),
        mat(voidStage?0x2a1b45:0x24344f));
      rock.position.set(x,0.3,z);rock.rotation.set(rnd()*3,rnd()*3,rnd()*3);
      rock.scale.y=0.7;world.add(rock);
    }
  }
  const pl=new THREE.PointLight(voidStage?0xa855f7:0x38bdf8,0.8,60);
  pl.position.set(cx,14,cz);world.add(pl);
  if(xmas)makeSnow();
  battlePathKey=JSON.stringify(pts)+'|'+stageId+'|'+(island?island.id:'');
}
function distToPath(x,z,path){
  let best=1e9;
  for(let i=0;i<path.length-1;i++){
    const [x1,z1]=path[i],[x2,z2]=path[i+1];
    const dx=x2-x1,dz=z2-z1,len2=dx*dx+dz*dz||1;
    let f=((x-x1)*dx+(z-z1)*dz)/len2;f=clamp(f,0,1);
    best=Math.min(best,Math.hypot(x-(x1+dx*f),z-(z1+dz*f)));
  }
  return best;
}

