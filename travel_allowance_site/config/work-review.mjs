// Conservative text-based checks. A missing signal is not proof of an error.
function originalReview(rule, units) {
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

const anchors = {"AWP-003": ["목차", "조직 및 주요업무"], "AWP-006": ["조직 및 주요업무", "성과 및 평가", "정책목표"], "AWP-007": ["조직 및 주요업무"], "AWP-008": ["국장", "실장", "소장", "기관장"], "AWP-009": ["팀장", "과장"], "AWP-010": ["조직 및 주요업무"], "AWP-011": ["담당팀", "담당과", "담당부서"], "AWP-012": ["연락처", "☎"], "AWP-013": ["성과 및 평가"], "AWP-014": ["평가"], "AWP-015": ["정책목표"], "AWP-016": ["성과목표", "예산"], "AWP-017": ["실적", "목표"], "AWP-018": ["성과 및 평가", "정책목표"], "AWP-019": ["성과 및 평가"], "AWP-020": ["수상", "공모"], "AWP-021": ["선정일", "수상", "공모"], "AWP-022": ["선정일", "수상", "공모"], "AWP-023": ["성과 및 평가"], "AWP-024": ["주요성과", "평가"], "AWP-025": ["정책목표"], "AWP-026": ["추진과제", "정책목표"], "AWP-027": ["성과목표", "총괄표"], "AWP-028": ["성과목표", "사업명"], "AWP-029": ["정책과제", "성과목표"], "AWP-030": ["성과목표"], "AWP-031": ["사업번호", "사업명"], "AWP-032": ["사업명", "성과목표"], "AWP-033": ["사업명", "총괄표"], "AWP-034": ["사업명", "총괄표"], "AWP-035": ["정책과제", "사업명"], "AWP-036": ["성과목표"], "AWP-037": ["예산", "사업비"], "AWP-038": ["신규", "계속", "공약"], "AWP-039": ["사업명", "사업개요"], "AWP-040": ["사업번호", "사업명"], "AWP-041": ["담당팀", "담당과", "연락처"], "AWP-042": ["사업목표", "목적"], "AWP-043": ["사업개요"], "AWP-044": ["추진계획", "향후계획"], "AWP-045": ["사업개요", "추진계획"], "AWP-046": ["신규사업", "신규"], "AWP-047": ["공약"], "AWP-048": ["단위", "성과목표"], "AWP-049": ["단위", "사업비"], "AWP-050": ["소계", "예산"], "AWP-051": ["총계", "합계"], "AWP-052": ["국비", "도비", "시비"], "AWP-053": ["집행률"], "AWP-054": ["달성률"], "AWP-055": ["사업기간"], "AWP-056": ["추진실적", "향후계획"], "AWP-057": ["사업기간", "추진일정"], "AWP-058": ["추진횟수", "회"], "AWP-059": ["사업명", "사업개요"], "AWP-060": ["사업목표", "성과목표"], "AWP-061": ["성과목표", "총괄표"], "AWP-062": ["정책과제", "추진과제"], "AWP-001": ["주요업무계획"], "AWP-005": ["조직", "성과", "정책목표"]};

export function reviewWork(rule, units) {
 const finding=originalReview(rule,units);
 if(!finding || finding.i>=0) return finding;
 const normalize=s=>String(s??'').normalize('NFC').replace(/\s/g,'');
 const terms=anchors[rule.id]||[];
 let i=-1;
 for(const term of terms){i=units.findIndex(u=>normalize(u.text).includes(normalize(term)));if(i>=0)break;}
 return {...finding,i, message:finding.message+(i>=0?' · 관련 문단 참고 (오류 위치 확정 아님)':' · 관련 문단 없음: 문서 전체 확인')};
}
