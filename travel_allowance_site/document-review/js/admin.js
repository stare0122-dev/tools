const $ = s => document.getElementById(s);
let pw = sessionStorage.getItem('pw') || '';
const api = (path, opt = {}) => fetch(path, { ...opt, headers: { Authorization: 'Bearer ' + pw, 'Content-Type': 'application/json' } });
const log = (msg, ok) => $('log').prepend(el('li', { className: ok ? 'ok' : 'err', textContent: msg }));
 
async function login() {
  if ((await api('/api/document-review/auth', { method: 'POST' })).ok) {
    sessionStorage.setItem('pw', pw); $('login').hidden = true; $('admin').hidden = false; loadList();
  } else { sessionStorage.removeItem('pw'); $('loginMsg').textContent = '비밀번호가 틀립니다'; }
}
$('loginBtn').onclick = () => { pw = $('pw').value; login(); };
$('pw').onkeydown = e => e.key === 'Enter' && $('loginBtn').click();
if (pw) login();
 
async function loadList() {
  const list = await (await fetch('/api/document-review/rules', { cache: 'no-store' })).json();
  list.sort((a, b) => a.id === 'common' ? -1 : b.id === 'common' ? 1 : a.name.localeCompare(b.name));
  $('list').replaceChildren(...(list.length ? list.map(x => el('li', {},
    el('span', { textContent: `${x.icon || '📄'} ${x.name} (${x.id})` }),
    el('button', { className: 'btn danger', textContent: '삭제', onclick: () => del(x) })))
    : [el('li', { textContent: '등록된 규칙이 없습니다' })]));
}
 
async function del(x) {
  if (!confirm(`'${x.name}' 규칙을 삭제할까요?`)) return;
  const r = await api('/api/document-review/rules/' + x.id, { method: 'DELETE' });
  log(r.ok ? `삭제: ${x.id}` : `삭제 실패: ${await r.text()}`, r.ok); setTimeout(loadList, 800);
}
 
$('jsonFile').onchange = async e => {
  for (const f of e.target.files) {
    let j; try { j = JSON.parse(await f.text()); } catch { log(`${f.name}: JSON 형식 오류`, false); continue; }
    if (!j.id) { log(`${f.name}: id 누락`, false); continue; }
    const r = await api('/api/document-review/rules/' + encodeURIComponent(j.id), { method: 'PUT', body: JSON.stringify(j) });
    log(`${f.name}: ${r.ok ? `등록 완료 (${j.id})` : await r.text()}`, r.ok);
  }
  e.target.value = ''; setTimeout(loadList, 800);
};
