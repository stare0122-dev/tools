const $ = s => document.getElementById(s);
const typeId = new URLSearchParams(location.search).get('id');
let ruleSet, rules = [], doc, findings = [];
const off = new Set();
 
const getRule = async id => { const r = await fetch('/api/document-review/rules/' + encodeURIComponent(id)); return r.ok ? r.json() : null; };
 
(async () => {
  const [common, own] = await Promise.all([getRule('common'), getRule(typeId || '')]);
  if (!own) { $('title').textContent = '규칙을 찾을 수 없습니다'; $('drop').hidden = true; return; }
  ruleSet = own; rules = mergeRules(common, own);
  $('title').textContent = `${own.icon || '📄'} ${own.name}`;
  const types = own.fileTypes || ['hwpx', 'xlsx'];
  $('file').accept = types.map(t => '.' + t).join(',');
  $('hint').textContent = `${types.join(', ')} 파일을 선택하거나 끌어다 놓으세요`;
})();
 
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; f && load(f); };
const drop = $('drop');
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); e.dataTransfer.files[0] && load(e.dataTransfer.files[0]); };
 
async function load(file) {
  if (!ruleSet) return alert('규칙을 불러오는 중입니다. 잠시 후 다시 선택해 주세요.');
  const ext = file.name.split('.').pop().toLowerCase(), ok = ruleSet.fileTypes || ['hwpx', 'xlsx'];
  if (!ok.includes(ext)) return alert(`${ok.join(', ')} 파일만 검토할 수 있습니다.`);
  try { const buf = await file.arrayBuffer(); doc = ext === 'hwpx' ? await parseHwpx(buf) : await parseXlsx(buf); }
  catch (e) { return alert('파일을 읽지 못했습니다: ' + e.message); }
  findings = runReview(doc, rules); off.clear();
  $('work').hidden = false; showPreview();
  renderPreview(doc, $('preview')); renderDiagnose(doc, $('diag'));
  renderFilters(); renderResults();
}
 
function renderFilters() {
  const cnt = {}; findings.forEach(f => cnt[f.ruleId] = (cnt[f.ruleId] || 0) + 1);
  $('filters').replaceChildren(...rules.filter(r => cnt[r.ruleId]).map(r => {
    const cb = el('input', { type: 'checkbox', checked: true,
      onchange: () => { cb.checked ? off.delete(r.ruleId) : off.add(r.ruleId); renderResults(); } });
    return el('label', { className: 'chk' }, cb, ` ${r.title} `,
      el('b', { textContent: cnt[r.ruleId] }), el('small', { textContent: r.source }));
  }));
}
 
function renderResults() {
  const list = findings.filter(f => !off.has(f.ruleId));
  const count = status => list.filter(f => f.status === status).length;
  $('summary').textContent = `확인 필요 ${count('issue')}건 · 검사 대상 없음 ${count('missing')}건 · 실행 오류 ${count('error')}건 (표시 ${list.length}/전체 ${findings.length})`;
  $('results').replaceChildren(...list.map(f => el('li',
    { className: 'item' + (f.loc ? ' link' : ''), onclick: () => { showPreview(); highlight(doc, f.loc); } },
    el('span', { className: 'badge ' + f.status, textContent: ({issue:'확인 필요',missing:'검사 대상 없음',error:'실행 오류'})[f.status] }), el('strong', { textContent: ` [${f.group}] ${f.title}` }),
    el('div', { className: 'msg', textContent: f.message }), el('div', { className: 'reason', textContent: f.reason }))));
}
 
function showPreview() { $('diag').hidden = true; $('preview').hidden = false; $('diagBtn').textContent = '🔧 진단 모드'; }
$('diagBtn').onclick = () => {
  const toDiag = $('diag').hidden;
  $('diag').hidden = !toDiag; $('preview').hidden = toDiag;
  $('diagBtn').textContent = toDiag ? '📄 미리보기' : '🔧 진단 모드';
};
