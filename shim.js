/* Склад: отдельная версия. Даёт странице тот же window.claude.use(...), что и в Claude,
   но на своей базе Firebase (Firestore + вход через Google). Код страницы не меняется. */
(function(){
"use strict";
const cfg=window.SKLAD_FIREBASE_CONFIG;
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let resolveReady;const ready=new Promise(r=>resolveReady=r);
window.claude={use:async name=>{const api=await ready;return api?api[name]||null:null;}};

if('serviceWorker' in navigator){
  const hadCtl=!!navigator.serviceWorker.controller;let reloaded=false;
  /* новая версия программы подхватывается сама: страница один раз перезагружается */
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadCtl&&!reloaded){reloaded=true;location.reload();}});
  window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{setInterval(()=>r.update().catch(()=>{}),30*60*1000);}).catch(()=>{}));
}

let gateGen=0;
function gate(html){gateGen++;try{document.documentElement.classList.remove('sa-in');}catch(e){}let g=$('auth-gate');if(!g){g=document.createElement('div');g.id='auth-gate';g.setAttribute('data-noman','');document.body.appendChild(g);}g.innerHTML='<div class="ag-card">'+html+'</div>';g.hidden=false;return g;}
function ungate(){const g=$('auth-gate');if(g)g.hidden=true;try{document.documentElement.classList.add('sa-in');}catch(e){}}
/* программа сообщает, что уже спрятала недоступные разделы; только тогда убираем «Загрузка…» */
let appReadyR;const appReady=new Promise(r=>appReadyR=r);window.SKLAD_APP_READY=()=>appReadyR();

if(!cfg||!cfg.apiKey){document.addEventListener('DOMContentLoaded',()=>gate('<h2>Склад</h2><p>Программа ещё не подключена к базе. Нет файла настроек Firebase.</p>'));resolveReady(null);return;}

firebase.initializeApp(cfg);
const auth=firebase.auth();
const fs=firebase.firestore();
try{fs.settings({ignoreUndefinedProperties:true,merge:true});}catch(e){}
try{fs.enablePersistence({synchronizeTabs:true}).catch(()=>{});}catch(e){}
/* ---- работа без интернета: записи сразу сохраняются на устройстве и уходят сами, когда появится связь ---- */
function netNote(html,cls,ms){let b=document.getElementById('net-note');if(!b){b=document.createElement('div');b.id='net-note';b.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:12px;z-index:99998;max-width:92vw;padding:8px 14px;border-radius:10px;font:14px/1.35 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.3)';document.body.appendChild(b);}
  b.innerHTML=html;b.style.background=cls==='bad'?'#b3261e':cls==='ok'?'#2b7a4b':'#5b4a00';b.style.color='#fff';b.hidden=!html;clearTimeout(b._t);if(ms)b._t=setTimeout(()=>{b.hidden=true;},ms);}
window.SKLAD_NET_NOTE=netNote;
function offOn(){if(navigator.onLine){netNote('');try{fs.waitForPendingWrites().then(()=>{if(window.__offWrites){window.__offWrites=0;netNote('✓ Связь есть. Всё, что записали без интернета, отправлено.','ok',5000);}}).catch(()=>{});}catch(e){}}
  else netNote('📴 Нет интернета. Можно работать дальше: всё сохранится на этом устройстве и отправится само, когда связь появится.','',0);}
window.addEventListener('online',offOn);window.addEventListener('offline',offOn);document.addEventListener('DOMContentLoaded',()=>{if(!navigator.onLine)offOn();});
const wDone=p=>{const off=!navigator.onLine;if(off)window.__offWrites=(window.__offWrites||0)+1;
  p.catch(e=>{const c=String(e&&e.code||'');netNote('⚠️ Запись не сохранилась'+(/permission/.test(c)?': нет прав на это действие.':'. '+(e&&e.message||''))+' <a href="#" onclick="this.parentElement.hidden=true;return false" style="color:#fff">✕</a>','bad',12000);});
  /* без связи не ждём сервера: на устройстве уже сохранено */
  return Promise.race([p,new Promise(r=>setTimeout(r,off?250:10000))]);};
try{const FD=firebase.firestore.DocumentReference.prototype,FC=firebase.firestore.CollectionReference.prototype;
  for(const m of ['set','update','delete']){const o=FD[m];if(o)FD[m]=function(...a){return wDone(o.apply(this,a));};}
  const oAdd=FC.add;
  if(oAdd)FC.add=function(d){if(navigator.onLine)return oAdd.call(this,d);const ref=this.doc();return FD.set.call(ref,d).then(()=>ref);};
}catch(e){}

const lower=s=>String(s||'').trim().toLowerCase();
const ACC=fs.doc('access/main');
const KICK=fs.doc('config/kick');
/* выход на всех устройствах и удаление аккаунтов (config/kick: all — все, u — один человек, del — удалённые аккаунты) */
const tms=v=>v&&v.toMillis?v.toMillis():v?Date.parse(v)||0:0;
async function selfDestruct(u){accsForget(u.email);gate('<h2>Аккаунт удалён</h2><p>Этот аккаунт удалён владельцем программы. Войти в него больше нельзя.</p>');
  try{const ps=await fs.doc('people/'+u.uid).get();const un=ps.exists&&ps.data().uname;if(un)await fs.doc('unames/'+un).delete().catch(()=>{});}catch(e){}
  await fs.doc('people/'+u.uid).delete().catch(()=>{});await fs.doc('push/'+u.uid).delete().catch(()=>{});
  try{await u.delete();}catch(e){}try{await auth.signOut();}catch(e){}
  gate('<h2>Аккаунт удалён</h2><p>Этот аккаунт удалён владельцем программы. Войти в него больше нельзя.</p>');}
function watchKick(u,email){KICK.onSnapshot(s=>{if(!s.exists||s.metadata.hasPendingWrites)return;const k=s.data()||{};const cu=auth.currentUser;if(!cu)return;
  if(k.del&&k.del[email]){selfDestruct(cu);return;}
  const li=Date.parse(cu.metadata&&cu.metadata.lastSignInTime)||0;
  const a=k.all||{};const all=tms(a.at)>li&&a.except!==cu.uid&&role!=='owner';const one=tms((k.u||{})[cu.uid])>li&&role!=='owner';
  if(all||one){gate('<h2>Выход</h2><p>Вас вышли из программы на всех устройствах. Войдите снова.</p>');setTimeout(()=>auth.signOut(),1200);}},()=>{});}
function canKick(){if(role==='owner')return true;const a=access||{};const k=Object.keys(a.perms||{}).find(x=>lower(x)===lower(me&&me.email));return !!(k&&a.perms[k].kick==='edit');}
let UIDS={},UNS={};
function devsHtml(L){const D={};L.forEach(p=>Object.entries(p.devs||{}).forEach(([id,v])=>{const d=D[id]||(D[id]={n:v.n||'устройство',at:'',acc:[]});if((v.at||'')>d.at){d.at=v.at||'';d.n=v.n||d.n;}d.acc.push(p.name||p.email);}));
  const ids=Object.keys(D).sort((a,b)=>D[b].at.localeCompare(D[a].at));const pc=L.filter(p=>Object.keys(p.devs||{}).length).length;
  return '<details class="sa-person" style="display:block"'+(ids.length?' open':'')+'><summary style="cursor:pointer"><b>📟 Устройства: '+ids.length+'</b> <small class="muted">(аккаунтов на них: '+pc+')</small></summary>'+
    (ids.length?ids.map(id=>'<div style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-top:1px solid var(--line,#eee)"><span style="font-size:20px">'+DEV_ICON(D[id].n)+'</span><span style="flex:1"><b>'+esc(D[id].n)+'</b>'+(id===devId()?' <small class="muted">(это устройство)</small>':'')+'<br><small>'+D[id].acc.map(esc).join(', ')+'</small></span><small class="muted">'+esc(agoRu(D[id].at))+'</small></div>').join('')
      :'<p class="muted" style="font-size:13px">Пока пусто: устройство появится здесь, когда человек откроет обновлённую программу.</p>')+
    '<p class="muted" style="font-size:12px;margin-top:6px">Время показывает, когда аккаунт последний раз открывали на этом устройстве. Название устройства человек может задать в своём профиле.</p></details>';}
