/* ================= character builders ================= */
/* Avatar: ~1.9 tall, ~6.5 heads, armored with visor + jetpack.
   Parts pivots in userData.p for animation. */
function buildAvatar(armorColor,opts){
  opts=opts||{};
  const g=new THREE.Group();
  const armor=mat(armorColor),dark=mat(darken(armorColor,0.45)),
        light=mat(lighten(armorColor,0.35)),glow=glowMat(opts.glow||0x22d3ee),
        suit=mat(0x1e293b);
  addBlob(g,0.45);
  const hips=new THREE.Group();hips.position.y=0.98;g.add(hips);
  addBox(hips,0.42,0.22,0.28,0,0,0,dark);                       // pelvis
  addBox(hips,0.44,0.07,0.30,0,0.10,0,glow);                    // belt light
  function leg(side){
    const pivot=new THREE.Group();pivot.position.set(0.14*side,-0.06,0);hips.add(pivot);
    addBox(pivot,0.19,0.46,0.22,0,-0.24,0,armor);               // thigh
    addBox(pivot,0.16,0.40,0.19,0,-0.66,0,suit);                // shin
    addBox(pivot,0.18,0.10,0.30,0,-0.88,0.05,dark);             // boot
    addBox(pivot,0.17,0.05,0.05,0,-0.52,0.11,glow);             // knee light
    return pivot;
  }
  const legL=leg(-1),legR=leg(1);
  const torso=new THREE.Group();torso.position.y=0.12;hips.add(torso);
  addBox(torso,0.52,0.58,0.32,0,0.30,0,armor);                  // chest
  addBox(torso,0.56,0.20,0.36,0,0.52,0,light);                  // chest plate top
  addBox(torso,0.20,0.20,0.04,0,0.34,0.18,glow);                // core
  addBox(torso,0.34,0.10,0.34,0,0.02,0,dark);                   // waist
  const pack=addBox(torso,0.42,0.56,0.20,0,0.32,-0.27,dark);    // jetpack
  [-0.12,0.12].forEach(x=>{
    addCyl(torso,0.07,0.09,0.22,x,0.02,-0.27,mat(0x334155));
    addCyl(torso,0.045,0.02,0.14,x,-0.13,-0.27,glowMat(0x38bdf8));
  });
  function arm(side){
    const pivot=new THREE.Group();pivot.position.set(0.34*side,0.52,0);torso.add(pivot);
    addSph(pivot,0.155,0.05*side,0.02,0,light);                 // shoulder pad
    addBox(pivot,0.16,0.42,0.18,0.03*side,-0.26,0,armor);       // upper arm
    addBox(pivot,0.14,0.34,0.16,0.03*side,-0.60,0,suit);        // forearm
    addBox(pivot,0.13,0.13,0.14,0.03*side,-0.83,0,dark);        // hand
    return pivot;
  }
  const armL=arm(-1),armR=arm(1);
  const head=new THREE.Group();head.position.y=0.72;torso.add(head);
  addBox(head,0.32,0.36,0.32,0,0.16,0,armor);                   // helmet
  addBox(head,0.34,0.10,0.34,0,0.36,0,light);                   // helmet top
  addBox(head,0.28,0.11,0.03,0,0.18,0.17,glow);                 // visor
  addBox(head,0.06,0.20,0.30,0,0.46,-0.02,glow);                // crest fin
  addBox(head,0.05,0.16,0.05,-0.19,0.14,0,dark);                // ear units
  addBox(head,0.05,0.16,0.05,0.19,0.14,0,dark);
  if(opts.polish){
    /* Stage 4 normal-character polish (featured/Santa excluded by caller):
       split-eye visor, brim, chest V-trim, angled pauldrons, limb guards,
       pouches and boot lights so the silhouette reads at distance. */
    addBox(head,0.30,0.05,0.10,0,0.30,0.17,dark);               // helmet brim
    addBox(head,0.34,0.20,0.05,0,0.05,0.155,dark);              // face mask
    [-1,1].forEach(sd=>{
      const eye=addBox(head,0.085,0.045,0.03,sd*0.078,0.19,0.185,glow);
      eye.rotation.z=-sd*0.18;                                  // angled eye slits
      addBox(head,0.05,0.14,0.20,sd*0.175,0.02,0.02,light);     // cheek guards
      const pad=addSph(torso,0.19,sd*0.40,0.58,0,light);        // bigger pauldrons
      pad.scale.set(1.15,0.82,1.05);pad.rotation.z=sd*0.35;
      addBox(torso,0.20,0.05,0.24,sd*0.40,0.70,0,glow);         // pauldron light strip
      const v=addBox(torso,0.07,0.34,0.04,sd*0.10,0.38,0.185,glow);
      v.rotation.z=sd*0.55;                                     // chest V trim
      addBox(hips,0.13,0.16,0.09,sd*0.20,-0.02,0.15,dark);      // belt pouches
    });
    addBox(torso,0.10,0.10,0.05,0,0.20,0.19,glow);              // core diamond base
    [armL,armR].forEach((arm,i)=>{
      const sd=i?1:-1;
      addBox(arm,0.17,0.30,0.20,0.03*sd,-0.58,0.01,light);      // forearm guard
      addBox(arm,0.18,0.05,0.21,0.03*sd,-0.44,0.01,glow);       // guard light
      addBox(arm,0.05,0.26,0.05,0.13*sd,-0.26,0,dark);          // upper-arm fin
    });
    [legL,legR].forEach(leg=>{
      addBox(leg,0.20,0.34,0.06,0,-0.26,0.12,light);            // thigh plate
      addBox(leg,0.17,0.30,0.05,0,-0.66,0.11,dark);             // shin guard
      addBox(leg,0.15,0.04,0.06,0,-0.86,0.20,glow);             // boot toe light
    });
    [-0.12,0.12].forEach(x=>addBox(torso,0.05,0.42,0.04,x,0.34,-0.385,glow)); // pack stripes
    addBox(torso,0.46,0.07,0.34,0,0.64,0,dark);                 // collar
  }
  g.userData.p={hips,torso,head,armL,armR,legL,legR,pack};
  g.userData.kind='avatar';
  return g;
}

/* Girl heroine v8: original design, cute face balance first (~4.7 heads,
   big low eyes, round cheeks, small chin, readable silhouette),
   no external models/materials. NOT assembled from boxes/balls: every
   part is a custom BufferGeometry -- cross-section lofts (torso, skirt,
   neck, shoe), tapered elliptical sweeps along bezier-ish curves (arms,
   legs, hair locks, twintails, braids), parametric sheets (back hair,
   overskirt petals, bow loops, wings) and a vertex-deformed head with
   the face painted into its UV texture. Voltina/FrostQueen first, the
   other six girls share the system with own hair/palette. */

/* ---------- custom geometry toolkit ---------- */
function cgProfile(pts,t){ /* smooth interpolation through [t,value] points */
  if(t<=pts[0][0])return pts[0][1];
  for(let i=1;i<pts.length;i++){
    if(t<=pts[i][0]){
      const a=pts[i-1],b=pts[i],k=(t-a[0])/Math.max(1e-6,b[0]-a[0]);
      return a[1]+(b[1]-a[1])*(k*k*(3-2*k));
    }
  }
  return pts[pts.length-1][1];
}
function cgFinish(pos,uv,idx){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeVertexNormals();
  return g;
}
/* Loft through elliptical cross-sections (sections ascending in y).
   Each section: {y,rx,rz,x,z,wave,waveN,phase,front,back,power,yWave,v} */
function cgLoft(sections,radial,opts){
  opts=opts||{};radial=radial||36;
  const pos=[],uv=[],idx=[],n=sections.length;
  sections.forEach((s,j)=>{
    for(let i=0;i<=radial;i++){
      const th=i/radial*Math.PI*2,sn=Math.sin(th),cs=Math.cos(th);
      const p=s.power||1;
      let x=Math.sign(sn)*Math.pow(Math.abs(sn),p)*s.rx;
      let z=Math.sign(cs)*Math.pow(Math.abs(cs),p)*s.rz;
      const w=1+(s.wave||0)*Math.cos((s.waveN||9)*th+(s.phase||0));
      x*=w;z*=w;
      if(cs>0)z*=1+(s.front||0)*cs*cs; else z*=1+(s.back||0)*cs*cs;
      pos.push((s.x||0)+x,s.y+(s.yWave||0)*Math.cos((s.waveN||9)*th+(s.phase||0)),(s.z||0)+z);
      uv.push(i/radial,s.v!=null?s.v:j/(n-1));
    }
  });
  for(let j=0;j<n-1;j++)for(let i=0;i<radial;i++){
    const a=j*(radial+1)+i,b=a+1,c=a+radial+1,d=c+1;
    idx.push(a,b,c,b,d,c);
  }
  const cap=(j,up)=>{
    const s=sections[j],ci=pos.length/3;
    pos.push(s.x||0,s.y+(up?0.012:-0.012),s.z||0);uv.push(0.5,up?1:0);
    for(let i=0;i<radial;i++){
      const a=j*(radial+1)+i,b=a+1;
      if(up)idx.push(a,b,ci);else idx.push(b,a,ci);
    }
  };
  if(opts.capBottom)cap(0,false);
  if(opts.capTop)cap(n-1,true);
  return cgFinish(pos,uv,idx);
}
/* Loft along +z (shoes): sections {z,rx,ry,cy,cx} */
function cgLoftZ(sections,radial){
  radial=radial||24;
  const pos=[],uv=[],idx=[],n=sections.length;
  sections.forEach((s,j)=>{
    for(let i=0;i<=radial;i++){
      const th=i/radial*Math.PI*2;
      pos.push((s.cx||0)+Math.sin(th)*s.rx,s.cy+Math.cos(th)*s.ry,s.z);
      uv.push(i/radial,j/(n-1));
    }
  });
  for(let j=0;j<n-1;j++)for(let i=0;i<radial;i++){
    const a=j*(radial+1)+i,b=a+1,c=a+radial+1,d=c+1;
    idx.push(a,c,b,b,c,d);
  }
  return cgFinish(pos,uv,idx);
}
/* Tapered elliptical sweep along a curve. Points: {p:[x,y,z],rx,rz}.
   Parallel-transport frames keep the section from twisting. */
function cgSweep(points,radial,opts){
  opts=opts||{};radial=radial||16;
  const seg=opts.seg||30;
  const curve=new THREE.CatmullRomCurve3(points.map(q=>new THREE.Vector3(q.p[0],q.p[1],q.p[2])));
  const pos=[],uv=[],idx=[];
  let side=new THREE.Vector3(1,0,0);
  const centers=[];
  for(let j=0;j<=seg;j++){
    const t=j/seg,c=curve.getPoint(t),tan=curve.getTangent(t).normalize();
    side=side.clone().sub(tan.clone().multiplyScalar(side.dot(tan)));
    if(side.lengthSq()<1e-6)side=new THREE.Vector3(0,0,1).sub(tan.clone().multiplyScalar(tan.z));
    side.normalize();
    const depth=new THREE.Vector3().crossVectors(tan,side).normalize();
    const ft=t*(points.length-1),i0=Math.min(points.length-2,Math.floor(ft)),k=ft-i0;
    const rx=points[i0].rx+(points[i0+1].rx-points[i0].rx)*k;
    const rz=points[i0].rz+(points[i0+1].rz-points[i0].rz)*k;
    centers.push({c,tan,rx,rz});
    for(let i=0;i<=radial;i++){
      const th=i/radial*Math.PI*2;
      const off=side.clone().multiplyScalar(Math.sin(th)*rx)
        .add(depth.clone().multiplyScalar(Math.cos(th)*rz));
      pos.push(c.x+off.x,c.y+off.y,c.z+off.z);
      uv.push(i/radial,t);
    }
  }
  for(let j=0;j<seg;j++)for(let i=0;i<radial;i++){
    const a=j*(radial+1)+i,b=a+1,c=a+radial+1,d=c+1;
    idx.push(a,c,b,b,c,d);
  }
  const tip=(end,dir)=>{
    const q=centers[end?seg:0],ci=pos.length/3;
    const ext=dir*(opts.tipLen||Math.max(q.rx,q.rz)*1.1);
    pos.push(q.c.x+q.tan.x*ext,q.c.y+q.tan.y*ext,q.c.z+q.tan.z*ext);
    uv.push(0.5,end?1:0);
    const base=(end?seg:0)*(radial+1);
    for(let i=0;i<radial;i++){
      const a=base+i,b=a+1;
      if(end)idx.push(a,b,ci);else idx.push(b,a,ci);
    }
  };
  if(opts.tip!==false)tip(true,1);
  if(opts.capStart)tip(false,-1);
  return cgFinish(pos,uv,idx);
}
/* Parametric sheet: fn(u,v) -> [x,y,z], u,v in 0..1 */
function cgSheet(nu,nv,fn){
  const pos=[],uv=[],idx=[];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
    const u=i/nu,v=j/nv,p=fn(u,v);
    pos.push(p[0],p[1],p[2]);uv.push(u,v);
  }
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
    const a=j*(nu+1)+i,b=a+1,c=a+nu+1,d=c+1;
    idx.push(a,c,b,b,c,d);
  }
  return cgFinish(pos,uv,idx);
}
/* Head: vertex-deformed sphere -- wide cheeks, tapered jaw, small chin,
   flattened face plane. UV wraps the painted face around the front. */
function cgHeadGeo(){
  const radial=44,rows=30,pos=[],uv=[],idx=[];
  const prof=[[0,0.02],[0.08,0.58],[0.2,0.87],[0.36,0.99],[0.52,1.0],[0.66,0.95],[0.78,0.8],[0.88,0.57],[0.95,0.33],[1,0.06]];
  for(let j=0;j<=rows;j++){
    const t=j/rows,r=cgProfile(prof,t);
    const y=0.20-0.39*Math.pow(t,1.02);
    for(let i=0;i<=radial;i++){
      const th=-Math.PI+i/radial*Math.PI*2,sn=Math.sin(th),cs=Math.cos(th);
      let x=sn*r*0.172,z=cs*r*0.158;
      x*=1+0.045*Math.exp(-Math.pow((t-0.64)/0.13,2)); /* soft cheek bulge */
      if(cs>0)z*=0.97-0.06*Math.max(0,t-0.6);        /* gentle face plane */
      else z*=1.04;                                  /* fuller back of head */
      if(t>0.6)x*=1-(t-0.6)*0.34*Math.max(0,cs);     /* jaw melts into small chin */
      pos.push(x,y,z);uv.push(0.5+th/(Math.PI*2),1-t);
    }
  }
  for(let j=0;j<rows;j++)for(let i=0;i<radial;i++){
    const a=j*(radial+1)+i,b=a+1,c=a+radial+1,d=c+1;
    idx.push(a,c,b,b,c,d);
  }
  return cgFinish(pos,uv,idx);
}
/* Hair cap: parametric shell whose lower edge follows the hairline --
   high scalloped fringe line in front, lower at sides, longest at back. */
