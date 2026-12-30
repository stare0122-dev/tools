// Local state and the signed-in workspace never share a storage key.
let guestSnapshot=localStorage.getItem("wm_data"),account=null,version=-1,ready=false,dirty=false,sending=false,conflict=false,reading=false,saveTimer;
const localData=()=>JSON.parse(localStorage.getItem('wm_data')||'null');
const state=(message,problem=false)=>{
 $('wmState').textContent=message;
 $('wmState').classList.toggle('problem',problem);
 $('wmRetry').hidden=!(dirty&&problem&&!conflict);
 $('wmReload').hidden=!conflict;
};
const timestamp=n=>new Date(n).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
async function call(action,fields={}){
 const resp=await fetch('/api/work',{method:'POST',cache:'no-store',redirect:'error',
  headers:{'Content-Type':'application/json','X-Work':'1'},
  body:JSON.stringify({action,uid:account?.uid,...fields}),signal:AbortSignal.timeout(15000)});
 const result=await resp.json();
 if(!resp.ok)throw Object.assign(Error(result.error||'요청 실패'),{status:resp.status});
 return result;
}
function validDiary(d){
 const date=k=>typeof k==='string'&&/^\d{4}-\d\d-\d\d$/.test(k)&&Number.isFinite(Date.parse(k));
 if(!Array.isArray(d?.templates)||!d.templates.every(t=>typeof t?.id==='string'&&typeof t.name==='string'&&date(t.due)&&(!t.duration||Number(t.duration)>0&&Number(t.duration)<=10000)))throw Error('업무 파일을 확인하세요.');
 for(const map of [d.holidayMap,d.dayStyles,d.dayOverrides])if(map&&!Object.keys(map).every(date))throw Error('날짜 형식 오류');
 return d;
}
function applyDiary(d){
 d=validDiary(d||{templates:[]});
 templates=d.templates;completions=d.completions||{};weekendAnchor=d.weekendAnchor||Object.values(d.weekendMap||{}).find(Boolean)||'';
 holidayMap=d.holidayMap||{};dayOverrides=d.dayOverrides||{};dayStyles=d.dayStyles||{};
 render();syncVisible();
}
function persist(){
 if(!ready)return;
 if(!account){
  if(localStorage.getItem('wm_data')!==guestSnapshot){
   dirty=true;conflict=true;state('다른 탭에서 기기 자료가 변경됐습니다. 백업 후 다시 여세요.',true);return;
  }
  localStorage.setItem('wm_data',JSON.stringify(currentData()));
  guestSnapshot=localStorage.getItem('wm_data');state('이 브라우저에만 저장됨');return;
 }
 dirty=true;
 if(conflict)return;
 state('서버에 저장 중…');clearTimeout(saveTimer);saveTimer=setTimeout(flush,200);
}
async function flush(){
 if(sending||!dirty||conflict)return;
 sending=true;dirty=false;
 try{
  const result=await call('save',{rev:version,data:currentData()});
  version=result.rev;sending=false;
  if(dirty)return flush();
  state('동기화 완료 · '+timestamp(result.updated));
 }catch(e){
  dirty=true;sending=false;
  if(e.status===409||e.status===401){
   conflict=true;
   state((e.status===409?'다른 기기에서 수정했습니다.':'로그인이 만료되었거나 계정이 바뀌었습니다.')+' 저장 중지 · 현재 내용을 파일로 백업한 뒤 서버 자료를 다시 여세요.',true);
  }else state('저장 실패 · '+(e.status?e.message:'연결을 확인하고 재시도하세요.'),true);
 }
}
$('wmRetry').onclick=flush;
$('wmReload').onclick=()=>{
 if(confirm('현재 화면의 자료를 파일로 백업하고 서버 자료를 다시 여시겠습니까?')){
  $('saveDataFile').click();
  if(confirm('백업 파일이 저장됐나요? 확인하면 현재 화면의 미저장 변경을 닫습니다.')){dirty=false;location.reload()}
 }
};
function editing(){return document.querySelector('dialog[open]')||document.activeElement.matches('input:not([type=checkbox]),textarea')}
async function pull(first=false){
 if(reading||dirty||sending||!account||(!first&&(editing()||document.hidden)))return;
 reading=true;
 try{
  const r=await call('read',{rev:version});
  if(dirty||sending||(!first&&editing())||r.rev<version)return;
  if(r.rev!==version){applyDiary(r.data);version=r.rev}
  state(version?'동기화 완료 · '+timestamp(r.updated):'내 계정 · 새 업무가 자동 저장됩니다.');
 }catch(e){
  if(first)throw e;
  if(e.status===401&&!dirty&&!sending)location.reload();
  else if(!dirty)state('동기화 지연 · 연결 후 다시 확인합니다.',true);
 }finally{reading=false}
}
// Only import after interactive login. Remove the guest copy only after a
// successful conditional write, and only if another tab hasn't edited it.
function mergeGuest(server,guest){
 const next=structuredClone(server);
 let preferLocal;
 function conflictValue(remote,local){
  if(preferLocal===undefined)preferLocal=confirm('같은 업무 또는 설정이 다릅니다. 충돌 항목은 이 기기 값을 사용할까요? 취소하면 계정 값을 유지합니다. 두 원본을 백업합니다.');
  return preferLocal?local:remote;
 }
 const byId=new Map(next.templates.map((t,i)=>[t.id,i]));
 for(const t of guest.templates){
  const i=byId.get(t.id);
  if(i===undefined)next.templates.push(t);
  else if(JSON.stringify(t)!==JSON.stringify(next.templates[i]))next.templates[i]=conflictValue(next.templates[i],t);
 }
 for(const key of ['completions','holidayMap','dayOverrides','dayStyles']){
  next[key]??={};
  for(const [k,v] of Object.entries(guest[key]||{})){
   if(!Object.hasOwn(next[key],k))Object.defineProperty(next[key],k,{value:v,enumerable:true,writable:true,configurable:true});
   else if(JSON.stringify(v)!==JSON.stringify(next[key][k]))next[key][k]=conflictValue(next[key][k],v);
  }
 }
 if(guest.weekendAnchor&&next.weekendAnchor!==guest.weekendAnchor)
  next.weekendAnchor=next.weekendAnchor?conflictValue(next.weekendAnchor,guest.weekendAnchor):guest.weekendAnchor;
 if(preferLocal!==undefined)backupMember({name:'동기화전'},{server,guest});
 return next;
}
async function migrate(){
 const raw=localStorage.getItem('wm_data');
 if(!raw)return;
 if(raw!==guestSnapshot)throw Error('기기 자료 변경');
 const guest=validDiary(JSON.parse(raw));
 const server=await call('read');
 const data=server.data?mergeGuest(validDiary(server.data),guest):guest;
 await call('save',{data:{...data,format:'my-work-diary'},rev:server.rev});
 if(localStorage.getItem('wm_data')===raw)localStorage.removeItem('wm_data');
}
$('wmLogin').onclick=()=>{$('wmErr').textContent='';$('wmDialog').showModal()};
$('wmForm').onsubmit=async e=>{
 e.preventDefault();
 if(dirty||guestSnapshot!==localStorage.getItem('wm_data')){$('wmErr').textContent='다른 탭의 변경 사항을 확인하고 새로고침하세요.';return}
 $('wmEnter').disabled=true;$('wmDialog').inert=true;
 try{
  account=await call('login',{name:$('wmId').value.trim(),password:$('wmPw').value});
  try{await migrate()}catch(err){
   alert('기기 자료 자동 이전이 완료되지 않았습니다. 원본은 기기에 남아 있습니다. 로그아웃 후 자료를 확인하고 다시 로그인하세요.');
  }
  location.reload();
 }catch(err){$('wmErr').textContent=err.status?err.message:'로그인 서버를 확인하세요.'}
 finally{$('wmDialog').inert=false;$('wmPw').value='';$('wmEnter').disabled=false}
};
$('wmExit').onclick=async()=>{
 if(dirty||sending)return alert('저장되지 않은 업무가 있습니다. 동기화 또는 백업을 먼저 완료하세요.');
 try{await call('logout');location.reload()}catch(e){if(e.status===401)location.reload();else state('로그아웃 실패 · 다시 시도하세요.',true)}
};
function backupMember(u,d){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'}));
 a.download=u.name+'-업무-'+fmt(today)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
async function adminAction(fn){
 const dialog=$('wmAdmin');
 if(dialog.inert)return;
 dialog.inert=true;
 try{await fn();await members()}
 catch(e){$('wmFeedback').textContent=e.status?e.message:'처리에 실패했습니다. 파일과 연결을 확인하세요.'}
 finally{dialog.inert=false}
}
async function members(){
 const {users,logs}=await call('members');
 $('wmRows').replaceChildren();$('wmLogs').replaceChildren();
 for(const u of users){
  const row=document.createElement('div');row.className='wmRow';
  const label=document.createElement('b');label.textContent=u.name+(u.disabled?' · 중지':'')+(u.updated?' · '+timestamp(u.updated):' · 저장 내역 없음');row.append(label);
  const btn=(text,fn)=>{const b=document.createElement('button');b.className='ghost';b.textContent=text;b.onclick=fn;row.append(b)};
  const target=u.uid;
  btn('비밀번호',()=>{
   $('wmResetTitle').textContent=u.name+' 비밀번호 변경';$('wmReset').showModal();
   $('wmResetForm').onsubmit=e=>{
    e.preventDefault();const password=$('wmResetPw').value;$('wmResetPw').value='';$('wmReset').close();
    adminAction(async()=>{await call('reset',{target,password});$('wmFeedback').textContent='비밀번호를 변경했습니다.'})
   }
  });
  btn(u.disabled?'사용 재개':'사용 중지',()=>adminAction(()=>call(u.disabled?'enable':'disable',{target})));
  if(u.rev)btn('백업',()=>adminAction(async()=>backupMember(u,(await call('read',{target})).data)));
  btn('복원',()=>{
   const f=document.createElement('input');f.type='file';f.accept='.json';
   f.onchange=()=>adminAction(async()=>{
    const d=validDiary(JSON.parse(await f.files[0].text()));
    if(!confirm(u.name+' 계정의 전체 업무를 이 파일로 교체할까요? 기존 자료는 먼저 백업하세요.'))return;
    await call('save',{target,rev:u.rev,data:{...d,format:'my-work-diary'}});$('wmFeedback').textContent='복원 완료';
   });f.click();
  });
  if(u.disabled)btn('영구 삭제',()=>{if(prompt('업무 자료까지 삭제됩니다. 확정하려면 아이디를 입력하세요.\n'+u.name)===u.name)adminAction(()=>call('delete',{target,rev:u.rev}))});
  $('wmRows').append(row);
 }
 for(const l of logs){const div=document.createElement('div');div.textContent=timestamp(l.at)+' · '+l.name;$('wmLogs').append(div)}
}
$('wmNew').onsubmit=e=>{
 e.preventDefault();const name=$('wmNewId').value.trim(),password=$('wmNewPw').value;
 adminAction(async()=>{await call('create',{name,password});$('wmNew').reset();$('wmFeedback').textContent=name+' 회원을 추가했습니다.'})
};
$('wmMembers').onclick=()=>{$('wmAdmin').showModal();adminAction(async()=>{})};
window.addEventListener('beforeunload',e=>{if(dirty||sending){e.preventDefault();e.returnValue=''}});
window.addEventListener('pageshow',e=>{if(e.persisted&&!dirty)location.reload()});
window.addEventListener('online',()=>dirty?flush():pull());
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(dirty)flush()}else if(ready)pull()});
async function boot(){
 document.querySelector('.shell').inert=true;
 try{
  try{account=await call('me')}catch(e){if(e.status!==401)throw e}
  $('wmLogin').hidden=!!account;$('wmExit').hidden=!account;
  if(account)$('wmUser').textContent=account.name;
  if(account){
   $('wmMembers').hidden=!account.admin;
   await pull(true);setInterval(()=>pull(),120000);
   window.addEventListener('focus',()=>{if(ready)pull()});
   $('storageNote').textContent='회원 전용 저장 · 다른 기기의 변경은 화면 복귀 시 또는 2분마다 확인합니다. 꾸미기는 기기별로 적용됩니다.';
  }else{
   applyDiary(localData());
   state('로그인 없이 이 브라우저에만 저장');

  }
  ready=true;
 }catch(e){
  if(!account){
   applyDiary(localData());ready=true;state('서버 연결 불가 · 기기 전용으로 사용 중',true);
  }else state('자료를 불러오지 못했습니다. 새로고침하세요.',true);
 }finally{$('wmLogin').disabled=false;document.querySelector('.shell').inert=!ready}
}
boot();
