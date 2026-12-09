const BUILTIN_FMT = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00',
  9: '0%', 10: '0.00%', 14: 'yyyy-mm-dd', 49: '@' };
 
async function parseXlsx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const read = async p => { const f = zip.file(p);
    return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
  const wb = await read('xl/workbook.xml');
  if (!wb) throw new Error('xlsx 형식이 아닙니다');
 
  const ss = await read('xl/sharedStrings.xml');
  const strings = ss ? $$(ss, 'si').map(si =>
    $$(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
 
  const st = await read('xl/styles.xml'), fmts = { ...BUILTIN_FMT }, fonts = [], xfs = [];
  if (st) {
    $$(st, 'numFmt').forEach(n => fmts[n.getAttribute('numFmtId')] = n.getAttribute('formatCode'));
    kids($1(st, 'fonts') || st, 'font').forEach(f => {
      const b = $1(f, 'b');
      fonts.push({ name: $1(f, 'name')?.getAttribute('val') || '', size: +($1(f, 'sz')?.getAttribute('val') || 0),
                   bold: !!b && b.getAttribute('val') !== '0' });
    });
    kids($1(st, 'cellXfs') || st, 'xf').forEach(x => {
      const id = x.getAttribute('numFmtId') || '0';
      xfs.push({ numFmt: fmts[id] ?? `id:${id}`, font: fonts[+(x.getAttribute('fontId') || 0)] || {} });
    });
  }
 
  const rels = await read('xl/_rels/workbook.xml.rels'), relMap = {};
  $$(rels, 'Relationship').forEach(r => relMap[r.getAttribute('Id')] = r.getAttribute('Target'));
 
  const doc = { kind: 'xlsx', paras: [], tables: [], texts: [], sheets: [] };
  for (const s of $$(wb, 'sheet')) {
    const rid = s.getAttribute('r:id') ||
      s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const tg = relMap[rid]; if (!tg) continue;
    const d = await read(tg.startsWith('/') ? tg.slice(1) : 'xl/' + tg); if (!d) continue;
 
    const sheet = { name: s.getAttribute('name'), cells: {}, maxR: 0, maxC: 0 };
    $$(d, 'c').forEach(c => {
      const ref = c.getAttribute('r'); if (!ref) return;
      const t = c.getAttribute('t'); let v = $1(c, 'v')?.textContent ?? '';
      if (t === 's') v = strings[+v] ?? '';
      else if (t === 'inlineStr') v = $$(c, 't').map(x => x.textContent).join('');
      else if (t === 'b') v = v === '1' ? 'TRUE' : 'FALSE';
      const xf = xfs[+(c.getAttribute('s') || 0)] || { numFmt: 'General', font: {} };
      sheet.cells[ref] = { v, numFmt: xf.numFmt, font: xf.font, formula: !!$1(c, 'f') };
      const p = rc(ref); sheet.maxR = Math.max(sheet.maxR, p.r); sheet.maxC = Math.max(sheet.maxC, p.c);
      if (v.trim()) doc.texts.push({ text: v, loc: { sheet: sheet.name, ref } });
    });
 
    const covered = new Set(), anchor = {};
    $$(d, 'mergeCell').forEach(m => {
      const b = rangeBox(m.getAttribute('ref'));
      anchor[colName(b.c1) + b.r1] = { colSpan: b.c2 - b.c1 + 1, rowSpan: b.r2 - b.r1 + 1 };
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++)
        if (r !== b.r1 || c !== b.c1) covered.add(colName(c) + r);
    });
 
    const t = { i: doc.tables.length, name: sheet.name, rows: [] };
    for (let r = 1; r <= Math.min(sheet.maxR, 5000); r++) {
      const row = [];
      for (let c = 1; c <= Math.min(sheet.maxC, 200); c++) {
        const ref = colName(c) + r; if (covered.has(ref)) continue;
        row.push({ r, c, label: ref, text: sheet.cells[ref]?.v ?? '', loc: { sheet: sheet.name, ref }, ...anchor[ref] });
      }
      t.rows.push(row);
    }
    doc.sheets.push(sheet); doc.tables.push(t);
  }
  return doc;
}