function openAccounts(){let d=$('sa-access');if(!d){d=document.createElement('div');d.id='sa-access';d.setAttribute('data-noman','');document.body.appendChild(d);}
  const own=role==='owner';const myE=lower(me.email);
  fs.collection('people').get().then(q=>{const L=[];q.forEach(x=>{const v=x.data();if(v.email)L.push({uid:x.id,email:lower(v.email),name:v.name||'',uname:v.uname||'',devs:v.devs||{}});});
    KICK.get().then(ks=>{const k=ks.exists?ks.data():{};const del=Object.keys(k.del||{});
      L.sort((a,b)=>String(a.name).localeCompare(String(b.name),'ru'));
      const S2=(id,txt,cls)=>'<button type="button" class="'+(cls||'ghost')+' sa-b" '+id+'>'+txt+'</button>';
      d.innerHTML='<div class="ag-card" style="max-width:560px;text-align:left"><div class="panel-head" style="margin-bottom:8px"><h2>Аккаунты</h2><button type="button" class="link" id="sa-x">Закрыть</button></div>'+
        '<p class="muted" style="margin:0 0 10px;font-size:13px"><b>Выйти</b> — человека выкинет из программы на всех его телефонах и компьютерах, пароль не меняется, он может войти снова. '+(own?'<b>Удалить аккаунт</b> — учётная запись и все права удаляются полностью, войти в неё больше нельзя.':'')+'</p>'+
        devsHtml(L.filter(x=>!del.includes(x.email)))+
        '<p>'+S2('id="sa-kall"','🚪 Выйти на всех устройствах у всех (кроме меня)','primary')+'</p><p class="err" id="sa-kerr" hidden></p>'+
        L.filter(x=>x.uid!==me.uid&&!del.includes(x.email)).map(x=>'<div class="sa-person" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:160px"><b>'+esc(x.name||'без имени')+'</b><br><small class="muted" style="word-break:break-all">'+esc(x.email)+'</small>'+(Object.keys(x.devs).length?'<br><small class="muted">'+Object.values(x.devs).map(v=>DEV_ICON(v.n||'')+' '+esc(v.n||'')).join(', ')+'</small>':'')+'</span>'+
          (lower(access&&access.owner)===x.email?'<small class="muted">владелец</small>':S2('data-k1="'+esc(x.uid)+'"','Выйти')+(own?S2('data-kdel="'+esc(x.uid)+'" data-em="'+esc(x.email)+'" data-un="'+esc(x.uname)+'"','Удалить аккаунт','ghost del'):''))+'</div>').join('')+
        (own&&del.length?'<h3 style="margin:16px 0 6px">Удалённые аккаунты</h3>'+del.map(e=>'<div class="sa-person" style="display:flex;gap:8px;align-items:center"><span style="flex:1;word-break:break-all">'+esc(e)+'</span>'+S2('data-kback="'+esc(e)+'"','Вернуть')+'</div>').join('')+'<p class="muted" style="font-size:12px">«Вернуть» разрешает снова создать аккаунт с этой почтой (права нужно будет дать заново).</p>':'')+'</div>';
      d.hidden=false;const err=m=>{const e=$('sa-kerr');e.textContent=m||'';e.hidden=!m;};
      const two=(b,fn)=>{if(!b.classList.contains('confirm')){b.dataset.t0=b.textContent;b.classList.add('confirm');b.style.background='#c62828';b.style.color='#fff';b.textContent='Точно? Нажмите ещё раз';setTimeout(()=>{if(b.isConnected&&b.classList.contains('confirm')){b.classList.remove('confirm');b.style.background='';b.style.color='';b.textContent=b.dataset.t0;}},6000);return;}fn();};
      $('sa-x').onclick=()=>{d.hidden=true;};
      $('sa-kall').onclick=e=>two(e.currentTarget,async()=>{try{await KICK.set({all:{at:firebase.firestore.FieldValue.serverTimestamp(),by:me.uid,except:me.uid}},{merge:true});err('');e.target.textContent='Готово: все вышли (кроме вас)';}catch(x){err('Не удалось: '+(x.code||x.message)+'. Обновите правила базы в Firebase.');}});
      d.querySelectorAll('[data-k1]').forEach(b=>b.onclick=()=>two(b,async()=>{try{await KICK.set({u:{[b.dataset.k1]:firebase.firestore.FieldValue.serverTimestamp()}},{merge:true});b.textContent='Вышел';b.disabled=true;}catch(x){err('Не удалось: '+(x.code||x.message)+'. Обновите правила базы в Firebase.');}}));
      d.querySelectorAll('[data-kdel]').forEach(b=>b.onclick=()=>two(b,async()=>{const e=b.dataset.em,uid=b.dataset.kdel;
        try{const a=access||{};const pr={...(a.perms||{})};for(const k of Object.keys(pr))if(lower(k)===e)delete pr[k];
          const ed=(a.editors||[]).filter(x=>lower(x)!==e),vw=(a.viewers||[]).filter(x=>lower(x)!==e);
          await ACC.update({editors:ed,viewers:vw,perms:pr});access={...a,editors:ed,viewers:vw,perms:pr};
          await KICK.set({del:{[e]:new Date().toISOString()},u:{[uid]:firebase.firestore.FieldValue.serverTimestamp()}},{merge:true});
          if(b.dataset.un)await fs.doc('unames/'+b.dataset.un).delete().catch(()=>{});
          await fs.doc('people/'+uid).delete().catch(()=>{});await fs.doc('push/'+uid).delete().catch(()=>{});
          openAccounts();}catch(x){err('Не удалось: '+(x.code||x.message)+'. Обновите правила базы в Firebase.');}}));
      d.querySelectorAll('[data-kback]').forEach(b=>b.onclick=async()=>{try{await KICK.update(new firebase.firestore.FieldPath('del',b.dataset.kback),firebase.firestore.FieldValue.delete());}catch(y){err('Не удалось: '+(y.code||y.message));return;}openAccounts();});
    });}).catch(e=>{d.innerHTML='<div class="ag-card"><p>Не удалось загрузить: '+esc(e.code||e.message)+'</p><button type="button" class="ghost" onclick="this.closest(\'#sa-access\').hidden=true">Закрыть</button></div>';d.hidden=false;});}
let me=null,role='none',access=null;

function roleOf(a,email){
  if(!a)return 'none';
  if(lower(a.owner)===email)return 'owner';
  if((a.editors||[]).map(lower).includes(email))return 'editor';
  if((a.viewers||[]).map(lower).includes(email))return 'viewer';
  if(Object.keys(a.perms||{}).map(lower).includes(email))return 'custom:'+JSON.stringify(a.perms[Object.keys(a.perms).find(k=>lower(k)===email)]);
  return 'none';
}
const ROLE_RU={owner:'владелец',editor:'может вносить',viewer:'только просмотр'};

function signIn(){
  const p=new firebase.auth.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});
  return auth.signInWithPopup(p).catch(e=>{
    if(e&&(e.code==='auth/popup-blocked'||e.code==='auth/operation-not-supported-in-this-environment'))return auth.signInWithRedirect(p);
    if(e&&e.code!=='auth/popup-closed-by-user'&&e.code!=='auth/cancelled-popup-request')alert('Не удалось войти: '+(e.message||e.code));
  });
}
/* ---- вход: имя пользователя + пароль (почта подставляется сама), первый вход = создание учётной записи ---- */
const UN=fs.collection('unames');
const unKey=n=>lower(n).replace(/\s+/g,' ');
const AERR={'auth/invalid-credential':'Неверное имя пользователя или пароль.','auth/wrong-password':'Неверный пароль.','auth/user-not-found':'Неверное имя пользователя или пароль.',
  'auth/too-many-requests':'Слишком много попыток. Подождите несколько минут.','auth/weak-password':'Пароль слишком короткий: нужно не меньше 6 знаков.',
  'auth/invalid-email':'Почта написана с ошибкой.','auth/network-request-failed':'Нет интернета.','auth/operation-not-allowed':'Вход по паролю ещё не включён в Firebase (владелец включает его один раз).'};
const aerr=e=>AERR[e&&e.code]||('Не получилось: '+((e&&(e.message||e.code))||e));
function fld2(id,label,type,ph){const pw=type==='password';return '<label class="fld" style="text-align:left"><span>'+label+'</span>'+(pw?'<span class="ag-pw">':'')+'<input id="'+id+'" type="'+(type||'text')+'" autocomplete="'+(pw?'current-password':'username')+'"'+(ph?' placeholder="'+ph+'"':'')+'>'+(pw?'<button type="button" class="ag-eye" data-eye="'+id+'" title="Показать пароль" aria-label="Показать пароль">👁</button></span>':'')+'</label>';}
document.addEventListener('click',e=>{const b=e.target.closest('[data-eye]');if(!b)return;e.preventDefault();const i=$(b.dataset.eye);if(!i)return;const show=i.type==='password';i.type=show?'text':'password';b.textContent=show?'🙈':'👁';b.title=show?'Скрыть пароль':'Показать пароль';});
function showLogin(msg){
  const sv=accsGet();
  const g=gate('<h2>Общий учёт</h2>'+(sv.length?'<p class="muted" style="font-size:13px;margin:0">Аккаунты на этом устройстве: нажмите свой и введите пароль.</p>'+accsListHtml('')+'<button type="button" class="link" id="ag-other" style="justify-self:center">＋ Другой аккаунт</button>':'')+
    '<form id="ag-f" style="display:grid;gap:10px;margin:10px 0">'+fld2('ag-u','Имя пользователя или почта')+fld2('ag-p','Пароль','password')+
    '<p class="err" id="ag-err"'+(msg?'':' hidden')+'>'+esc(msg||'')+'</p><button type="submit" class="primary">Войти</button></form>'+
    '<p style="margin:8px 0"><button type="button" class="ghost" id="ag-reg">Создать аккаунт</button></p>'+
    '<p style="margin:8px 0"><button type="button" class="link" id="ag-forgot">Забыли пароль?</button></p>');
  const err=m=>{const e=g.querySelector('#ag-err');e.textContent=m||'';e.hidden=!m;};
  g.querySelector('#ag-reg').onclick=()=>showRegister();
  g.querySelectorAll('[data-acc]').forEach(b=>b.onclick=()=>{g.querySelectorAll('.sa-acc').forEach(x=>x.classList.toggle('cur',x.contains(b)));g.querySelector('#ag-u').value=b.dataset.acc;g.querySelector('#ag-p').value='';err('');g.querySelector('#ag-p').focus();});
  g.querySelectorAll('[data-acc-x]').forEach(b=>b.onclick=()=>{accsForget(b.dataset.accX);showLogin();});
  const ao=g.querySelector('#ag-other');if(ao)ao.onclick=()=>{g.querySelectorAll('.sa-acc').forEach(x=>x.classList.remove('cur'));g.querySelector('#ag-u').value='';g.querySelector('#ag-p').value='';err('');g.querySelector('#ag-u').focus();};
  const toEmail=acToEmail;
  g.querySelector('#ag-forgot').onclick=async()=>{const u=g.querySelector('#ag-u').value.trim();if(!u){err('Впишите имя пользователя или почту и нажмите «Забыли пароль?» ещё раз. Ссылка для нового пароля придёт на вашу почту.');return;}
    try{const em=await toEmail(u);if(!em){err('Такого имени пользователя нет.');return;}await auth.sendPasswordResetEmail(em);err('Письмо для смены пароля отправлено на почту '+maskMail(em)+'.');return;
      const s={data:()=>({email:em})};await auth.sendPasswordResetEmail(s.data().email);err('Письмо для смены пароля отправлено на почту '+maskMail(s.data().email)+'.');}catch(e){err(aerr(e));}};
  g.querySelector('#ag-f').onsubmit=async e=>{e.preventDefault();const u=g.querySelector('#ag-u').value.trim(),pw=g.querySelector('#ag-p').value;
    if(!u||!pw){err('Впишите имя пользователя и пароль.');return;}
    try{const em=await toEmail(u);if(!em){err('Неверное имя пользователя или пароль.');return;}await auth.signInWithEmailAndPassword(em,pw);}
    catch(x){err(aerr(x));}};
}
function maskMail(m){const [a,b]=String(m).split('@');return (a||'').slice(0,2)+'***@'+(b||'');}
/* ---- несколько аккаунтов на одном устройстве: список (почта, имя, фото) хранится только здесь, пароли не хранятся ---- */
const ACCS_K='sa.accs';
function accsGet(){try{const a=JSON.parse(localStorage.getItem(ACCS_K)||'[]');return Array.isArray(a)?a.filter(x=>x&&x.email):[];}catch(e){return [];}}
function accsSet(a){try{localStorage.setItem(ACCS_K,JSON.stringify(a.slice(0,10)));}catch(e){}}
function accsRemember(email,name,ava){email=lower(email);if(!email)return;const a=accsGet();const i=a.findIndex(x=>x.email===email);
  const r={email,name:name||(i>=0?a[i].name:'')||'',ava:(ava&&ava.length<60000)?ava:''};if(i>=0)a[i]=r;else a.push(r);accsSet(a);}
