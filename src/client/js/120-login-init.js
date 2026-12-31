/* ================= login wiring ================= */
let loginTab='login';
function setLoginTab(tab){
  loginTab=tab;
  $('tabLogin').classList.toggle('on',tab==='login');
  $('tabRegister').classList.toggle('on',tab==='register');
  $('dispNameRow').classList.toggle('hidden',tab!=='register');
  $('loginGo').textContent=tab==='register'?'新規登録してプレイ':'ログイン';
  $('loginErr').textContent='';
}
$('tabLogin').onclick=()=>setLoginTab('login');
$('tabRegister').onclick=()=>setLoginTab('register');
function authError(msg){
  $('loginErr').textContent=msg||'認証に失敗しました';
  SE.error();
}
$('loginGo').onclick=()=>{
  audioInit();
  const id=$('loginId').value.trim(),password=$('loginPw').value;
  if(!id||!password){authError('IDとパスワードを入力してください');return;}
  localStorage.setItem('neonLoginId',id);
  $('loginGo').disabled=true;
  const payload=loginTab==='register'
    ?{id:id,password:password,displayName:$('loginName').value.trim()||id,tabId:tabId()}
    :{id:id,password:password,tabId:tabId()};
  emitCb(loginTab==='register'?'register':'login',payload).then(res=>{
    $('loginGo').disabled=false;
    if(res&&res.ok)onAuth(res);
    else authError(res&&res.error);
  });
};
$('guestGo').onclick=()=>{
  audioInit();
  const name=$('loginName').value.trim();
  $('guestGo').disabled=true;
  emitCb('guest',{displayName:name||undefined,tabId:tabId()}).then(res=>{
    $('guestGo').disabled=false;
    if(res&&res.ok)onAuth(res);
    else authError(res&&res.error);
  });
};
['loginId','loginPw','loginName'].forEach(id=>{
  $(id).addEventListener('keydown',e=>{
    if(e.code==='Enter')$('loginGo').click();
    e.stopPropagation();
  });
});
$('loginId').value=localStorage.getItem('neonLoginId')||'';

/* ================= init ================= */
applyQuality();
onResize();
buildLobby();
setPlayerMesh(null,'YOU',false);
if(player.mesh)player.mesh.visible=false;
camera.position.set(24,13,26);
camera.lookAt(0,3.5,-4);
window.addEventListener('online',()=>{
  if(!S.socket)return;
  if(!S.socket.connected)S.socket.connect();else pingCheck();
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden||!S.socket)return;
  if(!S.socket.connected)S.socket.connect();else pingCheck();
});
setInterval(()=>{if(!document.hidden)pingCheck();},20000);
connect();
loop();

/* ===== 忍者AdMax表示制御 =====
   ログイン画面かNEON HUBが見えている時だけ広告を表示する。
   ロビー/バトル/各ゲーム中は非表示にして操作を塞がない。 */
(function(){
  const ad=$('adBox'),login=$('loginScr'),hub=$('hubScr');
  if(!ad||!login||!hub)return;
  function syncAd(){
    const loginOn=!login.classList.contains('hidden');
    const hubOn=!hub.classList.contains('hidden');
    document.body.classList.toggle('adOff',!(loginOn||hubOn));
    /* ログイン画面(z40)の上、パネル(z30)より下になるよう切り替える */
    ad.style.zIndex=loginOn?'41':'29';
  }
  const mo=new MutationObserver(syncAd);
  mo.observe(login,{attributes:true,attributeFilter:['class']});
  mo.observe(hub,{attributes:true,attributeFilter:['class']});
  syncAd();
})();
