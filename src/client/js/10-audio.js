/* ================= audio (WebAudio synth only) =================
   音の階層: 警告/クリア(大) > 撃破/報酬/クリティカル(中) >
   攻撃/着弾/UI(小・スロットルで連打でもうるさくならない)。
   BGMはbgmGain、SEはseGainを通り、どちらもmaster(全体音量)の下。 */
const AudioSys={ctx:null,master:null,bgmGain:null,seGain:null,bgmBase:0.32,
  step:0,nextT:0,timer:null,mode:null,noiseBuf:null};
function audioInit(){
  if(AudioSys.ctx){if(AudioSys.ctx.state==='suspended')AudioSys.ctx.resume();return;}
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  const ctx=AudioSys.ctx=new AC();
  /* Gentle glue compression: many simultaneous synth voices stop clipping
     into the harsh, cheap buzz they had without it. */
  const comp=ctx.createDynamicsCompressor();
  comp.threshold.value=-18;comp.knee.value=22;comp.ratio.value=5;
  comp.attack.value=0.004;comp.release.value=0.18;comp.connect(ctx.destination);
  AudioSys.master=ctx.createGain();AudioSys.master.connect(comp);
  AudioSys.bgmGain=ctx.createGain();AudioSys.bgmGain.connect(AudioSys.master);
  AudioSys.seGain=ctx.createGain();AudioSys.seGain.connect(AudioSys.master);
  applyVolume();startBgm(S.mode==='battle'?'battle':'lobby');
}
function vol01(v,fallback){
  const n=Number(v);
  return clamp(isFinite(n)?n:fallback,0,1);
}
function applyVolume(){
  const s=S.settings||{};
  /* 全体音量(volume)は従来互換。bgmVolume/seVolumeは未設定でも壊れない */
  if(AudioSys.master)AudioSys.master.gain.value=vol01(s.volume,0.7);
  AudioSys.bgmBase=0.32*vol01(s.bgmVolume??1,1);
  if(AudioSys.bgmGain)AudioSys.bgmGain.gain.value=AudioSys.bgmBase;
  if(AudioSys.seGain)AudioSys.seGain.gain.value=vol01(s.seVolume??1,1);
}
/* 重要演出の間だけBGMを少し下げてSEを通す */
function duckBgm(holdSec){
  if(!AudioSys.ctx||!AudioSys.bgmGain)return;
  const t=AudioSys.ctx.currentTime,g=AudioSys.bgmGain.gain,base=AudioSys.bgmBase;
  g.cancelScheduledValues(t);
  g.setValueAtTime(Math.max(g.value,0.0001),t);
  g.linearRampToValueAtTime(base*0.35,t+0.08);
  g.linearRampToValueAtTime(base,t+0.08+(holdSec||0.9));
}
function tone(freq,dur,type,vol,when,dest,slideTo){
  if(!AudioSys.ctx)return;
  const ctx=AudioSys.ctx,t=when||ctx.currentTime;
  const o=ctx.createOscillator(),g=ctx.createGain();
  o.type=type||'sine';o.frequency.setValueAtTime(freq,t);
  if(slideTo)o.frequency.exponentialRampToValueAtTime(Math.max(20,slideTo),t+dur);
  g.gain.setValueAtTime(vol||0.15,t);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g);g.connect(dest||AudioSys.seGain||AudioSys.master);
  o.start(t);o.stop(t+dur+0.02);
}
/* 爆発・撃破の芯になる短いノイズ(シンセ生成、外部音源なし) */
function noiseBurstAt(dur,vol,filterFreq,type,when,dest){
  if(!AudioSys.ctx)return;
  const ctx=AudioSys.ctx,t=when||ctx.currentTime;
  if(!AudioSys.noiseBuf){
    const len=Math.floor(ctx.sampleRate*0.5);
    AudioSys.noiseBuf=ctx.createBuffer(1,len,ctx.sampleRate);
    const d=AudioSys.noiseBuf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
  }
  const src=ctx.createBufferSource();src.buffer=AudioSys.noiseBuf;
  src.loop=true;src.playbackRate.value=0.9+Math.random()*0.25;
  const f=ctx.createBiquadFilter();f.type=type||'lowpass';f.frequency.value=filterFreq||500;
  const g=ctx.createGain();
  g.gain.setValueAtTime(vol||0.08,t);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  src.connect(f);f.connect(g);g.connect(dest||AudioSys.seGain||AudioSys.master);
  src.start(t);src.stop(t+dur+0.02);
}
function noiseBurst(dur,vol,filterFreq,type,when){
  if(!AudioSys.ctx)return;
  const ctx=AudioSys.ctx,t=when||ctx.currentTime;
  if(!AudioSys.noiseBuf){
    const len=Math.floor(ctx.sampleRate*0.5);
    AudioSys.noiseBuf=ctx.createBuffer(1,len,ctx.sampleRate);
    const d=AudioSys.noiseBuf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
  }
  const src=ctx.createBufferSource();src.buffer=AudioSys.noiseBuf;
  src.loop=true;src.playbackRate.value=0.7+Math.random()*0.5;
  const f=ctx.createBiquadFilter();f.type=type||'lowpass';f.frequency.value=filterFreq||500;
  const g=ctx.createGain();
  g.gain.setValueAtTime(vol||0.08,t);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  src.connect(f);f.connect(g);g.connect(AudioSys.seGain||AudioSys.master);
  src.start(t);src.stop(t+dur+0.02);
}
const BGM_PATTERNS={
  lobby:{bpm:92,wave:'triangle',bass:[110,0,130.81,0,98,0,146.83,0,110,0,130.81,0,164.81,0,146.83,0],
    arp:[440,523.25,659.25,523.25,392,493.88,587.33,493.88,440,523.25,659.25,783.99,659.25,587.33,523.25,493.88],
    pad:[220,261.63,329.63]},
  hub:{bpm:100,wave:'triangle',bass:[87.31,0,110,0,98,0,130.81,0,87.31,0,110,0,146.83,0,130.81,0],
    arp:[349.23,440,523.25,440,392,493.88,587.33,493.88,349.23,440,523.25,698.46,659.25,587.33,523.25,440],
    pad:[174.61,220,261.63]},
  run:{bpm:148,wave:'square',bass:[110,110,0,110,130.81,0,110,0,98,98,0,98,146.83,0,164.81,0],
    arp:[440,659.25,523.25,659.25,587.33,783.99,659.25,587.33,440,659.25,523.25,880,783.99,659.25,587.33,523.25],
    pad:[220,277.18,329.63]},
  arena:{bpm:140,wave:'sawtooth',bass:[73.42,0,73.42,110,73.42,0,98,0,65.41,0,65.41,98,110,0,130.81,0],
    arp:[293.66,440,349.23,440,392,587.33,493.88,392,261.63,392,329.63,392,440,523.25,659.25,523.25],
    pad:[146.83,220,293.66]},
  strike:{bpm:118,wave:'sawtooth',bass:[65.41,65.41,0,98,65.41,0,0,87.31,73.42,73.42,0,110,98,0,82.41,0],
    arp:[261.63,0,392,0,311.13,0,466.16,392,293.66,0,440,0,349.23,329.63,293.66,261.63],
    pad:[130.81,196,261.63]},
  battle:{bpm:132,wave:'sawtooth',bass:[82.41,82.41,0,82.41,98,0,82.41,0,73.42,73.42,0,73.42,110,0,98,0],
    arp:[329.63,392,493.88,392,329.63,392,587.33,493.88,293.66,349.23,440,349.23,493.88,440,392,329.63],
    pad:[164.81,196,246.94]},
};
function startBgm(mode){
  if(!AudioSys.ctx)return;
  AudioSys.mode=mode;AudioSys.step=0;AudioSys.nextT=AudioSys.ctx.currentTime+0.06;
  if(AudioSys.timer)clearInterval(AudioSys.timer);
  AudioSys.timer=setInterval(()=>{
    if(!S.settings.bgm){AudioSys.nextT=AudioSys.ctx.currentTime+0.06;return;} /* OFF中は基準を進め再開時の一斉発音を防ぐ */
    if(AudioSys.nextT<AudioSys.ctx.currentTime-0.25)AudioSys.nextT=AudioSys.ctx.currentTime+0.06;
    const pat=BGM_PATTERNS[AudioSys.mode]||BGM_PATTERNS.lobby;
    const spb=60/pat.bpm/2;
    while(AudioSys.nextT<AudioSys.ctx.currentTime+0.22){
      const i=AudioSys.step%16,t=AudioSys.nextT;
      if(pat.bass[i])tone(pat.bass[i],spb*0.95,'triangle',0.20,t,AudioSys.bgmGain);
      if(AudioSys.mode!=='lobby'&&AudioSys.mode!=='hub'){
        if(i%4===0)tone(120,0.13,'sine',0.16,t,AudioSys.bgmGain,44);      /* kick */
        if(i%4===2)noiseBurstAt(0.045,0.028,6500,'highpass',t,AudioSys.bgmGain); /* hat */
      }
      if(pat.arp[i])tone(pat.arp[i],spb*0.9,pat.wave,AudioSys.mode==='battle'?0.045:0.06,t,AudioSys.bgmGain);
      if(i===0)pat.pad.forEach(f=>tone(f,spb*16,'sine',0.035,t,AudioSys.bgmGain));
      AudioSys.step++;AudioSys.nextT+=spb;
    }
  },90);
}
/* SEスロットル: 種別ごとに最小間隔を持ち、同時多発で音が団子にならない */
const seLastAt={};
function seGate(key,interval){
  const t=now();
  if(seLastAt[key]!=null&&t-seLastAt[key]<interval)return false;
  seLastAt[key]=t;return true;
}
let lastShootSE=0; /* 互換用(旧参照が残っていても壊れない) */
const SE={
  ok(){return AudioSys.ctx&&S.settings.se;},
  /* --- UI: 小さく短く --- */
  click(){if(!this.ok()||!seGate('click',0.03))return;
    tone(1568,0.055,'triangle',0.045,null,null,1175);
    noiseBurst(0.025,0.016,4200,'bandpass');},
  tick(){if(this.ok()&&seGate('tick',0.03))tone(1760,0.04,'triangle',0.028,null,null,1568);},
  error(){if(this.ok()&&seGate('error',0.15))tone(196,0.2,'square',0.07,null,null,147);},
  jump(){if(this.ok())tone(300,0.16,'sine',0.05,null,null,620);},
  place(){if(this.ok()){tone(220,0.16,'triangle',0.13,null,null,110);
    tone(440,0.12,'sine',0.06,AudioSys.ctx.currentTime+0.05);}},
  /* --- 攻撃/着弾: 種別で読み分け、音量は控えめ+強めのスロットル --- */
  shoot(){if(!this.ok()||!seGate('shoot',0.09))return;lastShootSE=now();
    tone(1200+Math.random()*600,0.08,'square',0.028,null,null,300);},
  hit(){if(!this.ok()||!seGate('hit',0.07))return;lastShootSE=now();
    tone(700+Math.random()*300,0.05,'triangle',0.022,null,null,420);},
  /* kind: single/aoe/slow/chain/farm/sniper/shield */
  attack(kind){
    if(!this.ok())return;
    const t=AudioSys.ctx.currentTime;
    if(kind==='aoe'){if(seGate('aoe',0.16)){tone(150,0.22,'sawtooth',0.09,null,null,45);
      noiseBurst(0.2,0.07,420);}}
    else if(kind==='slow'){if(seGate('slow',0.14)){
      tone(1560,0.18,'sine',0.04,t,null,880);tone(2093,0.14,'sine',0.025,t+0.04,null,1318);}}
    else if(kind==='chain'){if(seGate('chain',0.12)){
      tone(2400+Math.random()*900,0.05,'square',0.032,t,null,900);
      tone(1800+Math.random()*700,0.05,'square',0.026,t+0.035,null,700);}}
    else if(kind==='farm'){this.coin();}
    else if(kind==='sniper'){if(seGate('sniper',0.12)){
      tone(1900,0.12,'sawtooth',0.04,t,null,240);noiseBurst(0.07,0.03,2600,'highpass');}}
    else if(kind==='shield'){if(seGate('shield',0.14)){
      tone(1046,0.14,'triangle',0.05,t,null,1568);tone(2093,0.1,'sine',0.03,t+0.02);}}
    else this.hit();
  },
  boom(){if(this.ok()&&seGate('boom',0.14)){
    tone(160,0.28,'sawtooth',0.11,null,null,40);noiseBurst(0.26,0.09,380);}},
  /* 強力攻撃(クリティカル/高レア/ボス級) */
  crit(){if(!this.ok()||!seGate('crit',0.12))return;const t=AudioSys.ctx.currentTime;
    tone(1560,0.12,'square',0.06,t,null,2400);tone(2340,0.18,'triangle',0.08,t+0.05);
    noiseBurst(0.1,0.035,3200,'highpass');},
  heavy(){if(!this.ok()||!seGate('heavy',0.25))return;const t=AudioSys.ctx.currentTime;
    tone(110,0.34,'sawtooth',0.13,t,null,38);noiseBurst(0.3,0.1,320);
    tone(880,0.16,'triangle',0.05,t+0.03,null,440);},
  /* --- 撃破: コンボが伸びるほど音程が上がる --- */
  kill(combo,big){
    if(!this.ok())return;
    if(big){this.heavy();const t=AudioSys.ctx.currentTime;
      [392,523.25,659.25].forEach((f,i)=>tone(f,0.3,'triangle',0.09,t+0.08+i*0.09));return;}
    if(!seGate('kill',0.055))return;
    const step=Math.min(12,Math.max(0,(combo||1)-1));
    const base=520*Math.pow(1.045,step);
    tone(base,0.13,'triangle',0.075,null,null,base*0.42);
    noiseBurst(0.07,0.028,900);
  },
  combo(n){if(!this.ok()||!seGate('combo',0.4))return;const t=AudioSys.ctx.currentTime;
    const root=n>=30?659.25:n>=20?587.33:n>=10?523.25:440;
    [1,1.25,1.5,2].forEach((m,i)=>tone(root*m,0.24,'triangle',0.085,t+i*0.07));},
  /* --- 報酬 --- */
  coin(){if(this.ok()&&seGate('coin',0.12)){
    tone(1320,0.08,'square',0.042);tone(1760,0.13,'square',0.042,AudioSys.ctx.currentTime+0.06);}},
  drop(){if(!this.ok())return;const t=AudioSys.ctx.currentTime;
    [1318.5,1760,2217].forEach((f,i)=>tone(f,0.22,'triangle',0.085,t+i*0.07));},
  gacha(){if(!this.ok())return;const t=AudioSys.ctx.currentTime;
    [523.25,659.25,783.99,1046.5,1318.5].forEach((f,i)=>tone(f,0.34,'triangle',0.11,t+i*0.1));},
  gachaHigh(){if(!this.ok())return;const t=AudioSys.ctx.currentTime;
    [523.25,659.25,783.99,1046.5,1318.5,1568,2093].forEach((f,i)=>tone(f,0.5,'triangle',0.12,t+i*0.12));
    tone(261.63,1.1,'sine',0.07,t+0.2);tone(392,1.1,'sine',0.06,t+0.2);},
  announce(){if(!this.ok())return;const t=AudioSys.ctx.currentTime;
    tone(784,0.3,'sine',0.13,t);tone(1046.5,0.45,'sine',0.13,t+0.16);},
  nearMiss(){if(!this.ok())return;const t=AudioSys.ctx.currentTime;
    for(let i=0;i<7;i++)tone(440*Math.pow(1.16,i),0.16,'sine',0.08,t+i*0.13);},
  /* --- 警告/危機: 一番大きく、ただし繰り返しは間隔を空ける --- */
  bossWarn(){if(!this.ok())return;duckBgm(1.6);const t=AudioSys.ctx.currentTime;
    [0,0.34,0.68].forEach(off=>{tone(98,0.3,'sawtooth',0.16,t+off,null,73);
      tone(196,0.3,'square',0.06,t+off,null,147);});},
  leak(){if(!this.ok()||!seGate('leak',0.3))return;duckBgm(0.7);
    const t=AudioSys.ctx.currentTime;
    tone(392,0.22,'square',0.11,t,null,262);tone(311,0.3,'square',0.11,t+0.14,null,196);
    noiseBurst(0.18,0.06,500);},
  crisis(){if(!this.ok()||!seGate('crisis',4.5))return;const t=AudioSys.ctx.currentTime;
    [0,0.22].forEach(off=>tone(880,0.16,'square',0.07,t+off,null,880));},
  /* --- Wave/ステージの節目 --- */
  waveStart(){if(!this.ok()||!seGate('waveStart',0.8))return;const t=AudioSys.ctx.currentTime;
    tone(392,0.18,'triangle',0.09,t);tone(587.33,0.26,'triangle',0.09,t+0.12);},
  waveClear(){if(!this.ok())return;duckBgm(1.0);const t=AudioSys.ctx.currentTime;
    [523.25,659.25,783.99,1046.5].forEach((f,i)=>tone(f,0.34,'triangle',0.11,t+i*0.11));
    tone(261.63,0.7,'sine',0.06,t);tone(392,0.7,'sine',0.05,t);},
  stageClear(){if(!this.ok())return;duckBgm(2.2);const t=AudioSys.ctx.currentTime;
    [523.25,659.25,783.99,1046.5,783.99,1046.5,1318.5].forEach((f,i)=>
      tone(f,i===6?0.9:0.34,'triangle',0.12,t+i*0.15));
    [261.63,329.63,392].forEach(f=>tone(f,1.4,'sine',0.055,t+0.3));
    noiseBurst(0.5,0.02,5200,'highpass',t+0.9);},
  gun(kind){if(!this.ok()||!seGate('gun',0.045))return;
    if(kind==='sniper'){noiseBurst(0.16,0.13,900,'bandpass');tone(160,0.16,'sawtooth',0.09,null,null,50);}
    else if(kind==='shotgun'){noiseBurst(0.14,0.12,650,'bandpass');tone(130,0.13,'square',0.08,null,null,55);}
    else if(kind==='smg'){noiseBurst(0.05,0.055,2400,'bandpass');tone(300,0.04,'square',0.035,null,null,140);}
    else{noiseBurst(0.09,0.09,1800,'bandpass');tone(220,0.07,'square',0.05,null,null,90);}},
  hitmark(head){if(!this.ok()||!seGate('hitmark',0.05))return;
    if(head){tone(2093,0.1,'square',0.07);tone(2637,0.14,'triangle',0.08,AudioSys.ctx.currentTime+0.05);}
    else tone(1568,0.05,'square',0.045);},
  killCombo(n){if(!this.ok())return;const t=AudioSys.ctx.currentTime;
    const root=523.25*Math.pow(1.122,Math.min(6,(n||1)-1));
    [1,1.25,1.5].forEach((m,i)=>tone(root*m,0.22,'triangle',0.1,t+i*0.07));},
  coinCombo(n){if(!this.ok()||!seGate('coinCombo',0.06))return;
    const base=1046.5*Math.pow(1.059,Math.min(16,n||0));
    tone(base,0.07,'square',0.04);tone(base*1.335,0.11,'square',0.04,AudioSys.ctx.currentTime+0.05);},
  whoosh(){if(this.ok()&&seGate('whoosh',0.15))noiseBurst(0.22,0.05,1400,'bandpass');},
  dash(){if(this.ok()&&seGate('dash',0.2)){noiseBurst(0.28,0.07,900,'bandpass');
    tone(392,0.2,'sine',0.05,null,null,784);}},
  slide(){if(this.ok()&&seGate('slide',0.2))noiseBurst(0.35,0.045,500,'lowpass');},
  reload(){if(!this.ok())return;const t=AudioSys.ctx.currentTime;tone(500,0.06,'square',0.05,t,null,300);tone(700,0.06,'square',0.05,t+0.18,null,900);},
  hurt(){if(this.ok()&&seGate('hurt',0.2))tone(180,0.16,'sawtooth',0.09,null,null,90);},
  victory(){if(!this.ok())return;duckBgm(2);const t=AudioSys.ctx.currentTime;[523.25,659.25,783.99,1046.5].forEach((f,i)=>tone(f,0.4,'triangle',0.12,t+i*0.13));},
  defeat(){if(!this.ok())return;duckBgm(1.8);const t=AudioSys.ctx.currentTime;
    [392,329.63,261.63,196].forEach((f,i)=>tone(f,0.5,'triangle',0.11,t+i*0.24));
    tone(98,1.2,'sine',0.09,t+0.5,null,65);},
};
document.addEventListener('pointerdown',audioInit);
document.addEventListener('keydown',audioInit);
