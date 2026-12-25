/* ================= audio (WebAudio synth only) ================= */
const AudioSys={ctx:null,master:null,bgmGain:null,step:0,nextT:0,timer:null,mode:null};
function audioInit(){
  if(AudioSys.ctx){if(AudioSys.ctx.state==='suspended')AudioSys.ctx.resume();return;}
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  const ctx=AudioSys.ctx=new AC();
  AudioSys.master=ctx.createGain();AudioSys.master.connect(ctx.destination);
  AudioSys.bgmGain=ctx.createGain();AudioSys.bgmGain.gain.value=0.32;AudioSys.bgmGain.connect(AudioSys.master);
  applyVolume();startBgm(S.mode==='battle'?'battle':'lobby');
}
function applyVolume(){if(AudioSys.master)AudioSys.master.gain.value=S.settings.volume;}
function tone(freq,dur,type,vol,when,dest,slideTo){
  if(!AudioSys.ctx)return;
  const ctx=AudioSys.ctx,t=when||ctx.currentTime;
  const o=ctx.createOscillator(),g=ctx.createGain();
  o.type=type||'sine';o.frequency.setValueAtTime(freq,t);
  if(slideTo)o.frequency.exponentialRampToValueAtTime(Math.max(20,slideTo),t+dur);
  g.gain.setValueAtTime(vol||0.15,t);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g);g.connect(dest||AudioSys.master);
  o.start(t);o.stop(t+dur+0.02);
}
const BGM_PATTERNS={
  lobby:{bpm:92,wave:'triangle',bass:[110,0,130.81,0,98,0,146.83,0,110,0,130.81,0,164.81,0,146.83,0],
    arp:[440,523.25,659.25,523.25,392,493.88,587.33,493.88,440,523.25,659.25,783.99,659.25,587.33,523.25,493.88],
    pad:[220,261.63,329.63]},
  battle:{bpm:132,wave:'sawtooth',bass:[82.41,82.41,0,82.41,98,0,82.41,0,73.42,73.42,0,73.42,110,0,98,0],
    arp:[329.63,392,493.88,392,329.63,392,587.33,493.88,293.66,349.23,440,349.23,493.88,440,392,329.63],
    pad:[164.81,196,246.94]},
};
function startBgm(mode){
  if(!AudioSys.ctx)return;
  AudioSys.mode=mode;AudioSys.step=0;AudioSys.nextT=AudioSys.ctx.currentTime+0.06;
  if(AudioSys.timer)clearInterval(AudioSys.timer);
  AudioSys.timer=setInterval(()=>{
    if(!S.settings.bgm)return;
    const pat=BGM_PATTERNS[AudioSys.mode]||BGM_PATTERNS.lobby;
    const spb=60/pat.bpm/2;
    while(AudioSys.nextT<AudioSys.ctx.currentTime+0.22){
      const i=AudioSys.step%16,t=AudioSys.nextT;
      if(pat.bass[i])tone(pat.bass[i],spb*0.95,'triangle',0.20,t,AudioSys.bgmGain);
      if(pat.arp[i])tone(pat.arp[i],spb*0.9,pat.wave,AudioSys.mode==='battle'?0.045:0.06,t,AudioSys.bgmGain);
      if(i===0)pat.pad.forEach(f=>tone(f,spb*16,'sine',0.035,t,AudioSys.bgmGain));
      AudioSys.step++;AudioSys.nextT+=spb;
    }
  },90);
}
let lastShootSE=0;
const SE={
  ok(){return AudioSys.ctx&&S.settings.se;},
  click(){if(this.ok())tone(880,0.07,'square',0.05);},
  shoot(){if(!this.ok())return;const t=now();if(t-lastShootSE<0.09)return;lastShootSE=t;
    tone(1200+Math.random()*600,0.09,'square',0.035,null,null,300);},
  boom(){if(this.ok())tone(160,0.28,'sawtooth',0.12,null,null,40);},
  kill(){if(this.ok())tone(520,0.14,'triangle',0.09,null,null,180);},
  coin(){if(this.ok()){tone(1320,0.09,'square',0.05);tone(1760,0.14,'square',0.05,AudioSys.ctx.currentTime+0.07);}},
  place(){if(this.ok())tone(220,0.16,'triangle',0.14,null,null,110);},
  gacha(){if(!this.ok())return;const t=AudioSys.ctx.currentTime;
    [523.25,659.25,783.99,1046.5,1318.5].forEach((f,i)=>tone(f,0.34,'triangle',0.11,t+i*0.1));},
  announce(){if(!this.ok())return;const t=AudioSys.ctx.currentTime;
    tone(784,0.3,'sine',0.14,t);tone(1046.5,0.45,'sine',0.14,t+0.16);},
  error(){if(this.ok())tone(196,0.22,'square',0.08,null,null,147);},
  jump(){if(this.ok())tone(300,0.16,'sine',0.06,null,null,620);},
};
document.addEventListener('pointerdown',audioInit);
document.addEventListener('keydown',audioInit);

