import {onRequestPost} from '../travel_allowance_site/functions/api/work.js';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const mem=new DatabaseSync(':memory:');
const env={ADMIN_PASSWORD:crypto.randomUUID(),RULES_DB:{
 prepare(s){return {sql:s,args:[],bind(...args){this.args=args;return this},first(){return mem.prepare(s).get(...this.args)},run(){return {meta:mem.prepare(s).run(...this.args)}}}},
 batch(list){return list.map(q=>q.sql.startsWith('SELECT')?{results:mem.prepare(q.sql).all(...q.args)}:q.run())}
}};
const app=createServer(async(req,res)=>{
 if(req.url==='/api/work'){
  let body='';for await(const b of req)body+=b;
  const r=await onRequestPost({env,request:new Request(origin+req.url,{method:'POST',headers:req.headers,body})});
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());return
 }
 if(!['/library/work-manager','/library/work-sync.js'].includes(req.url)){res.writeHead(404);res.end();return}
 const js=req.url.endsWith('.js');
 res.setHeader('Content-Type',js?'application/javascript':'text/html; charset=utf-8');
 res.end(await readFile('travel_allowance_site'+req.url+(js?'':'.html')));
});
await new Promise(r=>app.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+app.address().port;
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
const errors=[];
async function screen(width=1300){
 const p=await b.newPage({viewport:{width,height:870}});p.setDefaultTimeout(6000);
 p.on('pageerror',e=>{errors.push(e);console.error(e)});
 p.on('dialog',d=>d.accept());
 await p.route('https://**/*',r=>r.abort());
 await p.goto(origin+'/library/work-manager');
 await p.waitForSelector('#wmLogin:enabled');return p;
}
async function login(p,name,pw){
 await p.click('#wmLogin');await p.fill('#wmId',name);await p.fill('#wmPw',pw);
 await p.click('#wmEnter');
 await p.waitForFunction(n=>document.querySelector('#wmUser').textContent===n&&ready,name);
}
async function add(p,name){
 await p.click('#sideAdd');await p.fill('#name',name);await p.click('#submitTask');
 await p.waitForFunction(()=>!dirty&&!sending);
}
const names=p=>p.evaluate(()=>templates.map(t=>t.name));
try{
 const admin=await screen(),pc=await screen(),phone=await screen(390),other=await screen();
 await login(admin,'admin',env.ADMIN_PASSWORD);
 await admin.click('#wmMembers');
 const pw=crypto.randomUUID();
 for(const n of ['alpha','beta']){
  await admin.fill('#wmNewId',n);await admin.fill('#wmNewPw',pw);await admin.click('#wmNew button');
  await admin.waitForSelector('#wmRows b:text("'+n+'")');
 }
 await add(pc,'기기');assert.equal(mem.prepare("SELECT rev FROM wm_accounts WHERE name='alpha'").get().rev,0);
 await login(pc,'alpha',pw);
 assert.equal(await pc.evaluate(()=>localStorage.getItem('wm_data')),null);
 await add(phone,'스마트폰');await login(phone,'alpha',pw);
 assert.deepEqual(await names(phone),['기기','스마트폰']);
 await pc.evaluate(()=>pull());assert.deepEqual(await names(pc),await names(phone));
 await login(other,'beta',pw);assert.deepEqual(await names(other),[]);
 assert.equal(await other.evaluate(()=>call('members').catch(e=>e.status)),403);
 await add(pc,'동기화');await phone.evaluate(()=>pull());assert.deepEqual(await names(phone),await names(pc));
 await pc.evaluate(()=>{templates[0].name='충돌';save()});await pc.waitForFunction(()=>!sending&&!dirty);
 await phone.evaluate(()=>{templates[0].name='보존';save()});await phone.waitForSelector('#wmReload:visible');
 assert.equal((await names(phone))[0],'보존');assert.equal((await names(pc))[0],'충돌');
 await pc.click('#wmExit');await pc.waitForSelector('#wmLogin:enabled');assert.deepEqual(await names(pc),[]);
 await admin.click('#wmRows .wmRow:first-child button:text("사용 중지")');
 await admin.waitForSelector('#wmRows button:text("사용 재개")');
 assert.equal(await phone.evaluate(()=>call('read').catch(e=>e.status)),401);
 const alpha=admin.locator('#wmRows .wmRow').first();
 await alpha.getByText('사용 재개').click();
 await alpha.getByText('사용 중지').waitFor();
 const dl=admin.waitForEvent('download');await alpha.getByText('백업').click();
 const backup=JSON.parse(await readFile(await (await dl).path(),'utf8'));
 assert.equal(backup.templates[0].name,'충돌');
 backup.templates[0].name='복원됨';
 const pick=admin.waitForEvent('filechooser');await alpha.getByText('복원').click();
 await (await pick).setFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await admin.waitForSelector('#wmFeedback:text("복원 완료")');
 await alpha.getByText('비밀번호').click();
 const changed=crypto.randomUUID();await admin.fill('#wmResetPw',changed);await admin.click('#wmResetForm button:first-of-type');
 await admin.waitForSelector('#wmFeedback:text("변경했습니다")');
 await login(pc,'alpha',changed);assert.equal((await names(pc))[0],'복원됨');
 assert.equal(await pc.evaluate(()=>call('save',{uid:'admin',rev:0,data:currentData()}).catch(e=>e.status)),401);
 assert.equal(await pc.evaluate(()=>call('delete',{target:'admin'}).catch(e=>e.status)),403);
 assert.deepEqual(errors,[]);console.log('WORK_SYNC_PASS');
}finally{await b.close();app.close()}