function cgHairCapGeo(edgeFront,edgeSide,edgeBack){
  const radial=48,rows=22,pos=[],uv=[],idx=[];
  const prof=[[0,0.02],[0.1,0.55],[0.24,0.84],[0.42,0.99],[0.65,1.03],[0.85,1.0],[1,0.94]];
  for(let j=0;j<=rows;j++){
    const v=j/rows;
    for(let i=0;i<=radial;i++){
      const th=-Math.PI+i/radial*Math.PI*2,sn=Math.sin(th),cs=Math.cos(th);
      const front=Math.max(0,cs),back=Math.max(0,-cs);
      let edge=edgeSide+(edgeFront-edgeSide)*Math.pow(front,1.6)
        +(edgeBack-edgeSide)*Math.pow(back,1.4);
      edge+=0.026*Math.cos(th*7)*front;              /* scalloped fringe line */
      const t=v*edge,r=cgProfile(prof,t)*1.045;
      const y=0.205-0.39*Math.pow(t,1.02)+0.012;
      let x=sn*r*0.174,z=cs*r*0.162-0.014;
      if(cs>0)z*=0.97;
      pos.push(x,y,z);uv.push(0.5+th/(Math.PI*2),v);
    }
  }
  for(let j=0;j<rows;j++)for(let i=0;i<radial;i++){
    const a=j*(radial+1)+i,b=a+1,c=a+radial+1,d=c+1;
    idx.push(a,c,b,b,c,d);
  }
  return cgFinish(pos,uv,idx);
}
function cgMesh(parent,geometry,material,x,y,z){
  const o=new THREE.Mesh(geometry,material);
  if(x||y||z)o.position.set(x||0,y||0,z||0);
  parent.add(o);return o;
}
/* Faceted gem from a 6-sided loft */
function cgGem(parent,x,y,z,r,material){
  const o=cgMesh(parent,cgLoft([
    {y:-r*1.35,rx:0.001,rz:0.001},{y:-r*0.25,rx:r,rz:r},
    {y:r*0.35,rx:r*0.82,rz:r*0.82},{y:r*1.35,rx:0.001,rz:0.001}],6),material,x,y,z);
  return o;
}
/* Ribbon bow from parametric loop + tail sheets */
function cgBow(parent,x,y,z,s,material,knotMat,rotY){
  const b=new THREE.Group();b.position.set(x,y,z);
  if(rotY)b.rotation.y=rotY;
  parent.add(b);
  [-1,1].forEach(sd=>{
    cgMesh(b,cgSheet(12,8,(u,v)=>{
      const w=Math.sin(Math.PI*Math.pow(u,0.75));
      return [sd*(0.012+u*0.09)*s,
        ((v-0.5)*0.085*w+u*0.028)*s,
        (Math.sin(Math.PI*u)*0.032-Math.pow(Math.abs(v-0.5)*2,2)*0.014)*s];
    }),material);
    cgMesh(b,cgSheet(6,10,(u,v)=>{
      const spread=(u-0.5)*0.045*(0.4+v);
      return [(sd*0.032+spread+sd*v*0.02)*s,(-0.015-v*0.105)*s,
        (-0.008-Math.sin(v*Math.PI)*0.014)*s];
    }),material);
  });
  cgMesh(b,cgLoft([{y:-0.03*s,rx:0.02*s,rz:0.018*s},{y:0,rx:0.028*s,rz:0.024*s},
    {y:0.03*s,rx:0.02*s,rz:0.018*s}],14,{capBottom:true,capTop:true}),knotMat||material,0,0,0.012*s);
  return b;
}

const girlMatCache={};
function girlMat(color,opts){
  opts=opts||{};
  const key=color+'|'+(opts.e||0)+'|'+(opts.o==null?1:opts.o)+'|'+(opts.flat?1:0)+'|'+(opts.ds?1:0)+'|'+(opts.fs?1:0);
  if(!girlMatCache[key])girlMatCache[key]=new THREE.MeshPhongMaterial({
    color:color,shininess:opts.flat?2:22,specular:opts.flat?0x0a0a0a:0x39404e,
    emissive:opts.e||0x000000,emissiveIntensity:opts.ei||0,
    transparent:opts.o!=null&&opts.o<1,opacity:opts.o==null?1:opts.o,
    flatShading:!!opts.fs,
    side:opts.ds?THREE.DoubleSide:THREE.FrontSide});
  return girlMatCache[key];
}
const girlTexCache={};
function hexCss(c){return '#'+('000000'+c.toString(16)).slice(-6);}
/* Whole-head texture: skin base with the face painted at the front UV.
   Template balance: eyes on the midline, one eye-width gap, brows above,
   small nose/mouth in the lower third, soft blush. */
function girlFaceTexture(cfg){
  const key='face8'+cfg.eye;
  if(girlTexCache[key])return girlTexCache[key];
  const cv=document.createElement('canvas');cv.width=1024;cv.height=1024;
  const x=cv.getContext('2d');
  const skin=x.createLinearGradient(0,0,0,1024);
  skin.addColorStop(0,'#ffe7d2');skin.addColorStop(0.55,'#ffdfc6');skin.addColorStop(1,'#ffd9ba');
  x.fillStyle=skin;x.fillRect(0,0,1024,1024);
  const eyeCss=hexCss(cfg.eye),darkCss=hexCss(darken(cfg.eye,0.5)),lightCss=hexCss(lighten(cfg.eye,0.6));
  [-1,1].forEach(sd=>{
    const cx=512+sd*74,cy=618;
    /* soft eyelid shadow */
    const sh=x.createRadialGradient(cx,cy-58,6,cx,cy-58,86);
    sh.addColorStop(0,'rgba(232,150,150,0.28)');sh.addColorStop(1,'rgba(232,150,150,0)');
    x.fillStyle=sh;
    x.beginPath();x.ellipse(cx,cy-52,74,52,0,0,Math.PI*2);x.fill();
    /* brow: short, soft, gently arched */
    x.strokeStyle='rgba(110,76,60,0.38)';x.lineWidth=6;x.lineCap='round';
    x.beginPath();x.moveTo(cx-36,cy-146);x.quadraticCurveTo(cx+2,cy-160,cx+38,cy-148);x.stroke();
    /* eye white: big and round */
    x.fillStyle='#ffffff';
    x.beginPath();x.ellipse(cx,cy,54,98,0,0,Math.PI*2);x.fill();
    /* iris with vertical gradient, fills most of the eye */
    const gr=x.createLinearGradient(0,cy-74,0,cy+80);
    gr.addColorStop(0,darkCss);gr.addColorStop(0.42,eyeCss);gr.addColorStop(1,lightCss);
    x.fillStyle=gr;
    x.beginPath();x.ellipse(cx,cy+8,46,88,0,0,Math.PI*2);x.fill();
    /* glossy lower iris light */
    const gl=x.createRadialGradient(cx,cy+52,4,cx,cy+52,52);
    gl.addColorStop(0,'rgba(255,255,255,0.5)');gl.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle=gl;
    x.beginPath();x.ellipse(cx,cy+42,36,40,0,0,Math.PI*2);x.fill();
    /* pupil + big highlights */
    x.fillStyle='#1c1626';
    x.beginPath();x.ellipse(cx,cy+10,17,42,0,0,Math.PI*2);x.fill();
    x.fillStyle='rgba(255,255,255,0.97)';
    x.beginPath();x.ellipse(cx-13,cy-34,13,20,0,0,Math.PI*2);x.fill();
    x.beginPath();x.ellipse(cx+17,cy+34,9,12,0,0,Math.PI*2);x.fill();
    x.beginPath();x.ellipse(cx+22,cy-48,6,8,0,0,Math.PI*2);x.fill();
    /* upper lash: thick arc + wing + flicks */
    x.strokeStyle='#2c2338';x.lineWidth=13;x.lineCap='round';
    x.beginPath();x.ellipse(cx,cy-2,56,98,0,Math.PI*1.04,Math.PI*1.96);x.stroke();
    x.lineWidth=10;
    x.beginPath();x.moveTo(cx+sd*46,cy-48);x.quadraticCurveTo(cx+sd*62,cy-58,cx+sd*70,cy-80);x.stroke();
    x.lineWidth=7;
    x.beginPath();x.moveTo(cx+sd*42,cy-74);x.quadraticCurveTo(cx+sd*54,cy-92,cx+sd*56,cy-108);x.stroke();
    /* lower lash */
    x.strokeStyle='rgba(36,29,46,0.45)';x.lineWidth=7;
    x.beginPath();x.ellipse(cx,cy+14,44,78,0,Math.PI*0.28,Math.PI*0.72);x.stroke();
    /* blush: wide and soft, under the eyes */
    const bl=x.createRadialGradient(cx+sd*56,cy+122,4,cx+sd*56,cy+122,72);
    bl.addColorStop(0,'rgba(247,140,165,0.58)');bl.addColorStop(1,'rgba(247,140,165,0)');
    x.fillStyle=bl;
    x.beginPath();x.ellipse(cx+sd*56,cy+122,74,36,0,0,Math.PI*2);x.fill();
  });
  /* nose + mouth */
  x.strokeStyle='rgba(198,138,102,0.8)';x.lineWidth=6;x.lineCap='round';
  x.beginPath();x.moveTo(515,688);x.quadraticCurveTo(506,702,515,708);x.stroke();
  /* small open smile */
  x.fillStyle='#b83a5a';
  x.beginPath();x.moveTo(486,744);x.quadraticCurveTo(512,774,538,744);
  x.quadraticCurveTo(512,758,486,744);x.closePath();x.fill();
  x.fillStyle='rgba(255,160,180,0.85)';
  x.beginPath();x.ellipse(512,760,13,7,0,0,Math.PI*2);x.fill();
  x.strokeStyle='#c94f6d';x.lineWidth=9;
  x.beginPath();x.moveTo(486,744);x.quadraticCurveTo(512,770,538,744);x.stroke();
  const tex=new THREE.CanvasTexture(cv);
  tex.encoding=THREE.sRGBEncoding;tex.anisotropy=4;
  girlTexCache[key]=tex;return tex;
}
/* Hair strands texture: vertical streaks + soft shine band */
function girlHairTexture(cfg){
  const key='hair'+cfg.hair;
  if(girlTexCache[key])return girlTexCache[key];
  const cv=document.createElement('canvas');cv.width=512;cv.height=512;
  const x=cv.getContext('2d');
  const gr=x.createLinearGradient(0,0,0,512);
  gr.addColorStop(0,hexCss(lighten(cfg.hair,0.14)));
  gr.addColorStop(0.5,hexCss(cfg.hair));
  gr.addColorStop(1,hexCss(darken(cfg.hair,0.72)));
  x.fillStyle=gr;x.fillRect(0,0,512,512);
  for(let i=0;i<130;i++){
    const px=(i*47)%512,w=1.5+(i%4);
    x.strokeStyle=i%3?hexCss(darken(cfg.hair,0.78)):hexCss(lighten(cfg.hairHi,0.1));
    x.globalAlpha=0.16+(i%5)*0.05;x.lineWidth=w;
    x.beginPath();x.moveTo(px,-10);
    x.bezierCurveTo(px+8,150,px-8,330,px+5,522);x.stroke();
  }
  x.globalAlpha=0.2;
  const shine=x.createLinearGradient(0,60,0,220);
  shine.addColorStop(0,'rgba(255,255,255,0)');
  shine.addColorStop(0.5,'rgba(255,255,255,0.55)');
  shine.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle=shine;x.fillRect(0,60,512,160);
  x.globalAlpha=1;
  const tex=new THREE.CanvasTexture(cv);
  tex.encoding=THREE.sRGBEncoding;tex.anisotropy=4;
  tex.wrapS=THREE.RepeatWrapping;
  girlTexCache[key]=tex;return tex;
}
/* Dress fabric: vertical gradient, soft pleat shading, small motif */
function girlDressTexture(cfg,id){
  const key='dress2'+id;
  if(girlTexCache[key])return girlTexCache[key];
  const cv=document.createElement('canvas');cv.width=512;cv.height=512;
  const x=cv.getContext('2d');
  const base=id==='frostqueen'?0xf2f8ff:cfg.dress;
  const gr=x.createLinearGradient(0,0,0,512);
  gr.addColorStop(0,hexCss(lighten(base,0.2)));
  gr.addColorStop(0.55,hexCss(base));
  gr.addColorStop(1,hexCss(darken(base,0.8)));
  x.fillStyle=gr;x.fillRect(0,0,512,512);
  for(let i=0;i<9;i++){
    const px=i*57;
    const pg=x.createLinearGradient(px,0,px+57,0);
    pg.addColorStop(0,'rgba(0,0,0,0.13)');pg.addColorStop(0.45,'rgba(255,255,255,0.07)');
    pg.addColorStop(1,'rgba(0,0,0,0.13)');
    x.fillStyle=pg;x.fillRect(px,0,57,512);
  }
  x.fillStyle=hexCss(cfg.accent);x.globalAlpha=0.85;
  const motif=(cx,cy,s)=>{
    x.save();x.translate(cx,cy);x.scale(s,s);
    if(id==='voltina'){
      x.beginPath();x.moveTo(4,-16);x.lineTo(-8,2);x.lineTo(-1,2);x.lineTo(-5,16);x.lineTo(9,-3);x.lineTo(1,-3);x.closePath();x.fill();
    }else if(id==='frostqueen'||id==='arctica'||id==='blizzard'){
      x.strokeStyle=hexCss(cfg.accent);x.lineWidth=3;
      for(let i=0;i<3;i++){const a=i*Math.PI/3;
        x.beginPath();x.moveTo(-Math.cos(a)*14,-Math.sin(a)*14);x.lineTo(Math.cos(a)*14,Math.sin(a)*14);x.stroke();}
    }else if(id==='noelle'){
      x.beginPath();x.moveTo(0,12);x.bezierCurveTo(-18,-2,-10,-16,0,-7);x.bezierCurveTo(10,-16,18,-2,0,12);x.fill();
    }else{
      x.beginPath();
      for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?6:15;
        const px=Math.cos(a)*r,py=Math.sin(a)*r;i?x.lineTo(px,py):x.moveTo(px,py);}
      x.closePath();x.fill();
    }
    x.restore();
  };
  for(let r=0;r<4;r++)for(let c=0;c<6;c++)
    motif(44+c*86+(r%2)*42,80+r*112,1.1);
  x.globalAlpha=1;
  const tex=new THREE.CanvasTexture(cv);
  tex.encoding=THREE.sRGBEncoding;tex.anisotropy=4;
  tex.wrapS=THREE.RepeatWrapping;tex.repeat.x=2;
  girlTexCache[key]=tex;return tex;
}