function accsForget(email){accsSet(accsGet().filter(x=>x.email!==lower(email)));}
async function acToEmail(v){v=String(v||'').trim();if(v.includes('@'))return lower(v);const s=await UN.doc(unKey(v)).get();return s.exists?s.data().email:'';}
function accsListHtml(cur){const a=accsGet();if(!a.length)return '';
  return '<div class="sa-accs">'+a.map(x=>'<div class="sa-acc'+(x.email===cur?' cur':'')+'"><button type="button" class="sa-acc-pick" data-acc="'+esc(x.email)+'">'+avaHtml({name:x.name||x.email,ava:x.ava},34)+
    '<span><b>'+esc(x.name||x.email.split('@')[0])+'</b><small>'+(x.email===cur?'сейчас открыт':esc(maskMail(x.email)))+'</small></span></button>'+
    (x.email===cur?'':'<button type="button" class="sa-acc-x" data-acc-x="'+esc(x.email)+'" title="Убрать из списка на этом устройстве" aria-label="Убрать из списка">✕</button>')+'</div>').join('')+'</div>';}
/* «Сменить аккаунт»: выбрать из списка и обязательно ввести пароль. Пароль сначала проверяется отдельно, текущий аккаунт остаётся открытым, если пароль неверный */
function openSwitch(pick){
  let d=$('sa-access');if(!d){d=document.createElement('div');d.id='sa-access';d.setAttribute('data-noman','');document.body.appendChild(d);}
  const cur=lower(me&&me.email);const a=accsGet();const sel=pick===undefined?null:pick;const other=sel==='';const acc=sel?a.find(x=>x.email===sel):null;
  d.innerHTML='<div class="ag-card" style="max-width:420px;text-align:left"><div class="panel-head" style="margin-bottom:4px"><h2>Сменить аккаунт</h2><button type="button" class="link" id="sw-x">Закрыть</button></div>'+
    (sel===null?'<p class="muted" style="font-size:13px">Выберите аккаунт. Для входа в него нужно будет ввести его пароль.</p>'+accsListHtml(cur)+
      '<button type="button" class="ghost" id="sw-add">＋ Добавить аккаунт</button>'
    :'<form id="sw-f" style="display:grid;gap:10px">'+(acc?'<div class="sa-acc cur" style="cursor:default"><span class="sa-acc-pick" style="cursor:default">'+avaHtml({name:acc.name||acc.email,ava:acc.ava},34)+'<span><b>'+esc(acc.name||acc.email.split('@')[0])+'</b><small>'+esc(maskMail(acc.email))+'</small></span></span></div>':fld2('sw-u','Имя пользователя или почта'))+
      fld2('sw-p','Пароль','password')+'<p class="err" id="sw-err" hidden></p><button type="submit" class="primary">Войти</button>'+
      '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><button type="button" class="link" id="sw-back">← К списку</button><button type="button" class="link" id="sw-forgot">Забыли пароль?</button></div></form>')+'</div>';
  d.hidden=false;
  const err=(m,ok)=>{const e=$('sw-err');if(!e)return;e.textContent=m||'';e.hidden=!m;e.style.color=ok?'var(--accent,#2b6)':'';};
  $('sw-x').onclick=()=>{d.hidden=true;};
  if(sel===null){
    $('sw-add').onclick=()=>openSwitch('');
    d.querySelectorAll('[data-acc]').forEach(b=>b.onclick=()=>{if(b.dataset.acc===cur){d.hidden=true;return;}openSwitch(b.dataset.acc);});
    d.querySelectorAll('[data-acc-x]').forEach(b=>b.onclick=()=>{accsForget(b.dataset.accX);openSwitch();});
    return;}
  $('sw-back').onclick=()=>openSwitch();
  setTimeout(()=>{const f=$(acc?'sw-p':'sw-u');if(f)f.focus();},50);
  $('sw-forgot').onclick=async()=>{try{const em=acc?acc.email:await acToEmail($('sw-u').value);if(!em){err('Впишите имя пользователя или почту и нажмите «Забыли пароль?» ещё раз.');return;}await auth.sendPasswordResetEmail(em);err('Письмо для смены пароля отправлено на почту '+maskMail(em)+'.',true);}catch(x){err(aerr(x));}};
  $('sw-f').onsubmit=async e=>{e.preventDefault();const pw=$('sw-p').value;let em='';
    try{em=acc?acc.email:await acToEmail($('sw-u').value);}catch(x){err(aerr(x));return;}
    if(!em){err(acc?'':'Неверное имя пользователя или пароль.');if(!acc)return;}
    if(!pw){err('Впишите пароль.');return;}
    if(em===cur){d.hidden=true;return;}
    const btn=d.querySelector('#sw-f button[type=submit]');btn.disabled=true;btn.textContent='Проверка…';
    let a2=null;
    try{/* 1) проверить пароль отдельно, не трогая текущий вход */
      a2=firebase.initializeApp(firebase.app().options,'sw'+Date.now());const au2=a2.auth();await au2.setPersistence(firebase.auth.Auth.Persistence.NONE);await au2.signInWithEmailAndPassword(em,pw);
    }catch(x){if(a2)a2.delete().catch(()=>{});btn.disabled=false;btn.textContent='Войти';err(aerr(x));return;}
    a2.delete().catch(()=>{});
    /* 2) уведомления прежнего аккаунта больше не приходят на это устройство */
    try{if(navigator.serviceWorker&&window.PushManager&&me){const reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();
      if(sub){const ref=fs.doc('push/'+me.uid);const s0=await ref.get();if(s0.exists){const subs=(s0.data().subs||[]).filter(x=>x.endpoint!==sub.endpoint);await ref.set({subs},{merge:true});}}}}catch(x){}
    await devOff(me&&me.uid);
    /* то, что прежний аккаунт записал, должно уйти на сервер до смены (потом копия данных на устройстве стирается) */
    try{await Promise.race([fs.waitForPendingWrites(),new Promise(r=>setTimeout(r,8000))]);}catch(x){}
    /* 3) войти; программа перезагрузится уже под новым аккаунтом */
    btn.textContent='Вход…';
    try{await auth.signInWithEmailAndPassword(em,pw);}catch(x){btn.disabled=false;btn.textContent='Войти';err(aerr(x));}};
}
window.SKLAD_SWITCH=()=>openSwitch();
/* ---- устройства: у каждого браузера свой номер; в people/{uid}.devs записано, на каких устройствах открыт аккаунт ---- */
function devId(){try{let i=localStorage.getItem('sa.dev');if(!i){i=Date.now().toString(36)+Math.random().toString(36).slice(2,8);localStorage.setItem('sa.dev',i);}return i;}catch(e){return 'x';}}
function devName(){try{const n=localStorage.getItem('sa.devname');if(n)return n;}catch(e){}
  const u=navigator.userAgent||'';const os=/Android/.test(u)?'Android':/iPhone/.test(u)?'iPhone':/iPad/.test(u)||(/Macintosh/.test(u)&&navigator.maxTouchPoints>1)?'iPad':/Windows/.test(u)?'Windows':/Mac OS/.test(u)?'Mac':/Linux/.test(u)?'Linux':'устройство';
  const br=/YaBrowser/.test(u)?'Яндекс':/Edg\//.test(u)?'Edge':/OPR\//.test(u)?'Opera':/Firefox\//.test(u)?'Firefox':/Chrome\//.test(u)?'Chrome':/Safari\//.test(u)?'Safari':'';
  const app=(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||/; wv\)/.test(u);
  return os+(app?' · приложение':br?' · '+br:'');}
