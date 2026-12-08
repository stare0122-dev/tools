// Conservative text-based checks. A missing signal is not proof of an error.
export function reviewWork(rule, units) {
 const texts=units.map(u=>u.text.normalize('NFC').trim());
 const full=texts.join('\n');
 const compact=s=>s.replace(/\s/g,'');
 const has=s=>compact(full).includes(compact(s));
 const result=(message,i=-1)=>({message,i});
 const missing=(groups)=>{const m=groups.filter(g=>!g.some(has));return m.length?result('문구 미발견: '+m.map(g=>g.join(' / ')).join(', ')):null;};
 const unknown=()=>result('자동 판정 보류: 문서에서 비교 대상 또는 구조를 확정할 수 없습니다. '+(rule.description||rule.name));
 const d=rule.detection;
 if(d?.type==='required_groups')return missing(d.groups);
 if(d?.type==='contains'){const i=texts.findIndex(t=>t.includes(d.text));return i<0?null:result('등록 문구 발견',i);}
 if(d?.type==='missing')return missing([[d.text]]);
 if(d)return unknown();
 const id=rule.id;
 const groups={
 'AWP-007':[['조직도','조직 및 주요업무']], 'AWP-008':[['국장','실장','소장','기관장'],['연락처','전화','☎']],
 'AWP-009':[['팀','과'],['팀장','과장'],['연락처','전화','☎']], 'AWP-010':[['주요업무']],
 'AWP-021':[['연번'],['선정일'],['건명'],['수상내역','사업비'],['주최','주관']],
 'AWP-026':[['추진과제','분야별','정책과제']], 'AWP-041':[['담당팀','담당과','담당부서'],['연락처','전화','☎']],
 'AWP-042':[['목표','목적']], 'AWP-043':[['사업개요','사업 개요'],['사업기간','기간'],['사업내용','내용']],
 'AWP-047':[['공약번호','공약 번호']]
 };
 if(groups[id]){if(id==='AWP-047'&&!has('공약'))return unknown();return missing(groups[id])||unknown();}
 const cover=texts.slice(0,30).join(' ');const year=Number(cover.match(/(20\d{2})\s*(?:년도|년)?\s*주요\s*업무\s*계획/)?.[1]);
 const headings={'AWP-013':[/^\s*(?:[ⅠⅡⅢIVX.\d]+\s*)?(20\d{2})\s*년(?:도)?\s*(?:주요\s*)?성과/, -1], 'AWP-014':[/^\s*(20\d{2})\s*년(?:도)?\s*평가/,-1], 'AWP-015':[/^\s*(?:[ⅠⅡⅢIVX.\d]+\s*)?(20\d{2})\s*년(?:도)?\s*정책\s*목표/,0]};
 if(headings[id]&&year){const [re,offset]=headings[id];const hits=texts.map((t,i)=>({m:t.match(re),i})).filter(x=>x.m);const bad=hits.find(x=>Number(x.m[1])!==year+offset);return bad?result(`기준연도 ${year+offset}년과 불일치`,bad.i):hits.length?null:unknown();}
 if(id==='AWP-055'){const re=/(20\d{2})[.년/-]\s*(\d{1,2})(?:[.월/-]\s*(\d{1,2}))?\s*(?:일)?\s*[~～–]\s*(20\d{2})[.년/-]\s*(\d{1,2})(?:[.월/-]\s*(\d{1,2}))?/;let seen=false;for(let i=0;i<texts.length;i++){const m=texts[i].match(re);if(!m)continue;seen=true;const a=+m[1]*10000 + +m[2]*100 + +(m[3]||1),b=+m[4]*10000 + +m[5]*100 + +(m[6]||1);if(a>b)return result('시작일이 종료일보다 늦습니다.',i);}return seen?null:unknown();}
 // No reliable table/section schema is supplied for the remaining comparisons.
 return unknown();
}