function buildGirl(u,color,glowColor){
  const g=new THREE.Group();
  const id=String(u.id||'').toLowerCase();
  const CFG={
    voltina:   {hair:0x4b4b8f,hairHi:0x7d7dc4,eye:0xe08a00,dress:0x2e2e4a,sub:0xfff6e0,accent:0xf2c94c,stock:0x2e2e4a,style:'twintail'},
    frostqueen:{hair:0xeaf5ff,hairHi:0xbfe0f7,eye:0x1d7fc4,dress:0xb01e3c,sub:0xffffff,accent:0x9fd8ff,stock:0xffffff,style:'longwave'},
    noelle:    {hair:0x9a5a30,hairHi:0xc47e48,eye:0x2e9d5b,dress:0xb01e3c,sub:0xfff6ec,accent:0xf2c94c,stock:0xfff6ec,style:'braids'},
    galaxia:   {hair:0x6b45a8,hairHi:0x8a5fc0,eye:0x8a3ffc,dress:0x452a7a,sub:0x2a1a4d,accent:0xf2c94c,stock:0x2a1a4d,style:'longwave'},
    arctica:   {hair:0xd6efff,hairHi:0xffffff,eye:0x2563eb,dress:0x2f6ab8,sub:0xe3f2ff,accent:0xbfe0f7,stock:0xe3f2ff,style:'straight'},
    seraph:    {hair:0xf5d98a,hairHi:0xffedb5,eye:0xd98a12,dress:0xf0dfba,sub:0xffffff,accent:0xf2c94c,stock:0xffffff,style:'curls'},
    nebula:    {hair:0x5850a3,hairHi:0x7a6cc0,eye:0xd6336c,dress:0x513a96,sub:0x2a1a4d,accent:0xf08bb8,stock:0x2a1a4d,style:'buns'},
    blizzard:  {hair:0xf4f9ff,hairHi:0xcde8fa,eye:0x0e8fb8,dress:0x63b3e0,sub:0xffffff,accent:0x2f6ab8,stock:0xeaf6ff,style:'bob'}
  }[id]||{hair:darken(color,0.5),hairHi:lighten(color,0.25),eye:0x334155,dress:color,sub:0xffffff,accent:0xf2c94c,stock:0xffffff,style:'longwave'};
  const hairTexMat=new THREE.MeshPhongMaterial({map:girlHairTexture(CFG),color:new THREE.Color(1.18,1.15,1.12),
    shininess:34,specular:0x555c6e,side:THREE.DoubleSide});
  const dressTexMat=new THREE.MeshPhongMaterial({map:girlDressTexture(CFG,id),color:new THREE.Color(1.16,1.14,1.12),
    shininess:16,specular:0x2a2f3a,side:THREE.DoubleSide});
  const M={
    dress:girlMat(CFG.dress),dressDark:girlMat(darken(CFG.dress,0.72)),
    dressLight:girlMat(lighten(CFG.dress,0.2),{ds:true}),sub:girlMat(CFG.sub,{ds:true}),
    accent:girlMat(CFG.accent,{ds:true}),gold:girlMat(0xf2c94c),
    skin:girlMat(0xffe0c2,{flat:true}),
    hair:hairTexMat,hairHi:girlMat(lighten(CFG.hair,0.22),{ds:true}),
    stock:girlMat(CFG.stock),white:girlMat(0xffffff,{flat:true,ds:true}),
    gem:girlMat(glowColor,{e:glowColor,ei:0.5,fs:true})
  };

  addBlob(g,0.4);
  const hips=new THREE.Group();hips.position.y=0.99;g.add(hips);
  g.userData.hipY=0.99;

  /* ---------- legs: one smooth sweep thigh->knee->calf->ankle ---------- */
  function leg(side){
    const pivot=new THREE.Group();pivot.position.set(0.085*side,0,0);hips.add(pivot);
    cgMesh(pivot,cgSweep([
      {p:[0,0.05,0],rx:0.084,rz:0.09},{p:[0.004*side,-0.16,0.004],rx:0.075,rz:0.081},
      {p:[0,-0.34,0.006],rx:0.06,rz:0.064},{p:[0,-0.45,0.004],rx:0.051,rz:0.054},
      {p:[0,-0.57,-0.014],rx:0.058,rz:0.063},{p:[0,-0.71,-0.01],rx:0.046,rz:0.05},
      {p:[0,-0.85,0],rx:0.035,rz:0.037},{p:[0,-0.93,0.008],rx:0.032,rz:0.034}
    ],18,{seg:36}),M.skin);
    /* stocking over the calf, lace band on top */
    cgMesh(pivot,cgSweep([
      {p:[0,-0.5,-0.008],rx:0.059,rz:0.063},{p:[0,-0.62,-0.014],rx:0.056,rz:0.06},
      {p:[0,-0.76,-0.008],rx:0.044,rz:0.048},{p:[0,-0.88,0],rx:0.037,rz:0.039},
      {p:[0,-0.93,0.006],rx:0.035,rz:0.037}
    ],18,{seg:24}),M.stock);
    cgMesh(pivot,cgLoft([
      {y:-0.525,rx:0.06,rz:0.064,wave:0.05,waveN:12},{y:-0.5,rx:0.061,rz:0.065,wave:0.05,waveN:12},
      {y:-0.484,rx:0.058,rz:0.062,wave:0.05,waveN:12}],28),M.accent);
    /* heeled shoe: loft along the foot */
    cgMesh(pivot,cgLoftZ([
      {z:-0.075,rx:0.04,ry:0.042,cy:-0.945},{z:-0.03,rx:0.052,ry:0.04,cy:-0.95},
      {z:0.04,rx:0.055,ry:0.038,cy:-0.952},{z:0.11,rx:0.047,ry:0.033,cy:-0.956},
      {z:0.165,rx:0.026,ry:0.022,cy:-0.962},{z:0.185,rx:0.004,ry:0.006,cy:-0.966}
    ],20),M.dressDark);
    cgMesh(pivot,cgLoft([
      {y:-0.99,rx:0.017,rz:0.02,z:-0.052},{y:-0.95,rx:0.023,rz:0.027,z:-0.05},
      {y:-0.915,rx:0.028,rz:0.032,z:-0.046}],14),M.dressDark);
    cgMesh(pivot,cgLoft([
      {y:-0.9,rx:0.044,rz:0.046},{y:-0.878,rx:0.045,rz:0.047}],20),M.accent);
    cgBow(pivot,0,-0.918,0.115,0.42,M.accent,M.gold);
    return pivot;
  }
  const legL=leg(-1),legR=leg(1);

  /* ---------- torso & dress: lofted bodice + pleated skirt ---------- */
  const torso=new THREE.Group();torso.position.y=0.01;hips.add(torso);
  const skirt=new THREE.Group();torso.add(skirt);
  cgMesh(skirt,cgLoft([
    {y:-0.29,rx:0.365,rz:0.32,wave:0.045,waveN:9,yWave:0.012},
    {y:-0.21,rx:0.34,rz:0.298,wave:0.04,waveN:9,yWave:0.007},
    {y:-0.1,rx:0.295,rz:0.258,wave:0.032,waveN:9},
    {y:0.02,rx:0.25,rz:0.218,wave:0.024,waveN:9},
    {y:0.13,rx:0.198,rz:0.172,wave:0.016,waveN:9},
    {y:0.22,rx:0.152,rz:0.132,wave:0.008,waveN:9},
    {y:0.275,rx:0.133,rz:0.113}
  ],48),dressTexMat);
  /* hem frill band following the pleats */
  cgMesh(skirt,cgLoft([
    {y:-0.298,rx:0.372,rz:0.327,wave:0.045,waveN:9,yWave:0.012},
    {y:-0.268,rx:0.366,rz:0.321,wave:0.045,waveN:9,yWave:0.009}
  ],48),M.sub);
  /* overskirt petals: pointed parametric panels over the skirt */
  const petalMat=girlMat(lighten(id==='frostqueen'?0xdcefff:CFG.dress,0.04),{ds:true,o:0.97});
  for(let k=0;k<9;k++){
    const a0=(k/9)*Math.PI*2+0.18;
    cgMesh(skirt,cgSheet(10,12,(u,v)=>{
      const th=a0+(u-0.5)*0.58;
      const r=cgProfile([[0,0.15],[0.4,0.215],[0.8,0.29],[1,0.335]],v)+0.01;
      const y=0.24-v*0.33-Math.pow(v,6)*(1-Math.pow(Math.abs(u-0.5)*2,2))*0.06;
      return [Math.sin(th)*r,y,Math.cos(th)*r*0.88];
    }),petalMat);
  }
  if(id==='noelle'){ /* apron panel */
    cgMesh(skirt,cgSheet(12,12,(u,v)=>{
      const th=(u-0.5)*1.15;
      const r=cgProfile([[0,0.15],[0.4,0.225],[0.8,0.315],[1,0.35]],v)+0.02;
      const y=0.25-v*0.5+Math.pow(Math.abs(u-0.5)*2,2)*Math.pow(v,3)*0.07;
      return [Math.sin(th)*r,y,Math.cos(th)*r*0.88];
    }),M.sub);
  }
  /* bodice with bust shaping (front bulge per section) */
  cgMesh(torso,cgLoft([
    {y:0.15,rx:0.148,rz:0.107},{y:0.24,rx:0.129,rz:0.096},
    {y:0.32,rx:0.133,rz:0.099,front:0.06},{y:0.4,rx:0.15,rz:0.108,front:0.2},
    {y:0.46,rx:0.152,rz:0.106,front:0.24},{y:0.52,rx:0.137,rz:0.095,front:0.1},
    {y:0.57,rx:0.114,rz:0.082},{y:0.61,rx:0.074,rz:0.062}
  ],40,{capTop:true}),M.dress);
  /* corset front panel + buttons */
  cgMesh(torso,cgSheet(12,12,(u,v)=>{
    const th=(u-0.5)*0.6,y=0.24+v*0.29;
    const r=cgProfile([[0,0.132],[0.4,0.152],[0.75,0.156],[1,0.128]],v)+0.006;
    return [Math.sin(th)*r,y,Math.cos(th)*r*0.78+0.028*Math.cos(th)];
  }),girlMat(lighten(CFG.dress,0.18),{ds:true}));
  [0.31,0.39,0.47].forEach(y=>cgGem(torso,0,y,0.148-(y-0.31)*0.1,0.016,M.gold));
  /* belt + buckle */
  cgMesh(torso,cgLoft([
    {y:0.232,rx:0.138,rz:0.104},{y:0.26,rx:0.142,rz:0.107},{y:0.288,rx:0.138,rz:0.104}
  ],36),M.accent);
  cgMesh(torso,cgSheet(8,6,(u,v)=>{
    const th=(u-0.5)*0.55;
    return [Math.sin(th)*0.145,0.238+v*0.045,Math.cos(th)*0.112+0.004];
  }),M.gold);
  cgBow(torso,0,0.535,0.128,0.95,M.accent,M.gold);
  cgGem(torso,0,0.455,0.15,0.032,M.gem);
  /* neck + choker + pendant */
  cgMesh(torso,cgLoft([
    {y:0.56,rx:0.052,rz:0.048},{y:0.63,rx:0.042,rz:0.04},{y:0.72,rx:0.04,rz:0.038}
  ],20),M.skin);
  cgMesh(torso,cgLoft([
    {y:0.628,rx:0.05,rz:0.047},{y:0.652,rx:0.051,rz:0.048},{y:0.67,rx:0.049,rz:0.046}
  ],24),M.dressDark);
  cgGem(torso,0,0.6,0.062,0.022,M.gem);
  cgBow(torso,0,0.3,-0.185,1.55,M.accent,M.gold,Math.PI);

  /* ---------- arms: swept sleeves + smooth arm curve ---------- */
  function arm(side){
    const pivot=new THREE.Group();pivot.position.set(0.185*side,0.545,0);torso.add(pivot);
    cgMesh(pivot,cgSweep([
      {p:[side*0.005,0.045,0],rx:0.062,rz:0.062},{p:[side*0.04,-0.03,0],rx:0.1,rz:0.096},
      {p:[side*0.058,-0.11,0],rx:0.082,rz:0.078},{p:[side*0.066,-0.17,0.004],rx:0.056,rz:0.054}
    ],20,{seg:20}),id==='frostqueen'||id==='noelle'?M.sub:M.dressLight);
    cgMesh(pivot,cgLoft([
      {y:-0.205,rx:0.058,rz:0.056,x:side*0.068,wave:0.09,waveN:10},
      {y:-0.175,rx:0.06,rz:0.058,x:side*0.067,wave:0.09,waveN:10}
    ],24),M.sub);
    cgMesh(pivot,cgSweep([
      {p:[side*0.03,-0.03,0],rx:0.052,rz:0.052},{p:[side*0.062,-0.2,0.008],rx:0.05,rz:0.051},
      {p:[side*0.074,-0.34,0.02],rx:0.044,rz:0.045},{p:[side*0.07,-0.47,0.035],rx:0.036,rz:0.037},
      {p:[side*0.064,-0.56,0.045],rx:0.03,rz:0.031}
    ],16,{seg:30}),M.skin);
    /* hand: flattened loft + thumb sweep */
    cgMesh(pivot,cgLoft([
      {y:-0.685,rx:0.016,rz:0.012,x:side*0.06,z:0.052},
      {y:-0.64,rx:0.03,rz:0.019,x:side*0.062,z:0.05},
      {y:-0.585,rx:0.033,rz:0.021,x:side*0.064,z:0.047},
      {y:-0.55,rx:0.029,rz:0.026,x:side*0.064,z:0.045}
    ],16,{capBottom:true}),M.skin);
    cgMesh(pivot,cgSweep([
      {p:[side*0.04,-0.585,0.055],rx:0.013,rz:0.013},
      {p:[side*0.028,-0.63,0.062],rx:0.011,rz:0.011},
      {p:[side*0.03,-0.665,0.06],rx:0.007,rz:0.007}
    ],10,{seg:10}),M.skin);
    pivot.rotation.z=side*0.3;
    return pivot;
  }
  const armL=arm(-1),armR=arm(1);

  /* ---------- head: deformed-geometry face + hair shell ---------- */
  const head=new THREE.Group();head.position.y=0.66;head.scale.set(1.18,1.3,1.22);torso.add(head);
  const headMat=new THREE.MeshPhongMaterial({map:girlFaceTexture(CFG),color:new THREE.Color(1.3,1.22,1.14),
    shininess:8,specular:0x1a1a22});
  cgMesh(head,cgHeadGeo(),headMat,0,0.17,0);
  [-1,1].forEach(sd=>{ /* ears */
    cgMesh(head,cgSweep([
      {p:[sd*0.16,0.2,0],rx:0.017,rz:0.028},{p:[sd*0.17,0.14,0],rx:0.02,rz:0.032},
      {p:[sd*0.163,0.09,0],rx:0.014,rz:0.024}
    ],12,{seg:10}),M.skin);
  });
  const bob=CFG.style==='bob';
  cgMesh(head,cgHairCapGeo(bob?0.42:0.40,bob?0.76:0.66,bob?0.84:0.78),M.hair,0,0.172,0);
  /* fringe sheet: solid scalloped bangs mass, no skin gaps */
  cgMesh(head,cgSheet(24,10,(u,v)=>{
    const uu=u*2-1,th=uu*0.98;
    const yBot=0.198+0.03*Math.cos(uu*Math.PI*4.5)+0.055*uu*uu;
    const y=0.378+(yBot-0.378)*Math.pow(v,0.9);
    const r=0.176+0.012*Math.sin(v*Math.PI);
    return [Math.sin(th)*r,y,Math.cos(th)*0.166+0.004];
  }),M.hair);
  /* bangs: flattened pointed strand sweeps over the forehead */
  for(let i=0;i<9;i++){
    const x=(i-4)*0.036,sideK=Math.abs(i-4)/4;
    const tipY=0.19+sideK*0.06-(i%2)*0.03;
    cgMesh(head,cgSweep([
      {p:[x*0.5,0.385,0.09],rx:0.04,rz:0.022},
      {p:[x*0.92,0.335,0.156],rx:0.038,rz:0.02},
      {p:[x,0.285,0.172],rx:0.033,rz:0.016},
      {p:[x*1.05,tipY,0.164],rx:0.01,rz:0.007}
    ],12,{seg:18}),M.hair);
  }
  /* back hair: one flowing sheet with scalloped tips + strand sweeps */
  const backLen={twintail:0.58,longwave:1.06,braids:0.52,straight:1.1,curls:0.72,buns:0.78,bob:0.44}[CFG.style]||0.95;
  cgMesh(head,cgSheet(24,20,(u,v)=>{
    const uu=u*2-1;
    const w=cgProfile([[0,0.135],[0.25,0.2],[0.6,0.215],[0.85,0.198],[1,0.165]],v);
    const scallop=Math.pow(v,7)*(0.055*(0.5+0.5*Math.cos(uu*Math.PI*4.5)));
    return [uu*w,
      0.37-v*backLen-scallop,
      -0.115-Math.sin(Math.min(1,v*1.15)*Math.PI)*0.055+uu*uu*0.075];
  }),M.hair);
  [-0.11,-0.055,0,0.055,0.11].forEach((x,i)=>{
    cgMesh(head,cgSweep([
      {p:[x,0.34,-0.16],rx:0.04,rz:0.02},
      {p:[x*1.3,0.34-backLen*0.5,-0.185],rx:0.042,rz:0.02},
      {p:[x*1.4+((i%2)?0.02:-0.02),0.34-backLen*0.92,-0.16],rx:0.02,rz:0.012},
      {p:[x*1.45,0.3-backLen,-0.145],rx:0.006,rz:0.005}
    ],12,{seg:24}),i%2?M.hairHi:M.hair);
  });
  /* side locks framing the face */
  const lockLen=bob?0.34:0.62;
  [-1,1].forEach(sd=>{
    cgMesh(head,cgSweep([
      {p:[sd*0.152,0.34,0.055],rx:0.054,rz:0.034},
      {p:[sd*0.182,0.16,0.072],rx:0.058,rz:0.036},
      {p:[sd*0.186,0.16-lockLen*0.55,0.066],rx:0.046,rz:0.029},
      {p:[sd*0.178,0.16-lockLen,0.056],rx:0.011,rz:0.009}
    ],14,{seg:24}),M.hair);
  });
  cgMesh(head,cgSweep([ /* ahoge */
    {p:[0,0.4,-0.02],rx:0.013,rz:0.01},{p:[0.045,0.5,0],rx:0.011,rz:0.009},
    {p:[0.105,0.485,0.02],rx:0.005,rz:0.004}
  ],10,{seg:14}),M.hair);

  /* ---------- hairstyle per character ---------- */
  if(CFG.style==='twintail'){
    [-1,1].forEach(sd=>{
      cgBow(head,sd*0.175,0.37,0.05,1.05,M.accent,M.gold,sd*0.35);
      cgMesh(head,cgSweep([
        {p:[sd*0.15,0.38,-0.02],rx:0.066,rz:0.056},
        {p:[sd*0.25,0.27,-0.05],rx:0.088,rz:0.066},
        {p:[sd*0.315,0.02,-0.06],rx:0.08,rz:0.06},
        {p:[sd*0.285,-0.28,-0.05],rx:0.064,rz:0.049},
        {p:[sd*0.325,-0.55,-0.04],rx:0.047,rz:0.037},
        {p:[sd*0.27,-0.8,-0.025],rx:0.026,rz:0.021},
        {p:[sd*0.305,-0.95,-0.015],rx:0.006,rz:0.005}
      ],18,{seg:40}),M.hair);
      cgMesh(head,cgSweep([ /* highlight strand */
        {p:[sd*0.23,0.3,0.01],rx:0.016,rz:0.011},
        {p:[sd*0.32,0.02,0.0],rx:0.018,rz:0.012},
        {p:[sd*0.305,-0.4,0.005],rx:0.014,rz:0.01},
        {p:[sd*0.27,-0.72,0.015],rx:0.008,rz:0.006}
      ],12,{seg:30}),M.hairHi);
    });
  }else if(CFG.style==='braids'){
    [-1,1].forEach(sd=>{
      cgBow(head,sd*0.165,0.35,0.07,0.9,M.accent,M.gold,sd*0.3);
      const pts=[];
      for(let i=0;i<=10;i++){
        const t=i/10;
        pts.push({p:[sd*0.185+Math.sin(t*Math.PI*5)*0.02*sd,0.24-t*0.62,0.085+Math.cos(t*Math.PI*5)*0.012],
          rx:0.052-t*0.02+(i%2?0.008:-0.004),rz:0.046-t*0.016+(i%2?0.006:-0.003)});
      }
      cgMesh(head,cgSweep(pts,14,{seg:44}),M.hair);
      cgBow(head,sd*0.185,-0.42,0.09,0.7,M.accent,M.gold,sd*0.2);
    });
  }else if(CFG.style==='buns'){
    [-1,1].forEach(sd=>{
      cgMesh(head,cgLoft([
        {y:-0.075,rx:0.02,rz:0.02},{y:-0.045,rx:0.068,rz:0.068,wave:0.07,waveN:6},
        {y:0,rx:0.086,rz:0.086,wave:0.07,waveN:6},{y:0.05,rx:0.066,rz:0.066,wave:0.07,waveN:6},
        {y:0.082,rx:0.02,rz:0.02}
      ],28),M.hair,sd*0.15,0.42,-0.02);
      cgMesh(head,cgLoft([
        {y:-0.016,rx:0.088,rz:0.088},{y:0.016,rx:0.09,rz:0.09}
      ],28),M.hairHi,sd*0.15,0.4,-0.02).rotation.z=sd*0.35;
      cgBow(head,sd*0.155,0.3,0.08,0.8,M.accent,M.gold,sd*0.3);
    });
  }else if(CFG.style==='curls'){
    [-1,1].forEach(sd=>{
      const pts=[];
      for(let i=0;i<=16;i++){
        const t=i/16,a=t*Math.PI*5.5;
        pts.push({p:[sd*0.185+Math.cos(a)*0.038,0.24-t*0.58,0.03+Math.sin(a)*0.038],
          rx:0.04-t*0.016,rz:0.04-t*0.016});
      }
      cgMesh(head,cgSweep(pts,12,{seg:48}),M.hair);
    });
  }else if(CFG.style==='straight'){
    const pts=[];
    for(let i=0;i<=10;i++){
      const t=i/10;
      pts.push({p:[0.185+Math.sin(t*Math.PI*5)*0.018,0.2-t*0.56,0.09+Math.cos(t*Math.PI*5)*0.011],
        rx:0.046-t*0.017+(i%2?0.007:-0.003),rz:0.04-t*0.014+(i%2?0.005:-0.003)});
    }
    cgMesh(head,cgSweep(pts,14,{seg:44}),M.hair);
    cgBow(head,0.185,-0.4,0.09,0.65,M.accent,M.gold,0.2);
  }else if(CFG.style==='bob'){
    cgBow(head,0.125,0.39,0.09,0.85,M.accent,M.gold,0.3);
  }else{ /* longwave front strands */
    [-1,1].forEach(sd=>{
      cgMesh(head,cgSweep([
        {p:[sd*0.165,0.3,0.045],rx:0.046,rz:0.03},
        {p:[sd*0.195,-0.02,0.055],rx:0.048,rz:0.03},
        {p:[sd*0.185,-0.4,0.04],rx:0.038,rz:0.025},
        {p:[sd*0.2,-0.74,0.03],rx:0.01,rz:0.008}
      ],14,{seg:32}),M.hair);
    });
  }
  /* one hair accessory */
  if(id==='frostqueen'||id==='arctica'||id==='blizzard'){
    cgMesh(head,cgSheet(20,4,(u,v)=>{
      const th=(u-0.5)*2.0;
      return [Math.sin(th)*0.148,0.345+v*0.035+Math.cos(th*2)*0.012,Math.cos(th)*0.142];
    }),M.gold);
    cgGem(head,0,0.415,0.145,0.032,girlMat(0x9fd8ff,{e:0x7dd3fc,ei:0.5,fs:true}));
    [-0.095,0.095].forEach(x=>cgGem(head,x,0.385,0.125,0.021,girlMat(0x9fd8ff,{e:0x7dd3fc,ei:0.5,fs:true})));
  }else if(id==='galaxia'||id==='nebula'){
    cgMesh(head,cgLoft([
      {y:-0.04,rx:0.008,rz:0.008},{y:-0.02,rx:0.034,rz:0.034},
      {y:0.012,rx:0.04,rz:0.04},{y:0.042,rx:0.008,rz:0.008}
    ],22),girlMat(0x63b3e0),0.17,0.385,0.07);
    cgMesh(head,cgSheet(28,2,(u,v)=>{
      const th=u*Math.PI*2;
      return [0.17+Math.cos(th)*0.066,0.385+Math.sin(th)*0.02+(v-0.5)*0.012,0.07+Math.sin(th)*0.05];
    }),M.gold);
    cgGem(head,-0.145,0.4,0.095,0.024,M.gold);
  }else if(id==='seraph'){
    [-1,1].forEach(sd=>{for(let i=0;i<3;i++){
      cgMesh(head,cgSheet(8,10,(u,v)=>{
        const len=0.17-i*0.03;
        return [sd*(0.13+i*0.035)+sd*v*len*0.75,
          0.36+i*0.035+v*len*0.55-(u-0.5)*(u-0.5)*0.1,
          0.045-Math.sin(u*Math.PI)*0.018];
      }),M.white);
    }});
  }else if(id==='noelle'){
    cgGem(head,-0.155,0.375,0.1,0.026,girlMat(0xc22a3a,{fs:true}));
    cgMesh(head,cgSheet(8,8,(u,v)=>{
      return [-0.155+(u-0.2)*0.1,0.4+v*0.055-Math.abs(u-0.5)*0.05,0.1+Math.sin(u*Math.PI)*0.014];
    }),girlMat(0x2e9d5b,{ds:true}));
  }else if(id==='voltina'){
    [-1,1].forEach(sd=>cgGem(head,sd*0.165,0.385,0.085,0.026,girlMat(0xf2c94c,{e:0xfacc15,ei:0.45,fs:true})));
  }
  g.userData.p={hips,torso,head,armL,armR,legL,legR,skirt};
  g.userData.kind='girl';
  return g;
}

