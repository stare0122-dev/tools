function renderDiagnose(doc, box) {
  box.replaceChildren();
  const table = (heads, rows) => el('table', { className: 'diag' },
    el('tr', {}, heads.map(h => el('th', { textContent: h }))),
    rows.map(r => el('tr', {}, r.map(v => el('td', { textContent: String(v ?? '') })))));
  if (doc.kind === 'hwpx') {
    const g = doc.page, f = v => v?.toFixed(1);
    box.append(el('p', { textContent: g ? `용지 ${f(g.width)}×${f(g.height)}mm · ${g.orientation} · 여백 위 ${f(g.margins.top)} 아래 ${f(g.margins.bottom)} 왼 ${f(g.margins.left)} 오 ${f(g.margins.right)}mm` : '쪽 설정 없음' }));
    box.append(table(['#', '위치', '글꼴', '크기', '굵게', '정렬', '줄간격', '내용'],
      doc.paras.filter(x => x.text.trim()).map(x => [x.i, x.cell ? `표${x.cell.table + 1}` : '본문',
        x.style.font, x.style.size, x.style.bold ? '○' : '', x.style.align, x.style.lineSpacing, x.text.slice(0, 30)])));
  } else {
    const rows = [];
    doc.sheets.forEach(s => Object.entries(s.cells).forEach(([ref, c]) => rows.length < 1000 &&
      rows.push([s.name, ref, c.numFmt, c.font.name, c.font.size, c.font.bold ? '○' : '', c.formula ? '○' : '', String(c.v).slice(0, 30)])));
    box.append(table(['시트', '셀', '표시형식', '글꼴', '크기', '굵게', '수식', '내용'], rows));
  }
}
