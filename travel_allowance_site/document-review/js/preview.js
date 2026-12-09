let showSheet = () => {};
 
function renderPreview(doc, box) {
  box.replaceChildren();
  box.append(el('p', { className: 'preview-note', textContent: doc.kind === 'hwpx'
    ? '※ 검토 위치 확인용 간이 미리보기입니다. 글꼴, 혼합 서식, 줄바꿈, 표 크기, 색상, 이미지, 도형, 페이지 구분 등은 원본과 다르거나 표시되지 않을 수 있습니다.'
    : '※ 날짜, 시간, 백분율, 통화, 천 단위 구분 등은 내부 저장값으로 표시될 수 있습니다. 수식은 저장된 계산값을 사용하며 시트별 최대 300행만 표시합니다.' }));
  const td = (c, inner) => el('td', { colSpan: c.colSpan || 1, rowSpan: c.rowSpan || 1 }, inner);
  if (doc.kind === 'hwpx') {
    const P = x => {
      const d = el('div', { className: 'pv-p', id: 'p-' + x.i, textContent: x.text || '\u00a0' }), s = x.style;
      Object.assign(d.style, { fontFamily: `"${s.font}", serif`, fontSize: (s.size || 10) + 'pt',
        fontWeight: s.bold ? 700 : 400, textAlign: s.align === 'distribute' ? 'justify' : s.align,
        lineHeight: (s.lineSpacing || 160) / 100 });
      return [d, ...x.tables.map(T)];
    };
    const T = ti => el('table', { className: 'pv-t' }, doc.tables[ti].rows.map(row =>
      el('tr', {}, row.map(c => td(c, c.paras.flatMap(pi => P(doc.paras[pi])))))));
    const page = el('div', { className: 'page' });
    doc.paras.filter(x => !x.cell).forEach(x => page.append(...P(x)));
    box.append(page);
  } else {
    const tabs = el('div', { className: 'tabs' });
    const sheets = doc.tables.map((t, si) => el('table', { className: 'pv-t sheet', hidden: si > 0 },
      t.rows.slice(0, 300).map((row, r) => el('tr', {}, el('th', { textContent: r + 1 }),
        row.map(c => { const e = td(c, c.text); e.id = `c-${si}-${c.label}`; return e; })))));
    showSheet = si => {
      sheets.forEach((s, k) => s.hidden = k !== si);
      [...tabs.children].forEach((b, k) => b.classList.toggle('on', k === si));
    };
    doc.tables.forEach((t, si) => tabs.append(el('button',
      { className: 'tab' + (si ? '' : ' on'), textContent: t.name, onclick: () => showSheet(si) })));
    box.append(tabs, ...sheets);
  }
}
 
function highlight(doc, loc) {
  document.querySelectorAll('.hl').forEach(e => e.classList.remove('hl'));
  if (!loc) return;
  let id;
  if (loc.para != null) id = 'p-' + loc.para;
  else { const si = doc.tables.findIndex(t => t.name === loc.sheet); showSheet(si); id = `c-${si}-${loc.ref}`; }
  const e = document.getElementById(id);
  if (e) { e.classList.add('hl'); e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}