/* One themed accent per girl; no clutter. */
function decorateGirlDetail(g,u,color,glowColor){
  const p=g.userData.p,id=String(u.id||'').toLowerCase();
  if(id==='voltina'){
    [-1,1].forEach(sd=>cgMesh(p.torso,cgLoft([
      {y:-0.02,rx:0.085,rz:0.085,wave:0.05,waveN:10},{y:0.008,rx:0.092,rz:0.092,wave:0.05,waveN:10},
      {y:0.03,rx:0.06,rz:0.06}],26,{capTop:true}),girlMat(0xf2c94c),sd*0.2,0.575,0));
  }else if(id==='frostqueen'||id==='noelle'){
    cgMesh(p.torso,cgLoft([
      {y:0.545,rx:0.125,rz:0.105,wave:0.06,waveN:12},{y:0.585,rx:0.142,rz:0.12,wave:0.06,waveN:12},
      {y:0.625,rx:0.118,rz:0.1,wave:0.06,waveN:12}],32),girlMat(0xffffff));
  }else if(id==='galaxia'||id==='nebula'){
    cgMesh(p.torso,cgLoft([
      {y:-0.052,rx:0.01,rz:0.01},{y:-0.026,rx:0.045,rz:0.045},
      {y:0.016,rx:0.053,rz:0.053},{y:0.055,rx:0.01,rz:0.01}
    ],24),girlMat(id==='galaxia'?0xf08bb8:0x63b3e0),0.29,0.72,-0.1);
    cgMesh(p.torso,cgSheet(32,2,(u,v)=>{
      const th=u*Math.PI*2;
      return [0.29+Math.cos(th)*0.088,0.72+Math.sin(th)*0.028+(v-0.5)*0.014,-0.1+Math.sin(th)*0.066];
    }),girlMat(0xf2c94c,{ds:true}));
  }else if(id==='seraph'){
    cgMesh(p.torso,cgLoft([
      {y:0.56,rx:0.118,rz:0.1},{y:0.6,rx:0.128,rz:0.108},{y:0.635,rx:0.112,rz:0.095}
    ],30),girlMat(0xf2c94c));
  }
}
function addWeapon(g,u,color,glowColor){
  const p=g.userData.p,glow=glowMat(glowColor),dark=mat(0x1f2937),metal=mat(0x64748b);
  const w=new THREE.Group();
  const role=String(u.role||'').toLowerCase();
  const uid=String(u.id||'').toLowerCase();
  const bowW=(x,y,z,s,m,m2)=>{[-1,1].forEach(sd=>{const loop=addCone(w,0.08*s,0.18*s,x+sd*0.09*s,y,z,m,7);
    loop.rotation.z=sd*1.25;loop.scale.z=0.45;});addSph(w,0.045*s,x,y,z+0.02,m2||m);};
  const gemW=(x,y,z,r,m)=>{const o=new THREE.Mesh(geo('octaS',()=>new THREE.OctahedronGeometry(0.07)),m);
    o.position.set(x,y,z);o.scale.setScalar(r/0.07);w.add(o);return o;};
  if(uid==='voltina'){ /* slim gold lightning wand */
    addCyl(w,0.02,0.026,1.05,0,0.38,0,girlMat(0x2b2b3d),16);
    [0.18,0.42].forEach(y=>{const t=new THREE.Mesh(new THREE.TorusGeometry(0.045,0.011,10,28),girlMat(0xd9a83c));
      t.position.y=y;t.rotation.x=Math.PI/2;w.add(t);});
    addSph(w,0.055,0,0.88,0,girlMat(0xf2c94c,{e:0xfacc15,ei:0.45}));
    let bx=-0.045,by=0.96;[[0.06,0.11],[-0.045,0.1],[0.06,0.11]].forEach(seg=>{
      const b=addBox(w,0.036,0.17,0.024,bx,by,0,girlMat(0xf2c94c,{e:0xfacc15,ei:0.4}));
      b.rotation.z=seg[0]>0?-0.55:0.55;bx+=seg[0];by+=seg[1]*0.65;});
    bowW(0,0.72,0.04,0.65,mat(0x26263a),girlMat(0xd9a83c));
    gemW(0,-0.16,0,0.04,girlMat(0xf2c94c,{e:0xfacc15,ei:0.4}));
  }else if(uid==='frostqueen'){ /* elegant ice scepter */
    addCyl(w,0.02,0.028,1.45,0,0.5,0,girlMat(0x9db8d6),16);
    [0.25,0.6].forEach(y=>{const t=new THREE.Mesh(new THREE.TorusGeometry(0.042,0.01,10,28),girlMat(0xd9a83c));
      t.position.y=y;t.rotation.x=Math.PI/2;w.add(t);});
    addSph(w,0.085,0,1.3,0,girlMat(0xcfeaff,{e:0x7dd3fc,ei:0.4}));
    [0,Math.PI/3,2*Math.PI/3].forEach(a=>{const b=addBox(w,0.34,0.028,0.024,0,1.3,0,girlMat(0xe0f2fe,{e:0x7dd3fc,ei:0.3}));
      b.rotation.z=a;});
    for(let i=0;i<6;i++){const a=i/6*Math.PI*2;
      gemW(Math.cos(a)*0.175,1.3+Math.sin(a)*0.175,0,0.034,girlMat(0x9fd8ff,{e:0x7dd3fc,ei:0.45}));}
    const crown2=addCone(w,0.055,0.24,0,1.58,0,girlMat(0xcfeaff,{e:0x7dd3fc,ei:0.35}),14);crown2.scale.z=0.45;
    bowW(0,0.92,0.04,0.7,mat(0xffffff),girlMat(0x9fd8ff,{e:0x7dd3fc,ei:0.35}));
  }else if(uid==='galaxia'||uid==='nebula'){ /* galaxy staff: planet orb, orbit rings, stars */
    addCyl(w,0.026,0.034,1.4,0,0.5,0,mat(0x312e81),8);
    [0.2,0.5].forEach(y=>{const t=new THREE.Mesh(geo('tor0.06,0.016',()=>new THREE.TorusGeometry(0.06,0.016,8,20)),glowMat(0xfbbf24));
      t.position.y=y;t.rotation.x=Math.PI/2;w.add(t);});
    addSph(w,0.125,0,1.34,0,mat(uid==='galaxia'?0x7c3aed:0xdb2777,uid==='galaxia'?0x7c3aed:0xdb2777,0.45));
    addSph(w,0.065,0.06,1.4,0.08,mat(0x38bdf8,0x38bdf8,0.4));
    [Math.PI/2.4,Math.PI/1.7].forEach((rx,i)=>{const t=new THREE.Mesh(geo('tor0.3,0.022',()=>new THREE.TorusGeometry(0.22,0.018,8,28)),i?glow:glowMat(0xfbbf24));
      t.position.y=1.34;t.rotation.x=rx;t.rotation.y=i*0.7;w.add(t);});
    for(let i=0;i<5;i++){const a=i/5*Math.PI*2;
      gemW(Math.cos(a)*0.22,1.34+Math.sin(a)*0.12,Math.sin(a)*0.16,0.038,glowMat(0xfbbf24));}
    const tail=addCone(w,0.09,0.55,0.16,0.95,-0.08,glow,8);tail.rotation.z=0.5;tail.scale.z=0.5;
    bowW(0,1.05,0.05,0.9,mat(0x4c1d95),glowMat(0xfbbf24));
  }else if(uid==='arctica'||uid==='blizzard'){ /* ice staff: crystal cluster, ribbons */
    addCyl(w,0.026,0.034,1.35,0,0.48,0,mat(0x7c9cc4),8);
    [0.18,0.44,0.7].forEach(y=>{const t=new THREE.Mesh(geo('tor0.058,0.015',()=>new THREE.TorusGeometry(0.058,0.015,8,20)),glow);
      t.position.y=y;t.rotation.x=Math.PI/2;w.add(t);});
    for(let i=-2;i<=2;i++){const c=addCone(w,0.07-Math.abs(i)*0.012,0.5-Math.abs(i)*0.09,i*0.09,1.32-Math.abs(i)*0.05,0,mat(0xbfe9ff,0x7dd3fc,0.45),5);
      c.rotation.z=-i*0.28;c.scale.z=0.45;}
    addSph(w,0.09,0,1.12,0,glow);
    [-0.14,0.14].forEach(x=>gemW(x,0.88,0.03,0.045,mat(0xbfe9ff,0x7dd3fc,0.5)));
    bowW(0,0.92,0.05,0.95,mat(0xffffff),glow);
  }else if(uid==='void_reaper'){ /* giant scythe */
    const pole=addCyl(w,0.035,0.035,1.9,0,0.55,0,dark,8);pole.rotation.z=0.12;
    const blade=addCone(w,0.16,1.05,0.42,1.42,0,glow,4);blade.rotation.z=1.85;blade.scale.z=0.22;
    addSph(w,0.09,-0.1,1.48,0,mat(0xe5e7eb));
  }else if(uid==='zero_kaiser'||uid==='seraph'||uid==='aegis_prime'){ /* imperial / holy spear */
    addCyl(w,0.032,0.032,1.85,0,0.55,0,uid==='zero_kaiser'?dark:metal,8);
    const tip=addCone(w,0.11,0.55,0,1.72,0,glow,4);tip.scale.z=0.35;
    [-1,1].forEach(sd=>{const fin=addCone(w,0.07,0.34,sd*0.13,1.38,0,glow,4);fin.rotation.z=-sd*0.8;fin.scale.z=0.3;});
    addSph(w,0.075,0,1.28,0,glow);
    if(uid==='seraph'){[-1,1].forEach(sd=>{for(let i=0;i<3;i++){const f=addCone(w,0.05,0.36-i*0.06,sd*(0.14+i*0.06),1.12-i*0.1,0,mat(0xffffff),6);f.rotation.z=sd*(0.9-i*0.25);f.scale.z=0.35;}});bowW(0,0.95,0.05,0.9,mat(0xffffff),glowMat(0xfbbf24));}
  }else if(uid==='quake'){ /* seismic hammer */
    addCyl(w,0.045,0.045,1.15,0,0.35,0,dark,8);
    addBox(w,0.52,0.42,0.42,0,1.02,0,mat(0x78716c));
    addBox(w,0.56,0.12,0.46,0,1.02,0,glow);
    addCone(w,0.1,0.3,0,1.38,0,mat(0x57534e),5);
  }else if(uid==='ranger'){ /* crossbow */
    addBox(w,0.09,0.12,0.78,0,0.08,0.25,mat(0x78350f));
    const bow=addBox(w,0.95,0.06,0.06,0,0.14,0.58,mat(0x92400e));bow.rotation.y=0.12;
    addBox(w,0.03,0.03,0.5,0,0.16,0.42,glow);
    addCone(w,0.045,0.18,0,0.16,0.72,glow,5).rotation.x=Math.PI/2;
  }else if(uid==='phantom'||uid==='stinger'){ /* blade / sting dagger */
    addBox(w,0.07,0.07,0.3,0,0,0.05,dark);
    const bl=addCone(w,0.09,0.85,0,0.05,0.55,glow,4);bl.rotation.x=Math.PI/2;bl.scale.x=0.35;
    if(uid==='stinger')addSph(w,0.08,0,0,-0.14,glowMat(0xf59e0b));
  }else if(uid==='railgun_ace'||uid==='snipe_jr'){ /* long rail / sniper rifle */
    const L=uid==='railgun_ace'?1.25:1.05;
    addBox(w,0.1,0.17,L,0,0.1,0.3,dark);
    [-0.07,0.07].forEach(x=>addBox(w,0.035,0.035,L*0.9,x,0.2,0.38,glow));
    [0.05,0.4,0.75].forEach(z=>{const r=new THREE.Mesh(geo('torusC',()=>new THREE.TorusGeometry(0.13,0.028,8,18)),glow);r.position.set(0,0.13,z);w.add(r);});
    addBox(w,0.05,0.12,0.22,0,0.3,0.18,metal); /* scope */
    addSph(w,0.045,0,0.3,0.3,glow);
  }else if(uid==='chronos'){ /* hourglass staff */
    addCyl(w,0.03,0.03,1.6,0,0.45,0,mat(0x92400e),8);
    addCone(w,0.17,0.34,0,1.42,0,glow,10).rotation.x=Math.PI;
    addCone(w,0.17,0.34,0,1.08,0,glow,10);
    const ring=new THREE.Mesh(geo('torusS',()=>new THREE.TorusGeometry(0.24,0.03,8,22)),glowMat(0xfbbf24));
    ring.position.y=1.25;w.add(ring);
  }else if(uid==='noelle'){ /* bell staff */
    addCyl(w,0.028,0.035,1.3,0,0.45,0,mat(0x92400e),8);
    addSph(w,0.13,0,1.18,0,glowMat(0xfbbf24));
    addCone(w,0.09,0.2,0,1.38,0,mat(0xdc2626),8);
    [-0.14,0.14].forEach(x=>addSph(w,0.055,x,1.05,0,glowMat(0x22c55e)));
    bowW(0,0.92,0.05,0.95,mat(0xdc2626),glowMat(0xfbbf24));
    [-0.18,0.18].forEach(x=>{addCyl(w,0.008,0.008,0.18,x,0.98,0,mat(0x94a3b8),5);addSph(w,0.045,x,0.86,0,glowMat(0xfbbf24));});
    addSph(w,0.04,0.1,1.3,0.08,mat(0xdc2626));addSph(w,0.045,-0.08,1.34,0.08,mat(0x22c55e)).scale.set(1.3,0.55,0.6);
  }else if(uid==='ginger'){ /* candy cane */
    addCyl(w,0.045,0.045,1.05,0,0.35,0,mat(0xffffff),8);
    [0.05,0.35,0.65].forEach(y=>addCyl(w,0.052,0.052,0.12,0,y,0,mat(0xdc2626),8));
    const hook=new THREE.Mesh(geo('torusS',()=>new THREE.TorusGeometry(0.16,0.045,8,18)),mat(0xdc2626));
    hook.position.set(0.14,0.92,0);w.add(hook);
  }else if(uid==='amp'){ /* speaker cannon */
    const sp=addCyl(w,0.24,0.16,0.42,0,0.18,0.28,dark,14);sp.rotation.x=Math.PI/2;
    const cone=addCyl(w,0.17,0.05,0.16,0,0.18,0.5,glow,14);cone.rotation.x=Math.PI/2;
    addBox(w,0.16,0.3,0.3,0,-0.08,0.05,metal);
  }else if(uid==='pico'||uid==='coinbot'||uid==='vault'||uid==='midas'){ /* coin launcher */
    addBox(w,0.2,0.24,0.55,0,0.1,0.22,uid==='midas'?glowMat(0xf59e0b):metal);
    const coin=addCyl(w,0.16,0.16,0.045,0,0.34,0.35,glowMat(0xfbbf24),16);coin.rotation.x=Math.PI/2;
    addBox(w,0.06,0.2,0.1,0,-0.08,0.08,dark);
  }else if(uid==='snowball'){ /* snowball pile */
    addSph(w,0.17,0,0.05,0.18,mat(0xffffff));addSph(w,0.13,0.16,0.02,0.3,mat(0xf1f5f9));
    addSph(w,0.11,-0.15,0.2,0.24,mat(0xe0f2fe));
  }else if(u.farm||role==='farm'){
    addCyl(w,0.03,0.03,0.8,0,0.4,0,metal,6);
    addSph(w,0.16,0,0.9,0,glowMat(0xfbbf24));
    addBox(w,0.3,0.06,0.3,0,0.62,0,glow);
  }else if(u.slow||role==='slow'||u.girl){
    addCyl(w,0.028,0.035,1.25,0,0.45,0,dark,8);                 // staff
    addSph(w,0.11,0,1.14,0,glow);
    const ring=new THREE.Mesh(geo('torusS',()=>new THREE.TorusGeometry(0.16,0.025,8,20)),glow);
    ring.position.y=1.14;w.add(ring);
    addCone(w,0.06,0.22,0,1.34,0,glow,6);
  }else if(u.aoe||role==='aoe'){
    const barrel=addCyl(w,0.11,0.13,0.85,0,0.25,0.25,dark,10);   // cannon
    barrel.rotation.x=Math.PI/2.4;
    addCyl(w,0.14,0.14,0.18,0,0.05,0,metal,10);
    addSph(w,0.09,0,0.48,0.52,glow);
  }else if(u.chain||role==='chain'){
    addCyl(w,0.05,0.07,0.7,0,0.3,0,dark,8);
    [0.25,0.45,0.65].forEach((y,i)=>{
      const t=new THREE.Mesh(geo('torusC',()=>new THREE.TorusGeometry(0.13-i*0.02,0.028,8,18)),glow);
      t.position.y=y;t.rotation.x=Math.PI/2;w.add(t);
    });
    addSph(w,0.09,0,0.82,0,glow);
  }else{
    addBox(w,0.09,0.16,0.72,0,0.1,0.22,dark);                   // rifle
    addBox(w,0.05,0.05,0.3,0,0.14,0.66,metal);
    addBox(w,0.04,0.1,0.04,0,0.22,0.4,glow);
    addBox(w,0.07,0.2,0.1,0,-0.05,0.1,dark);
  }
  w.position.set(0.05,-0.78,0.08);
  if(g.userData.kind==='girl'){w.position.set(0.07,-0.55,0.1);w.scale.setScalar(0.84);w.rotation.z=-0.1;}
  p.armR.add(w);
  p.weapon=w;
  return w;
}


