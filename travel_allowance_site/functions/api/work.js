// Only the session cookie identifies the account. The client uid guards against
// another tab signing into a different account during an edit.
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
async function derive(password,salt){
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256));
}
function equal(a,b){
 let diff=a.length^b.length;
 for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return !diff;
}
const schema=[
 'CREATE TABLE IF NOT EXISTS wm_accounts(uid TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, salt TEXT, digest TEXT, disabled INTEGER DEFAULT 0, rev INTEGER DEFAULT 0, body TEXT, updated INTEGER)',
 'CREATE TABLE IF NOT EXISTS wm_sessions(token TEXT PRIMARY KEY, uid TEXT NOT NULL, expires INTEGER NOT NULL)',
 'CREATE INDEX IF NOT EXISTS wm_exp ON wm_sessions(expires)',
 'CREATE TABLE IF NOT EXISTS wm_logins(id INTEGER PRIMARY KEY, name TEXT, at INTEGER)',
 'CREATE TABLE IF NOT EXISTS wm_limits(bucket TEXT PRIMARY KEY, count INTEGER, until_at INTEGER)'
];
const reply=(obj={},status=200,cookie)=>Response.json(obj,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...(cookie?{'Set-Cookie':cookie}:{})}});
const fail=(error,code=400)=>reply({error},code);
const cookie=(v,ttl)=>'__Host-wm='+v+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+ttl;
const validName=s=>typeof s==='string'&&/^[가-힣A-Za-z0-9_.-]{1,32}$/.test(s);
export async function onRequestPost({env,request}){
 try{
 const db=env.RULES_DB;
 if(!db||!env.ADMIN_PASSWORD)return fail('업무 저장소 설정을 확인하세요.',503);
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('X-Work')!=='1'||request.headers.get('Content-Type')!=='application/json')return fail('요청 확인 실패',403);
 if(Number(request.headers.get('Content-Length'))>1900000)return fail('저장 용량을 초과했습니다.',413);
 const input=await request.json().catch(()=>null);
 if(!input||typeof input.action!=='string')return fail('요청 형식 오류');
 const {action,name,password,uid,target,rev}=input;
 const now=Date.now();
 const q=(sql,...values)=>values.length?db.prepare(sql).bind(...values):db.prepare(sql);
 if(action==='login'){
  if(!validName(name)||typeof password!=='string'||!password||password.length>256)return fail('아이디 또는 비밀번호를 확인하세요.',401);
  await db.batch(schema.map(sql=>q(sql)));
  const bucket=await hash((request.headers.get('CF-Connecting-IP')||'local')+'|'+Math.floor(now/600000));
  const {count}=await q('INSERT INTO wm_limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',bucket,now+1200000).first();
  if(count>20)return fail('로그인 시도가 많습니다. 10분 후 다시 시도하세요.',429);
  let id;
  if(name==='admin'){
   if(equal(await hash(password),await hash(env.ADMIN_PASSWORD)))id='admin';
  }else{
   const member=await q('SELECT uid,salt,digest,disabled FROM wm_accounts WHERE name=?',name).first();
   const digest=await derive(password,member?.salt||random());
   if(member&&!member.disabled&&equal(digest,member.digest))id=member.uid;
  }
  if(!id)return fail('아이디 또는 비밀번호를 확인하세요.',401);
  if(id==='admin')await q("INSERT OR IGNORE INTO wm_accounts(uid,name) VALUES('admin','admin')").run();
  const token=random(),ttl=43200;
  await db.batch([
   q('DELETE FROM wm_sessions WHERE expires<=?',now),q('DELETE FROM wm_limits WHERE until_at<=? OR bucket=?',now,bucket),
   q('INSERT INTO wm_sessions VALUES(?,?,?)',await hash(token+env.ADMIN_PASSWORD),id,now+ttl*1000),
   q('INSERT INTO wm_logins(name,at) VALUES(?,?)',name,now),
   q('DELETE FROM wm_logins WHERE id NOT IN (SELECT id FROM wm_logins ORDER BY id DESC LIMIT 30)')
  ]);
  return reply({uid:id},200,cookie(token,ttl));
 }
 const raw=request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-wm=([0-9a-f]{64})(?:;|$)/)?.[1];
 if(!raw)return fail('로그인해 주세요.',401);
 const token=await hash(raw+env.ADMIN_PASSWORD);
 const session=await q('SELECT s.uid,a.name,a.disabled FROM wm_sessions s LEFT JOIN wm_accounts a ON a.uid=s.uid WHERE token=? AND expires>?',token,now).first();
 if(!session||session.disabled||session.uid!=='admin'&&!session.name)return fail('다시 로그인해 주세요.',401);
 const admin=session.uid==='admin';
 if(action==='me')return reply({uid:session.uid,name:admin?'admin':session.name,admin});
 if(uid!==session.uid)return fail('계정이 변경되었습니다. 다시 로그인하세요.',401);
 if(action==='logout'){
  await q('DELETE FROM wm_sessions WHERE token=?',token).run();
  return reply({},200,cookie('',0));
 }
 if(!admin&&!['read','save'].includes(action))return fail('관리자만 사용할 수 있습니다.',403);
 if(admin&&action==='members'){
  const [users,logs]=await db.batch([q("SELECT uid,name,disabled,rev,updated FROM wm_accounts WHERE uid!='admin' ORDER BY name"),q('SELECT name,at FROM wm_logins ORDER BY id DESC LIMIT 30')]);
  return reply({users:users.results,logs:logs.results});
 }
 if(admin&&['create','reset'].includes(action)){
  if(typeof password!=='string'||!password.trim()||password.length>256)return fail('비밀번호를 입력하세요.');
  const salt=random(),digest=await derive(password,salt);
  if(action==='create'){
   if(!validName(name)||name.toLowerCase()==='admin')return fail('한글·영문·숫자·점·밑줄·하이픈 1~32자로 입력하세요. admin은 예약된 이름입니다.');
   const result=await q('INSERT OR IGNORE INTO wm_accounts(uid,name,salt,digest) VALUES(?,?,?,?)',crypto.randomUUID(),name,salt,digest).run();
   return result.meta.changes?reply():fail('이미 등록된 아이디입니다.',409);
  }
  if(typeof target!=='string'||target==='admin')return fail('회원을 선택하세요.');
  await db.batch([q('UPDATE wm_accounts SET salt=?,digest=? WHERE uid=?',salt,digest,target),q('DELETE FROM wm_sessions WHERE uid=?',target)]);
  return reply();
 }
 if(admin&&target==='admin')return fail('대상 오류');
 const id=admin&&target?target:session.uid;
 if(typeof id!=='string')return fail('회원을 선택하세요.');
 if(admin&&id!=='admin'&&['disable','enable','delete'].includes(action)){
  const change=action==='delete'?q('DELETE FROM wm_accounts WHERE disabled=1 AND uid=? AND rev=?',id,rev):q('UPDATE wm_accounts SET disabled=? WHERE uid=?',action==='disable'?1:0,id);
  const [result]=await db.batch([change,q('DELETE FROM wm_sessions WHERE uid=?',id)]);
  return result.meta.changes?reply():fail('회원 정보를 다시 확인하세요.',409);
 }
 if(action==='read'){
  const row=await q('SELECT rev,updated,CASE WHEN rev=? THEN NULL ELSE body END AS body FROM wm_accounts WHERE uid=?',rev??-1,id).first();
  return row?reply({rev:row.rev,updated:row.updated,data:row.body?JSON.parse(row.body):null}):fail('회원 정보 없음',404);
 }
 if(action==='save'){
  const d=input.data;
  if(!Number.isSafeInteger(rev)||!Array.isArray(d?.templates)||d.format!=='my-work-diary')return fail('업무 파일 형식 오류');
  const body=JSON.stringify(d);
  if(enc.encode(body).length>1800000)return fail('저장 용량을 초과했습니다. 파일로 백업하세요.',413);
  const result=await q('UPDATE wm_accounts SET body=?,rev=rev+1,updated=? WHERE uid=? AND rev=? AND EXISTS(SELECT 1 FROM wm_sessions WHERE token=? AND expires>?)',body,now,id,rev,token,now).run();
  return result.meta.changes?reply({rev:rev+1,updated:now}):fail('다른 기기에서 변경되었습니다.',409);
 }
 return fail('지원하지 않는 작업입니다.');
 }catch{return fail('업무 저장소 연결 실패 · 잠시 후 다시 시도하세요.',503)}
}