function devOn(uid){if(!uid)return;fs.doc('people/'+uid).set({devs:{[devId()]:{n:devName(),at:new Date().toISOString()}}},{merge:true}).catch(()=>{});}
async function devOff(uid){if(!uid)return;try{await fs.doc('people/'+uid).update(new firebase.firestore.FieldPath('devs',devId()),firebase.firestore.FieldValue.delete());}catch(e){}}
async function signOutHere(){try{await devOff(me&&me.uid);}catch(e){}return auth.signOut();}
const DEV_ICON=n=>/Android|iPhone/.test(n)?'📱':/iPad/.test(n)?'📲':'💻';
function agoRu(iso){const t=Date.parse(iso||'');if(!t)return '';const m=Math.round((Date.now()-t)/60000);if(m<2)return 'сейчас';if(m<60)return m+' мин назад';const h=Math.round(m/60);if(h<24)return h+' ч назад';const d=Math.round(h/24);return d+' дн назад';}
function showRegister(){
  const g=gate('<h2>Создать аккаунт</h2><p class="muted" style="font-size:13px">Впишите свою почту, придумайте имя пользователя и пароль. На почту придёт письмо для подтверждения. После этого владелец склада даст вам доступ, а входить вы будете по имени и паролю.</p>'+
    '<form id="ag-f" style="display:grid;gap:10px;margin:10px 0">'+fld2('ag-e','Ваша почта','email','name@gmail.com')+fld2('ag-u','Имя пользователя (его будут видеть все)','text','например Миша')+
    fld2('ag-p','Пароль (не меньше 6 знаков)','password')+fld2('ag-p2','Пароль ещё раз','password')+'<p class="err" id="ag-err" hidden></p><button type="submit" class="primary">Создать</button></form>'+
    '<p><button type="button" class="link" id="ag-back">Назад ко входу</button></p>');
  const err=m=>{const e=g.querySelector('#ag-err');e.textContent=m||'';e.hidden=!m;};
  g.querySelector('#ag-back').onclick=()=>showLogin();
  g.querySelector('#ag-f').onsubmit=async e=>{e.preventDefault();
    const em=lower(g.querySelector('#ag-e').value),name=g.querySelector('#ag-u').value.trim().replace(/\s+/g,' '),pw=g.querySelector('#ag-p').value,pw2=g.querySelector('#ag-p2').value;
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em))return err('Впишите почту полностью.');
    if(name.length<2||name.length>30)return err('Имя пользователя: от 2 до 30 знаков.');
    if(pw.length<6)return err('Пароль: не меньше 6 знаков.');if(pw!==pw2)return err('Пароли не совпадают.');
    try{const s=await UN.doc(unKey(name)).get();if(s.exists&&lower(s.data().email)!==em)return err('Такое имя пользователя уже занято, придумайте другое.');}catch(x){return err(aerr(x));}
    pendingName={name,email:em};
    try{const c=await auth.createUserWithEmailAndPassword(em,pw);try{await claimName(c.user,name);}catch(x){}}
    catch(x){pendingName=null;if(x.code==='auth/email-already-in-use')return err('Аккаунт с этой почтой уже есть. Войдите по имени и паролю. Если забыли пароль, нажмите «Назад ко входу» → «Забыли пароль?».');return err(aerr(x));}
  };
}
let pendingName=null;
function showPending(u,name){
  const g=gate('<h2>Ждём доступа</h2><p>Аккаунт <b>'+esc(name||u.email)+'</b> создан. Владелец склада ещё не дал вам доступ. Как только даст, программа откроется сама.</p><p class="muted" style="font-size:13px">Вы вошли с почтой <b>'+esc(u.email)+'</b>. Если вы владелец или вам уже дали доступ на другую почту, нажмите «Выйти» и войдите с той почтой и паролем (если пароля нет, нажмите «Забыли пароль?»).</p><button type="button" class="ghost" id="ag-out">Выйти</button>');
  g.querySelector('#ag-out').onclick=()=>auth.signOut();
  {const r=document.createElement('button');r.type='button';r.className='primary';r.textContent='Проверить снова';r.style.marginTop='8px';r.style.width='100%';r.onclick=()=>location.reload();g.querySelector('#ag-out').before(r);}
  clearInterval(window.__pendT);window.__pendT=setInterval(async()=>{try{await u.getIdToken(true);const s=await ACC.get({source:'server'});if(s.exists&&roleOf(s.data(),lower(u.email))!=='none')location.reload();}catch(e){}},15000);
}
async function claimName(u,name){
  const k=unKey(name);const ref=UN.doc(k);
  await fs.runTransaction(async t=>{const s=await t.get(ref);if(s.exists&&s.data().uid!==u.uid)throw {code:'taken'};t.set(ref,{uid:u.uid,email:lower(u.email),name});});
  await fs.doc('people/'+u.uid).set({name,uname:k,email:lower(u.email),at:new Date().toISOString()},{merge:true});
}
/* подтверждение почты 6-значным кодом (код присылает сервер уведомлений); если сервер не настроен — ссылкой */
/* подтверждение ссылкой из письма (Firebase) */
function showVerifyLink(u){
  const k='sa.linkAt.'+u.uid;let last=0;try{last=+localStorage.getItem(k)||0;}catch(e){}
  if(Date.now()-last>60000){u.sendEmailVerification().then(()=>{try{localStorage.setItem(k,String(Date.now()));}catch(e){}}).catch(()=>{});}
  const g=gate('<h2>Подтвердите почту</h2><p>На почту <b>'+esc(u.email)+'</b> отправлено письмо. Откройте его и нажмите ссылку (если письма нет, проверьте папку «Спам»). Потом вернитесь сюда и нажмите «Я подтвердил».</p><p class="muted" style="font-size:13px">Письмо так и не пришло (часто бывает с mail.ru и yandex)? Попросите владельца нажать «Пустить без письма» у вашего имени в «Доступе» и дать вам доступ. Программа откроется сама.</p>'+
    '<p class="err" id="ag-err" hidden></p><div style="display:grid;gap:8px"><button type="button" class="primary" id="ag-ok">Я подтвердил</button><button type="button" class="ghost" id="ag-again">Отправить письмо ещё раз</button><button type="button" class="link" id="ag-out">Выйти</button></div>');
  const err=m=>{const e=g.querySelector('#ag-err');e.textContent=m||'';e.hidden=!m;};
  g.querySelector('#ag-ok').onclick=async()=>{try{await u.reload();if(auth.currentUser.emailVerified){window.__justCreated=true;await auth.signOut();}else err('Почта ещё не подтверждена. Нажмите ссылку в письме.');}catch(x){err(aerr(x));}};
  g.querySelector('#ag-again').onclick=async()=>{try{await u.sendEmailVerification();try{localStorage.setItem(k,String(Date.now()));}catch(e){}err('Письмо отправлено ещё раз.');}catch(x){err(aerr(x));}};
  g.querySelector('#ag-out').onclick=()=>auth.signOut();
}
const PUSHURL=()=>(window.SKLAD_PUSH&&window.SKLAD_PUSH.url)||'';
async function wcall(path,body){const tok=await auth.currentUser.getIdToken();const r=await fetch(PUSHURL()+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+tok},body:JSON.stringify(body||{})});let j={};try{j=await r.json();}catch(e){}if(!r.ok)throw {code:j.error||('http '+r.status)};return j;}
const CERR={bad_code:'Код неверный или устарел. Проверьте или нажмите «Отправить код ещё раз».',not_configured:'Отправка кодов ещё не настроена.',send_failed:'Не удалось отправить письмо. Попробуйте ещё раз через минуту.',too_many:'Слишком много попыток. Подождите 10 минут.'};
function showVerify(u){
  if(!(window.SKLAD_PUSH&&window.SKLAD_PUSH.codes))return showVerifyLink(u);
  const g=gate('<h2>Подтвердите почту</h2><p>На почту <b>'+esc(u.email)+'</b> отправлен код из 6 цифр (если письма нет, проверьте «Спам»). Впишите его ниже.</p>'+
    '<form id="ag-f" style="display:grid;gap:10px;margin:10px 0"><input id="ag-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" style="font-size:24px;letter-spacing:8px;text-align:center"><p class="err" id="ag-err" hidden></p><button type="submit" class="primary">Подтвердить</button></form>'+
    '<div style="display:grid;gap:8px"><button type="button" class="ghost" id="ag-again">Отправить код ещё раз</button><button type="button" class="link" id="ag-link" hidden>Получить ссылку вместо кода</button><button type="button" class="link" id="ag-out">Выйти</button></div>');
  const err=m=>{const e=g.querySelector('#ag-err');e.textContent=m||'';e.hidden=!m;};
  const linkMode=()=>{g.querySelector('#ag-link').hidden=false;};
  const send=async force=>{const k='sa.codeAt.'+u.uid;let last=0;try{last=+localStorage.getItem(k)||0;}catch(e){}
    if(!force&&Date.now()-last<60000)return;
    if(!PUSHURL()){linkMode();err(CERR.not_configured);return;}
    try{await wcall('/code');try{localStorage.setItem(k,String(Date.now()));}catch(e){}err('');if(force)err('Новый код отправлен.');}
    catch(x){err(CERR[x.code]||('Не удалось отправить код ('+x.code+').'));linkMode();}};
  send(false);
  g.querySelector('#ag-f').onsubmit=async e=>{e.preventDefault();const c=g.querySelector('#ag-code').value.replace(/\D/g,'');if(c.length!==6)return err('Впишите 6 цифр из письма.');
    try{await wcall('/verify',{code:c});window.__justCreated=true;await auth.signOut();}catch(x){err(CERR[x.code]||('Не получилось ('+x.code+').'));}};
  g.querySelector('#ag-again').onclick=()=>send(true);
  g.querySelector('#ag-link').onclick=async()=>{try{await u.sendEmailVerification();err('Письмо со ссылкой отправлено. Нажмите ссылку, потом войдите заново.');}catch(x){err(aerr(x));}};
  g.querySelector('#ag-out').onclick=()=>auth.signOut();
}
function askName(u,isGoogle){
  return new Promise(res=>{
    const g=gate('<h2>Придумайте имя пользователя</h2><p class="muted" style="font-size:13px">Это имя будут видеть все вместо вашей почты.'+(isGoogle?' Если задать пароль, потом можно входить просто по имени и паролю.':'')+'</p>'+
      '<form id="ag-f" style="display:grid;gap:10px;margin:10px 0">'+fld2('ag-u','Имя пользователя','text','например Миша')+(isGoogle?fld2('ag-p','Пароль для входа по имени (не меньше 6 знаков)','password'):'')+
      '<p class="err" id="ag-err" hidden></p><button type="submit" class="primary">Сохранить</button></form><p class="muted" style="font-size:12px">Вы вошли как '+esc(u.email)+'. <button type="button" class="link" id="ag-out2">Выйти</button></p>');
    g.querySelector('#ag-out2').onclick=()=>auth.signOut();
    const err=m=>{const e=g.querySelector('#ag-err');e.textContent=m||'';e.hidden=!m;};
    g.querySelector('#ag-f').onsubmit=async e=>{e.preventDefault();const name=g.querySelector('#ag-u').value.trim().replace(/\s+/g,' ');const pe=g.querySelector('#ag-p');const pw=pe?pe.value:'';
      if(name.length<2||name.length>30)return err('Имя пользователя: от 2 до 30 знаков.');
      if(isGoogle&&pw&&pw.length<6)return err('Пароль: не меньше 6 знаков (или оставьте пустым).');
      try{await claimName(u,name);}catch(x){if(x&&x.code==='taken')return err('Такое имя уже занято, придумайте другое.');if(x&&/permission/.test(x.code||'')){res(name);return;}return err(aerr(x));}
      if(isGoogle&&pw){try{await u.linkWithCredential(firebase.auth.EmailAuthProvider.credential(u.email,pw));}catch(x){if(x.code!=='auth/provider-already-linked')alert('Имя сохранено, но пароль не задан: '+aerr(x));}}
      res(name);};
  });
}
let started=false;
function cacheUid(){try{return localStorage.getItem('sa.cuid')||'';}catch(e){return '';}}
function setCacheUid(v){try{v?localStorage.setItem('sa.cuid',v):localStorage.removeItem('sa.cuid');}catch(e){}}
let wipeDead=false;
async function wipeCache(flush){
  try{if(sessionStorage.getItem('sa.nowipe'))return false;}catch(e){}
  if(flush){/* сначала отправить то, что ещё не ушло на сервер; без связи копию не стираем, чтобы не потерять записи */
    if(!navigator.onLine)return false;
    try{await Promise.race([fs.waitForPendingWrites(),new Promise((_,j)=>setTimeout(()=>j(new Error('timeout')),8000))]);}catch(e){return false;}}
  /* программа открыта ещё в другой вкладке/окне (на телефоне она может «спать» в фоне): стирание копии там зависло бы навсегда
     и вход не открывался бы — тогда не стираем */
  if(fsOtherClients()){try{sessionStorage.setItem('sa.nowipe','1');}catch(_){}return false;}
  try{await fs.terminate();wipeDead=true;
    const r=await Promise.race([fs.clearPersistence().then(()=>'ok'),new Promise(res=>setTimeout(()=>res('hang'),5000))]);
    if(r==='hang'){try{sessionStorage.setItem('sa.nowipe','1');}catch(_){}
      gate('<h2>Общий учёт</h2><p>Программа открыта ещё в другом окне или вкладке браузера, и это мешает войти.</p><p>Закройте её там (на телефоне: кнопка списка открытых приложений, смахнуть «Общий учёт» и Chrome), потом откройте программу снова.</p><button type="button" class="primary" onclick="location.reload()">Открыть снова</button>');
      return 'hang';}
    return true;}
  catch(e){try{sessionStorage.setItem('sa.nowipe','1');}catch(_){}return false;}}