/* Per-character silhouette: every unit gets its own headgear, back gear,
   shoulder/armor shapes and props so nobody is just a recolor. */
function decorateUnit(g,u,color,glowColor){
  const p=g.userData.p,id=String(u.id||'').toLowerCase();
  const main=mat(color),light=mat(lighten(color,0.4)),dark=mat(darken(color,0.45)),
        glow=glowMat(glowColor),gold=glowMat(0xfbbf24),ice=mat(0xbfe9ff,0x7dd3fc,0.3),
        white=mat(0xf8fafc),black=mat(0x111827),metal=mat(0x94a3b8),brown=mat(0x92400e);
  const T=(parent,r,tube,x,y,z,m,rx,ry)=>{const o=new THREE.Mesh(new THREE.TorusGeometry(r,tube,8,24),m);
    o.position.set(x,y,z);if(rx)o.rotation.x=rx;if(ry)o.rotation.y=ry;parent.add(o);return o;};
  const cape=(m,w2,h)=>{const c=addBox(p.torso,w2||0.5,h||0.95,0.05,0,0.02,-0.34,m);c.rotation.x=0.16;return c;};
  const shoulders=(m,r)=>[-1,1].forEach(sd=>addSph(p.torso,r||0.17,sd*0.36,0.56,0,m));
  const horns=(m,h)=>[-1,1].forEach(sd=>{const o=addCone(p.head,0.07,h||0.42,sd*0.22,0.52,0,m,6);o.rotation.z=-sd*0.55;});
  const crown=(m,n,h)=>{addCyl(p.head,0.2,0.22,0.1,0,0.46,0,m,12);
    for(let i=0;i<(n||5);i++){const a=(i/((n||5)-1)-0.5)*1.7;
      addCone(p.head,0.05,h||0.26,Math.sin(a)*0.19,0.62,Math.cos(a)*0.1,m,5);}};
  switch(id){
    case 'vector': /* angular scout: tall fin, antenna, chevron chest */
      addBox(p.head,0.05,0.42,0.34,0,0.62,-0.04,glow);
      addCyl(p.head,0.015,0.015,0.5,0.2,0.66,0,metal,5);addSph(p.head,0.045,0.2,0.92,0,glow);
      [-1,1].forEach(sd=>{const c=addBox(p.torso,0.26,0.07,0.04,sd*0.13,0.42,0.19,glow);c.rotation.z=-sd*0.6;});
      addBox(p.torso,0.34,0.44,0.08,0,0.34,-0.36,light);break;
    case 'bolt': /* lightning crest + coil backpack */
      {let x=-0.08,y=0.48;[[0.12,0.2],[-0.1,0.18],[0.12,0.2]].forEach(seg=>{
        const b=addBox(p.head,0.07,0.26,0.05,x,y,0,glowMat(0xfacc15));b.rotation.z=seg[0]>0?-0.55:0.55;x+=seg[0];y+=seg[1]*0.7;});}
      [0.18,0.38,0.58].forEach(y=>T(p.torso,0.17,0.04,0,y,-0.4,glowMat(0xfacc15),Math.PI/2));
      shoulders(glowMat(0xfacc15),0.13);break;
    case 'pico': /* tiny sprout-bot: round coin belly, leaf antenna */
      addSph(p.torso,0.34,0,0.28,0.05,light).scale.set(1,1.05,0.9);
      addBox(p.torso,0.2,0.035,0.04,0,0.44,0.36,black);
      addCyl(p.head,0.02,0.02,0.3,0,0.58,0,mat(0x65a30d),6);
      [-1,1].forEach(sd=>{const leaf=addSph(p.head,0.13,sd*0.14,0.76,0,mat(0x84cc16));leaf.scale.set(1.3,0.45,0.7);leaf.rotation.z=sd*0.5;});
      addSph(p.head,0.05,-0.08,0.2,0.18,black);addSph(p.head,0.05,0.08,0.2,0.18,black);break;
    case 'snipe_jr': /* hood, cap brim, bedroll, single pauldron */
      addCone(p.head,0.3,0.42,0,0.42,-0.05,dark,10);
      addBox(p.head,0.34,0.05,0.3,0,0.34,0.3,dark);
      const roll=addCyl(p.torso,0.13,0.13,0.56,0,0.62,-0.36,mat(0x65a30d),10);roll.rotation.z=Math.PI/2;
      addSph(p.torso,0.19,-0.37,0.56,0,metal);cape(dark,0.44,0.8);break;
    case 'guard': /* tower shield + brimmed helm, widest common */
      addCyl(p.head,0.3,0.34,0.08,0,0.42,0,metal,14);
      addCone(p.head,0.2,0.3,0,0.58,0,metal,10);
      const sh=addBox(p.armL,0.62,0.95,0.09,-0.3,-0.55,0.12,metal);sh.rotation.z=0.08;
      addBox(p.armL,0.5,0.8,0.04,-0.3,-0.55,0.18,main);
      addSph(p.armL,0.11,-0.3,-0.5,0.22,glow);shoulders(metal,0.2);break;
    case 'stinger': /* wasp: striped abdomen, stinger tail, antennae */
      [-1,1].forEach(sd=>{const a=addCyl(p.head,0.015,0.015,0.42,sd*0.14,0.62,0.05,black,5);
        a.rotation.z=-sd*0.5;addSph(p.head,0.045,sd*0.25,0.82,0.05,gold);});
      [0.14,0.3,0.46].forEach(y=>addBox(p.torso,0.56,0.09,0.38,0,y,0,black));
      const sting=addCone(p.torso,0.16,0.7,0,0.05,-0.55,gold,8);sting.rotation.x=-Math.PI/2.3;
      [-1,1].forEach(sd=>{const wg=addSph(p.torso,0.26,sd*0.42,0.55,-0.28,
        new THREE.MeshBasicMaterial({color:0xfde68a,transparent:true,opacity:0.4,depthWrite:false}));
        wg.scale.set(1.4,0.5,0.18);wg.rotation.z=sd*0.6;});break;
    case 'blast': /* mortar tubes on back, blast goggles */
      [-0.18,0,0.18].forEach((x,i)=>{const tube=addCyl(p.torso,0.1,0.11,0.62,x,0.62,-0.38,dark,10);
        tube.rotation.x=-0.5;addSph(p.torso,0.085,x,0.88,-0.52,glow);});
      T(p.head,0.11,0.035,-0.1,0.2,0.18,black);T(p.head,0.11,0.035,0.1,0.2,0.18,black);
      addSph(p.torso,0.3,0,0.26,0.06,main).scale.set(1.1,0.95,0.8);break;
    case 'frosty': /* snow cap, scarf, icicle shoulders */
      addSph(p.head,0.24,0,0.42,0,white).scale.set(1,0.65,1);
      addSph(p.head,0.09,0.16,0.58,0,white);
      T(p.torso,0.24,0.09,0,0.66,0,mat(0x0ea5e9),Math.PI/2);
      addBox(p.torso,0.14,0.42,0.05,0.2,0.34,0.22,mat(0x0ea5e9));
      [-1,1].forEach(sd=>{for(let i=0;i<3;i++)addCone(p.torso,0.05,0.3-i*0.06,sd*(0.3+i*0.09),0.66,-0.05,ice,5).rotation.x=Math.PI;});
      break;
    case 'coinbot': /* coin-disc head, register chest, slot */
      {const disc=addCyl(p.head,0.3,0.3,0.09,0,0.24,0,gold,20);disc.rotation.x=Math.PI/2;
       addBox(p.head,0.2,0.035,0.04,0,0.34,0.06,black);
       addSph(p.head,0.05,-0.09,0.16,0.06,black);addSph(p.head,0.05,0.09,0.16,0.06,black);}
      addBox(p.torso,0.5,0.4,0.14,0,0.36,0.22,metal);
      [-0.14,0,0.14].forEach(x=>[-0.08,0.06].forEach(y=>addBox(p.torso,0.09,0.09,0.04,x,0.36+y,0.3,glow)));
      addCyl(p.torso,0.03,0.03,0.5,0.3,0.8,-0.2,metal,6);addSph(p.torso,0.09,0.3,1.08,-0.2,gold);break;
    case 'ranger': /* wide-brim hat, cape, quiver */
      addCyl(p.head,0.42,0.46,0.06,0,0.4,0,brown,16);
      addCyl(p.head,0.2,0.24,0.24,0,0.54,0,brown,12);
      cape(mat(0x166534),0.52,1.0);
      const q=addCyl(p.torso,0.11,0.13,0.55,0.24,0.42,-0.38,brown,10);q.rotation.z=0.35;
      [-0.05,0.05].forEach(x=>addCyl(p.torso,0.015,0.015,0.4,0.32+x,0.78,-0.38,metal,5));break;
    case 'phantom': /* hood, white mask, tattered cloak, offhand dagger */
      addCone(p.head,0.34,0.62,0,0.44,-0.06,black,10);
      addSph(p.head,0.19,0,0.16,0.1,white).scale.set(0.9,1.1,0.65);
      addSph(p.head,0.035,-0.07,0.2,0.24,glow);addSph(p.head,0.035,0.07,0.2,0.24,glow);
      [-0.18,0,0.18].forEach((x,i)=>{const t=addBox(p.torso,0.2,0.95-i*0.14,0.05,x,-0.02,-0.36,black);t.rotation.x=0.18;t.rotation.z=x*0.5;});
      const dg=addCone(p.armL,0.07,0.6,-0.05,-0.95,0.25,glow,4);dg.rotation.x=Math.PI/2;dg.scale.x=0.35;break;
    case 'nova': /* star crown, orbiting planets, sun core */
      for(let i=0;i<6;i++){const a=i/6*Math.PI*2;
        const spike=addCone(p.head,0.06,0.4,Math.cos(a)*0.26,0.55+Math.sin(a)*0.1,-0.05,gold,4);
        spike.rotation.z=-a+Math.PI/2;}
      addSph(p.torso,0.2,0,0.36,0.2,glowMat(0xff40a0));
      g.userData.floaters=[];for(let i=0;i<3;i++){const o=addSph(g,0.1-i*0.02,0,1.3,0,[glow,gold,mat(0x38bdf8)][i]);
        o.userData.a=i/3*Math.PI*2;g.userData.floaters.push(o);}
      T(p.torso,0.42,0.035,0,0.4,-0.34,glow);break;
    case 'cryo': /* cryo tank backpack, hoses, angular ice helm */
      addCyl(p.torso,0.2,0.2,0.72,0,0.42,-0.42,ice,12);
      addSph(p.torso,0.2,0,0.8,-0.42,metal);
      [-1,1].forEach(sd=>{const hose=T(p.torso,0.2,0.04,sd*0.32,0.42,-0.2,mat(0x0e7490));hose.rotation.y=Math.PI/2;});
      [-1,1].forEach(sd=>{const fin=addCone(p.head,0.09,0.44,sd*0.2,0.52,-0.05,ice,4);fin.rotation.z=-sd*0.4;fin.scale.z=0.4;});
      shoulders(ice,0.16);break;
    case 'quake': /* rock fists, boulder shoulders, cracked chest */
      [-1,1].forEach(sd=>{addSph(p.torso,0.26,sd*0.42,0.6,0,mat(0x78716c)).scale.set(1,0.85,1);
        addSph(p['arm'+(sd<0?'L':'R')],0.19,sd*0.04,-0.85,0,mat(0x57534e));});
      [[-0.12,0.48,0.5],[0.05,0.34,-0.4],[-0.02,0.2,0.7]].forEach(c=>{
        const crack=addBox(p.torso,0.05,0.24,0.04,c[0],c[1],0.2,glowMat(0xf97316));crack.rotation.z=c[2];});
      addBox(p.head,0.4,0.14,0.4,0,0.44,0,mat(0x78716c));break;
    case 'blizzard': /* girl: soft fur collar only */
      T(p.torso,0.135,0.038,0,0.6,0,white,Math.PI/2);break;
    case 'vault': /* safe-door chest, gold bars, key on head */
      addBox(p.torso,0.58,0.62,0.16,0,0.34,0.2,mat(0x334155));
      T(p.torso,0.17,0.045,0,0.36,0.3,gold);
      addCyl(p.torso,0.05,0.05,0.1,0,0.36,0.32,metal,10).rotation.x=Math.PI/2;
      [-0.16,0.16].forEach(x=>{const bar=addBox(p.torso,0.24,0.12,0.14,x,0.72,-0.36,gold);bar.rotation.y=x;});
      addCyl(p.head,0.025,0.025,0.34,0,0.62,0,gold,6);T(p.head,0.11,0.035,0,0.84,0,gold);break;
    case 'railgun_ace': /* visor cap, coil rings on arm, ammo pack */
      addBox(p.head,0.38,0.1,0.38,0,0.42,0,black);
      addBox(p.head,0.36,0.05,0.28,0,0.36,0.3,glowMat(0xfacc15));
      [ -0.25,-0.5,-0.75].forEach(y=>T(p.armR,0.15,0.035,0.03,y,0,glowMat(0xfacc15),Math.PI/2));
      addBox(p.torso,0.44,0.5,0.16,0,0.36,-0.38,dark);
      [-0.12,0.12].forEach(x=>addCyl(p.torso,0.06,0.06,0.34,x,0.72,-0.38,gold,8));break;
    case 'galaxia': /* girl: sheer star veil behind */
      {const veil=addCone(p.torso,0.42,0.9,0,-0.02,-0.32,new THREE.MeshBasicMaterial({color:0x7c3aed,transparent:true,opacity:0.22,depthWrite:false,side:THREE.DoubleSide}),20);
      veil.rotation.x=0.22;}break;
    case 'arctica': /* girl: long coat back panel */
      {const coat=addCone(p.torso,0.4,0.95,0,-0.08,-0.26,mat(0x2a5ea8),20);coat.rotation.x=0.16;coat.scale.z=0.6;}break;
    case 'zero_kaiser': /* emperor: crown, cape, epaulettes, medals */
      crown(gold,5,0.34);cape(mat(0x7f1d1d),0.62,1.15);
      [-1,1].forEach(sd=>{addCyl(p.torso,0.17,0.19,0.1,sd*0.38,0.62,0,gold,12);
        for(let i=0;i<3;i++)addCyl(p.torso,0.015,0.015,0.22,sd*(0.3+i*0.08),0.46,0.1,gold,5);});
      [-0.14,0,0.14].forEach((x,i)=>addSph(p.torso,0.055,x,0.44,0.2,[gold,glow,mat(0x38bdf8)][i]));break;
    case 'void_reaper': /* skull hood, tattered void cloak, bone shoulders */
      addCone(p.head,0.36,0.7,0,0.46,-0.08,black,10);
      addSph(p.head,0.2,0,0.16,0.1,white).scale.set(0.9,1.05,0.7);
      addSph(p.head,0.055,-0.07,0.2,0.25,black);addSph(p.head,0.055,0.07,0.2,0.25,black);
      addBox(p.head,0.16,0.08,0.04,0,0.02,0.24,white);
      [-0.24,-0.08,0.08,0.24].forEach((x,i)=>{const t=addBox(p.torso,0.18,1.15-(i%2)*0.25,0.05,x,-0.08,-0.38,mat(0x1e1b4b));
        t.rotation.x=0.2;t.rotation.z=x*0.6;});
      shoulders(white,0.15);horns(mat(0x4c1d95),0.5);break;
    case 'tempest': /* storm horns, cyclone backpack, lightning rods */
      horns(glow,0.55);
      [0.16,0.3,0.44].forEach((r,i)=>T(p.torso,r,0.045,0,0.15+i*0.28,-0.42,glow,Math.PI/2));
      [-1,1].forEach(sd=>{addCyl(p.torso,0.02,0.02,0.7,sd*0.42,0.85,-0.2,metal,6);
        addSph(p.torso,0.06,sd*0.42,1.22,-0.2,glowMat(0xfacc15));});
      cape(mat(0x134e4a),0.56,1.0);break;
    case 'glacier': /* ice golem: crystal back, frozen fists, jaw guard */
      for(let i=0;i<5;i++){const c=addCone(p.torso,0.14,0.85-Math.abs(i-2)*0.14,(i-2)*0.17,0.78,-0.36,ice,5);
        c.rotation.x=-0.35;c.rotation.z=(i-2)*0.18;}
      [-1,1].forEach(sd=>addSph(p['arm'+(sd<0?'L':'R')],0.2,sd*0.04,-0.85,0,ice));
      addBox(p.head,0.36,0.16,0.36,0,0.02,0.05,ice);
      shoulders(ice,0.24);break;
    case 'midas': /* gold king: crown, coin cape, money bag, gold hand */
      crown(gold,5,0.3);
      for(let i=0;i<12;i++){const x=(i%4-1.5)*0.15,y=0.42-Math.floor(i/4)*0.3;
        const c=addCyl(p.torso,0.07,0.07,0.03,x,y,-0.4,gold,12);c.rotation.x=Math.PI/2;}
      addSph(p.armL,0.2,-0.08,-0.95,0.1,mat(0x65a30d)).scale.set(1,1.15,1);
      addCyl(p.armL,0.07,0.1,0.14,-0.08,-0.72,0.1,brown,8);
      addSph(p.armR,0.13,0.04,-0.85,0,gold);break;
    case 'seraph': /* girl angel: layered feather wings + halo */
      [-1,1].forEach(sd=>{for(let i=0;i<3;i++){
        const wg=addSph(p.torso,1,sd*(0.32+i*0.11),0.58-i*0.13,-0.28,white);
        wg.scale.set(0.09,0.42-i*0.07,0.035);wg.rotation.z=sd*(0.85-i*0.28);wg.rotation.x=-0.25;}});
      T(p.head,0.155,0.02,0,0.46,0,gold,Math.PI/2.4);break;
    case 'nebula': /* girl cosmic: small orbiting orb */
      addSph(p.torso,0.13,0.36,0.78,-0.3,mat(0x7e57c2,0x7e57c2,0.4));
      T(p.torso,0.19,0.016,0.36,0.78,-0.3,gold,Math.PI/2.5);break;
    case 'aegis_prime': /* god shield, halo ring, winged pauldrons */
      const sh2=addBox(p.armL,0.72,1.15,0.1,-0.34,-0.55,0.14,mat(0x1e40af));sh2.rotation.z=0.06;
      addBox(p.armL,0.56,0.95,0.05,-0.34,-0.55,0.21,glowMat(0x2563eb));
      addCone(p.armL,0.16,0.5,-0.34,-0.45,0.26,gold,4).scale.z=0.3;
      T(p.torso,0.55,0.045,0,0.62,-0.42,glowMat(0x3b82f6));
      [-1,1].forEach(sd=>{for(let i=0;i<3;i++){const f=addCone(p.torso,0.09,0.55-i*0.1,sd*(0.44+i*0.1),0.72,-0.15,gold,4);
        f.rotation.z=sd*(0.9-i*0.25);f.scale.z=0.35;}});
      crown(glowMat(0x3b82f6),5,0.3);cape(mat(0x172554),0.66,1.2);break;
    case 'chronos': /* clock halo with hands, gear shoulders, beard */
      T(p.torso,0.62,0.06,0,0.72,-0.45,gold);
      for(let i=0;i<12;i++){const a=i/12*Math.PI*2;
        addBox(p.torso,0.05,0.12,0.04,Math.cos(a)*0.62,0.72+Math.sin(a)*0.62,-0.45,gold).rotation.z=a+Math.PI/2;}
      addBox(p.torso,0.05,0.5,0.04,0,0.9,-0.43,white);
      addBox(p.torso,0.42,0.05,0.04,0.18,0.72,-0.43,white);
      [-1,1].forEach(sd=>{T(p.torso,0.19,0.07,sd*0.42,0.58,0,metal,0,Math.PI/2);});
      addCone(p.head,0.2,0.55,0,-0.12,0.14,white,10).rotation.x=Math.PI;
      cape(mat(0x1e1b4b),0.6,1.15);break;
    case 'voltina': /* girl: nothing extra, silhouette carries it */
      break;
    case 'juggerbolt': /* tesla towers on shoulders, cables, core */
      [-1,1].forEach(sd=>{addCyl(p.torso,0.09,0.13,0.65,sd*0.48,0.85,-0.1,black,10);
        [0.68,0.88,1.08].forEach(y=>T(p.torso,0.15,0.035,sd*0.48,y,-0.1,glow,Math.PI/2));
        addSph(p.torso,0.11,sd*0.48,1.28,-0.1,glow);});
      addSph(p.torso,0.24,0,0.36,0.22,glow);
      addBox(p.head,0.44,0.16,0.44,0,0.46,0,black);horns(glow,0.4);break;
    case 'spark': /* lightning mohawk, battery backpack */
      for(let i=0;i<4;i++){const b=addBox(p.head,0.06,0.34-i*0.04,0.16,0,0.58,-0.18+i*0.12,glowMat(0xfacc15));
        b.rotation.x=-0.35+i*0.18;}
      addBox(p.torso,0.4,0.56,0.18,0,0.36,-0.38,black);
      addBox(p.torso,0.16,0.3,0.05,0,0.36,-0.49,glowMat(0x22c55e));
      addBox(p.torso,0.12,0.08,0.12,0,0.7,-0.38,metal);shoulders(glow,0.12);break;
    case 'amp': /* speaker head, dial chest, sound rings */
      {const sp=addCyl(p.head,0.3,0.3,0.2,0,0.24,0,black,18);sp.rotation.x=Math.PI/2;
       const cone=addCyl(p.head,0.2,0.06,0.14,0,0.24,0.12,glow,18);cone.rotation.x=Math.PI/2;}
      addCyl(p.torso,0.13,0.13,0.07,0,0.4,0.22,metal,14).rotation.x=Math.PI/2;
      [-0.16,0.16].forEach(x=>addSph(p.torso,0.05,x,0.22,0.2,glow));
      [0.5,0.72].forEach(r=>T(g,r,0.025,0,1.35,0.25,glow));break;
    case 'frostqueen': /* girl: snowflake brooch */
      [0,Math.PI/3,2*Math.PI/3].forEach(a=>{const b=addBox(p.torso,0.16,0.026,0.02,0,0.54,0.17,ice);b.rotation.z=a;});break;
    case 'noelle': /* girl: santa hat */
      {const hat=addCone(p.head,0.185,0.42,0.05,0.42,-0.02,mat(0xa81c3c),20);hat.rotation.z=-0.32;
      T(p.head,0.185,0.046,0,0.29,0,white,Math.PI/2);
      addSph(p.head,0.06,0.24,0.58,-0.02,white);}break;
    case 'santa_titan': /* gift sack, tree on back, candy belt */
      addSph(p.torso,0.42,0.3,0.55,-0.45,mat(0x7c2d12)).scale.set(1,1.15,1);
      addCyl(p.torso,0.12,0.16,0.2,0.3,1.05,-0.45,brown,10);
      [-0.35].forEach(x=>{[0.45,0.3,0.16].forEach((r,i)=>addCone(p.torso,r,0.5,x,0.6+i*0.32,-0.42,mat(0x15803d),10));
        addSph(p.torso,0.07,x,1.55,-0.42,gold);});
      [-0.3,-0.1,0.1,0.3].forEach(x=>addSph(p.torso,0.06,x,0.1,0.28,gold));break;
    case 'santa_farm': /* farm santa: big coin bag in left hand, gold spilling out, coin pile */
      {const bagM=mat(0x8a5a2b),bagDark=mat(0x6b4423);
       const bag=addSph(p.armL,0.32,-0.14,-0.98,0.32,bagM);bag.scale.set(1.05,1.12,0.95);
       addSph(p.armL,0.26,-0.14,-1.10,0.36,bagDark).scale.set(1.05,0.85,0.9);
       addCyl(p.armL,0.12,0.18,0.24,-0.08,-0.68,0.28,bagM,12);            /* cinched neck up to the hand */
       T(p.armL,0.145,0.04,-0.08,-0.78,0.28,mat(0xdc2626),Math.PI/2);      /* red rope tie */
       addCone(p.armL,0.12,0.22,-0.08,-0.52,0.28,bagDark,10);              /* gathered top */
       [[-0.22,-0.60,0.36,0.5],[0.00,-0.58,0.40,-0.4],[-0.11,-0.54,0.32,0.15],[-0.28,-0.70,0.28,0.9],[0.06,-0.70,0.32,-0.8]].forEach(c=>{
         const coin=addCyl(p.armL,0.085,0.085,0.03,c[0],c[1],c[2],gold,16); /* gold coins spilling from the mouth */
         coin.rotation.x=Math.PI/2+c[3]*0.5;coin.rotation.z=c[3];});
       const emblem=addCyl(p.armL,0.15,0.15,0.035,-0.14,-1.00,0.61,gold,20);emblem.rotation.x=Math.PI/2; /* coin emblem on the bag */
       const emblemIn=addCyl(p.armL,0.10,0.10,0.04,-0.14,-1.00,0.62,glowMat(0xfde68a),20);emblemIn.rotation.x=Math.PI/2;
       addBox(p.armL,0.045,0.14,0.03,-0.14,-1.00,0.65,bagDark);
       [[-0.42,0.42],[0.38,0.46],[0.52,0.18],[-0.55,0.12],[0.1,0.58]].forEach(c=>{
         const coin=addCyl(g,0.11,0.11,0.035,c[0],0.05,c[1],gold,16);});   /* coin pile at the feet */
       addSph(g,0.16,0.44,0.06,0.34,gold).scale.set(1.2,0.45,1.2);
       [-0.3,-0.1,0.1,0.3].forEach(x=>addSph(p.torso,0.06,x,0.1,0.28,gold));}break;
    case 'ginger': /* gingerbread body: flat cookie, icing, gumdrops */
      addBox(p.torso,0.62,0.78,0.2,0,0.32,0.06,mat(0xb45309));
      addBox(p.head,0.44,0.44,0.2,0,0.18,0.04,mat(0xb45309));
      T(p.head,0.2,0.035,0,0.18,0.16,white);
      addSph(p.head,0.045,-0.09,0.26,0.16,black);addSph(p.head,0.045,0.09,0.26,0.16,black);
      [0xdc2626,0x22c55e,0xfbbf24].forEach((c,i)=>addSph(p.torso,0.07,0,0.52-i*0.2,0.18,glowMat(c)));
      [-1,1].forEach(sd=>addBox(p.torso,0.08,0.6,0.04,sd*0.28,0.32,0.17,white));break;
    case 'snowball': /* snowman: three snow spheres, carrot, scarf, stick arms */
      addSph(p.torso,0.42,0,0.05,0,white);addSph(p.torso,0.32,0,0.52,0,white);
      addSph(p.head,0.27,0,0.22,0,white);
      addCone(p.head,0.07,0.42,0,0.2,0.42,mat(0xf97316),8).rotation.x=Math.PI/2;
      addSph(p.head,0.04,-0.09,0.32,0.24,black);addSph(p.head,0.04,0.09,0.32,0.24,black);
      T(p.torso,0.26,0.09,0,0.78,0,mat(0xdc2626),Math.PI/2);
      [-1,1].forEach(sd=>{const stick=addCyl(p['arm'+(sd<0?'L':'R')],0.025,0.035,0.75,sd*0.2,-0.55,0,brown,6);
        stick.rotation.z=sd*1.1;});
      [0.42,0.58].forEach(y=>addSph(p.torso,0.05,0,y,0.3,black));break;
    default:
      shoulders(light,0.15);addBox(p.head,0.06,0.3,0.3,0,0.55,0,glow);break;
  }
  /* rarity flair: higher rarity = flashier */
  const rank={common:0,uncommon:1,rare:2,epic:3,legend:4,mythic:5,godly:6,exclusive:5,christmas:5}[String(u.rarity||'common').toLowerCase()]||0;
  if(rank>=3)T(g,0.62,0.035,0,0.06,0,glow,Math.PI/2);
  if(rank>=4&&!g.userData.floaters){g.userData.floaters=[];
    for(let i=0;i<4;i++){const c=new THREE.Mesh(geo('octa',()=>new THREE.OctahedronGeometry(0.08)),glow);
      c.userData.a=i/4*Math.PI*2;g.add(c);g.userData.floaters.push(c);}}
  if(rank>=6)T(g,0.8,0.03,0,0.1,0,gold,Math.PI/2);
}


