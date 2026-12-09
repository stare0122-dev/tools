const PASTEL = ['#ffe4ef', '#ebe4ff', '#e0f0ff', '#e3f6e8', '#fff1d6', '#fbe4f6'];
fetch('/api/document-review/rules').then(r => { if (!r.ok) throw Error('규칙 목록 조회 실패'); return r.json(); }).then(list => {
  const box = document.getElementById('cards'), items = list.filter(x => x.id !== 'common');
  if (!items.length) return box.append(el('p', { className: 'empty', textContent: '등록된 문서 유형이 없습니다.' }));
  items.forEach((x, i) => {
    const a = el('a', { className: 'card', href: 'review.html?id=' + encodeURIComponent(x.id) },
      el('div', { className: 'icon', textContent: x.icon || '📄' }), el('h2', { textContent: x.name }),
      el('p', { textContent: x.description || '' }), el('span', { className: 'tag', textContent: (x.fileTypes || []).join(' · ') }),
      el('span', { className: 'btn', textContent: '열기 →' }));
    a.style.background = PASTEL[i % PASTEL.length];
    box.append(a);
  });
}).catch(() => { document.getElementById('cards').textContent = '규칙 목록을 불러오지 못했습니다. KV 설정을 확인해 주세요.'; });