function fsOtherClients(){try{let n=0;for(let i=0;i<localStorage.length;i++){if(String(localStorage.key(i)||'').startsWith('firestore_clients_'))n++;}return n>1;}catch(e){return false;}}
auth.getRedirectResult().catch(()=>{});
const domReady=new Promise(r=>document.readyState==='loading'?document.addEventListener('DOMContentLoaded',r):r());
auth.onAuthStateChanged(async u=>{
  await domReady;
  /* общий телефон: копия данных прежнего аккаунта на устройстве стирается при выходе и при входе другого аккаунта */
  {const cu=cacheUid();
    if(!u&&cu){const ok=await wipeCache(true);if(ok==='hang')return;if(ok)setCacheUid('');if(ok||wipeDead){if(window.__justCreated)try{sessionStorage.setItem('sa.justc','1');}catch(e){}location.reload();return;}}
    else if(u&&cu&&cu!==u.uid&&!pendingName){/* (не во время создания аккаунта: перезагрузка сорвала бы запись имени) */const ok=await wipeCache(false);setCacheUid(u.uid);if(ok==='hang')return;if(ok||wipeDead){location.reload();return;}}
    else if(u&&!cu)setCacheUid(u.uid);}
  if(!u){if(started){location.reload();return;}let jc=false;try{jc=!!sessionStorage.getItem('sa.justc');sessionStorage.removeItem('sa.justc');}catch(e){}
    if(window.__justCreated||jc){window.__justCreated=false;showLogin('');const e=$('ag-err');if(e){e.textContent='Аккаунт создан. Войдите по имени пользователя и паролю.';e.hidden=false;e.style.color='var(--accent,#2b6)';}return;}showLogin();return;}
  if(started&&me&&u.uid!==me.uid){location.reload();return;}
  me=u;const email=lower(u.email);
  const isGoogle=(u.providerData||[]).some(p=>p.providerId==='google.com');
  try{await u.reload();u=auth.currentUser||u;}catch(e){}
  if(!u.emailVerified){
    /* почта не подтверждена: пускаем, только если владелец нажал «Пустить без письма» (access/main.noverify) */
    let ok=false;try{const s0=await ACC.get({source:'server'});ok=s0.exists&&(s0.data().noverify||[]).includes(email);}catch(e){}
    if(!ok){fs.doc('people/'+u.uid).set({nv:true},{merge:true}).catch(()=>{});showVerify(u);
      clearInterval(window.__nvT);window.__nvT=setInterval(async()=>{try{await u.getIdToken(true);const s1=await ACC.get({source:'server'});if(s1.exists&&(s1.data().noverify||[]).includes(email))location.reload();}catch(e){}},15000);
      return;}
  }else fs.doc('people/'+u.uid).set({nv:false},{merge:true}).catch(()=>{});
  /* аккаунт удалён владельцем: удаляем учётную запись полностью и не пускаем */
  try{const ks=await KICK.get({source:'server'});const kd=ks.exists?ks.data():{};if(kd.del&&kd.del[email]){await selfDestruct(u);return;}}catch(e){}
  gate('<h2>Общий учёт</h2><p>Загрузка…</p>');
  /* сначала аккаунт: без имени пользователя в программу не пускаем */
  let prof=null;try{const ps=await fs.doc('people/'+u.uid).get();prof=ps.exists?ps.data():null;}catch(e){}
  if(!prof||!prof.uname){
    let done=false,nm='';if(pendingName&&lower(pendingName.email)===email){try{await claimName(u,pendingName.name);done=true;nm=pendingName.name;}catch(e){}}
    if(!done)nm=await askName(u,isGoogle);
    prof={name:nm,uname:nm};
    gate('<h2>Общий учёт</h2><p>Загрузка…</p>');
  }else fs.doc('people/'+u.uid).set({email,at:new Date().toISOString()},{merge:true}).catch(()=>{});
  devOn(u.uid);
  /* потом доступ: новый аккаунт ничего не видит, пока владелец не даст права */
  let snap;
  try{await u.getIdToken(true);}catch(e){}
  try{snap=await ACC.get({source:'server'});}catch(e){if(e&&/permission/.test(e.code||'')){showPending(u,prof.name);return;}
    /* нет интернета: входим по сохранённым на устройстве правам */
    try{const c=await ACC.get({source:'cache'});if(c.exists)snap=c;}catch(_){}
    if(!snap){gate('<h2>Нет связи с базой</h2><p>Проверьте интернет и обновите страницу. Без интернета программа открывается, только если на этом устройстве в неё уже входили.</p>');return;}}
  if(!snap.exists){showPending(u,prof.name);return;}
  access=snap.data();role=roleOf(access,email);window.SKLAD_ROLE=role;
  if(role==='none'){showPending(u,prof.name);return;}
  ACC.onSnapshot(s=>{if(!s.exists)return;const nr=roleOf(s.data(),email);access=s.data();if(nr!==role)location.reload();},()=>{});
  window.SKLAD_ME_EMAIL=email;
  window.SKLAD_ID_TOKEN=()=>auth.currentUser?auth.currentUser.getIdToken():Promise.resolve('');
  started=true;
  watchKick(u,email);
  addBar();
  const gg=gateGen;
  resolveReady(api());
  await Promise.race([appReady,new Promise(r=>setTimeout(r,12000))]);
  if(gg===gateGen&&auth.currentUser&&auth.currentUser.uid===u.uid)ungate();
});

const names={};
function api(){
  const canWrite=role==='owner'||role==='editor';
  return {
    db:fs,
    user:{
      id:async()=>me.uid,
      isOwner:async()=>role==='owner',
      canEdit:async()=>canWrite,
      can:async n=>n==='data.write'?canWrite:false,
      sections:async()=>{const all=l=>Object.fromEntries(SEC().map(([k])=>[k,l]));if(canWrite)return all('edit');if(role.startsWith('custom:'))return JSON.parse(role.slice(7));return all('view');},
      me:async()=>({id:me.uid,name:me.displayName||'',email:me.email,isOwner:role==='owner',canEdit:canWrite}),
      profiles:async ids=>{
        const out={};
        await Promise.all([...new Set(ids)].map(async id=>{
          if(!(id in names)){names[id]='';if(/^u_/.test(id))return;try{const s=await fs.doc('people/'+id).get();names[id]=s.exists?(s.data().name||''):'';}catch(e){}}
        }));
        for(const id of ids)out[id]={id,name:names[id]||''};
        return out;
      }
    },
    downloads:{save:async({filename,data})=>{
      const blob=data instanceof Blob?data:new Blob([data],{type:/\.csv$/i.test(filename)?'text/csv;charset=utf-8':/\.json$/i.test(filename)?'application/json':'text/html;charset=utf-8'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body.appendChild(a);a.click();
      setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},4000);
    }},
    desktop:null
  };
}

/* ---- панель в шапке: кто вошёл, Доступ (владелец), Выйти, Установить ---- */
let installEvt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;const b=$('sa-install');if(b)b.hidden=false;});
window.addEventListener('appinstalled',()=>{const b=$('sa-install');if(b)b.hidden=true;});
function addBar(){
  const brand=document.querySelector('.brand');if(!brand||$('sa-bar'))return;
  const bar=document.createElement('span');bar.id='sa-bar';
  bar.innerHTML='<button type="button" class="ghost sa-b" id="sa-install"'+(installEvt?'':' hidden')+'>Установить</button>'+
    (role==='owner'?'<button type="button" class="ghost sa-b" id="sa-acc">Доступ</button>':'')+
    '<button type="button" class="sa-ava" id="sa-prof" title="Профиль и выход"></button>';
  fs.doc('people/'+me.uid).onSnapshot(s=>{MYP=s.exists?s.data():{};const n=MYP.name||'';accsRemember(me.email,n||MYP.uname,MYP.ava);window.SKLAD_ME_NAME=n;const b=$('sa-prof');if(b)b.innerHTML=avaHtml(MYP,30);if(window.SKLAD_ME_CHANGED)window.SKLAD_ME_CHANGED();},()=>{});
  brand.appendChild(bar);
  $('sa-prof').onclick=openProfile;
  /* для мобильного меню ☰ */
  window.SKLAD_ME={get p(){return MYP||{};},ava:sz=>avaHtml(MYP||{},sz),profile:openProfile,access:role==='owner'?openAccessFresh:null,accounts:canKick()?openAccounts:null,switchAcc:openSwitch,signOut:()=>{if((window.sure||confirm)('Выйти из программы?'))signOutHere();},email:me.email};
  if(role==='owner')loadPeople().then(()=>{const n=pendingList().length;const b=$('sa-acc');if(b&&n)b.innerHTML='Доступ <span class="cbadge">'+n+'</span>';});
  $('sa-install').onclick=async()=>{if(!installEvt)return;installEvt.prompt();try{await installEvt.userChoice;}catch(e){}installEvt=null;$('sa-install').hidden=true;};
  const ab=$('sa-acc');if(ab)ab.onclick=openAccessFresh;
}

