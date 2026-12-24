'use strict';
(() => {
  const DEPARTMENTS = [
    {id:'cis',name:'통상협력총괄과',countries:['러시아','우크라이나','카자흐스탄','투르크메니스탄','우즈베키스탄','아제르바이잔','아르메니아','몽골','키르기스스탄','타지키스탄','조지아','몰도바','벨라루스']},
    {id:'neasia',name:'동북아통상과',countries:['중국','일본','홍콩','대만']},
    {id:'india',name:'인도통상협력과',countries:['인도','서남아']},
    {id:'asean',name:'아주통상과',countries:['필리핀','싱가포르','인도네시아','말레이시아','베트남','라오스','기타 아세안']},
    {id:'mea',name:'중동아프리카통상과',countries:['UAE','쿠웨이트','이집트','사우디','이란','이스라엘','기타 중동·아프리카']}
  ];
  const CATEGORIES=['국제·외교','정책·규제','경제동향','산업동향','대외교역','중동정세'];
  const ALIASES={india:{'서남아':['파키스탄','방글라데시','스리랑카','네팔','부탄','몰디브','아프가니스탄']},asean:{'기타 아세안':['태국','캄보디아','미얀마','브루나이','동티모르']},mea:{'UAE':['아랍에미리트'],'사우디':['사우디아라비아'],'기타 중동·아프리카':['카타르','오만','이라크','예멘','콩고민주공화국','리비아','튀르키예','터키','바레인','요르단','레바논','시리아','팔레스타인','남아프리카공화국','나이지리아','케냐','에티오피아','모로코','알제리','튀니지','가나','수단','남수단','앙골라','탄자니아','세네갈','콩고','코트디부아르','모잠비크','우간다','르완다','잠비아','짐바브웨','카메룬','마다가스카르','모리셔스','보츠와나','나미비아']}};
  function matches(issue,dept,country){return (issue.countries||[]).some(c=>c===country||(ALIASES[dept]?.[country]||[]).includes(c));}
  function orderSections(data,prefs={}){
    const selected=DEPARTMENTS.find(d=>d.id===prefs.department);
    const country=selected?.countries.includes(prefs.country)?prefs.country:'';
    const order=selected?[selected,...DEPARTMENTS.filter(d=>d.id!==selected.id)]:DEPARTMENTS;
    const result=[];
    order.forEach(d=>{const issues=data.departments?.find(x=>x.id===d.id)?.issues||[];
      if(d.id===selected?.id&&country){result.push({kind:'country',deptId:d.id,issues:issues.filter(i=>matches(i,d.id,country))});result.push({kind:'dept',deptId:d.id,issues:issues.filter(i=>!matches(i,d.id,country))});}
      else result.push({kind:'dept',deptId:d.id,issues:[...issues]});
    });return result;
  }
  window.TradeBrief={orderSections};
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl=url=>{try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}};
  const source=b=>{const label=`(${esc(b.source)})`,url=safeUrl(b.url),alt=safeUrl(b.altUrl);const main=url?`<a class="source" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`:`<span class="source">${label}</span>`;return alt?`${main} <a class="source-alt" href="${esc(alt)}" target="_blank" rel="noopener noreferrer">재게재</a>`:main;};
  const dotted=s=>String(s||'').replaceAll('-','.');
  let data=null,prefs={department:'',country:''};
  try{const saved=JSON.parse(localStorage.getItem('tradeBrief.prefs'));if(saved&&DEPARTMENTS.some(d=>d.id===saved.department)){prefs.department=saved.department;prefs.country=DEPARTMENTS.find(d=>d.id===saved.department).countries.includes(saved.country)?saved.country:'';}}catch{}
  DEPARTMENTS.forEach(d=>$('department').add(new Option(d.name,d.id)));
  function controls(){ $('department').value=prefs.department;const country=$('country');country.replaceChildren(new Option('전체',''));const dept=DEPARTMENTS.find(d=>d.id===prefs.department);country.disabled=!dept;dept?.countries.forEach(c=>country.add(new Option(c,c)));country.value=prefs.country; }
  function save(){try{localStorage.setItem('tradeBrief.prefs',JSON.stringify(prefs));}catch{}controls();if(data)render();}
  $('department').addEventListener('change',e=>{prefs={department:e.target.value,country:''};save();});
  $('country').addEventListener('change',e=>{prefs.country=e.target.value;save();});
  $('reset').addEventListener('click',()=>{prefs={department:'',country:''};save();});controls();
  const tabs=[$('brief-tab'),$('insight-tab'),$('country-tab')],panels=['brief','insight','country-info'];
  function tab(index){tabs.forEach((t,i)=>{t.setAttribute('aria-selected',String(i===index));t.tabIndex=i===index?0:-1;$(panels[i]).hidden=i!==index;});document.querySelector('.controls').hidden=index===1;}
  tabs.forEach((t,i)=>{t.addEventListener('click',()=>tab(i));t.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length;tab(n);tabs[n].focus();}});});
  if(new URLSearchParams(location.search).get('tab')==='insight')tab(1);
  const bullets=items=>`<ul>${items.map(b=>`<li class="bullet">${esc(b.text)} ${source(b)}</li>`).join('')}</ul>`;
  function issueHTML(i){return `<article class="issue"><div class="meta">[${esc(i.countries.join(', '))}, <span class="badge cat-${CATEGORIES.indexOf(i.category)}">${esc(i.category)}</span>]</div><h3>${esc(i.title)}</h3>${bullets(i.bullets)}</article>`;}
  const personnelTitle='국가별 주요 인사 변동';
  const personnelPeriod=()=>data.date>='2026-12-24'?'최근 3일':data.date>='2026-12-16'?'최근 7일':'최근 30일';
  const noPersonnel=()=>`${personnelPeriod()} 내 확인된 주요 인사 변동 없음`;
  const shortDate=date=>date.split('-').slice(1).map(Number).join('/');
  function personnelGroups(){
    const dept=DEPARTMENTS.find(d=>d.id===prefs.department);
    function priority(country){
      if(!dept)return 0;
      const issue={countries:[country]};
      if(prefs.country&&matches(issue,dept.id,prefs.country))return 0;
      return dept.countries.some(c=>matches(issue,dept.id,c))?1:2;
    }
    const groups=new Map();
    const changes=[...data.personnelChanges].sort((a,b)=>b.date.localeCompare(a.date)||a.country.localeCompare(b.country,'ko'));
    for(const item of changes){
      if(!groups.has(item.country))groups.set(item.country,[]);
      groups.get(item.country).push(item);
    }
    return [...groups].sort(([a],[b])=>priority(a)-priority(b));
  }
  function isCorePosition(position){
    // 겸직·일괄 인사는 직위별로 판단해 뒤의 차관 표기가 앞의 장관을 가리지 않게 한다.
    return position.replace(/\([^()]*\)/g,'').split(/[,，/·]|\s+(?:겸|등|및)\s+/).some(part=>{
      const title=part.replace(/\s+/g,'');
      if(/(?:^|\s)부장관/.test(part)||/차관|부부장관|부[-–]/.test(title))return false;
      if(/부(?:통령|대통령|총리|국가주석|총서기)/.test(title))return false;
      if(/(?:대통령|총리|국왕|국가주석|최고지도자|총서기|국가원수)(?:권한대행|직무대행|대행)?$/.test(title))return true;
      return /(?:산업|통상|무역|경제|상무|재무|재정|석유|에너지|투자)[가-힣]*장관$/.test(title);
    });
  }
  function personnelList(items){
    return `<ul>${items.map(item=>`
        <li><time datetime="${esc(item.date)}">${esc(shortDate(item.date))}</time>
          <div><strong>${esc(item.position)}</strong> <span class="badge">${esc(item.change)}</span>
          ${esc(item.person)} ${source(item)}${item.note?`<div class="muted">${esc(item.note)}</div>`:''}</div>
        </li>`).join('')}</ul>`;
  }
  function personnelHTML(){
    if(!Array.isArray(data.personnelChanges))return '';
    const groups=personnelGroups().map(([country,items])=>{
      const core=[],secondary=[];
      for(const item of items){
        const list=isCorePosition(item.position)?core:secondary;
        list.push(item);
      }
      let body=core.length?personnelList(core):'';
      if(secondary.length){
        const first=secondary[0];
        const preview=core.length?'외':`<span class="personnel-preview">${esc(first.position)} ${esc(first.change)}</span>`;
        const count=!core.length&&secondary.length>1?'등 ':'';
        body+=`<details><summary>${preview} <span>${count}${secondary.length}건</span>
          <span class="expand">펼쳐보기</span><span class="collapse">접기</span></summary>
          ${personnelList(secondary)}</details>`;
      }
      return `<article class="issue"><h3>${esc(country)}</h3>${body}</article>`;
    }).join('');
    return `<section class="card personnel"><h2>${personnelTitle}${groups?`<small>${personnelPeriod()}</small>`:''}</h2>${groups||`<p class="muted">${noPersonnel()}</p>`}</section>`;
  }
  function personnelText(){
    if(!Array.isArray(data.personnelChanges))return [];
    const lines=[personnelTitle];
    if(!data.personnelChanges.length)lines.push(noPersonnel());
    for(const [country,items] of personnelGroups()){
      lines.push(`[${country}]`);
      for(const item of items)lines.push(`ㅇ ${shortDate(item.date)} ${item.position} ${item.change} · ${item.person} (${item.source})${item.note?' — '+item.note:''}`);
    }
    return [...lines,''];
  }
  function render(){
    const date=dotted(data.date);const day=new Date(data.date+'T00:00:00+09:00');
    // Explicit timezone formatting keeps timestamps correct outside Korea.
    const weekday=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',weekday:'long'}).format(day);
    $('report-date').textContent=`${date} (${weekday})`;
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(data.generatedAt));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
    $('updated').textContent=`업데이트: ${p.year}.${p.month}.${p.day} ${p.hour}:${p.minute} KST`;
    let html=`<p class="coverage">${esc(data.coverage)}</p><article class="card top"><h2>★ Global Top Issues (${date})</h2>${bullets(data.topIssues)}</article>${personnelHTML()}<h2>★ 일일보도동향 (${date})</h2>`;
    orderSections(data,prefs).forEach(s=>{const d=DEPARTMENTS.find(d=>d.id===s.deptId);const title=s.kind==='country'?`★ ${prefs.country} 관련 이슈`:`□ ${d.name}`;html+=`<section class="card ${s.deptId===prefs.department?'selected':''} ${s.kind==='country'?'country-section':''}"><h2>${esc(title)}</h2>${s.issues.length?s.issues.map(issueHTML).join(''):`<p class="muted">${s.kind==='country'?`금일 ${esc(prefs.country)} 관련 이슈 없음`:'금일 반영 이슈 없음'}</p>`}</section>`;});
    if(data.reports?.length)html+=`<section class="card"><h2>주요 경제단체 보고서</h2><ul>${data.reports.map(r=>`<li class="bullet">${esc(r.org)}, ${esc(r.title)} (${esc(r.date)}) ${safeUrl(r.url)?`<a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">PDF</a>`:''}</li>`).join('')}</ul></section>`;
    if(data.notes?.length)html+=`<footer class="notes">${data.notes.map(n=>`<p>${esc(n)}</p>`).join('')}</footer>`;
    $('brief-content').innerHTML=html;$('copy').disabled=false;
  }
  function plainText(){const date=dotted(data.date),lines=[`★ Global Top Issues (${date})`,'',...data.topIssues.map(b=>`ㅇ ${b.text} (${b.source})`),'',...personnelText(),`★ 일일보도동향 (${date})`,''];orderSections(data,prefs).forEach(s=>{lines.push(s.kind==='country'?`★ ${prefs.country} 관련 이슈`:`□ ${DEPARTMENTS.find(d=>d.id===s.deptId).name}`);if(!s.issues.length)lines.push(s.kind==='country'?`금일 ${prefs.country} 관련 이슈 없음`:'금일 반영 이슈 없음');s.issues.forEach(i=>lines.push(`[${i.countries.join(', ')}, ${i.category}] ${i.title}`,...i.bullets.map(b=>`ㅇ ${b.text} (${b.source})`)));lines.push('');});if(data.reports?.length)lines.push('주요 경제단체 보고서',...data.reports.map(r=>`ㅇ ${r.org}, ${r.title} (${r.date})${safeUrl(r.url)?' PDF: '+r.url:''}`),'');lines.push(...(data.notes||[]));return lines.join('\n');}
  $('copy').addEventListener('click',async()=>{const text=plainText();try{try{await navigator.clipboard.writeText(text);}catch{const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();try{if(!document.execCommand('copy'))throw Error('copy');}finally{area.remove();$('copy').focus();}}$('status').textContent='보고서 텍스트를 복사했습니다.';}catch{$('status').textContent='자동 복사를 사용할 수 없습니다. 아래 텍스트를 선택하여 복사해 주세요.';const area=document.createElement('textarea');area.value=text;area.setAttribute('aria-label','복사할 보고서');area.style.width='100%';area.rows=12;$('status').append(area);area.select();}});
  function usable(d){return d&&/^\d{4}-\d{2}-\d{2}$/.test(d.date)&&Number.isFinite(Date.parse(d.date))&&Number.isFinite(Date.parse(d.generatedAt))&&typeof d.coverage==='string'&&Array.isArray(d.topIssues)&&d.topIssues.length===5&&d.topIssues.every(b=>typeof b.text==='string'&&typeof b.source==='string')&&Array.isArray(d.departments)&&d.departments.every(d=>DEPARTMENTS.some(x=>x.id===d.id)&&Array.isArray(d.issues)&&d.issues.every(i=>Array.isArray(i.countries)&&CATEGORIES.includes(i.category)&&typeof i.title==='string'&&Array.isArray(i.bullets)&&i.bullets.every(b=>typeof b.text==='string'&&typeof b.source==='string')))&&Array.isArray(d.reports)&&d.reports.every(r=>r&&typeof r.title==='string')&&(!d.notes||Array.isArray(d.notes));}
  // ---- Loading, archive navigation and search ----
  const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
  let latest=null,index=[],token=0;const cache={};
  async function fetchJSON(url){const r=await fetch(url+'?v='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
  function loadScript(src){return new Promise(resolve=>{const s=document.createElement('script');s.src=src+'?v='+Date.now();s.onload=s.onerror=()=>{s.remove();resolve();};document.head.append(s);});}
  async function loadLatest(){try{const json=await fetchJSON('../data/report.json');if(usable(json))return json;}catch{}if(usable(window.REPORT_DATA))return window.REPORT_DATA;throw Error('missing');}
  const validIndex=v=>Array.isArray(v)&&v.every(e=>e&&DATE_RE.test(e.date));
  async function loadIndex(){let list=[];try{const json=await fetchJSON('../data/archive/index.json');if(validIndex(json))list=json;else throw Error('schema');}catch{if(validIndex(window.REPORT_INDEX))list=window.REPORT_INDEX;}
    list=list.filter((e,i,a)=>a.findIndex(x=>x.date===e.date)===i);
    if(latest&&!list.some(e=>e.date===latest.date))list.push({date:latest.date,topIssueHeadline:latest.topIssues[0].text,keywords:[]});
    return list.sort((a,b)=>b.date.localeCompare(a.date));}
  async function loadArchive(date){
    if(latest&&date===latest.date)return latest;if(cache[date])return cache[date];
    let d=null;try{const json=await fetchJSON(`../data/archive/${date}.json`);if(usable(json))d=json;}catch{}
    if(!d){if(!window.REPORT_ARCHIVE?.[date])await loadScript(`../data/archive/${date}.js`);if(usable(window.REPORT_ARCHIVE?.[date]))d=window.REPORT_ARCHIVE[date];}
    if(!d||d.date!==date)throw Error('archive');return cache[date]=d;}
  function archiveUI(){
    const sel=$('archive-date');sel.replaceChildren(...index.map((e,i)=>new Option(`${dotted(e.date)}${i===0?' (최신)':''}`,e.date)));
    const cur=data?.date,i=index.findIndex(e=>e.date===cur);sel.value=cur||'';sel.disabled=index.length<1;
    $('prev-day').disabled=i<0||i>=index.length-1;$('next-day').disabled=i<=0;
    const old=latest&&cur&&cur!==latest.date;$('archive-banner').hidden=!old;
    if(old)$('archive-banner-text').textContent=`과거 보고서(${dotted(cur)})를 보고 있습니다. 최신 보고서는 ${dotted(latest.date)}입니다.`;}
  const goDate=date=>{if(!date||(latest&&date===latest.date)){history.pushState(null,'',location.pathname+location.search);route();}else location.hash=date;};
  async function route(){
    const my=++token,hash=decodeURIComponent(location.hash.slice(1));$('status').textContent='';
    let target=latest;
    if(hash&&hash!==latest.date){
      if(DATE_RE.test(hash)&&index.some(e=>e.date===hash)){try{target=await loadArchive(hash);}catch{target=latest;$('status').textContent=`${dotted(hash)} 보고서를 불러오지 못해 최신 보고서를 표시합니다.`;}}
      else $('status').textContent=`${dotted(hash)} 보고서가 보관되어 있지 않아 최신 보고서를 표시합니다.`;}
    if(my!==token)return;data=target;render();archiveUI();window.dispatchEvent(new CustomEvent('report:shown',{detail:data.date}));}
  $('archive-date').addEventListener('change',e=>goDate(e.target.value));
  $('prev-day').addEventListener('click',()=>{const i=index.findIndex(e=>e.date===data?.date);if(i>=0&&i<index.length-1)goDate(index[i+1].date);});
  $('next-day').addEventListener('click',()=>{const i=index.findIndex(e=>e.date===data?.date);if(i>0)goDate(index[i-1].date);});
  $('to-latest').addEventListener('click',()=>goDate(''));
  window.addEventListener('hashchange',()=>{if(latest)route();});
  $('search-form').addEventListener('submit',e=>{e.preventDefault();const q=$('search').value.trim().toLowerCase(),box=$('search-results');
    if(!q){box.hidden=true;return;}
    const hits=index.map(en=>({en,hit:[en.topIssueHeadline,...(en.keywords||[])].find(t=>String(t||'').toLowerCase().includes(q))})).filter(x=>x.hit);
    box.innerHTML=`<h2>‘${esc(q)}’ 검색 결과 (${hits.length}일)</h2>`+(hits.length?`<ul>${hits.map(({en,hit})=>`<li><a href="#${esc(en.date)}">${esc(dotted(en.date))}</a> <span class="hit">${esc(hit)}</span></li>`).join('')}</ul>`:'<p class="muted">보관된 보고서에서 일치하는 내용이 없습니다. (주요 이슈와 이슈 제목에서 검색)</p>')+'<button type="button" id="close-search">닫기</button>';
    box.hidden=false;$('close-search').addEventListener('click',()=>{box.hidden=true;});});
  $('search-results').addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(a){e.preventDefault();goDate(a.getAttribute('href').slice(1));}});
  (async()=>{try{latest=await loadLatest();}catch{$('report-date').textContent='보고서 확인 필요';$('brief-content').innerHTML='<article class="card"><h2>아직 보고서를 불러올 수 없습니다</h2><p>보고서 파일이 준비되지 않았거나 형식이 올바르지 않습니다. data/report.json과 data/report.js가 생성되었는지 확인한 후 다시 열어 주세요.</p><p class="muted">로컬에서 파일을 직접 열었다면 python3 tools/publish_daily.py 실행 후 새로고침해 주세요.</p></article>';return;}
    index=await loadIndex();await route();})();
})();
