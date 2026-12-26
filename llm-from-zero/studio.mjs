import {plain, segments, chunkDocuments, retrieve, ragMessages, mergeProgress} from './studio-core.mjs';
import {createLearning} from './learning-ui.mjs';
import {createQuiz} from './quiz-ui.mjs';
import {mountOffline} from './offline.mjs';
import {renderClock} from './clock.mjs';
import {renderGuide} from './etl-guide.mjs';
import {renderSelf} from './self.mjs';
import {loadCpp,lang as currentLang,langSwitch,bindLangSwitch,lessonCppHTML,exerciseLinks,renderCppExercise,cppState} from './cpp-ui.mjs';
import {GOAL_OUTCOMES} from './start.mjs';
import {loadExtras,resourcesFor,frameHTML,checkHTML,resourcesHTML,bindCheck} from './lesson-extras.mjs';
import {enhanceLesson} from './lesson-steps.mjs';
import {localParts} from './cloud-sync.mjs';
import {autoSync, mountSyncPanel} from './sync-ui.mjs';
let quiz;
let learning;
const $ = s => document.querySelector(s), esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeRead = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { notice('This browser could not save your changes. Export a backup before leaving.'); return false; } }
function notice(text) { $('#notice').textContent = text; }
function download(name, text, type='application/json') { const u = URL.createObjectURL(new Blob([text], {type})), a = document.createElement('a'); a.href=u; a.download=name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
let data, course, items=[], progress=safeRead('lfz-studio-progress', {}), positions=safeRead('lfz-studio-audio', {}), imports=[], active=null, part=0, parts=[], playing=false, generation=0, query='', filter='all', routeGeneration=0, request=null;
document.querySelector('.skip').onclick=e=>{e.preventDefault();document.querySelector('#main').focus();};
const player = window.speechSynthesis;
function narration(item) { return item.text || `${item.title}. ${plain(item.html)}. Pause and recall: what was the main idea, and how would you use it?`; }
function voices() {
  const list = player ? player.getVoices().filter(v => v.localService && /^en\b/i.test(v.lang)) : [];
  $('#voice').replaceChildren(...list.map(v => new Option(`${v.name} (${v.lang})`, v.voiceURI)));
  if (!list.length) $('#voice').append(new Option('No local English voice available', ''));
  const preferred=safeRead('lfz-studio-voice',''); if(list.some(v=>v.voiceURI===preferred)) $('#voice').value=preferred;
  return list;
}
function audioStatus(text) { $('#audio-status').textContent=text; $('#play').textContent=playing?'Pause':'Play'; }
function persistPosition() { if(active) { positions[active.id]=part; save('lfz-studio-audio', positions); } }
function halt() { generation++; if(player) player.cancel(); playing=false; persistPosition(); audioStatus(active ? `Paused · paragraph ${Math.min(part+1,parts.length)} of ${parts.length}` : 'Choose a lesson'); }
function speak() {
  if (!active) choose(items[0].id, false);
  if (!player) return audioStatus('Narration is unavailable. Download the transcript or use exported audio.');
  const voice=player.getVoices().find(v=>v.localService && v.voiceURI===$('#voice').value);
  if(!voice) return audioStatus('Install an English device voice, then reload; or use exported audio.');
  if(part >= parts.length) part=0;
  const turn=++generation; player.cancel(); playing=true;
  const utterance=new SpeechSynthesisUtterance(parts[part]); utterance.voice=voice; utterance.lang=voice.lang; utterance.rate=Number($('#rate').value);
  utterance.onend=()=>{
    if(turn!==generation) return;
    part++; persistPosition(); $('#audio-progress').value=part;
    if(part < parts.length) speak();
    else { playing=false; audioStatus('Finished · listening does not verify mastery');
      if($('#autoplay').checked) { const idx=items.findIndex(x=>x.id===active.id); if(items[idx+1]) choose(items[idx+1].id,true); }
    }
  };
  utterance.onerror=e=>{ if(turn===generation) { playing=false; audioStatus(`Audio stopped (${e.error}). Try Play or use exported audio.`); } };
  $('#audio-progress').max=parts.length; $('#audio-progress').value=part; audioStatus(`Paragraph ${part+1} of ${parts.length} · keep the browser open`); player.speak(utterance);
}
function choose(id, start=true) { halt(); active=items.find(x=>x.id===id); if(!active) return; document.body.classList.add('has-track'); parts=segments(narration(active)); part=Math.max(0,Math.min(Number(positions[id])||0,parts.length)); $('#now-title').textContent=active.title; $('#audio-progress').max=parts.length; $('#audio-progress').value=part; audioStatus(`Ready · ${parts.length} short paragraphs`); if(start) speak(); }
$('#play').onclick=()=>playing?halt():speak(); $('#stop').onclick=halt;
$('#previous').onclick=()=>{ if(!active) return; halt(); part=Math.max(0,part-1); speak(); };
$('#next').onclick=()=>{ if(!active) return; halt(); part=Math.min(parts.length-1,part+1); speak(); };
$('#rate').value=String(safeRead('lfz-studio-rate',1));
$('#rate').onchange=()=>{save('lfz-studio-rate',Number($('#rate').value));if(playing){halt();speak();}};
$('#voice').onchange=()=>{save('lfz-studio-voice',$('#voice').value);if(playing){halt();speak();}};
if(player) player.addEventListener('voiceschanged',voices); voices();
window.addEventListener('pagehide',halt);
function docFor(x) { return {id:x.id,title:x.title,text:x.text||plain(x.html),url:`studio-legacy.html#lesson/${x.id}`}; }
function corpus() { return [...items.map(docFor), ...(learning?.documents()||[]), ...data.concepts.filter(c=>progress[c.id]?.note).map(c=>({id:'note-'+c.id,title:'Your note: '+c.title,text:progress[c.id].note,url:'studio-legacy.html#notebook'})), ...imports]; }
function routeTo(hash) { location.hash=hash; }
function bindActions() {
  document.querySelectorAll('[data-listen]').forEach(b=>b.onclick=()=>choose(b.dataset.listen));
  document.querySelectorAll('[data-transcript]').forEach(b=>b.onclick=()=>{const x=items.find(x=>x.id===b.dataset.transcript);download(x.id+'.txt',narration(x),'text/plain');});
}
// The catalog (audit D04): the current course and its next lesson first, search over everything, and an
// explicit "Browse all" view grouped by course with compact rows. It used to render all 66 lessons and
// briefings as large cards (18,686 px tall on a phone).
function courseOf(id) { return course.courses.find(c => c.lessons.includes(id)) || null; }
function lessonRow(x) { const c=!x.text?courseOf(x.id):null, i=c?c.lessons.indexOf(x.id)+1:0; return `<li class="lrow"><a href="#lesson/${x.id}"><b>${esc(x.title)}</b><span>${x.text?'Audio briefing':`Lesson ${i} of ${c?.lessons.length||1}`} · about ${Math.max(1,Number(x.minutes)||Math.round(narration(x).split(/\s+/).length/180))} min</span></a><button type="button" class="lrow-listen" data-listen="${x.id}" aria-label="Listen to ${esc(x.title)}">▶</button></li>`; }
function library() {
  const all = /\?all\b/.test(location.hash), q = query.trim().toLowerCase();
  const recent = (safeRead('lfz-nav-recent', []) || []).find(r => /^s:#lesson\//.test(r.to));
  const currentId = recent ? recent.to.slice(9) : (course.courses[0]?.lessons[0]);
  const cur = courseOf(currentId) || course.courses[0], byId = new Map(items.map(x => [x.id, x]));
  const solved = safeRead('lfz-solved-v1', {})?.ids || {};
  const nextId = cur.lessons.find(id => { const l = byId.get(id); return l && (l.exercises || []).some(x => !solved[x]); }) || currentId;
  const matches = q ? items.filter(x => `${x.title} ${narration(x)}`.toLowerCase().includes(q)) : [];
  const groups = [...course.courses.map(c => ({ title: c.title, when: c.when, list: c.lessons.map(id => byId.get(id)).filter(Boolean) })), { title: 'Audio briefings', when: 'Short listening lessons', list: items.filter(x => x.text) }];
  $('#screen').innerHTML = `<p class="eyebrow">LEARN</p><h1>Lessons</h1>
  <div class="section-head"><label class="search"><span class="visually-hidden">Search lessons</span><input id="search" type="search" placeholder="Search every lesson: an idea, a tool…" value="${esc(query)}"></label>${all ? '<a class="button" href="#library">Back to your course</a>' : `<a class="button" href="#library?all">Browse all ${items.length} lessons</a>`}</div>
  <div id="lib-body"></div>`;
  const body = () => {
    if (q) return `<h2>${matches.length} match${matches.length === 1 ? '' : 'es'} for “${esc(query)}”</h2>${matches.length ? `<ul class="lrows">${matches.map(lessonRow).join('')}</ul>` : '<p class="empty">No lessons match. Try one word, such as “loop”, “sql” or “attention”.</p>'}`;
    if (all) return groups.map(g => `<details class="lgroup"${g.list.some(x => x.id === currentId) ? ' open' : ''}><summary><b>${esc(g.title)}</b> <span class="muted">${esc(g.when || '')} · ${g.list.length} lesson${g.list.length === 1 ? '' : 's'}</span></summary><ul class="lrows">${g.list.map(lessonRow).join('')}</ul></details>`).join('');
    const nx = byId.get(nextId);
    return `<section class="hero"><div><p class="eyebrow">YOUR COURSE · ${esc(cur.title.toUpperCase())}</p><h2>${esc(nx.title)}</h2><p>${esc(cur.blurb || '')}</p><div class="hero-actions"><a class="button primary" href="#lesson/${nx.id}">Open the lesson →</a><button data-listen="${nx.id}">▶ Listen instead</button></div></div></section>
      <h2>In this course</h2><ul class="lrows">${cur.lessons.map(id => byId.get(id)).filter(Boolean).map(lessonRow).join('')}</ul>
      <p class="small muted">Prepare playback while parked. For driving or a locked screen, use exported audio files; browser speech may stop in the background.</p>`;
  };
  const draw = () => { $('#lib-body').innerHTML = body(); bindActions(); };
  $('#search').oninput = e => { query = e.target.value; const pos = e.target.selectionStart; library(); const i = $('#search'); i.focus(); try { i.setSelectionRange(pos, pos); } catch {} };
  draw();
}
function sanitizedLesson(html) {
  const doc=new DOMParser().parseFromString(html,'text/html'), allowed=new Set('P H2 H3 H4 H5 UL OL LI STRONG EM B I CODE PRE BLOCKQUOTE HR TABLE THEAD TBODY TR TH TD DIV SPAN A BR'.split(' '));
  for(const el of [...doc.body.querySelectorAll('*')]) {
    if(!allowed.has(el.tagName)){el.remove();continue;}
    for(const a of [...el.attributes]) if(!['href','class'].includes(a.name)) el.removeAttribute(a.name);
    if(el.hasAttribute('href')) {const href=el.getAttribute('href');if(!/^https?:\/\//i.test(href))el.removeAttribute('href');else{el.setAttribute('target','_blank');el.setAttribute('rel','noopener noreferrer');}}
  } return doc.body.innerHTML;
}
// One lesson page (Phase 2-4): where it sits, how long it takes, the active language, the explanation with
// worked examples, the practice that goes with it, what comes next, and a way to report a problem.
function lessonNav(id) {
  const c = courseOf(id); if (!c) return null;
  const i = c.lessons.indexOf(id), byId = new Map(items.map(x => [x.id, x]));
  return { course: c, n: i + 1, of: c.lessons.length, prev: byId.get(c.lessons[i - 1]) || null, next: byId.get(c.lessons[i + 1]) || null };
}
function reportBox(x, langNow) {
  const ctx = `Lesson: ${x.title} (${x.id})\nLanguage shown: ${langNow}\nPage: ${location.href.split('#')[0]}#lesson/${x.id}`;
  return `<details class="report"><summary>Report a problem with this lesson</summary>
    <p class="small">Nothing is sent automatically. Write what is wrong, check the text below, then copy it or open a GitHub issue, where you can edit it again before submitting. Your code, notes and progress are not included.</p>
    <label class="fields">What is wrong or unclear?<textarea id="report-text" rows="3" maxlength="2000" placeholder="For example: example 2 prints 3, but the lesson says 3.5"></textarea></label>
    <p class="small"><b>This will be included:</b></p><pre class="report-preview" data-no-explain id="report-preview">${esc(ctx)}</pre>
    <div class="actions"><button type="button" id="report-copy">Copy report</button><a class="button" id="report-issue" target="_blank" rel="noopener noreferrer" href="#">Open a GitHub issue ↗</a></div><span class="small" id="report-msg" aria-live="polite"></span></details>`;
}
function bindReport(x, langNow) {
  const ta = $('#report-text'); if (!ta) return;
  const text = () => `Lesson: ${x.title} (${x.id})\nLanguage shown: ${langNow}\nPage: ${location.href.split('#')[0]}#lesson/${x.id}\n\n${ta.value.trim()}`;
  const sync = () => { $('#report-preview').textContent = text(); $('#report-issue').href = 'https://github.com/manojhunasimarad/manojhunasimarad.github.io/issues/new?title=' + encodeURIComponent('Lesson ' + x.id + ': ') + '&body=' + encodeURIComponent(text()); };
  ta.oninput = sync; sync();
  $('#report-copy').onclick = async () => { try { await navigator.clipboard.writeText(text()); $('#report-msg').textContent = ' Copied.'; } catch { $('#report-msg').textContent = ' Could not copy on this device.'; } };
}
let cppData = null, extras = null;
function lesson(id) {
  const x=items.find(x=>x.id===id); if(!x){$('#screen').innerHTML='<h1>Lesson not found</h1><a href="#library">Back to lessons</a>';return;}
  const concept=data.concepts.find(c=>c.id===x.concept), nav=!x.text?lessonNav(id):null, isCourse=!x.text;
  const L=currentLang(), cl=cppData?.lessons?.[id], showCpp=isCourse&&L==='cpp'&&!!cl;
  const exIds=isCourse?(x.exercises||[]):[], titles=new Map(Object.entries(cppData?.coverage?.exercises||{}).map(([k,v])=>[k,v.title]));
  const reading=Number(x.minutes)||Math.max(1,Math.round(plain(x.html||x.text||'').split(/\s+/).length/180));
  const isLastOfUnit=concept&&concept.lessons&&concept.lessons[concept.lessons.length-1]===id;
  const pyReader=`<article class="reader">${x.text?x.text.split(/(?<=\.) (?=[A-Z])/).reduce((a,s,i)=>(i%4===0?a+'<p>':a)+esc(s)+' '+(i%4===3?'</p>':''),'')+'</p>':sanitizedLesson(x.html)}</article>`;
  $('#screen').innerHTML=`<p class="eyebrow">${nav?`${esc(nav.course.title.toUpperCase())} · LESSON ${nav.n} OF ${nav.of}`:'AUDIO BRIEFING'}</p><h1>${esc(x.title)}</h1>
  <p class="ls-meta">Reading about ${reading} min${exIds.length?` · then ${exIds.length===1?'one small exercise':exIds.length+' small exercises'}`:''}${nav&&nav.prev?` · Before this: <a href="#lesson/${nav.prev.id}">${esc(nav.prev.title)}</a>`:nav?' · No earlier lesson needed':''}</p>
  <div class="ls-bar">${isCourse?langSwitch(L):''}<div class="actions"><button data-listen="${x.id}">▶ Listen</button><button data-transcript="${x.id}">Download text</button></div></div>
  ${isCourse&&L==='cpp'&&!cl?`<p class="info">The C++ version of this lesson isn't written yet, so it's shown in Python. The ideas carry over; exercises marked C++ below run in C++.</p>`:''}
  ${frameHTML(extras?.guide?.lessons?.[id],{showOutcome:!showCpp})}
  ${showCpp?lessonCppHTML(cppData,id)+`<details class="ls-python"><summary>Read the original Python lesson</summary>${pyReader}</details>`:pyReader}
  ${checkHTML(extras?.guide?.lessons?.[id],isCourse?L:'python')}
  ${exIds.length?`<section class="ls-try"><h2>Try it</h2><p class="small muted">Start with the first one. Each checks your code and explains what went wrong.</p>${cppData?exerciseLinks(cppData,exIds,titles,L):`<ul class="try-list">${exIds.map(e=>`<li><a class="button" href="index.html#/ex/${esc(e)}">Open exercise ${esc(e)}</a></li>`).join('')}</ul>`}</section>`:''}
  ${resourcesHTML(resourcesFor(extras?.resources,id,isCourse?L:'python'),isCourse?L:'python',{online:navigator.onLine!==false})}
  ${concept&&isLastOfUnit?`<div class="info"><strong>Checkpoint for this unit:</strong> ${esc(concept.prove)} <a href="#notebook">Save your evidence →</a></div>`:''}
  <nav class="ls-next" aria-label="Lesson navigation">${nav&&nav.prev?`<a class="button" href="#lesson/${nav.prev.id}">← ${esc(nav.prev.title)}</a>`:''}${nav&&nav.next?`<a class="button primary" href="#lesson/${nav.next.id}">Next: ${esc(nav.next.title)} →</a>`:`<a class="button" href="#library">All lessons</a>`}</nav>
  ${reportBox(x,isCourse?(showCpp?'C++':'Python'):'audio briefing')}`;
  bindActions(); bindLangSwitch($('#screen'),()=>lesson(id)); bindReport(x,isCourse?(showCpp?'C++':'Python'):'audio briefing');
  bindCheck($('#screen'));
  enhanceLesson($('#screen'),{id,lang:showCpp?'cpp':'python',root:$('#screen .cpp-lesson')||$('#screen article.reader')});
  if(!cppData&&isCourse) loadCpp().then(d=>{cppData=d;if(location.hash==='#lesson/'+id)lesson(id);}).catch(()=>{});
  if(!extras) loadExtras().then(d=>{extras=d;if(location.hash==='#lesson/'+id)lesson(id);}).catch(()=>{});
}
function cppExercise(id) {
  $('#screen').innerHTML='<h1>Opening the C++ exercise…</h1>';
  loadCpp().then(d=>{cppData=d;const v=d.exercises[id],lessonId=v?course.lessons.find(l=>(l.exercises||[]).includes(id))?.id:null;
    const list=lessonId?(course.lessons.find(l=>l.id===lessonId).exercises||[]):[],i=list.indexOf(id),nextId=list.slice(i+1).find(e=>d.exercises[e]);
    renderCppExercise($('#screen'),d,id,{statement:v?.statement||'',lessonId,next:nextId?{href:'#cpp/'+nextId,title:d.exercises[nextId].title}:lessonId?{href:'#lesson/'+lessonId,title:'back to the lesson'}:null});
  }).catch(e=>{$('#screen').innerHTML=`<h1>The C++ exercise could not open</h1><p>${esc(e.message)}</p><p><a href="index.html#/ex/${esc(id)}">Open the Python version</a></p>`;});
}
function notebook() {
  $('#screen').innerHTML=`<p class="eyebrow">LEAVE A TRAIL YOUR FUTURE SELF CAN USE</p><h1>Don’t start from zero twice.</h1><p class="intro">Keep your interface, artifact path, test result and next step together. Notes stay in this browser. Export and merge them to continue on Android.</p><div class="actions"><button id="export" class="primary">↓ Export studio backup</button><label class="button">↑ Merge studio backup<input id="import" type="file" accept="application/json,.json" hidden></label><label class="button">↑ Import practice progress<input id="practice-import" type="file" accept="application/json,.json" hidden></label></div><p class="small muted">The learning plan has its own backup in Progress & reviews. Studio notebook backups and the original practice app’s “Your devices” backups are separate. Importing practice progress records evidence here; it never marks a concept verified.</p><div class="road">${data.concepts.map(c=>`<article class="lesson-card"><h2>${esc(c.title)}</h2><label class="fields">Your status<select data-status="${c.id}">${['new','learning','verified'].map(s=>`<option ${progress[c.id]?.status===s?'selected':''}>${s}</option>`).join('')}</select></label><label class="fields">Evidence and reusable artifact<textarea data-note="${c.id}" maxlength="8000" placeholder="Artifact / file path:\nInput → output:\nTest and result:\nLimits / next step:">${esc(progress[c.id]?.note||'')}</textarea></label><div class="actions"><button data-save="${c.id}">Save evidence</button></div><p class="small muted">${esc(c.prove)}</p></article>`).join('')}</div>`;
  document.querySelectorAll('[data-save]').forEach(b=>b.onclick=()=>{const id=b.dataset.save;progress[id]={status:$(`[data-status="${id}"]`).value,note:$(`[data-note="${id}"]`).value,updated:Date.now()};if(save('lfz-studio-progress',progress))notice('Evidence saved on this device.');});
  $('#export').onclick=()=>download('lfz-studio-backup.json',JSON.stringify({app:'lfz-studio',version:1,items:progress},null,2));
  $('#import').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>1000000)throw Error('Backup limit is 1 MB.');progress=mergeProgress(progress,JSON.parse(await f.text()),new Set(data.concepts.map(c=>c.id)));save('lfz-studio-progress',progress);notebook();notice('Studio backup merged; newer saved notes win.');}catch(err){notice(err.message);}};
  $('#practice-import').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>80000000)throw Error('Practice backup is too large.');const doc=JSON.parse(await f.text());if(doc.app!=='llm-from-zero'||!Array.isArray(doc.tables?.lessons)||!Array.isArray(doc.tables?.solved))throw Error('Choose an export from the practice app’s Your devices section.');const read=new Set(doc.tables.lessons.map(x=>x.id));let count=0;for(const c of data.concepts){const matched=c.lessons.filter(id=>read.has(id));if(!matched.length)continue;const old=progress[c.id]||{status:'new',note:''};const evidence='Imported practice lessons: '+matched.join(', ')+'.';if(old.note.includes(evidence))continue;progress[c.id]={status:old.status==='new'?'learning':old.status,note:(old.note+'\n'+evidence).trim().slice(0,8000),updated:Date.now()};count++;}save('lfz-studio-progress',progress);notebook();notice(`${count} concept notes updated from practice progress; mastery remains your decision.`);}catch(err){notice(err.message);}};
}
function lab() {
  $('#screen').innerHTML=`<p class="eyebrow">RETRIEVAL FIRST. GENERATION WHEN YOU NEED IT.</p><h1>Ask the sources you have.</h1><p class="intro">Search lessons, briefings, saved notebook notes and optional text files. Inspect the evidence, then ask a model already installed on your laptop to explain it.</p><div class="info">This is a small BM25 retrieval baseline with overlapping chunks. It has no embeddings or autonomous tool execution. The optional model can still make mistakes; inspect its citations.</div><label class="fields">Add your own .txt or .md notes (up to 200 KB total; held only until reload)<input type="file" id="docs" accept=".txt,.md,text/plain" multiple></label><p id="doc-state" class="muted small">${imports.length} imported documents · ${corpus().length} sources total</p><label class="fields">Your question<input type="text" id="question" maxlength="1000" placeholder="How do I evaluate retrieval in RAG?"></label><div class="actions"><button id="find" class="primary">Find evidence</button>${location.hostname.endsWith('.github.io')?'<span class="small muted">Explaining with a local model needs this site running on your laptop with Ollama (see Settings). On the public site, evidence search works and the model buttons are unavailable.</span>':'<button id="models">Find local models</button>'}<label>Model <select id="model"><option value="">Connect the laptop server first</option></select></label><button id="generate" disabled>Explain with local model</button><button id="cancel" disabled>Cancel</button></div><p class="muted small">Model calls work only through the included laptop server. No API key or paid service is required. Only a model listed locally can be used; cloud model tags are excluded.</p><div id="evidence"></div><div class="answer" id="answer" role="status" aria-live="polite"></div>`;
  let selected=[], evidenceQuestion=''; const ticket=routeGeneration;
  $('#docs').onchange=async e=>{try{const files=[...e.target.files];if(files.some(f=>! /\.(txt|md)$/i.test(f.name)))throw Error('Choose .txt or .md files.');if(files.reduce((n,f)=>n+f.size,0)+imports.reduce((n,d)=>n+new TextEncoder().encode(d.text).length,0)>200000)throw Error('Keep imported text under 200 KB total.');for(const f of files){const text=await f.text();const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('');if(!imports.some(x=>x.id===hash))imports.push({id:hash,title:f.name,text,url:''});}if(ticket!==routeGeneration)return;$('#doc-state').textContent=`${imports.length} unique imported documents · ${corpus().length} sources total`;selected=[];$('#generate').disabled=true;}catch(err){notice(err.message);}};
  $('#question').oninput=()=>{selected=[];$('#generate').disabled=true;};
  $('#find').onclick=()=>{evidenceQuestion=$('#question').value.trim();selected=retrieve(chunkDocuments(corpus()),evidenceQuestion,4);$('#answer').textContent='';$('#evidence').innerHTML=selected.length?`<h2 style="margin-top:24px">Retrieved evidence</h2>${selected.map((c,i)=>`<article class="reference"><strong>[${i+1}] ${esc(c.title)}</strong><p>${esc(c.text)}</p>${c.url?`<a href="${esc(c.url)}">Open source →</a>`:'<span class="muted small">Imported text · '+esc(c.id.slice(0,18))+'</span>'}</article>`).join('')}`:'<p class="empty">No matching evidence found. Try different terms or add a relevant document. No model request will be sent.</p>';$('#generate').disabled=!selected.length||!$('#model').value;};
  ($('#models')||{}).onclick=async()=>{try{const r=await fetch('/studio-api/models',{signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Start the included Node laptop server and Ollama, then retry.');const j=await r.json();if(ticket!==routeGeneration)return;$('#model').replaceChildren(...j.models.map(x=>new Option(x,x)));if(!j.models.length)throw Error('No local models found. Install a model in Ollama first; none are downloaded automatically.');$('#generate').disabled=!selected.length;notice('Local models found. Inspect evidence before generating.');}catch(err){if(ticket===routeGeneration)notice(err.message);}};
  $('#model').onchange=()=>$('#generate').disabled=!selected.length||!$('#model').value;
  $('#cancel').onclick=()=>request?.abort();
  $('#generate').onclick=async()=>{if(!selected.length||evidenceQuestion!==$('#question').value.trim())return;request=new AbortController();$('#cancel').disabled=false;$('#generate').disabled=true;$('#answer').textContent='Asking your local model…';try{const r=await fetch('/studio-api/chat',{method:'POST',headers:{'Content-Type':'application/json','X-LFZ-Studio':'1'},body:JSON.stringify({model:$('#model').value,messages:ragMessages(evidenceQuestion,selected)}),signal:request.signal});const j=await r.json();if(!r.ok)throw Error(j.error||'Model request failed');if(ticket===routeGeneration)$('#answer').textContent='Model draft — verify every citation.\n\n'+j.answer;}catch(err){if(ticket===routeGeneration)$('#answer').textContent=err.name==='AbortError'?'Request cancelled.':err.message;}finally{if(ticket===routeGeneration){$('#cancel').disabled=true;$('#generate').disabled=!selected.length||evidenceQuestion!==$('#question').value.trim();}request=null;}};
}
function setup() {
  $('#screen').innerHTML=`<p class="eyebrow">SETTINGS</p><h1>Setup, sync and offline</h1><p class="intro">Everything here is optional: lessons, exercises and progress already work in this browser, with no account.</p><div class="setup-grid"><article class="sync-card"><h2>Getting started</h2><p>Change your goal or language (Python or C++), or take the short tour again.</p><p class="actions"><a class="button primary" href="#today?start">Goal and language</a><button type="button" id="tour-again">Guided tour</button><button type="button" id="daily-again">Daily start</button></p></article><article class="sync-card"><h2>Sync across devices (optional)</h2><div id="sync-panel"></div></article><article class="sync-card"><h2>Use it offline</h2><div id="offline-panel"></div></article></div><details class="more dev-zone"><summary>For developers and other devices (laptop server, local AI tutor, audio files, Raspberry Pi)</summary><div class="setup-grid"><article><h2>Optional · On a laptop</h2><p>Install Node.js 22 or newer from its official website. In this folder run:</p><pre><code>node tools/serve.mjs</code></pre><p>Open <a href="http://127.0.0.1:8765/studio.html">the local studio</a>. Reading, search and notebook features need no model. For the optional tutor, install Ollama and a suitable local model. Check RAM and GPU memory first; a processor name alone does not tell you which model fits.</p><a href="https://docs.ollama.com/" target="_blank" rel="noopener">Ollama documentation ↗</a></article><article><h2>Optional · On an Android phone</h2><p>Open this page in Android Chrome, visit it online once, then use Add to home screen. Wait for “Studio saved for offline reading”. Test in airplane mode before relying on it.</p><p>Export the studio backup on the laptop and merge it on Android. Use the practice app’s separate Your devices backup for exercises and recall. Your phone’s localhost address does not point to the laptop.</p></article><article><h2>Optional · Audio files</h2><p>${location.hostname.endsWith(".github.io")?"Generate the audio on your laptop using the command below, then copy the files to Android.":'<a href="audio/index.html">Open the generated audio library ↗</a>'}</p><p>On Windows, run the free audio exporter:</p><pre><code>node tools/export-audio.mjs</code></pre><p>It makes WAV files and transcripts from the ${data.episodes.length} briefings and ${course.lessons.length} lessons using an installed Windows voice. Copy the audio folder to Android by USB and play it in your media player. WAV files are larger than compressed audio.</p><p>Browser Play uses only local English voices. It needs an installed device voice and can stop when the phone locks. Prepare audio before driving; use files for background playback.</p></article><article><h2>Optional · A Raspberry Pi</h2><p>The official Pi 2 Model B has 1 GB RAM. If you have 2 or 4 GB, confirm the model on Raspberry Pi OS:</p><pre><code>cat /proc/device-tree/model\nfree -h</code></pre><p>Use it for a small static library or audio files. Run local LLM inference on the ThinkPad if its hardware fits. The included laptop model bridge stays on loopback and is not a phone-accessible server.</p></article><article><h2>Adding tools later</h2><p>BM25 → embeddings → hybrid retrieval → reranking, measured against the same question set. Reuse source IDs, document hashes and metrics at each step.</p><p>Use <a href="https://qdrant.tech/documentation/">Qdrant</a> if a larger vector index helps; <a href="https://docs.langchain.com/oss/python/langgraph/overview">LangGraph</a> if stateful orchestration helps; <a href="https://modelcontextprotocol.io/docs/getting-started/intro">MCP</a> when tools must work across clients. These are learning extensions, not integrations already installed here. Check model and component licenses before reuse.</p></article><article><h2>06 · A repeatable session</h2><ol><li>Choose one short audio briefing while parked.</li><li>After the journey, explain it from memory.</li><li>Build one small component on the laptop.</li><li>Record its interface, test and next step.</li><li>Use the original recall system to revisit it.</li></ol><p>Free software still uses storage, electricity and download bandwidth. Sync (card 00) uses a secret gist in your own GitHub account; there is no paid API fallback.</p></article></div></details>`;
  mountSyncPanel($('#sync-panel'), () => localParts(), {notify: notice});
  mountOffline($('#offline-panel'));
  $('#tour-again').onclick=()=>window.lfzCoach?.tour(0);$('#daily-again').onclick=()=>window.lfzCoach?.open(0);
}
function render() {routeGeneration++;if(request)request.abort();const hash=location.hash.slice(1)||'today';document.querySelectorAll('aside nav a').forEach(a=>{if(a.hash==='#'+(hash.startsWith('topic/')?'roadmap':hash.split('/')[0]))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});if(learning?.render(hash)||quiz?.render(hash)){}else if(hash.startsWith('lesson/'))lesson(hash.slice(7));else if(hash.startsWith('cpp/'))cppExercise(hash.slice(4));else if(hash==='clock')renderClock($('#screen'));else if(hash==='me')renderSelf($('#screen'));else if(hash==='etl'||hash.startsWith('etl/'))renderGuide($('#screen'),hash);else({library,notebook,lab,setup}[hash.split('?')[0]]||library)();window.scrollTo(0,0);$('#main').focus({preventScroll:true});}
async function start() {
  try {
    [data,course]=await Promise.all(['content/studio.json','content/lessons.json'].map(async p=>{const r=await fetch(p);if(!r.ok)throw Error('Could not load '+p);return r.json();}));
    const order=course.courses.flatMap(c=>c.lessons), byId=new Map(course.lessons.map(x=>[x.id,x]));
    items=[...data.episodes,...[...new Set([...order,...byId.keys()])].map(id=>({...byId.get(id),concept:data.concepts.find(c=>c.lessons.includes(id))?.id||'foundations'}))];
    // Validate stored state through the same allowlist used for imports.
    progress=mergeProgress({}, {app:'lfz-studio',version:1,items:progress},new Set(data.concepts.map(c=>c.id)));
    learning=await createLearning({notice,download,items,listen:choose});
    quiz=await createQuiz({learning,notice});
    window.addEventListener('hashchange',render);render();
    autoSync(() => localParts(), {notify: notice});
    if('serviceWorker' in navigator && (location.protocol==='https:'||['localhost','127.0.0.1'].includes(location.hostname))) {
      const reg=await navigator.serviceWorker.register('sw.js').catch(()=>null);
      if(!reg){$('#offline').textContent='Offline install unavailable on this server';return;}
      const check=()=>reg.active?.postMessage({type:'studio-ready'});
      navigator.serviceWorker.addEventListener('controllerchange',()=>navigator.serviceWorker.controller?.postMessage({type:'studio-ready'}));
      navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='studio-ready')$('#offline').textContent=e.data.ok?'Studio saved for offline reading':'Offline save incomplete; revisit online';});
      if(reg.active)check();else reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',()=>{if(reg.active)check();}));
      navigator.serviceWorker.ready.then(check);$('#offline').textContent='Saving studio for offline reading…';
    }else $('#offline').textContent='Offline install needs HTTPS or localhost';
  }catch(err){notice(err.message);$('#screen').innerHTML='<h1>The library could not open.</h1><p>Start the included server and reload. For offline use, open the studio online once and wait for its saved status.</p>';}
}
start();

// phones: speed and voice sit behind the ⚙ button so the player stays small
{const b=document.getElementById('opts');if(b)b.addEventListener('click',()=>{const p=document.querySelector('.player');const on=p.classList.toggle('show-options');b.setAttribute('aria-expanded',String(on));});}
