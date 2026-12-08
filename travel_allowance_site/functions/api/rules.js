const out=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const validId=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(s);
export async function onRequest({request,env}){
 try{
 const u=new URL(request.url), method=request.method;
 if(method==='GET'){
 const id=u.searchParams.get('id');
 if(id){if(!validId(id))return out({error:'잘못된 ID'},400);const row=await env.RULES_DB.prepare('SELECT body FROM rules WHERE id=? AND deleted=0').bind(id).first();return row?out(JSON.parse(row.body)):out({error:'규칙 없음'},404);}
 const {results}=await env.RULES_DB.prepare('SELECT id,name,deleted FROM rules').all();return out({works:results.filter(x=>!x.deleted).map(x=>({id:x.id,name:x.name,rules:'/api/rules?id='+x.id})),deleted:results.filter(x=>x.deleted).map(x=>x.id)});
 }
 if(method!=='POST')return out({error:'허용되지 않는 요청'},405);
 if(request.headers.get('Origin')!==u.origin)return out({error:'출처 불일치'},403);
 if(!env.ADMIN_PASSWORD)return out({error:'관리자 비밀번호 미설정'},503);
 const raw=await request.text();if(raw.length>500000)return out({error:'규칙 파일 크기 초과'},413);
 const p=JSON.parse(raw);const enc=new TextEncoder();const a=await crypto.subtle.digest('SHA-256',enc.encode(String(p.password??''))),b=await crypto.subtle.digest('SHA-256',enc.encode(env.ADMIN_PASSWORD));if(!crypto.subtle.timingSafeEqual(a,b))return out({error:'비밀번호 불일치'},401);
 if(p.action==='login')return out({ok:true});
 if(p.action==='delete'&&validId(p.id)){await env.RULES_DB.prepare('INSERT INTO rules(id,name,body,deleted) VALUES(?,?,?,1) ON CONFLICT(id) DO UPDATE SET deleted=1,body=NULL').bind(p.id,p.id,null).run();return out({ok:true});}
 if(p.action==='register'){const r=p.rule;if(!r||!validId(r.id)||typeof r.name!=='string'||!r.name.trim()||r.name.length>150||!Array.isArray(r.rules)||!r.rules.length||r.rules.some(x=>!x||typeof x.id!=='string'||typeof x.name!=='string'))return out({error:'규칙 JSON 형식 오류'},400);if(r.id==='annual-work-plan' && !(await env.RULES_DB.prepare('SELECT id FROM rules WHERE id=? AND deleted=1').bind(r.id).first()))return out({error:'기본 규칙 ID 중복'},409);const result=await env.RULES_DB.prepare('INSERT INTO rules(id,name,body,deleted) VALUES(?,?,?,0) ON CONFLICT(id) DO UPDATE SET name=excluded.name,body=excluded.body,deleted=0 WHERE rules.deleted=1').bind(r.id,r.name,JSON.stringify(r)).run();if(!result.meta.changes)return out({error:'중복 ID'},409);return out({ok:true});}
 return out({error:'잘못된 요청'},400);
 }catch{return out({error:'요청 처리 실패: D1 연결 및 설정 확인'},500);}
}
