const $$ = (el, tag) => Array.from(el.getElementsByTagNameNS('*', tag));
const $1 = (el, tag) => el.getElementsByTagNameNS('*', tag)[0] || null;
const kids = (el, tag) => Array.from(el.children).filter(c => c.localName === tag);
 
function rc(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref.replace(/\$/g, ''));
  let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64;
  return { r: +m[2], c };
}
function colName(n) {
  let s = ''; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - 1 - m) / 26; }
  return s;
}
function rangeBox(range) {
  const [a, b = a] = range.split(':'); const p = rc(a), q = rc(b);
  return { r1: Math.min(p.r, q.r), r2: Math.max(p.r, q.r), c1: Math.min(p.c, q.c), c2: Math.max(p.c, q.c) };
}
const inBox = (b, r, c) => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2;
 
function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  children.flat(Infinity).forEach(ch => ch != null && e.append(ch));
  return e;
}