/* ---- профиль: фото, имя пользователя, телефон, должность, пароль, уведомления ---- */
let MYP={};
function avaHtml(p,sz){const n=(p&&p.name)||'?';return p&&p.ava?'<img src="'+esc(p.ava)+'" alt="" style="width:'+sz+'px;height:'+sz+'px;border-radius:50%;object-fit:cover;display:block">':'<span style="width:'+sz+'px;height:'+sz+'px;border-radius:50%;display:grid;place-items:center;background:var(--accent,#2b6);color:var(--surface,#fff);font-weight:700;font-size:'+Math.round(sz*0.45)+'px">'+esc(n.slice(0,1).toUpperCase())+'</span>';}
window.SKLAD_AVA=avaHtml;
async function smallAva(file){const url=await new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(f.result);f.onerror=j;f.readAsDataURL(file);});
  const img=new Image();await new Promise((r,j)=>{img.onload=r;img.onerror=j;img.src=url;});const z=160;const cv=document.createElement('canvas');cv.width=z;cv.height=z;
  const k=Math.max(z/img.naturalWidth,z/img.naturalHeight);const w=img.naturalWidth*k,h=img.naturalHeight*k;cv.getContext('2d').drawImage(img,(z-w)/2,(z-h)/2,w,h);return cv.toDataURL('image/jpeg',0.8);}
function openProfile(){
  let d=$('sa-access');if(!d){d=document.createElement('div');d.id='sa-access';d.setAttribute('data-noman','');document.body.appendChild(d);}
  const p=MYP||{};const notif=('Notification' in window)?Notification.permission:'unsupported';
  d.innerHTML='<div class="ag-card" style="max-width:460px;text-align:left"><div class="panel-head" style="margin-bottom:8px"><h2>Профиль</h2><button type="button" class="link" id="pf-x">Закрыть</button></div>'+
    '<div style="display:flex;gap:14px;align-items:center;margin-bottom:12px"><span id="pf-ava">'+avaHtml(p,72)+'</span><div style="display:grid;gap:6px"><label class="ghost" style="cursor:pointer;padding:6px 10px;border-radius:6px">Сменить фото<input type="file" id="pf-file" accept="image/*" hidden></label>'+(p.ava?'<button type="button" class="link" id="pf-noava">Убрать фото</button>':'')+'</div></div>'+
    '<div style="display:grid;gap:10px">'+fld2('pf-name','Имя пользователя (по нему входите и его видят все)')+fld2('pf-full','Полное имя (необязательно)','text','например Михаил Иванов')+fld2('pf-pos','Должность (необязательно)','text','например мастер Пр.11')+fld2('pf-phone','Телефон (необязательно)','tel')+
    '<p class="muted" style="margin:0;font-size:13px">Почта: <b>'+esc(me.email)+'</b></p><button type="button" class="primary" id="pf-save">Сохранить</button><p class="err" id="pf-err" hidden></p></div>'+
    '<h3 style="margin:18px 0 6px">Пароль</h3><div style="display:grid;gap:10px">'+fld2('pf-old','Текущий пароль','password')+fld2('pf-new','Новый пароль (не меньше 6 знаков)','password')+
    '<button type="button" class="ghost" id="pf-pw">Сменить пароль</button><button type="button" class="link" id="pf-mail" style="justify-self:start">Не помню текущий: прислать ссылку на почту</button><p class="err" id="pf-perr" hidden></p></div>'+
    '<h3 style="margin:18px 0 6px">Уведомления</h3><p class="muted" style="margin:0 0 8px;font-size:13px">'+(notif==='granted'?'Включены на этом устройстве.':notif==='denied'?'Запрещены в настройках браузера. Разрешите уведомления для этого сайта в настройках.':notif==='unsupported'?'Этот браузер не поддерживает уведомления. На iPhone добавьте программу на экран «Домой».':'Выключены на этом устройстве.')+'</p>'+
    (notif==='default'?'<button type="button" class="ghost" id="pf-notif">Включить уведомления</button>':'')+'</div>'+
    '<h3 style="margin:18px 0 6px">Это устройство</h3><div style="display:grid;gap:8px">'+fld2('pf-dev','Название (его видит владелец в списке устройств)','text',esc(devName()))+'<button type="button" class="ghost" id="pf-devsave">Сохранить название</button></div>'+'<div style="margin-top:20px;padding-top:14px;border-top:1px solid var(--line,#ddd)"><button type="button" class="ghost" id="pf-sw" style="width:100%;margin-bottom:8px">🔄 Сменить аккаунт</button><button type="button" class="ghost del" id="pf-out" style="width:100%">Выйти из программы</button></div>';
  d.hidden=false;
  $('pf-name').value=p.name||'';$('pf-full').value=p.full||'';$('pf-pos').value=p.pos||'';$('pf-phone').value=p.phone||'';
  const err=(id,m,ok)=>{const e=$(id);e.textContent=m||'';e.hidden=!m;e.style.color=ok?'var(--accent,#2b6)':'';};
  $('pf-x').onclick=()=>{d.hidden=true;};
  $('pf-sw').onclick=()=>openSwitch();
  try{$('pf-dev').value=localStorage.getItem('sa.devname')||'';}catch(e){}
  $('pf-devsave').onclick=()=>{try{const v=$('pf-dev').value.trim().slice(0,40);if(v)localStorage.setItem('sa.devname',v);else localStorage.removeItem('sa.devname');}catch(e){}devOn(me.uid);$('pf-devsave').textContent='Сохранено';};
  $('pf-out').onclick=()=>{if((window.sure||confirm)('Выйти из программы?'))signOutHere();};
  $('pf-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const a=await smallAva(f);await fs.doc('people/'+me.uid).set({ava:a},{merge:true});MYP.ava=a;openProfile();}catch(x){err('pf-err','Не удалось загрузить фото.');}};
  const na=$('pf-noava');if(na)na.onclick=async()=>{await fs.doc('people/'+me.uid).set({ava:''},{merge:true});MYP.ava='';openProfile();};
  $('pf-save').onclick=async()=>{const name=$('pf-name').value.trim().replace(/\s+/g,' ');
    if(name.length<2||name.length>30)return err('pf-err','Имя пользователя: от 2 до 30 знаков.');
    try{if(unKey(name)!==(p.uname||'')){await fs.runTransaction(async t=>{const nr=UN.doc(unKey(name));const s=await t.get(nr);if(s.exists&&s.data().uid!==me.uid)throw {code:'taken'};
          t.set(nr,{uid:me.uid,email:lower(me.email),name});if(p.uname&&p.uname!==unKey(name))t.delete(UN.doc(p.uname));});}
      await fs.doc('people/'+me.uid).set({name,uname:unKey(name),full:$('pf-full').value.trim(),pos:$('pf-pos').value.trim(),phone:$('pf-phone').value.trim()},{merge:true});
      err('pf-err','Сохранено. Теперь входите с именем «'+name+'».',true);}
    catch(x){err('pf-err',x&&x.code==='taken'?'Такое имя уже занято.':aerr(x));}};
  $('pf-pw').onclick=async()=>{const o=$('pf-old').value,n=$('pf-new').value;if(n.length<6)return err('pf-perr','Новый пароль: не меньше 6 знаков.');
    try{await me.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(me.email,o));await me.updatePassword(n);$('pf-old').value='';$('pf-new').value='';err('pf-perr','Пароль изменён.',true);}
    catch(x){err('pf-perr',x&&/wrong-password|invalid-credential/.test(x.code||'')?'Текущий пароль неверный.':aerr(x));}};
  $('pf-mail').onclick=async()=>{try{await auth.sendPasswordResetEmail(me.email);err('pf-perr','Ссылка отправлена на '+maskMail(me.email)+'.',true);}catch(x){err('pf-perr',aerr(x));}};
  const nb=$('pf-notif');if(nb)nb.onclick=async()=>{if(window.SKLAD_ENABLE_NOTIF)await window.SKLAD_ENABLE_NOTIF();openProfile();};
}
/* ---- перенос копии (формат резервной копии склада) ---- */
async function importSnap(snap,progress){
  if(!snap||!snap.catalog||!snap.ops)throw new Error('это не файл копии склада');
  const W=[];const clean=o=>{const c={...o};delete c.id;delete c.m;return c;};
  W.push(['config/catalog',snap.catalog]);
  if(snap.plan)W.push(['config/plan',snap.plan]);
  if(snap.lists)W.push(['config/lists',snap.lists]);
  for(const o of snap.orders||[])W.push(['orders/'+o.id,clean(o)]);
  for(const r of snap.returns||[])W.push(['returns/'+r.id,clean(r)]);
  for(const m in snap.ops)for(const o of snap.ops[m])W.push(['months/'+m+'/ops/'+o.id,clean(o)]);
  let k=0;
  for(let i=0;i<W.length;i+=400){const b=fs.batch();for(const [p,d] of W.slice(i,i+400))b.set(fs.doc(p),d);await b.commit();k+=Math.min(400,W.length-i);progress(k);}
  /* другие устройства перечитают изменённые месяцы журнала */
  try{const v={};const t=new Date().toISOString()+'.import';for(const m in snap.ops)v[m]=t;const b=fs.batch();b.set(fs.doc('config/opsv'),v,{merge:true});await b.commit();}catch(e){}
  return k;
}
/* ---- раздел «Доступ» (только владелец) ---- */
const HINT={tasks:'«Просмотр» — видит все задачи всех; «Редактирует» — ещё ставит, меняет и удаляет любые задачи. «Нет доступа» — только свои',chatmod:'«Редактирует» = может удалять любые сообщения без следа и менять свои без пометки',chatall:'автоматически состоит в общем чате',chatord:'вопросы по заказам',input:'приход, отгрузка, переучёт, перемещения',orders:'заказы и выдача со склада',returns:'возвраты и приёмка',journal:'все записи, правка и удаление',porders:'взять в работу, отметить готов',catalog:'товары, размеры, оформители'};
function SEC(){return (window.SKLAD_TABS||[]).map(t=>[t.k,t.l,HINT[t.k]||'',t.ed?1:0,t.g]);}
const LV=[['edit','Редактирует'],['view','Просмотр'],['none','Нет доступа']];
const OLD={input:'stock',journal:'stock',stock:'stock',period:'stock',sizes:'stock',months:'stock'};
const norm=(v,canEdit)=>v===true||v==='edit'?(canEdit?'edit':'view'):v==='view'?'view':'none';
const isChat=k=>k==='chatall'||k==='chatord'||k==='chattask';
function people(a){
  const out=new Map();const all=l=>{const p={};SEC().forEach(([k,,,e])=>p[k]=l==='edit'&&!e?'view':l);return p;};
  for(const e of a.viewers||[])out.set(lower(e),all('view'));
  for(const [e,p] of Object.entries(a.perms||{})){const q={};SEC().forEach(([k,,,ed])=>q[k]=norm(k in p?p[k]:isChat(k)?'edit':p[OLD[k]],ed));out.set(lower(e),q);}
  for(const e of a.editors||[])out.set(lower(e),all('edit'));
  return out;
}
const grpOf=k=>(SEC().find(t=>t[0]===k)||[])[4]||'';
const PRESET={view:k=>'view',edit:k=>'edit',orders:k=>k==='orders'?'edit':'view',ordersOnly:k=>k==='orders'?'edit':'none',
  office:k=>grpOf(k)==='Офис'?'edit':'none',p11:k=>grpOf(k)==='Производство 11'?'edit':'none',p9:k=>grpOf(k)==='Производство 9'?'edit':'none'};
