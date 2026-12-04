export function matchRule(rule,text,scope='text') {
 const d=rule.detection;
 if(d.type==='cell_regex' && scope!=='cell') return false;
 if(d.type==='date') return [...text.matchAll(/(?<!\d)(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.(?!\d)/gu)].some(m=>{const y=+m[1],mo=+m[2],day=+m[3]; const t=new Date(Date.UTC(y,mo-1,day));return mo<1||mo>12||day<1||t.getUTCMonth()!==mo-1||t.getUTCDate()!==day;});
 if(d.type==='brackets'){const stack=[]; const pairs={')':'(',']':'[','}':'{','」':'「','』':'『'}; for(const c of text){if(Object.values(pairs).includes(c))stack.push(c);else if(c in pairs&&stack.pop()!==pairs[c])return true;}return stack.length>0;}
 return new RegExp(d.pattern,d.flags).test(text);
}
export function createReviewer(catalog){
 const root=new Map();
 for(const entry of catalog.refinedTerms) for(const variant of entry.variants){if(Array.from(variant.trim()).length<=1)continue;let node=root;for(const c of variant.normalize('NFC')){if(!node.has(c))node.set(c,new Map());node=node.get(c);}if(!node.has(null))node.set(null,[]);node.get(null).push(entry);}
 const word=c=>!!c&&/[\p{L}\p{N}_]/u.test(c);
 return (input,scope='text',excluded=new Set())=>{const text=String(input).normalize('NFC');const findings=[];for(const r of catalog.rules){if(!excluded.has(r.category)&&!excluded.has("all")&&!["R0255","R0256"].includes(r.id)&&matchRule(r,text,scope))findings.push({id:r.id,severity:r.severity,recommendation:r.recommendation,source:r.source});}
 if(excluded.has("all")||excluded.has("refined"))return findings;const chars=Array.from(text);for(let i=0;i<chars.length;i++){if(word(chars[i-1])&&word(chars[i]))continue;let node=root;for(let j=i;j<chars.length;j++){node=node.get(chars[j]);if(!node)break;if(node.has(null)&&!(word(chars[j])&&word(chars[j+1])))for(const e of node.get(null))findings.push({id:e.id,severity:'REVIEW',matched:chars.slice(i,j+1).join(''),recommendation:e.refinedTerm,source:catalog.refinedPolicy.source,originalLanguage:e.originalLanguage});}}
 return findings;};
}
