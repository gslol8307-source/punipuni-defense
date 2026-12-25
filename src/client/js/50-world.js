/* ================= world building ================= */
let colliders=[];          // {x,z,r}
let facilities=[];         // {x,z,r,label,action}
let worldAnims=[];         // fn(t,dt)
let snowPoints=null,snowVel=null;
let bounds={minX:-40,maxX:40,minZ:-40,maxZ:40};
function clearWorld(){
  while(world.children.length)world.remove(world.children[0]);
  colliders=[];facilities=[];worldAnims=[];snowPoints=null;
}
function groundTexture(base,line,xmas){
  const cv=document.createElement('canvas');cv.width=cv.height=256;
  const g=cv.getContext('2d');
  g.fillStyle=base;g.fillRect(0,0,256,256);
  g.strokeStyle=line;g.lineWidth=2;
  g.strokeRect(1,1,254,254);
  g.fillStyle=xmas?'rgba(219,234,254,0.30)':'rgba(56,189,248,0.10)';
  for(let i=0;i<40;i++)g.fillRect(Math.random()*256,Math.random()*256,3,3);
  const tx=new THREE.CanvasTexture(cv);
  tx.wrapS=tx.wrapT=THREE.RepeatWrapping;tx.encoding=THREE.sRGBEncoding;
  return tx;
}
function makeGround(size,xmas,centerX,centerZ){
  const tx=groundTexture(xmas?'#22345a':'#101a30',xmas?'#425f8a':'#1e3a5f',xmas);
  tx.repeat.set(size/4,size/4);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(size,size),
    new THREE.MeshLambertMaterial({map:tx}));
  m.rotation.x=-Math.PI/2;m.position.set(centerX||0,0,centerZ||0);
  world.add(m);return m;
}
function road(x,z,w,d,ry,color){
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),
    new THREE.MeshLambertMaterial({color:color||0x101f38}));
  m.rotation.x=-Math.PI/2;if(ry)m.rotation.z=ry;
  m.position.set(x,0.015,z);world.add(m);
  const edge=new THREE.Mesh(new THREE.PlaneGeometry(w,0.14),
    new THREE.MeshBasicMaterial({color:0x0ea5e9,transparent:true,opacity:0.65}));
  edge.rotation.x=-Math.PI/2;if(ry)edge.rotation.z=ry;
  edge.position.set(x,0.03,z);world.add(edge);
  return m;
}
function building(x,z,w,d,h,color,sign,signColor,ry,sub){
  const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry||0;world.add(g);
  addBox(g,w,h,d,0,h/2,0,mat(color));
  addBox(g,w+0.5,0.35,d+0.5,0,h+0.15,0,mat(darken(color,0.55)));
  addBox(g,w+0.56,0.14,d+0.56,0,h+0.36,0,glowMat(new THREE.Color(signColor).getHex()));
  addBox(g,w*0.34,h*0.42,0.16,0,h*0.21,d/2+0.05,glowMat(0x164e63));       // door
  addBox(g,w*0.4,0.16,0.3,0,h*0.46,d/2+0.12,glowMat(new THREE.Color(signColor).getHex()));
  const winMat=glowMat(0xfde68a);
  const cols=Math.max(2,Math.floor(w/1.6)),rows=Math.max(1,Math.floor(h/2.4));
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
    if(j===0&&Math.abs(i-(cols-1)/2)<0.6)continue;
    addBox(g,0.72,0.95,0.06,-w/2+(i+0.5)*(w/cols),1.7+j*2.3,d/2+0.04,
      Math.random()<0.75?winMat:mat(0x1e3a5f));
  }
  addSign(g,sign,signColor,Math.min(w*0.92,7.5),0,h-0.9,d/2+0.22,0,sub);
  colliders.push({x:x,z:z,r:Math.max(w,d)*0.58});
  return g;
}
function lamp(x,z,color){
  const g=new THREE.Group();g.position.set(x,0,z);world.add(g);
  addCyl(g,0.06,0.09,3.1,0,1.55,0,mat(0x334155),8);
  addSph(g,0.21,0,3.25,0,glowMat(color||0x7dd3fc));
  addCone(g,0.34,0.3,0,3.5,0,mat(0x1e293b),8);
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
  addCone(g,1.9,2.6,0,2.2,0,green,12);
  addCone(g,1.45,2.2,0,3.6,0,green,12);
  addCone(g,0.95,1.8,0,4.9,0,green,12);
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
  const m=new THREE.MeshLambertMaterial({map:winTex});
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
    color:0xffffff,size:0.16,transparent:true,opacity:0.9,depthWrite:false}));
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
    new THREE.MeshLambertMaterial({color:xmas?0x24365a:0x182a4a}));
  plaza.rotation.x=-Math.PI/2;plaza.position.y=0.02;world.add(plaza);
  const plazaRing=new THREE.Mesh(new THREE.RingGeometry(10.6,11.05,48),
    new THREE.MeshBasicMaterial({color:0x22d3ee,transparent:true,opacity:0.8,side:THREE.DoubleSide}));
  plazaRing.rotation.x=-Math.PI/2;plazaRing.position.y=0.04;world.add(plazaRing);
  worldAnims.push(t=>{plazaRing.material.opacity=0.55+Math.sin(t*2.2)*0.3;});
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
  addSign(portal,'PLAY','#f472b6',6.4,0,10.9,0.4,0,'バトルへ出撃');
  const plat=new THREE.Mesh(new THREE.CircleGeometry(6.4,36),
    new THREE.MeshBasicMaterial({color:0xf472b6,transparent:true,opacity:0.16,depthWrite:false}));
  plat.rotation.x=-Math.PI/2;plat.position.set(0,0.05,-26.5);world.add(plat);
  colliders.push({x:-4.2,z:-30,r:0.9},{x:4.2,z:-30,r:0.9});
  facilities.push({x:0,z:-26.5,r:6.2,label:'バトル出撃',action:'play',auto:true});

  /* summon gate / gacha (west) */
  const gate=new THREE.Group();gate.position.set(-29,0,-6);gate.rotation.y=Math.PI/2.4;world.add(gate);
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
  colliders.push({x:-29,z:-6,r:3.4});
  facilities.push({x:-26,z:-4.6,r:5.2,label:'召喚ゲート（ガチャ）',action:'gacha'});

  /* shop (east) */
  building(29,-6,11,8,8.5,0x14304d,'ショップ','#fbbf24',-Math.PI/2.4,'ボックス / スキン');
  facilities.push({x:25.6,z:-4.6,r:5.4,label:'ショップ',action:'shop'});
  /* HQ / quests (northwest) */
  const hq=building(-24,-24,10,9,15,0x16283f,'司令部','#38bdf8',Math.PI/4,'クエスト');
  addCyl(hq,0.07,0.07,5,0,17.5,0,mat(0x64748b),6);
  const beacon=addSph(hq,0.3,0,20.1,0,glowMat(0xf43f5e));
  worldAnims.push(t=>{beacon.material=glowMat(Math.sin(t*4)>0?0xf43f5e:0x7f1d2d);});
  facilities.push({x:-19.6,z:-19.6,r:5.6,label:'司令部（クエスト）',action:'quests'});
  /* ranking hologram tower (northeast) */
  const rt=new THREE.Group();rt.position.set(24,0,-24);world.add(rt);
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
  colliders.push({x:24,z:-24,r:3.6});
  facilities.push({x:20,z:-20,r:5.6,label:'ランキング塔',action:'ranking'});
  /* trade plaza (southeast) */
  const tp=new THREE.Group();tp.position.set(24,0,15);world.add(tp);
  const tplat=new THREE.Mesh(new THREE.CircleGeometry(6,36),
    new THREE.MeshLambertMaterial({color:xmas?0x22334f:0x1a2c4e}));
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
  colliders.push({x:20.4,z:11.6,r:0.7},{x:27.6,z:11.6,r:0.7});
  facilities.push({x:24,z:15,r:6,label:'トレード広場（オンライン一覧）',action:'online'});
  /* xmas tree / event (southwest) */
  neonTree(-24,15,xmas?1.55:1.05,xmas);
  addSign(world,xmas?'クリスマスイベント':'イベント',xmas?'#f43f5e':'#fbbf24',6.6,-24,xmas?11.4:8.2,15.4,Math.PI/5,
    xmas?'限定ボックス開催中':'');
  facilities.push({x:-20.5,z:12.5,r:6,label:xmas?'クリスマスイベント':'イベント',action:'event'});
  /* loadout / armory (south) */
  building(13,29,10,7.5,7,0x1d2b4d,'編成庫','#22d3ee',Math.PI,'ユニット編成');
  facilities.push({x:13,z:24.6,r:5.2,label:'編成庫（編成）',action:'loadout'});
  building(-13,29,10,7.5,9.5,0x241d42,'バトルパス','#c084fc',Math.PI,'報酬を受け取る');
  facilities.push({x:-13,z:24.6,r:5.2,label:'バトルパス',action:'pass'});

  /* decorations */
  [[-11,-11],[11,-11],[-11,11],[11,11],[-33,8],[33,8],[-8,-33],[8,-33],[-33,-20],[33,-20]]
    .forEach((p,i)=>lamp(p[0],p[1],[0x7dd3fc,0xf9a8d4,0xfde68a][i%3]));
  crystal(-17,-2,1.5,0x22d3ee);crystal(17,3,1.2,0xa855f7);crystal(-4,20,1.1,0x34d399);
  crystal(6,-17,1.3,0xf472b6);crystal(-19,22,1.0,0x38bdf8);crystal(31,22,1.4,0xfbbf24);
  crystal(-35,-14,1.8,0x818cf8);crystal(35,-15,1.6,0x22d3ee);
  neonTree(-35,26,0.9,xmas);neonTree(35,28,1.0,xmas);neonTree(-36,-30,1.1,xmas);neonTree(36,-32,0.9,xmas);
  /* point lights (few) */
  [[0,7,-26,0xf472b6],[-26,7,-5,0xa855f7],[26,7,-5,0xfbbf24],[0,8,0,0x22d3ee]].forEach(L=>{
    const pl=new THREE.PointLight(L[3],0.85,34);pl.position.set(L[0],L[1],L[2]);world.add(pl);
  });
  if(xmas)makeSnow();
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
function buildBattleArena(path,stageId){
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
  grid.material.transparent=true;grid.material.opacity=0.55;
  world.add(grid);
  /* path ribbon */
  const pathMat=new THREE.MeshLambertMaterial({color:xmas?0x93c5fd:voidStage?0x3b2160:0x2b3f66});
  const edgeMat=new THREE.MeshBasicMaterial({color:voidStage?0xa855f7:0x22d3ee,transparent:true,opacity:0.75});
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
  for(let i=0;i<26;i++){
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
  battlePathKey=JSON.stringify(pts)+'|'+stageId;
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