/* Girl characters: free CC0 3D models (Mint, CC0 1.0) as base, recolored and
   decorated per character (original weapons / crystals / aura). Primitive fallback. */
const GIRL_MODEL_IDS=['voltina','frostqueen','noelle','galaxia','arctica','seraph','nebula','blizzard'];
const GIRL_MODEL_STYLE={
  voltina:   {tint:0xffffff,aura:0x38bdf8,crystal:0x7dd3fc,weapon:'none'}, /* blue guitar model, rigged */
  frostqueen:{tint:0xd9efff,aura:0x7dd3fc,crystal:0xbae6fd,weapon:'scepter',wings:0xcfeaff},
  noelle:    {tint:0xffe3e3,aura:0xf87171,crystal:0xfca5a5,weapon:'bell'},
  galaxia:   {tint:0xe9d5ff,aura:0xa855f7,crystal:0xd8b4fe,weapon:'orb'},
  arctica:   {tint:0xcffafe,aura:0x22d3ee,crystal:0xa5f3fc,weapon:'scepter'},
  seraph:    {tint:0xfff3c4,aura:0xfbbf24,crystal:0xfde68a,weapon:'spear',wings:0xfff7d6,halo:true},
  nebula:    {tint:0xf5d0fe,aura:0xe879f9,crystal:0xf0abfc,weapon:'orb'},
  blizzard:  {tint:0xdbeafe,aura:0x60a5fa,crystal:0xbfdbfe,weapon:'scepter'},
};
const girlModelTemplates={};
(function preloadGirlModels(){
  if(typeof THREE==='undefined'||!THREE.GLTFLoader)return;
  const base=(window.GAME_SERVER_URL||'').replace(/\/$/,'');
  const loader=new THREE.GLTFLoader();
  GIRL_MODEL_IDS.forEach(id=>{
    loader.load(base+'/models/'+id+'.glb?v=20261216a',gltf=>{ /* versioned URL: model updates must not be stuck in the 24h browser cache */
      girlModelTemplates[id]=gltf.scene;
      if(typeof unitThumbCache!=='undefined')delete unitThumbCache[id];
      if(typeof preview!=='undefined'&&preview)preview.unitId=null;
      if(typeof towerMeshes!=='undefined'&&towerMeshes){
        towerMeshes.forEach(rec=>{if(rec.unitId===id&&typeof entityLayer!=='undefined'&&entityLayer)entityLayer.remove(rec.mesh);});
        towerMeshes.forEach((rec,k)=>{if(rec.unitId===id)towerMeshes.delete(k);});
      }
    },undefined,()=>{/* fallback to primitive girl */});
  });
})();
function buildGirlModel(u){
  const id=String(u.id||'').toLowerCase();
  const tpl=girlModelTemplates[id];if(!tpl)return null;
  const st=GIRL_MODEL_STYLE[id]||{tint:0xffffff,aura:0xffffff,crystal:0xffffff};
  const g=new THREE.Group();
  const inner=(THREE.SkeletonUtils?THREE.SkeletonUtils.clone(tpl):tpl.clone(true));
  const box=new THREE.Box3().setFromObject(inner);
  const h=Math.max(0.001,box.max.y-box.min.y);
  const sc=({frostqueen:2.05,seraph:1.9}[id]||1.82)/h;
  inner.scale.setScalar(sc);
  inner.position.set(-(box.min.x+box.max.x)/2*sc,-box.min.y*sc,-(box.min.z+box.max.z)/2*sc);
  const bones={};
  inner.traverse(o=>{
    if(o.isBone)bones[o.name]=o;
    if(o.isSkinnedMesh)o.frustumCulled=false;
    if(o.isMesh){
      o.castShadow=false;o.receiveShadow=false;
      if(o.material&&o.material.clone){
        o.material=o.material.clone();
        if(o.material.color)o.material.color.multiply(new THREE.Color(st.tint));
        if(o.material.emissive){o.material.emissive=new THREE.Color(st.aura);o.material.emissiveIntensity=0.06;}
      }
    }
  });
  const holder=new THREE.Group();holder.add(inner);g.add(holder);
  g.userData.kind='girlmodel';g.userData.holder=holder;g.userData.bones=bones;g.userData.boneRest={};Object.entries(bones).forEach(([k,b])=>g.userData.boneRest[k]=b.quaternion.clone());g.userData.strum=0;g.userData.floatY=id==='voltina'?0.14:0;
  /* aura ring */
  const ring=new THREE.Mesh(new THREE.RingGeometry(0.46,0.58,36),
    new THREE.MeshBasicMaterial({color:st.aura,transparent:true,opacity:0.55,side:THREE.DoubleSide,depthWrite:false}));
  ring.rotation.x=-Math.PI/2;ring.position.y=0.03;g.add(ring);
  const ring2=new THREE.Mesh(new THREE.RingGeometry(0.6,0.64,36),
    new THREE.MeshBasicMaterial({color:st.aura,transparent:true,opacity:0.3,side:THREE.DoubleSide,depthWrite:false}));
  ring2.rotation.x=-Math.PI/2;ring2.position.y=0.035;g.add(ring2);
  /* floating crystals */
  g.userData.floaters=[];
  for(let i=0;i<4;i++){
    const c=new THREE.Mesh(new THREE.OctahedronGeometry(0.055),glowMat(st.crystal));
    c.scale.y=1.7;c.userData.a=i/4*Math.PI*2;g.add(c);g.userData.floaters.push(c);
  }
  /* original weapon / decoration per character, held at her side */
  const wp=new THREE.Group();wp.position.set(0.44,0.88,0.16);wp.rotation.z=-0.14;wp.scale.setScalar(0.78);g.add(wp);
  const shaftM=mat(0x2b2b3d),goldM=glowMat(0xf2c94c);
  if(st.weapon==='bolt'){ /* lightning wand */
    addCyl(wp,0.022,0.03,0.95,0,0,0,shaftM,10);
    const bolt=addCone(wp,0.09,0.42,0,0.68,0,glowMat(0xfde047),5);bolt.scale.z=0.35;bolt.rotation.z=0.5;
    const bolt2=addCone(wp,0.07,0.34,0.07,0.42,0,glowMat(0xfacc15),5);bolt2.scale.z=0.35;bolt2.rotation.z=2.6;
    addSph(wp,0.05,0,0.5,0,goldM);
  }else if(st.weapon==='scepter'){ /* crystal scepter */
    addCyl(wp,0.02,0.028,1.05,0,0,0,mat(0xe8f4ff),10);
    const cry=new THREE.Mesh(new THREE.OctahedronGeometry(0.13),glowMat(st.crystal));
    cry.scale.y=1.8;cry.position.y=0.68;wp.add(cry);
    const cry2=new THREE.Mesh(new THREE.OctahedronGeometry(0.07),glowMat(st.aura));
    cry2.scale.y=1.8;cry2.position.set(0.1,0.5,0);wp.add(cry2);
    const cry3=cry2.clone();cry3.position.x=-0.1;wp.add(cry3);
  }else if(st.weapon==='bell'){ /* bell staff */
    addCyl(wp,0.022,0.03,0.95,0,0,0,mat(0x7c2d12),10);
    addSph(wp,0.11,0,0.58,0,goldM);
    addCone(wp,0.13,0.16,0,0.46,0,glowMat(0xdc2626),12);
    addSph(wp,0.045,0,0.36,0,goldM);
  }else if(st.weapon==='orb'){ /* planet orb staff */
    addCyl(wp,0.02,0.028,1.0,0,0,0,shaftM,10);
    addSph(wp,0.14,0,0.66,0,glowMat(st.aura));
    const orbRing=new THREE.Mesh(new THREE.TorusGeometry(0.2,0.018,8,32),glowMat(st.crystal));
    orbRing.position.y=0.66;orbRing.rotation.x=1.15;wp.add(orbRing);
    addSph(wp,0.04,0.2,0.72,0,glowMat(0xffffff));
  }else if(st.weapon==='spear'){ /* holy spear */
    addCyl(wp,0.02,0.026,1.35,0,0.1,0,mat(0xf5f0dc),10);
    const tip=addCone(wp,0.06,0.34,0,0.95,0,goldM,6);tip.scale.z=0.4;
    addSph(wp,0.05,0,0.74,0,glowMat(0xffffff));
  }
  /* wings (frostqueen / seraph) */
  if(st.wings){
    const wingM=girlMat(st.wings,{e:st.aura,ei:0.25,o:0.75,ds:true});
    [-1,1].forEach(side=>{
      for(let i=0;i<3;i++){
        const wing=addCone(g,0.07-i*0.012,0.55-i*0.1,side*(0.3+i*0.1),1.3-i*0.1,-0.32,wingM,10);
        wing.rotation.z=side*(0.95-i*0.28);wing.rotation.x=-0.35;wing.scale.z=0.28;
      }
    });
  }
  if(st.halo){
    const halo=new THREE.Mesh(new THREE.TorusGeometry(0.17,0.022,8,32),glowMat(0xfde68a));
    halo.position.y=2.12;halo.rotation.x=Math.PI/2.3;g.add(halo);
  }
  return g;
}