/* готовые роли: одним выбором ставятся права на все вкладки (потом можно поправить вручную) */
const G_OF='Офис',G_P11='Производство 11',G_P9='Производство 9',G_ST='Склад',G_MAT='Материалы',G_QC='Качество',G_LAB='Этикетки',G_REP='Отчёты',G_REF='Справочник';
const ROLES=[
  ['office','Офис (заказы, клиенты, возвраты)',(k,g)=>g===G_OF?'edit':['sorders','stock','porders','porders9','plan','labels','catalog','report','mrep'].includes(k)?'view':isChat(k)?'edit':'none'],
  ['m11','Мастер Производства 11',(k,g)=>g===G_P11||g===G_QC||g===G_LAB||k==='qc'||k==='labels'?'edit':['mops','buy'].includes(k)?'edit':['mstock','catalog','stock','plan','mrep11'].includes(k)?'view':isChat(k)?'edit':'none'],
  ['w11','Рабочий Производства 11 (только этапы)',(k,g)=>['grease11','cast11','demold11','cut11','pack11','grout','prep11'].includes(k)?'edit':['porders','plan11','dry11','wh11','qc'].includes(k)?'view':k==='chatall'?'edit':'none'],
  ['m9','Мастер Производства 9',(k,g)=>g===G_P9||g===G_QC||g===G_LAB||k==='qc'||k==='labels'?'edit':['mops','buy'].includes(k)?'edit':['mstock','catalog','stock','plan','mrep9'].includes(k)?'view':isChat(k)?'edit':'none'],
  ['w9','Рабочий Производства 9 (только этапы)',(k,g)=>['cast9','demold9','sand9','pack9'].includes(k)?'edit':['porders9','plan9','dry9','wh9'].includes(k)?'view':k==='chatall'?'edit':'none'],
  ['store','Кладовщик',(k,g)=>g===G_ST||g===G_MAT||g===G_LAB?'edit':k==='returns'?'edit':['orders','catalog','porders','porders9','wh11','wh9','mrepS','mrepM','report','period','sizes','months'].includes(k)?'view':isChat(k)?'edit':'none'],
  ['acc','Бухгалтер (всё смотрит, ведёт оплаты)',(k,g)=>k==='clients'?'edit':isChat(k)?'edit':/^Администратор/.test(g)?'none':'view'],
  ['driver','Водитель',(k,g)=>['orders','sorders'].includes(k)?'view':isChat(k)?'edit':'none'],
  ['view','Всё только смотрит',(k,g)=>/^Администратор/.test(g)?'none':'view'],
  ['edit','Всё редактирует (кроме особых прав)',(k,g)=>/^Администратор/.test(g)?'none':'edit']];
