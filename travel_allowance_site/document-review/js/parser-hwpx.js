const HU2MM = 25.4 / 7200; // HWPUNIT → mm
 
async function parseHwpx(buf) {
  const zip = await JSZip.loadAsync(buf);
  if (!zip.file('Contents/header.xml')) throw new Error('hwpx 형식이 아닙니다');
  const read = async p => new DOMParser().parseFromString(await zip.file(p).async('string'), 'application/xml');
  const head = await read('Contents/header.xml');
 
  const fonts = {};
  const face = $$(head, 'fontface').find(f => f.getAttribute('lang') === 'HANGUL');
  if (face) $$(face, 'font').forEach(f => fonts[f.getAttribute('id')] = f.getAttribute('face'));
 
  const charPr = {}, paraPr = {};
  $$(head, 'charPr').forEach(c => charPr[c.getAttribute('id')] = {
    font: fonts[$1(c, 'fontRef')?.getAttribute('hangul')] || '',
    size: +c.getAttribute('height') / 100,
    bold: !!$1(c, 'bold'),
  });
  $$(head, 'paraPr').forEach(p => {
    const ls = $1($1(p, 'default') || p, 'lineSpacing');
    paraPr[p.getAttribute('id')] = {
      align: ($1(p, 'align')?.getAttribute('horizontal') || 'JUSTIFY').toLowerCase(),
      lineSpacing: ls?.getAttribute('type') === 'PERCENT' ? +ls.getAttribute('value') : null,
    };
  });
 
  const doc = { kind: 'hwpx', paras: [], tables: [], texts: [], page: null };
 
  const walkPara = (p, cell) => {
    const x = { i: doc.paras.length, text: '', cell, tables: [], style: {}, runs: [] };
    doc.paras.push(x);
    let cid = null;
    for (const run of kids(p, 'run')) for (const c of run.children) {
      if (c.localName === 't') {
        x.text += c.textContent;
        if (c.textContent.trim()) x.runs.push({ text: c.textContent, style: charPr[run.getAttribute('charPrIDRef')] || {} });
        if (cid == null && c.textContent.trim()) cid = run.getAttribute('charPrIDRef');
      } else if (c.localName === 'tbl') x.tables.push(walkTable(c));
    }
    cid ??= kids(p, 'run')[0]?.getAttribute('charPrIDRef');
    x.style = { ...charPr[cid], ...paraPr[p.getAttribute('paraPrIDRef')] };
    return x;
  };
 
  const walkTable = tbl => {
    const t = { i: doc.tables.length, name: `표 ${doc.tables.length + 1}`, rows: [] };
    doc.tables.push(t);
    kids(tbl, 'tr').forEach((tr, ri) => t.rows.push(kids(tr, 'tc').map((tc, ci) => {
      const ad = kids(tc, 'cellAddr')[0], sp = kids(tc, 'cellSpan')[0];
      const r = (ad ? +ad.getAttribute('rowAddr') : ri) + 1;
      const c = (ad ? +ad.getAttribute('colAddr') : ci) + 1;
      const ps = kids(kids(tc, 'subList')[0] || tc, 'p').map(p => walkPara(p, { table: t.i, r, c }));
      return { r, c, label: `${r}행 ${c}열`, text: ps.map(p => p.text).join('\n'),
        paras: ps.map(p => p.i), loc: ps[0] ? { para: ps[0].i } : null,
        colSpan: +(sp?.getAttribute('colSpan') || 1), rowSpan: +(sp?.getAttribute('rowSpan') || 1) };
    })));
    return t.i;
  };
 
  const secs = Object.keys(zip.files).filter(n => /^Contents\/section\d+\.xml$/.test(n))
    .sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
  for (const s of secs) {
    const sec = (await read(s)).documentElement;
    const pp = $1(sec, 'pagePr');
    if (pp && !doc.page) {
      const m = kids(pp, 'margin')[0], mm = v => +v * HU2MM;
      doc.page = {
        width: mm(pp.getAttribute('width')), height: mm(pp.getAttribute('height')),
        orientation: pp.getAttribute('landscape') === 'NARROWLY' ? 'landscape' : 'portrait',
        margins: { top: mm(m?.getAttribute('top')), bottom: mm(m?.getAttribute('bottom')),
                   left: mm(m?.getAttribute('left')), right: mm(m?.getAttribute('right')) },
      };
    }
    kids(sec, 'p').forEach(p => walkPara(p, null));
  }
  doc.texts = doc.paras.filter(p => p.text.trim()).map(p => ({ text: p.text, loc: { para: p.i } }));
  return doc;
}