/* Equipment visual: weapon glow blade / armor shield / accessory halo, rarity colored */
function applyEquipVisual(g,list){
  if(!g||!list||!list.length)return;
  const holder=new THREE.Group();holder.name='equipVisual';g.add(holder);
  list.forEach(e=>{
    const col=parseInt(String(e.color||'#fbbf24').replace('#',''),16)||0xfbbf24;
    const gm=glowMat(col),lv=e.lv||1;
    if(e.slot==='weapon'){
      const blade=addCone(holder,0.09,0.85+lv*0.04,0.62,1.15,0.25,gm,4);
      blade.scale.z=0.32;blade.rotation.z=-0.5;
      addCyl(holder,0.03,0.035,0.34,0.48,0.72,0.25,mat(0x2b2b3d),8).rotation.z=-0.5;
      addSph(holder,0.06,0.55,0.88,0.25,gm);
    }else if(e.slot==='armor'){
      const sh=addBox(holder,0.5,0.72,0.07,-0.62,0.95,0.3,mat(0x334155));
      sh.rotation.z=0.08;
      addBox(holder,0.38,0.56,0.04,-0.62,0.95,0.35,gm);
      const ring=new THREE.Mesh(new THREE.TorusGeometry(0.66,0.03,8,36),gm);
      ring.rotation.x=Math.PI/2;ring.position.y=0.07;holder.add(ring);
    }else if(e.slot==='accessory'){
      const halo=new THREE.Mesh(new THREE.TorusGeometry(0.3,0.035,8,36),gm);
      halo.position.y=2.25;halo.rotation.x=Math.PI/2.4;holder.add(halo);
      addSph(holder,0.07,0,2.42,0,gm);
      for(let i=0;i<3;i++){const c=new THREE.Mesh(new THREE.OctahedronGeometry(0.05),gm);
        const a=i/3*Math.PI*2;c.position.set(Math.cos(a)*0.42,1.7,Math.sin(a)*0.42);holder.add(c);}
    }
  });
  return holder;
}
/* Unit model differentiated by id / girl flag / scale / role */
function buildUnitModel(u){
  const id=String(u.id||'').toLowerCase(),name=String(u.name||'').toLowerCase();
  const color=unitColor(u);
  const glowColor=lighten(color,0.25);
  let g;
  const isFrost=id==='frostqueen';
  const isVolt=id==='voltina';
  const isBig=(u.scale&&u.scale>=1.45)||/jugger|santa|titan|golem|brute/.test(id+name);
  const girlModel=(u.girl||isFrost||isVolt||['galaxia','arctica','seraph','nebula','blizzard'].includes(id))?buildGirlModel(u):null;
  if(girlModel){
    g=girlModel;
  }else if(u.girl||isFrost||isVolt||['galaxia','arctica','seraph','nebula','blizzard'].includes(id)){
    g=buildGirl(u,isVolt?0x171717:color,isVolt?0xfacc15:glowColor);
    const p=g.userData.p;
    if(isFrost){
      const ice=girlMat(0xcfeaff,{e:0x7dd3fc,ei:0.25,o:0.78,ds:true});
      [-1,1].forEach(side=>{                                      // crystal wings: faceted feather sheets
        for(let i=0;i<3;i++){
          const len=0.44-i*0.08,ang=0.8-i*0.26;
          cgMesh(p.torso,cgSheet(8,12,(u,v)=>{
            const wdt=Math.sin(Math.PI*Math.pow(v,0.7))*(0.075-i*0.012);
            const along=v*len;
            return [side*(0.16+Math.sin(ang)*along)+(u-0.5)*wdt*Math.cos(ang),
              0.52+Math.cos(ang)*along-(u-0.5)*wdt*Math.sin(ang)*side,
              -0.2-v*0.16-Math.sin(u*Math.PI)*0.02];
          }),ice);
        }
      });
      const ring=new THREE.Mesh(geo('frostRing',()=>new THREE.RingGeometry(0.5,0.68,36)),
        new THREE.MeshBasicMaterial({color:0x7dd3fc,transparent:true,opacity:0.4,side:THREE.DoubleSide,depthWrite:false}));
      ring.rotation.x=-Math.PI/2;ring.position.y=0.04;g.add(ring);
      g.userData.floaters=[];
      for(let i=0;i<4;i++){                                       // floating crystals
        const c=new THREE.Mesh(geo('octa',()=>new THREE.OctahedronGeometry(0.055)),ice);
        c.userData.a=i/4*Math.PI*2;g.add(c);g.userData.floaters.push(c);
      }
    }
  }else if(isBig){
    /* Stage 4: never restyle featured (Voltina/FrostQueen/Aegis/Chronos)
       or Santa models; polish applies to normal units only. */
    const noPolish=/^(voltina|frostqueen|aegis_prime|chronos|santa_.*)$/.test(id);
    g=buildAvatar(color,{glow:glowColor,polish:!noPolish});
    const p=g.userData.p;
    addBox(p.torso,0.78,0.5,0.5,0,0.34,0,mat(darken(color,0.25)));   // bulky chest
    addSph(p.armL,0.24,-0.08,0.06,0,mat(darken(color,0.2)));
    addSph(p.armR,0.24,0.08,0.06,0,mat(darken(color,0.2)));
    if(id.includes('santa')||name.includes('santa')){
      addCone(p.head,0.24,0.42,0,0.55,0,mat(0xdc2626),10).rotation.z=0.25;
      addSph(p.head,0.09,0.14,0.72,0,mat(0xffffff));
      addBox(p.head,0.3,0.34,0.08,0,-0.08,0.16,mat(0xffffff));    // beard
      addBox(p.torso,0.8,0.14,0.52,0,0.10,0,mat(0x111827));       // belt
      addBox(p.torso,0.18,0.12,0.04,0,0.10,0.27,glowMat(0xfbbf24));
    }
  }else{
    const noPolish=/^(voltina|frostqueen|aegis_prime|chronos|santa_.*)$/.test(id);
    g=buildAvatar(color,{glow:glowColor,polish:!noPolish});
  }
  if(g.userData.kind!=='girlmodel'){
    decorateUnit(g,u,color,glowColor);
    if(g.userData.kind==='girl')decorateGirlDetail(g,u,color,glowColor);
    addWeapon(g,u,color,glowColor);
  }
  const sc=u.scale||1;
  const prop={vector:[0.92,1,0.95],bolt:[0.95,0.98,0.95],pico:[1.05,0.8,1],snipe_jr:[0.9,1.02,0.92],
    guard:[1.28,0.96,1.12],stinger:[0.88,1.02,0.9],blast:[1.12,0.94,1.05],frosty:[1.02,0.96,1],
    coinbot:[1.08,0.9,1],ranger:[0.94,1.04,0.95],phantom:[0.88,1.05,0.9],nova:[1,1.02,1],
    cryo:[1.05,1,1.05],quake:[1.3,0.95,1.15],blizzard:[1,1,1],vault:[1.18,0.95,1.1],
    railgun_ace:[0.92,1.05,0.92],galaxia:[1,1.02,1],arctica:[1,1.04,1],
    zero_kaiser:[1.08,1.06,1],void_reaper:[0.95,1.1,0.92],tempest:[1.05,1.04,1],
    glacier:[1.3,1.02,1.18],midas:[1.12,1,1.05],seraph:[1,1.05,1],nebula:[1,1.03,1],
    aegis_prime:[1.22,1.08,1.12],chronos:[1.05,1.1,1],voltina:[1,1.02,1],
    juggerbolt:[1.25,1.02,1.15],spark:[0.95,0.88,0.95],amp:[1.1,0.94,1.05],
    frostqueen:[1,1.06,1],noelle:[1,1,1],santa_titan:[1.25,1,1.15],
    ginger:[1.05,0.9,0.9],snowball:[1.15,0.92,1.1]}[id]||[1,1,1];
  g.scale.set(sc*prop[0],sc*prop[1],sc*prop[2]);
  g.userData.baseScale=sc;
  g.userData.unitId=u.id;
  /* cloned flash material on torso for hit feedback */
  const p=g.userData.p;
  if(p&&p.torso&&p.torso.children.length){
    const main=p.torso.children[0];
    if(main&&main.material&&main.material.clone){
      main.material=main.material.clone();
      g.userData.flashMat=main.material;
    }
  }
  return g;
}

