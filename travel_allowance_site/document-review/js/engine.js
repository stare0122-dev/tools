const ONLY = { hwpx: ['textOrder', 'lengthLimit', 'paragraphStyle', 'pageSetup'],
               xlsx: ['xlsxSheet', 'xlsxCell', 'xlsxFormat'] };
const ALIGN = { 왼쪽: 'left', 가운데: 'center', 오른쪽: 'right', 양쪽: 'justify', 배분: 'distribute' };
const ORIENT = { 세로: 'portrait', 가로: 'landscape' };
const PAPER = { A4: [210, 297], A3: [297, 420], B4: [257, 364], B5: [182, 257] };
const SIDE = { top: '위쪽', bottom: '아래쪽', left: '왼쪽', right: '오른쪽' };
const full = s => new RegExp('^(?:' + s + ')$');
const sheetOf = (doc, n) => n == null ? doc.sheets[0] : doc.sheets.find(s => s.name === n);
 
function mergeRules(common, own) {
  const map = new Map();
  (common?.rules || []).forEach(r => map.set(r.ruleId, { ...r, source: '공통' }));
  (own?.rules || []).forEach(r => map.set(r.ruleId, { ...r, source: '개별' })); // 개별 우선
  return [...map.values()];
}
 
function runReview(doc, rules) {
  const out = [], other = doc.kind === 'hwpx' ? 'xlsx' : 'hwpx';
  for (const rule of rules) {
    if (ONLY[other].includes(rule.type)) continue;
    const add = (message, loc = null, status = 'issue') => out.push({ ruleId: rule.ruleId, group: rule.group || '기타',
      title: rule.title, reason: rule.reason, source: rule.source, message, loc, status });
    try { CHECKS[rule.type](doc, rule.params || {}, add, (message, loc = null) => add(message, loc, 'missing')); }
    catch (e) { add('규칙 실행 오류: ' + e.message, null, 'error'); }
  }
  return out;
}
 