function rolePerms(id){const R=ROLES.find(x=>x[0]===id);if(!R)return null;const p={};SEC().forEach(([k,,,ed,g])=>{const l=R[2](k,g||'');p[k]=l==='edit'&&!ed?'view':l;});return p;}
function presetIdOf(p){for(const [id] of ROLES){const q=rolePerms(id);if(SEC().every(([k])=>(p[k]||'none')===q[k]))return id;}return '';}
function summary(p){const v=SEC().map(([k])=>p[k]);if(SEC().every(([k,,,e])=>p[k]===(e?'edit':'view')))return 'всё редактирует';if(v.every(x=>x==='view'))return 'всё только смотрит';return 'по разделам';}
const OPEN=new Set();let PEOPLE={};
const OPENG=new Set();
/* права по разделам: [группа, [пункты]] в порядке вкладок */
function secGroups(){const out=[];for(const x of SEC()){const g=x[4]||'Другое';let G=out.find(y=>y[0]===g);if(!G){G=[g,[]];out.push(G);}G[1].push(x);}return out;}
/* общее значение раздела: none / view / edit (у пунктов «только просмотр» edit = view) / mix */
function grpVal(p,items){const v=items.map(([k])=>p[k]||'none');if(v.every(x=>x==='none'))return 'none';if(v.every(x=>x==='view'))return 'view';if(items.every(([k,,,ed])=>(p[k]||'none')===(ed?'edit':'view')))return 'edit';return 'mix';}
let NV=new Set();let ADDED='',ADDMSG='';
async function loadPeople(){try{const q=await fs.collection('people').get();PEOPLE={};NV=new Set();q.forEach(d=>{const x=d.data();if(x.email&&x.uname){PEOPLE[lower(x.email)]=x.name||'';if(x.nv)NV.add(lower(x.email));}});}catch(e){}}
function allNone(){const p={};SEC().forEach(([k])=>p[k]='none');return p;}
function pendingList(){const P=people(access||{});const own=lower((access||{}).owner);return Object.keys(PEOPLE).filter(e=>e!==own&&!P.has(e));}
async function openAccessFresh(){ADDED='';ADDMSG='';await loadPeople();openAccess();}
function openAccess(){
  let d=$('sa-access');if(!d){d=document.createElement('div');d.id='sa-access';d.setAttribute('data-noman','');document.body.appendChild(d);}
  const a=access||{};const P=people(a);
  const pend=pendingList();
  const ent=[...P.entries()];const rows=[...pend.map(e=>[e,allNone(),true]),...ent.filter(([e])=>!PEOPLE[e]),...ent.filter(([e])=>PEOPLE[e])];
  d.innerHTML='<div class="ag-card" style="max-width:560px;text-align:left"><div class="panel-head" style="margin-bottom:8px"><h2>Доступ</h2><span><button type="button" class="ghost sa-b" id="sa-accs">👥 Аккаунты: выход и удаление</button> <button type="button" class="link" id="sa-x">Закрыть</button></span></div>'+
    '<p class="muted" style="margin:0 0 12px;font-size:13px">Версия программы: '+esc(window.SKLAD_VERSION||'')+'. Владелец: <b>'+esc(PEOPLE[lower(a.owner)]||a.owner)+'</b>. Каждый сам создаёт аккаунт (имя пользователя и пароль). Новые аккаунты стоят первыми и ничего не видят, пока вы не дадите права. Нажмите на человека, чтобы открыть его права. Проще всего выбрать <b>Роль</b> (Офис, Мастер, Рабочий, Кладовщик, Водитель…) или «как у сотрудника» — все галочки поставятся сами. Можно и по разделам: справа у раздела выберите <b>Полный</b>, <b>Просмотр</b> или <b>Нет доступа</b> — сразу для всех его вкладок. <b>Вручную…</b> или стрелочка ▸ раскрывают раздел, и каждую вкладку можно настроить отдельно. Изменения сохраняются сразу.</p>'+
    '<div class="sa-gbox" style="padding:10px 12px;margin:0 0 14px"><b style="font-size:13px">🔗 Ссылка для нового сотрудника</b><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px"><input type="text" id="sa-link" readonly value="https://hgroup-k.github.io/sklad/" style="flex:1;min-width:200px" onclick="this.select()"><button type="button" class="primary sa-b" id="sa-cp">📋 Скопировать</button></div><p class="muted" style="font-size:12px;margin:6px 0 0">Отправьте её сотруднику (Viber, WhatsApp, Telegram). Он открывает ссылку, нажимает «Создать аккаунт», вписывает почту, имя и пароль. Потом он появится здесь сверху как «новый», и вы выбираете ему Роль.</p></div>'+
    (rows.length?rows.map(([e,p,isNew])=>'<details class="sa-person'+(isNew?' sa-new':'')+'" data-sa-d="'+esc(e)+'"'+(OPEN.has(e)?' open':'')+'><summary class="sa-ph"><span style="min-width:0"><b>'+esc(PEOPLE[e]||'ещё не создал аккаунт')+'</b> '+(isNew?'<span class="cbadge" style="background:#d97706">новый, без доступа</span> ':'')+(!isNew&&!PEOPLE[e]?'<span class="cbadge" style="background:#2563eb">добавлен заранее</span> ':'')+(e===ADDED?'<span class="cbadge" style="background:#2b7a4b">✅ только что</span> ':'')+((NV.has(e)||isNew)&&!(a.noverify||[]).includes(e)?(NV.has(e)?'<span class="cbadge" style="background:#b91c1c">почта не подтверждена</span> ':'')+'<button type="button" class="ghost sa-b" data-sa-nv="'+esc(e)+'">✅ Пустить без письма</button> ':'')+'<span class="muted" style="font-size:12px;word-break:break-all">'+esc(e)+(isNew?'':' · '+summary(p))+'</span></span>'+(isNew?'':'<button type="button" class="ghost del sa-b" data-sa-rm="'+esc(e)+'" style="margin-left:auto">Убрать</button>')+'</summary>'+
      '<div class="sa-gh" style="margin-bottom:4px"><b style="font-size:13px">Роль</b><select data-sa-role="'+esc(e)+'" style="max-width:300px"><option value="">'+(presetIdOf(p)?'':'своя настройка (по разделам ниже)')+'</option>'+ROLES.map(([id,n])=>'<option value="'+id+'"'+(presetIdOf(p)===id?' selected':'')+'>'+esc(n)+'</option>').join('')+'<optgroup label="Как у сотрудника">'+[...P.keys()].filter(x=>x!==e).map(x=>'<option value="as:'+esc(x)+'">как у '+esc(PEOPLE[x]||x)+'</option>').join('')+'</optgroup></select></div>'+
      secGroups().map(([g,items])=>{const adm=/^Администратор/.test(g);let gv=grpVal(p,items);if(adm&&(gv==='edit'||gv==='view'))gv='mix';const gk=e+'|'+g;const op=OPENG.has(gk)||(adm&&gv==='mix');const anyEd=items.some(x=>x[3]);
        return '<div class="sa-gbox'+(op?' open':'')+'" data-sa-gk="'+esc(gk)+'"><div class="sa-gh"><button type="button" class="sa-arr" data-sa-tg="'+esc(gk)+'">'+(op?'▾':'▸')+' '+esc(g)+' <small class="muted">('+items.length+')</small></button><select data-sa-g="'+esc(e)+'" data-g="'+esc(g)+'">'+
          (adm?[['none','Нет доступа'],['mix','По одному (выберите ниже)']]:[['none','Нет доступа'],['view','Просмотр'],...(anyEd?[['edit','Полный (редактирует)']]:[]),['mix','Вручную…']]).map(([v,n])=>'<option value="'+v+'"'+(gv===v?' selected':'')+'>'+n+'</option>').join('')+'</select></div>'+
          '<div class="sa-gb"'+(op?'':' hidden')+'>'+items.map(([k,l,t,ed])=>'<label class="sa-row"><span>'+esc(l)+(t?'<br><small class="muted">'+esc(t)+'</small>':'')+'</span><select data-sa-p="'+esc(e)+'" data-k="'+k+'">'+LV.filter(([v])=>ed||v!=='edit').map(([v,n])=>'<option value="'+v+'"'+(p[k]===v?' selected':'')+'>'+n+'</option>').join('')+'</select></label>').join('')+'</div></div>';}).join('')+'</details>').join('')
      :'<p class="muted">Других пользователей пока нет.</p>')+
    '<h3 style="margin:16px 0 6px">Добавить по почте заранее</h3><div class="filters" style="margin:0"><label class="fld wide"><span>Почта</span><input type="text" id="sa-email" inputmode="email" placeholder="name@gmail.com"></label>'+
    '<label class="fld"><span>Начать с</span><select id="sa-role"><option value="view">всё только смотрит</option><option value="edit">всё редактирует</option><option value="orders">заказы редактирует, остальное смотрит</option><option value="ordersOnly">только заказы, остального не видит</option><option value="office">только Офис (заказы и возвраты)</option><option value="p11">только Производство 11</option><option value="p9">только Производство 9</option>'+ROLES.map(([id,n])=>'<option value="r:'+id+'">роль: '+esc(n)+'</option>').join('')+'</select></label>'+
    '<label class="fld"><span>&nbsp;</span><button type="button" class="primary" id="sa-add" style="padding:8px 16px">Добавить</button></label></div><p class="muted" style="font-size:12px;margin:6px 0 0">После добавления права по каждому разделу можно поменять выше.</p><p class="err" id="sa-err" hidden></p><p id="sa-ok" style="color:#2b7a4b;font-size:13px;margin:6px 0 0;font-weight:600"'+(ADDMSG?'':' hidden')+'>'+esc(ADDMSG)+'</p>'+
    '<h3 style="margin:18px 0 6px">Перенос данных</h3><p class="muted" style="margin:0 0 8px;font-size:13px">Загрузите файл копии склада (.json): заказы, возвраты, журнал, справочники и план запишутся в эту базу. Записи с теми же номерами заменятся, остальное не трогается.</p>'+
    '<input type="file" id="sa-file" accept=".json,application/json"><p class="hint" id="sa-imp"></p></div>';
  d.hidden=false;
  const err=m=>{const e=$('sa-err');e.textContent=m||'';e.hidden=!m;};
  const save=async P2=>{
    const editors=[],viewers=[],perms={};
    for(const [e,p] of P2){const v=SEC().map(([k])=>p[k]);if(v.every(x=>x==='none'))continue;
      if(SEC().every(([k,,,ed])=>p[k]===(ed?'edit':'view')))editors.push(e);else if(v.every(x=>x==='view'))viewers.push(e);else{perms[e]={};SEC().forEach(([k])=>perms[e][k]=p[k]);}}
    try{await ACC.update({editors,viewers,perms});access={...access,editors,viewers,perms};openAccess();return true;}catch(x){err('Не удалось сохранить: '+(x.code||x.message)+(/permission/.test(x.code||'')?'. Вставьте новые правила базы в Firebase.':''));return false;}
  };
  $('sa-x').onclick=()=>{d.hidden=true;};
  $('sa-cp').onclick=()=>{const i=$('sa-link'),b=$('sa-cp');const ok=()=>{b.textContent='✅ Скопировано';setTimeout(()=>{b.textContent='📋 Скопировать';},2000);};const fb=()=>{i.select();try{document.execCommand('copy');}catch(_){}ok();};
    try{navigator.clipboard.writeText(i.value).then(ok,fb);}catch(_){fb();}};
  $('sa-accs').onclick=openAccounts;
  $('sa-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;const h=$('sa-imp');
    try{const snap=JSON.parse(await f.text());h.textContent='Переносим…';const n=await importSnap(snap,k=>h.textContent='Переносим… записано '+k);h.textContent='Готово: перенесено '+n+' записей. Страница обновится.';setTimeout(()=>location.reload(),1500);}
    catch(x){h.textContent='Не получилось: '+(x.message||x.code||x);}};
  $('sa-add').onclick=()=>addOne().catch(x=>{ADDED='';ADDMSG='';err('Не получилось добавить: '+(x&&(x.code||x.message)||x));const b=$('sa-add');if(b){b.disabled=false;b.textContent='Добавить';}});
  const addOne=async()=>{err('');ADDMSG='';const e=lower($('sa-email').value);if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)){err('Впишите почту полностью, например name@gmail.com');return;}
    if(e===lower(a.owner)){err('Это ваш адрес, у вас и так все права.');return;}
    const rv=$('sa-role').value;let p;if(rv.startsWith('r:'))p=rolePerms(rv.slice(2));
    else{const pr=PRESET[rv];p={};SEC().forEach(([k,,,ed])=>{const l=k==='chatmod'||k==='tasks'||k==='kick'?'none':isChat(k)&&rv!=='view'?'edit':pr(k);p[k]=l==='edit'&&!ed?'view':l;});}
    const P2=people(access);const was=P2.has(e)||!!PEOPLE[e];P2.set(e,p);
    const b=$('sa-add');b.disabled=true;b.textContent='Сохраняю…';
    ADDED=e;ADDMSG=(was?'✅ Права обновлены: ':'✅ Добавлено: ')+e+'. Он стоит в списке выше'+(PEOPLE[e]?'':' с пометкой «добавлен заранее»')+'.';OPEN.add(e);
    const ok=await save(P2);
    if(!ok){ADDED='';ADDMSG='';if(b.isConnected){b.disabled=false;b.textContent='Добавить';}return;}
    const x=document.querySelector('#sa-access [data-sa-d="'+(window.CSS&&CSS.escape?CSS.escape(e):e)+'"]');if(x)x.scrollIntoView({block:'center',behavior:'smooth'});};
  d.querySelectorAll('[data-sa-d]').forEach(x=>x.addEventListener('toggle',()=>{if(x.open)OPEN.add(x.dataset.saD);else OPEN.delete(x.dataset.saD);}));
  d.querySelectorAll('[data-sa-nv]').forEach(b=>b.onclick=async ev=>{ev.preventDefault();ev.stopPropagation();const e=b.dataset.saNv;const nv=[...new Set([...(access.noverify||[]),e])];
    try{await ACC.update({noverify:nv});access={...access,noverify:nv};OPEN.add(e);openAccess();}catch(x){err('Не удалось сохранить: '+(x.code||x.message)+'. Возможно, в Firebase ещё старые правила базы.');}});
  d.querySelectorAll('[data-sa-rm]').forEach(b=>b.onclick=ev=>{ev.preventDefault();ev.stopPropagation();if(!b.classList.contains('confirm')){b.classList.add('confirm');b.textContent='Точно?';return;}const P2=people(access);P2.delete(b.dataset.saRm);save(P2);});
  d.querySelectorAll('[data-sa-tg]').forEach(b=>b.onclick=ev=>{ev.preventDefault();const k=b.dataset.saTg;const box=b.closest('.sa-gbox');const op=!OPENG.has(k);if(op)OPENG.add(k);else OPENG.delete(k);box.classList.toggle('open',op);box.querySelector('.sa-gb').hidden=!op;b.firstChild.textContent=(op?'▾':'▸')+' '+b.firstChild.textContent.slice(2);});
  d.querySelectorAll('[data-sa-g]').forEach(c=>c.onchange=()=>{const e=c.dataset.saG,g=c.dataset.g;const gk=e+'|'+g;
    if(c.value==='mix'){OPENG.add(gk);const box=c.closest('.sa-gbox');box.classList.add('open');box.querySelector('.sa-gb').hidden=false;const b=box.querySelector('[data-sa-tg]');b.firstChild.textContent='▾ '+b.firstChild.textContent.slice(2);return;}
    const G=secGroups().find(x=>x[0]===g);if(!G)return;const P2=people(access);const p={...(P2.get(e)||allNone())};
    for(const [k,,,ed] of G[1])p[k]=c.value==='edit'?(ed?'edit':'view'):c.value;P2.set(e,p);save(P2);});
  d.querySelectorAll('[data-sa-role]').forEach(c=>c.onchange=()=>{const e=c.dataset.saRole,v=c.value;if(!v)return;const P2=people(access);
    const p=v.startsWith('as:')?{...(P2.get(v.slice(3))||allNone())}:rolePerms(v);if(!p)return;P2.set(e,p);OPEN.add(e);save(P2);});
  d.querySelectorAll('[data-sa-p]').forEach(c=>c.onchange=()=>{const P2=people(access);const p={...(P2.get(c.dataset.saP)||allNone())};p[c.dataset.k]=c.value;P2.set(c.dataset.saP,p);save(P2);});
}
})();