/* Enemy models: shadow legion */
function buildEnemyModel(kind,bossColor){
  const k=String(kind||'drone').toLowerCase();
  const g=new THREE.Group();
  const body=mat(0x14101f),body2=mat(0x241b3a),eye=glowMat(0xf43f5e);
  const bossHex=bossColor?parseInt(String(bossColor).replace('#',''),16):null;
  const violet=glowMat(bossHex!=null&&!isNaN(bossHex)?bossHex:0xa855f7);
  addBlob(g,k.includes('titan')?1.1:0.45);
  const hips=new THREE.Group();g.add(hips);
  let headY=1.5;
  if(k.includes('drone')){
    hips.position.y=1.05;
    addSph(hips,0.34,0,0,0,body2).scale.set(1,0.85,1.1);
    addSph(hips,0.13,0,0.02,0.30,eye);
    const ring=new THREE.Mesh(geo('droneRing',()=>new THREE.TorusGeometry(0.46,0.045,8,24)),violet);
    ring.rotation.x=Math.PI/2;hips.add(ring);
    [-1,1].forEach(s=>{const fin=addCone(hips,0.12,0.42,s*0.42,0.05,-0.1,body,4);
      fin.rotation.z=s*1.9;});
    addCone(hips,0.1,0.34,0,-0.42,0,violet,6).rotation.x=Math.PI;
    headY=1.55;
  }else if(k.includes('raptor')){
    hips.position.y=0.85;
    const torso=addBox(hips,0.42,0.5,0.85,0,0.12,0,body2);torso.rotation.x=0.35;
    addBox(hips,0.3,0.3,0.5,0,0.42,0.5,body);
    addCone(hips,0.09,0.4,0,0.34,0.85,body,6).rotation.x=Math.PI/2;
    addSph(hips,0.05,-0.1,0.5,0.68,eye);addSph(hips,0.05,0.1,0.5,0.68,eye);
    for(let i=0;i<3;i++)addCone(hips,0.07,0.3-i*0.05,0,0.48-i*0.06,0.25-i*0.3,violet,4).rotation.x=-0.5;
    const tail=addCone(hips,0.13,0.95,0,0.05,-0.75,body,6);tail.rotation.x=-Math.PI/2.3;
    g.userData.legs=[];
    [-1,1].forEach(s=>{
      const leg=new THREE.Group();leg.position.set(0.17*s,-0.1,-0.05);hips.add(leg);
      addBox(leg,0.15,0.5,0.2,0,-0.25,0,body);
      addBox(leg,0.12,0.42,0.14,0,-0.62,0.08,body2);
      addCone(leg,0.05,0.24,0,-0.82,0.2,violet,4).rotation.x=Math.PI/2;
      g.userData.legs.push(leg);
      const arm=addBox(hips,0.1,0.44,0.12,s*0.3,0.05,0.42,body);arm.rotation.x=0.5;
    });
    headY=1.6;
  }else if(k.includes('titan')){
    hips.position.y=1.5;
    addBox(hips,1.5,1.5,0.95,0,0.75,0,body2);
    addBox(hips,1.1,0.7,0.2,0,0.85,0.5,violet);
    addSph(hips,0.16,0,0.9,0.62,eye);
    [-1,1].forEach(s=>{
      addSph(hips,0.48,s*0.95,1.35,0,body);
      const arm=new THREE.Group();arm.position.set(s*0.95,1.3,0);hips.add(arm);
      addBox(arm,0.42,1.15,0.46,0,-0.55,0,body2);
      addBox(arm,0.5,0.5,0.52,0,-1.3,0,body);
      const leg=new THREE.Group();leg.position.set(s*0.42,-0.05,0);hips.add(leg);
      addBox(leg,0.5,1.0,0.55,0,-0.5,0,body);
      addBox(leg,0.55,0.5,0.7,0,-1.2,0.08,body2);
      (g.userData.legs=g.userData.legs||[]).push(leg);
      (g.userData.arms=g.userData.arms||[]).push(arm);
      const horn=addCone(hips,0.14,0.75,s*0.52,2.05,0,mat(0x3b2d5c),6);
      horn.rotation.z=-s*0.55;
    });
    addBox(hips,0.72,0.66,0.68,0,1.95,0,body);
    addSph(hips,0.09,-0.17,2.0,0.35,eye);addSph(hips,0.09,0.17,2.0,0.35,eye);
    for(let i=-2;i<=2;i++){                                        // crown
      addCone(hips,0.11,0.5-Math.abs(i)*0.07,i*0.2,2.55,0,glowMat(0xfbbf24),5);
    }
    addCyl(hips,0.42,0.42,0.16,0,2.32,0,mat(0xb45309,0xf59e0b,0.4),12);
    headY=4.35;
  }else{ /* brute & default */
    hips.position.y=1.0;
    addBox(hips,0.85,0.95,0.6,0,0.5,0,body2);
    addBox(hips,0.6,0.4,0.12,0,0.62,0.32,violet);
    addBox(hips,0.46,0.44,0.46,0,1.2,0,body);
    addSph(hips,0.06,-0.11,1.24,0.24,eye);addSph(hips,0.06,0.11,1.24,0.24,eye);
    [-1,1].forEach(s=>{
      addCone(hips,0.09,0.42,s*0.3,1.5,0,mat(0x3b2d5c),5).rotation.z=-s*0.4;
      const arm=new THREE.Group();arm.position.set(s*0.55,0.9,0);hips.add(arm);
      addSph(arm,0.26,0,0,0,body);
      addBox(arm,0.26,0.85,0.3,0,-0.5,0,body2);
      addBox(arm,0.34,0.34,0.36,0,-1.05,0,body);
      (g.userData.arms=g.userData.arms||[]).push(arm);
      const leg=new THREE.Group();leg.position.set(s*0.24,-0.05,0);hips.add(leg);
      addBox(leg,0.3,0.62,0.34,0,-0.32,0,body);
      addBox(leg,0.32,0.4,0.44,0,-0.8,0.05,body2);
      (g.userData.legs=g.userData.legs||[]).push(leg);
    });
    headY=2.75;
  }
  if(k==='speeder'){g.scale.setScalar(0.8);addCone(hips,0.16,0.7,0,1.15,-0.3,glowMat(0xfacc15),5);}
  if(k==='armored'){g.scale.setScalar(1.18);addBox(hips,0.95,0.75,0.16,0,0.72,0.42,mat(0x64748b,0x38bdf8,0.35));}
  if(k==='healer'){addSph(hips,0.2,0,1.85,0,glowMat(0x34d399));addBox(hips,0.12,0.5,0.12,0,1.45,0.36,glowMat(0x34d399));addBox(hips,0.42,0.12,0.12,0,1.45,0.36,glowMat(0x34d399));}
  if(k==='swarm')g.scale.setScalar(0.62);
  if(k==='megatitan')g.scale.setScalar(1.45);
  g.userData.hips=hips;g.userData.headY=headY;g.userData.kind='enemy';g.userData.enemyKind=k;
  /* flash material */
  const main=hips.children.find(c=>c.isMesh);
  if(main&&main.material&&main.material.clone){
    main.material=main.material.clone();g.userData.flashMat=main.material;
  }
  return g;
}

/* animate a humanoid parts set */
function animateHumanoid(g,t,anim,speed,phase){
  if(g.userData.kind==='girlmodel'){
    const holder=g.userData.holder,ph0=phase||0;
    if(holder){
      holder.position.y=(g.userData.floatY||0)+Math.abs(Math.sin(t*2.2+ph0))*0.035;
      holder.rotation.y=Math.sin(t*0.7+ph0)*0.06;
      holder.rotation.z=Math.sin(t*1.6+ph0)*0.03;
    }
    const bn=g.userData.bones;
    if(bn){
      const strum=g.userData.strum||0;
      const sway=Math.sin(t*1.8+ph0);
      const rotBone=(name,ax,az)=>{const b=bn[name],r=g.userData.boneRest&&g.userData.boneRest[name];
        if(!b||!r)return;b.quaternion.copy(r);
        if(ax)b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),ax));
        if(az)b.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),az));};
      rotBone('spine',sway*0.05-strum*0.12,0);
      rotBone('chest',0,Math.sin(t*1.5+ph0)*0.05);
      rotBone('head',Math.sin(t*2.2+ph0)*0.04-strum*0.15,Math.sin(t*1.1+ph0)*0.07);
      /* guitar strumming: right forearm sweeps, upper arm follows */
      rotBone('armA_fore',Math.sin(t*22)*0.85*strum+sway*0.05,0);
      rotBone('armA_upper',Math.sin(t*22-0.7)*0.35*strum,0);
      rotBone('armB_fore',Math.sin(t*3.1+ph0)*0.06,0);
      rotBone('legA',Math.sin(t*1.7+ph0)*0.05,0);
      rotBone('legB',-Math.sin(t*1.7+ph0)*0.05,0);
    }
    if(g.userData.floaters)g.userData.floaters.forEach((c,i)=>{
      const a=c.userData.a+t*1.4;
      c.position.set(Math.cos(a)*0.62,1.05+Math.sin(t*2.4+i)*0.14,Math.sin(a)*0.62);
      c.rotation.y=t*2.4+i;c.rotation.x=t*1.3;
    });
    return;
  }
  const p=g.userData.p;if(!p)return;
  const ph=phase||0;
  let swing=0,freq=9,bob=0,armSwing=0;
  if(anim==='walk'){swing=0.62;freq=8.5;bob=0.045;armSwing=0.5;}
  else if(anim==='run'){swing=0.95;freq=12;bob=0.08;armSwing=0.85;}
  const s=Math.sin(t*freq+ph);
  p.legL.rotation.x=s*swing;p.legR.rotation.x=-s*swing;
  p.armL.rotation.x=-s*armSwing;p.armR.rotation.x=s*armSwing;
  p.armL.rotation.z=0.10;p.armR.rotation.z=-0.10;
  p.hips.position.y=(g.userData.hipY||0.98)+Math.abs(Math.cos(t*freq+ph))*bob;
  p.torso.rotation.x=anim==='run'?0.16:anim==='walk'?0.06:0;
  p.torso.rotation.y=s*swing*0.22;
  if(anim==='idle'||!anim){
    const br=Math.sin(t*1.9+ph);
    p.hips.position.y=(g.userData.hipY||0.98)+br*0.014;
    p.armL.rotation.x=br*0.05;p.armR.rotation.x=-br*0.05;
    p.legL.rotation.x=0;p.legR.rotation.x=0;
    p.torso.rotation.y=Math.sin(t*0.6+ph)*0.05;
    p.head.rotation.y=Math.sin(t*0.45+ph)*0.14;
  }else{
    p.head.rotation.y=0;
  }
  if(anim==='jump'){
    p.legL.rotation.x=0.55;p.legR.rotation.x=-0.35;
    p.armL.rotation.z=2.5;p.armR.rotation.z=-2.5;
    p.armL.rotation.x=0;p.armR.rotation.x=0;
    p.torso.rotation.x=0.1;
  }
  if(anim==='wave'){
    p.armR.rotation.z=-2.75;p.armR.rotation.x=0;
    p.armR.rotation.y=Math.sin(t*9)*0.45;
    p.head.rotation.z=Math.sin(t*4.5)*0.08;
  }else p.head.rotation.z=0;
  if(anim==='dance'){
    const b=Math.abs(Math.sin(t*7+ph));
    p.hips.position.y=(g.userData.hipY||0.98)+b*0.13;
    p.armL.rotation.z=2.2+Math.sin(t*7+ph)*0.7;
    p.armR.rotation.z=-2.2+Math.cos(t*7+ph)*0.7;
    p.legL.rotation.x=Math.sin(t*7+ph)*0.4;
    p.legR.rotation.x=-Math.sin(t*7+ph)*0.4;
    p.torso.rotation.y=Math.sin(t*3.5+ph)*0.4;
  }
  if(p.skirt)p.skirt.rotation.y=Math.sin(t*2.2+ph)*0.06+s*swing*0.12;
  if(g.userData.floaters)g.userData.floaters.forEach((c,i)=>{
    const a=c.userData.a+t*1.4;
    c.position.set(Math.cos(a)*0.72,1.15+Math.sin(t*2.4+i)*0.16,Math.sin(a)*0.72);
    c.rotation.y=t*2.4+i;c.rotation.x=t*1.3;
  });
  if(g.userData.ghosts)g.userData.ghosts.forEach((gh,i)=>{
    gh.material.opacity=0.10+0.09*Math.abs(Math.sin(t*7+i*2));
    gh.position.x=(i?-1:1)*(0.20+0.07*Math.sin(t*9+i));
  });
}

