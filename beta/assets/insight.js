'use strict';
/* 오늘의 핵심. 날짜별 파일이 없는 예시 날짜에는 기존 단일 파일을 사용한다. */
(() => {
  const NAMES = {cis:'통상협력총괄과',neasia:'동북아통상과',india:'인도통상협력과',asean:'아주통상과',mea:'중동아프리카통상과'};
  const box = document.getElementById('insight');
  const preview = document.getElementById('insight-preview');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ok = u => /^https?:\/\//.test(u || '');
  const src = o => ok(o.url) ? `<a class="source" href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">(${esc(o.source)})</a>` : '';
  let data = null, view = 'all', shown = '', latest = '';
  const cache = new Map();
  function load(path) {
    if (!cache.has(path)) {
      const request = fetch(path + '?v=' + Date.now(), {cache:'no-store'})
        .then(r => r.ok ? r.json() : null)
        .catch(() => { cache.delete(path); return null; });
      cache.set(path, request);
    }
    return cache.get(path);
  }
  const index = load('data/insight/index.json');
  async function show(date) {
    shown = date;
    data = null;
    preview.innerHTML = '';
    box.innerHTML = '<p class="muted" role="status">오늘의 핵심을 불러오고 있습니다.</p>';
    const manifest = await index;
    let entry = manifest ? await load('data/insight/' + date + '.json') : null;
    if (entry?.date !== date) entry = await load('data/insight.json');
    if (shown !== date) return;
    latest = manifest?.latest || entry?.date;
    data = entry?.date === date ? entry : null;
    render();
  }
  const carried = c => c.carried === true ? ' <span class="carried">(이전 정리에서 이어짐)</span>' : '';
  const days = d => Math.round((Date.parse(d) - Date.parse(data.date)) / 864e5);
  const dday = d => d ? 'D-' + days(d) : '미정';
  const fmt = d => d ? `${d.slice(0,4) === data.date.slice(0,4) ? '' : d.slice(0,4) + '.'}${+d.slice(5,7)}.${+d.slice(8)}` : '';
  const upcoming = () => data.schedule.filter(s => !s.date || days(s.date) >= 0);
  const calendar = (list, names) => `<ul class="cal">${list.map(s => `<li><b class="${s.date && days(s.date) <= 10 ? 'near' : ''}">${dday(s.date)}</b><time>${fmt(s.date)}</time><div>${names ? `<strong>${s.dept.map(d => NAMES[d]).join('·')}</strong> ` : ''}${esc(s.text)} ${src(s)}</div></li>`).join('')}</ul>`;
  function headline(d) {
    const check = d.checks?.[0];
    return `<b>${NAMES[d.id]}</b><span><strong>${esc(d.core)}</strong>${check?.text ? `<small><b>확인할 것:</b> ${esc(check.text)}${carried(check)}</small>` : ''}</span>`;
  }
  function rows(compact) {
    return data.order.map(id => {
      const d = data.departments.find(x => x.id === id);
      if (compact) return `<button type="button" class="core-row" data-view="${esc(id)}">${headline(d)}</button>`;
      const mine = upcoming().filter(s => s.date && s.dept.includes(id));
      const next = mine.find(s => s.main) || mine[0];
      return `<button type="button" class="core-row" data-view="${esc(id)}">${headline(d)}<span class="next">${next ? `<b>${dday(next.date)}</b>${esc(next.short || next.text)}` : '확정된 일정 없음'}</span></button>`;
    }).join('');
  }
  function overview() {
    return `<section class="card top"><h2>오늘의 핵심</h2>${rows(false)}</section><section class="card"><h2>향후 일정</h2>${calendar(upcoming(), true)}</section>`;
  }
  function relatedStat(stat) {
    if (!String(stat?.value ?? '').trim()) return '';
    return `<details class="related-stat"><summary>관련 수치: ${esc(stat.name)} ${esc(stat.value)}</summary>
<dl><dt>기준</dt><dd>${esc(stat.basis)}</dd><dt>의미</dt><dd>${esc(stat.meaning)}</dd><dt>출처</dt><dd>${src(stat) || esc(stat.source)}</dd></dl></details>`;
  }
  function detail(d) {
    const facts = d.facts.filter(f => ok(f.url)), views = d.views.filter(v => v.by && ok(v.url));
    return `<section class="card top"><h2 class="lead">${esc(d.core)}</h2><dl class="why"><dt>왜 중요한가</dt><dd>${esc(d.why.text)} ${src(d.why)}</dd><dt>달라진 점</dt><dd>${esc(d.change.text)} ${src(d.change)}</dd></dl></section>
<section class="card actions"><h2>확인할 것</h2><ul class="checks">${(d.checks || []).map(c => `<li><span>${esc(c.text)}${carried(c)}</span><small>${esc(c.where)}</small></li>`).join('')}</ul></section>
<section class="card"><h2>경제적 영향</h2>
<div class="pair"><div><h3>사실</h3><ul class="pts">${facts.map(f => `<li>${esc(f.text)} ${src(f)}</li>`).join('')}</ul></div>
<div><h3>언론·전문기관의 해석</h3><ul class="pts">${views.length ? views.map(v => `<li><b class="by">${esc(v.by)}</b>${esc(v.text)} ${src(v)}</li>`).join('') : '<li class="muted">인용할 수 있는 해석 없음</li>'}</ul></div></div></section>
<section class="card"><h2>향후 일정</h2>${calendar(upcoming().filter(s => s.dept.includes(d.id)))}${relatedStat(d.stat)}</section>`;
  }
  function render() {
    if (!data) {
      if (!latest) {
        box.innerHTML = '<section class="card"><p class="muted">오늘의 핵심을 불러오지 못했습니다.</p></section>';
        return;
      }
      const link = `<a href="#${esc(latest)}">최근 오늘의 핵심: ${esc(latest)} 보고서에서 확인</a>`;
      preview.innerHTML = `<p class="sample-link">${link}</p>`;
      box.innerHTML = `<section class="card"><h2>오늘의 핵심</h2><p class="muted">${esc(shown.replaceAll('-', '.'))}에는 작성된 핵심 정리가 없습니다. 뉴스 브리핑은 그대로 볼 수 있습니다.</p><small>${link}</small></section>`;
      return;
    }
    preview.innerHTML = `<section class="card top"><div class="preview-heading"><h2>오늘의 핵심</h2><button type="button" data-view="all">오늘의 핵심 전체 보기</button></div>${rows(true)}</section>`;
    const d = data.departments.find(x => x.id === view);
    box.innerHTML = `<div class="subnav" role="group" aria-label="소관과">${[['all','전체'], ...Object.entries(NAMES)].map(([id, n]) => `<button type="button" data-view="${id}" aria-pressed="${id === view}">${n}</button>`).join('')}</div>${d ? detail(d) : overview()}`;
  }
  function openView(e) {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    if (e.currentTarget === preview) document.getElementById('insight-tab').click();
    view = b.dataset.view; render();
    box.querySelector(`.subnav [data-view="${view}"]`).focus({preventScroll:true});
    window.scrollTo(0, 0);
  }
  box.addEventListener('click', openView);
  preview.addEventListener('click', openView);
  window.addEventListener('report:shown', e => show(e.detail));
})();
