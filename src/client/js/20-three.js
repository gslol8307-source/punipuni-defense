/* ================= three.js core ================= */
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.outputEncoding=THREE.sRGBEncoding;
$('gl').appendChild(renderer.domElement);
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x0a1024);
scene.fog=new THREE.Fog(0x0a1024,55,150);
const camera=new THREE.PerspectiveCamera(58,1,0.1,400);
scene.add(new THREE.HemisphereLight(0x8ecbff,0x1a2340,0.85));
const moonLight=new THREE.DirectionalLight(0xbfe3ff,0.75);
moonLight.position.set(30,50,20);scene.add(moonLight);
const world=new THREE.Group();scene.add(world);        // lobby / battle scenery
const entityLayer=new THREE.Group();scene.add(entityLayer);
const fxLayer=new THREE.Group();scene.add(fxLayer);

function applyQuality(){
  const q=S.settings.quality;
  const pr=q==='high'?Math.min(devicePixelRatio||1,2):q==='mid'?Math.min(devicePixelRatio||1,1.25):1;
  renderer.setPixelRatio(pr);
  particleCap=q==='high'?700:q==='mid'?400:180;
  onResize();
}
function onResize(){
  renderer.setSize(innerWidth,innerHeight);
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
}
addEventListener('resize',onResize);

/* shared geometry / material caches */
const geoCache={},matCache={};
function geo(key,make){return geoCache[key]||(geoCache[key]=make());}
const boxGeo=(w,h,d)=>geo('b'+w+','+h+','+d,()=>new THREE.BoxGeometry(w,h,d));
const cylGeo=(rt,rb,h,s)=>geo('c'+rt+','+rb+','+h+','+(s||10),()=>new THREE.CylinderGeometry(rt,rb,h,s||10));
const sphGeo=r=>geo('s'+r,()=>new THREE.SphereGeometry(r,12,10));
const coneGeo=(r,h,s)=>geo('k'+r+','+h+','+(s||10),()=>new THREE.ConeGeometry(r,h,s||10));
function mat(color,emissive,ei){
  const key=color+'|'+(emissive||0)+'|'+(ei||0);
  if(!matCache[key])matCache[key]=new THREE.MeshLambertMaterial({
    color:color,emissive:emissive||0x000000,emissiveIntensity:ei||0});
  return matCache[key];
}
const glowMat=(color)=>mat(color,color,0.9);
function addBox(parent,w,h,d,x,y,z,m,ry){
  const o=new THREE.Mesh(boxGeo(w,h,d),m);o.position.set(x,y,z);if(ry)o.rotation.y=ry;parent.add(o);return o;
}
function addCyl(parent,rt,rb,h,x,y,z,m,seg){
  const o=new THREE.Mesh(cylGeo(rt,rb,h,seg),m);o.position.set(x,y,z);parent.add(o);return o;
}
function addSph(parent,r,x,y,z,m){
  const o=new THREE.Mesh(sphGeo(r),m);o.position.set(x,y,z);parent.add(o);return o;
}
function addCone(parent,r,h,x,y,z,m,seg){
  const o=new THREE.Mesh(coneGeo(r,h,seg),m);o.position.set(x,y,z);parent.add(o);return o;
}
const blobGeo=geo('blob',()=>new THREE.CircleGeometry(0.42,18));
const blobMat=new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.34,depthWrite:false});
function addBlob(parent,r){
  const o=new THREE.Mesh(blobGeo,blobMat);o.rotation.x=-Math.PI/2;o.position.y=0.02;
  if(r)o.scale.setScalar(r/0.42);parent.add(o);return o;
}
function darken(c,f){const col=new THREE.Color(c);col.multiplyScalar(f);return col.getHex();}
function lighten(c,f){const col=new THREE.Color(c);col.lerp(new THREE.Color(0xffffff),f);return col.getHex();}

/* canvas sign / name tag */
function signTexture(text,color,sub){
  const cv=document.createElement('canvas');cv.width=512;cv.height=sub?160:128;
  const g=cv.getContext('2d');
  g.fillStyle='rgba(6,12,28,0.92)';g.fillRect(0,0,cv.width,cv.height);
  g.strokeStyle=color;g.lineWidth=6;g.strokeRect(6,6,cv.width-12,cv.height-12);
  g.textAlign='center';g.textBaseline='middle';
  g.shadowColor=color;g.shadowBlur=18;g.fillStyle='#ffffff';
  g.font='900 '+(text.length>8?52:64)+'px "Segoe UI","Hiragino Sans",sans-serif';
  g.fillText(text,cv.width/2,sub?cv.height/2-26:cv.height/2);
  if(sub){g.font='700 34px "Segoe UI","Hiragino Sans",sans-serif';g.fillStyle=color;
    g.fillText(sub,cv.width/2,cv.height/2+40);}
  const tx=new THREE.CanvasTexture(cv);tx.encoding=THREE.sRGBEncoding;return tx;
}
function addSign(parent,text,color,w,x,y,z,ry,sub){
  const h=w*(sub?160/512:128/512);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),
    new THREE.MeshBasicMaterial({map:signTexture(text,color,sub),transparent:true}));
  m.position.set(x,y,z);if(ry)m.rotation.y=ry;parent.add(m);return m;
}
function nameTag(name,isAdmin,color){
  const cv=document.createElement('canvas');cv.width=384;cv.height=96;
  const g=cv.getContext('2d');
  g.fillStyle='rgba(6,12,28,0.78)';
  const r=26;g.beginPath();
  g.moveTo(8+r,8);g.lineTo(376-r,8);g.quadraticCurveTo(376,8,376,8+r);
  g.lineTo(376,88-r);g.quadraticCurveTo(376,88,376-r,88);g.lineTo(8+r,88);
  g.quadraticCurveTo(8,88,8,88-r);g.lineTo(8,8+r);g.quadraticCurveTo(8,8,8+r,8);g.fill();
  g.strokeStyle=isAdmin?'#fbbf24':(color||'#22d3ee');g.lineWidth=4;g.stroke();
  g.textAlign='center';g.textBaseline='middle';
  g.font='800 40px "Segoe UI","Hiragino Sans",sans-serif';
  g.fillStyle=isAdmin?'#fde68a':'#ffffff';
  g.fillText((isAdmin?'★ ':'')+name,192,50,352);
  const tx=new THREE.CanvasTexture(cv);tx.encoding=THREE.sRGBEncoding;
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tx,transparent:true,depthWrite:false}));
  sp.scale.set(2.1,0.53,1);return sp;
}
function hpBar(w){
  const grp=new THREE.Group();
  const bg=new THREE.Sprite(new THREE.SpriteMaterial({color:0x111827,transparent:true,opacity:0.85,depthWrite:false}));
  bg.scale.set(w,0.13,1);
  const fg=new THREE.Sprite(new THREE.SpriteMaterial({color:0x34d399,transparent:true,opacity:0.95,depthWrite:false}));
  fg.center.set(0,0.5);fg.position.x=-w/2;fg.scale.set(w,0.09,1);
  grp.add(bg);grp.add(fg);grp.userData.fg=fg;grp.userData.w=w;
  return grp;
}
function setHpBar(grp,frac){
  frac=clamp(frac,0,1);
  const fg=grp.userData.fg;fg.scale.x=Math.max(0.001,grp.userData.w*frac);
  fg.material.color.setHex(frac>0.5?0x34d399:frac>0.25?0xfbbf24:0xf87171);
}