const CHECKS = {
  requiredText(doc, p, add) {
    const all = doc.texts.map(t => t.text).join('\n');
    (p.patterns || []).forEach(s => !all.includes(s) && add(`'${s}' 문구가 없습니다`));
  },
  forbiddenText(doc, p, add) {
    doc.texts.forEach(t => (p.words || []).forEach(w => t.text.includes(w) &&
      add(`'${w}' 사용${p.suggest ? ` → '${p.suggest}' 권장` : ''}`, t.loc)));
  },
  textOrder(doc, p, add, missing) {
    let last = -1, lastName = '';
    for (const s of p.sequence || []) {
      const i = doc.paras.findIndex(x => { const t = x.text.trim(); return t.startsWith(s) || (t.length < 40 && t.includes(s)); });
      if (i < 0) { missing(`'${s}' 순서 검사 대상을 찾지 못했습니다`); continue; }
      if (i < last) add(`'${s}'가 '${lastName}'보다 앞에 있습니다`, { para: i });
      else { last = i; lastName = s; }
    }
  },
  regexFormat(doc, p, add, missing) {
    const find = new RegExp(p.find, 'g'), exp = full(p.expect);
    let count = 0;
    doc.texts.forEach(t => { for (const m of t.text.matchAll(find)) { count++;
      if (!exp.test(m[0])) add(`'${m[0]}' 표기 형식 확인`, t.loc); } });
    if (!count) missing('표기 형식 검사 대상을 찾지 못했습니다');
  },
  lengthLimit(doc, p, add, missing) {
    const ps = doc.paras.filter(x => !x.cell);
    const s = ps.findIndex(x => x.text.includes(p.section));
    if (s < 0) return missing(`'${p.section}' 항목을 찾지 못했습니다`);
    const until = new RegExp(p.until || '^\\s*([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]|\\d+)\\.');
    let n = 0;
    for (let i = s + 1; i < ps.length && !until.test(ps[i].text); i++) n += ps[i].text.replace(/\s/g, '').length;
    if (n > p.maxChars) add(`${n}자 (기준 ${p.maxChars}자 이하, 공백 제외)`, { para: ps[s].i });
  },
  paragraphStyle(doc, p, add, missing) {
    const m = new RegExp(p.match); let count = 0;
    doc.paras.forEach(x => {
      if (!x.text.trim() || !m.test(x.text)) return;
      count++;
      const loc = { para: x.i }, s = x.style, d = [];
      for (const run of x.runs || []) {
        const r = run.style, diff = [], unknown = [];
        if (p.font && !r.font) unknown.push('글꼴');
        else if (p.font && r.font !== p.font) diff.push(`글꼴 ${r.font} (기준 ${p.font})`);
        if (p.size != null && !Number.isFinite(r.size)) unknown.push('크기');
        else if (p.size != null && Math.abs(r.size - p.size) > 0.05) diff.push(`크기 ${r.size}pt (기준 ${p.size}pt)`);
        if (p.bold != null && typeof r.bold !== 'boolean') unknown.push('굵기');
        else if (p.bold != null && r.bold !== p.bold) diff.push(r.bold ? '굵게' : '보통');
        if (diff.length) add(`'${run.text.slice(0, 40)}': ${diff.join(', ')}`, loc);
        if (unknown.length) missing(`'${run.text.slice(0, 40)}': 서식 정보 없음 (${unknown.join(', ')})`, loc);
      }
      if (!(x.runs || []).length && (p.font || p.size != null || p.bold != null)) missing('글자 서식 정보 없음', loc);
      if (p.lineSpacing != null && s.lineSpacing == null) missing('줄간격 정보 없음', loc);
      else if (p.lineSpacing != null && s.lineSpacing !== p.lineSpacing) d.push(`줄간격 ${s.lineSpacing}%`);
      if (p.align && !s.align) missing('정렬 정보 없음', loc);
      else if (p.align && s.align !== (ALIGN[p.align] || p.align.toLowerCase())) d.push(`정렬 ${s.align}`);
      if (d.length) add(d.join(', '), loc);
    });
    if (!count) missing('문단 서식 검사 대상을 찾지 못했습니다');
  },
  pageSetup(doc, p, add, missing) {
    const g = doc.page; if (!g) return missing('쪽 설정을 읽지 못했습니다');
    if (p.paper) {
      const [w, h] = PAPER[p.paper.toUpperCase()] || [], a = [g.width, g.height].sort((x, y) => x - y);
      if (!w || Math.abs(a[0] - w) > 2 || Math.abs(a[1] - h) > 2) add(`용지 ${Math.round(a[0])}×${Math.round(a[1])}mm`);
    }
    if (p.orientation && g.orientation !== (ORIENT[p.orientation] || p.orientation)) add(`용지 방향 ${g.orientation}`);
    for (const k in SIDE) if (p.margins?.[k] != null && Math.abs(g.margins[k] - p.margins[k]) > 0.5)
      add(`${SIDE[k]} 여백 ${g.margins[k].toFixed(1)}mm (기준 ${p.margins[k]}mm)`);
  },
  tableHeader(doc, p, add, missing) {
    const hs = (p.headers || []).map(h => h.replace(/\s/g, ''));
    if (!doc.tables.length) return missing('표가 없습니다');
    let best = null;
    for (const t of doc.tables) {
      const head = t.rows.slice(0, 3).flat().map(c => c.text.replace(/\s/g, ''));
      const miss = hs.filter(h => !head.includes(h));
      if (!miss.length) return;
      if (!best || miss.length < best.miss.length) best = { t, miss };
    }
    add(`열 제목 누락: ${best.miss.join(', ')}`, best.t.rows[0]?.[0]?.loc);
  },
  emptyCell(doc, p, add, missing) {
    const ts = p.sheet ? doc.tables.filter(t => t.name === p.sheet)
             : p.table ? [doc.tables[p.table - 1]].filter(Boolean) : doc.tables;
    const box = p.range ? rangeBox(p.range) : null;
    let count = 0;
    ts.forEach(t => t.rows.flat().forEach(c => {
      if (box ? !inBox(box, c.r, c.c) : c.r === 1) return;
      count++;
      if (!c.text.trim()) add(`빈 셀 (${t.name} ${c.label})`, c.loc);
    }));
    if (!count) missing('빈 셀 검사 대상 표 또는 범위가 없습니다');
  },
  xlsxSheet(doc, p, add) {
    const names = doc.sheets.map(s => s.name);
    (p.names || []).forEach(n => !names.includes(n) && add(`'${n}' 시트가 없습니다`));
  },
  xlsxCell(doc, p, add, missing) {
    const s = sheetOf(doc, p.sheet); if (!s) return missing(`'${p.sheet}' 시트가 없습니다`);
    if (!Object.hasOwn(s.cells, p.cell)) return missing(`${p.cell} 셀이 저장되어 있지 않습니다`, { sheet: s.name, ref: p.cell });
    const v = s.cells[p.cell]?.v ?? '';
    if (!full(p.expect).test(v)) add(`${p.cell} 값 '${v}'`, { sheet: s.name, ref: p.cell });
  },
  xlsxFormat(doc, p, add, missing) {
    const s = sheetOf(doc, p.sheet); if (!s) return missing(`'${p.sheet}' 시트가 없습니다`);
    const b = rangeBox(p.range || 'A1'), f = typeof p.font === 'string' ? { name: p.font } : (p.font || {});
    let count = 0;
    for (const [ref, c] of Object.entries(s.cells)) {
      const { r, c: col } = rc(ref);
      if (!inBox(b, r, col) || c.v === '') continue;
      count++;
      const d = [];
      if (p.numFmt && c.numFmt !== p.numFmt) d.push(`표시형식 ${c.numFmt}`);
      if (f.name && c.font.name !== f.name) d.push(`글꼴 ${c.font.name}`);
      if (f.size && c.font.size !== f.size) d.push(`크기 ${c.font.size}pt`);
      if (f.bold != null && !!c.font.bold !== f.bold) d.push(c.font.bold ? '굵게' : '보통');
      if (d.length) add(`${ref}: ${d.join(', ')}`, { sheet: s.name, ref });
    }
    if (!count) missing('셀 서식 검사 범위에 값이 있는 셀이 없습니다');
  },
};
