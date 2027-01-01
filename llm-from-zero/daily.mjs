import {
  canFinish, nextOpen, skipLesson, starterTask,
  DAILY_KEY, completeToday, decodeSyncPayload, discoverLocalModels, encodeSyncPayload,
  mergeSyncState, migrateLegacyProgress, orderedDailyItems, presentationFor, curiousTitle,
  questionFor, readDailyState, setDailyChoice, usesStudioBridge
} from './daily-core.mjs';
import {playStaticOrPreview} from './daily-audio.mjs';
import {bindWidget, renderWidget} from './daily-widget-registry.mjs';
import {mountDsa} from './dsa.mjs';

const $ = selector => document.querySelector(selector);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const audio = $('#lesson-audio');
let items = [], graph, studio, questions = [], audioScripts = {}, dsaCatalog, dsaCleanup = null, state, activeId = null, speedIndex = 0;
let speechText = '', speechOffset = 0, speechUtterance = null, playing = false, usingSpeech = false, pendingSpeech = false, voiceRetryTimer = 0;
let ollamaModels = [], ollamaChecked = false, ollamaAvailable = false, ollamaTarget = 'Ollama on this device';
let playbackGeneration = 0, saveUnavailable = false;
const speeds = [1, 1.25, 1.5];
const speedLabel = value => `${value}×`;
const ids = () => items.map(item => item.id);

function migrateThemePreference() {
  try {
    const legacy = localStorage.getItem('lfz-daily-theme-v1');
    if (!localStorage.getItem('lfz-theme') && ['light', 'dark'].includes(legacy)) window.lfzTheme?.set(legacy);
    if (legacy !== null) localStorage.removeItem('lfz-daily-theme-v1');
  } catch {}
}

migrateThemePreference();

function announce(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(announce.timer);
  announce.timer = setTimeout(() => { toast.hidden = true; }, 4800);
}

function saveState(next) {
  state = next;
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify(state));
    saveUnavailable = false;
    $('#streak-pill').textContent = `${state.streak} day${state.streak === 1 ? '' : 's'} · streak`;
    return true;
  } catch {
    saveUnavailable = true;
    announce('Progress could not be saved in this browser. Your earlier learning data is unchanged.');
    return false;
  }
}

function dayIndex(id) {
  return Math.max(0, items.findIndex(item => item.id === id));
}

function textFromHTML(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.body.querySelectorAll('script,style,pre,code,svg,math,iframe').forEach(node => node.remove());
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

function sanitizeLessonHTML(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const allowed = new Set('P H2 H3 H4 H5 UL OL LI STRONG EM B I CODE PRE BLOCKQUOTE HR TABLE THEAD TBODY TR TH TD DIV SPAN A BR'.split(' '));
  for (const element of [...doc.body.querySelectorAll('*')]) {
    if (!allowed.has(element.tagName)) {
      element.replaceWith(...element.childNodes);
      continue;
    }
    for (const attribute of [...element.attributes]) {
      if (attribute.name !== 'href' && attribute.name !== 'class') element.removeAttribute(attribute.name);
    }
    if (element.hasAttribute('href')) {
      const href = element.getAttribute('href');
      if (!/^(https?:\/\/|\.\/|#)/i.test(href)) element.removeAttribute('href');
      else if (/^https?:\/\//i.test(href)) {
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
      }
    }
  }
  return doc.body.innerHTML;
}

function safeInline(markup) {
  const doc = new DOMParser().parseFromString(String(markup || ''), 'text/html');
  for (const element of [...doc.body.querySelectorAll('*')]) {
    if (!['CODE', 'STRONG', 'EM', 'BR'].includes(element.tagName)) element.replaceWith(...element.childNodes);
    else for (const attribute of [...element.attributes]) element.removeAttribute(attribute.name);
  }
  return doc.body.innerHTML;
}

function findActive() {
  return items.find(item => item.id === activeId) || items[state.currentDay] || items[0];
}

function setActive(id) {
  if (!items.some(row => row.id === id)) return;
  stopAudio();
  // A preview from Map leaves the automatic resume point intact.
  activeId = id;
  if (location.hash !== '#today') location.hash = '#today';
  else renderRoute();
}

function practiceLink(item) {
  const task = starterTask(item);
  if (!task) return '';
  return `<a class="build-link practice-step" href="./index.html#/ex/${encodeURIComponent(task.id)}" target="_blank" rel="noopener">
    <span>Practice · ${escapeHTML(task.title)}</span><span aria-hidden="true">→</span></a>`;
}

function renderCheck(item) {
  const question = questionFor(item, questions);
  const savedChoice = state.quizPicked[item.id];
  if (!question) return '<section class="daily-card check-card"><p>No check available. You can skip this step for now.</p></section>';
  const correct = canFinish(state, item.id, question);
  const choices = question.options.map((option, index) =>
    `<button type="button" class="choice ${savedChoice === index ? (correct ? 'is-correct' : 'is-picked') : ''}" data-choice="${index}" aria-pressed="${savedChoice === index}">
      <span class="choice-mark" aria-hidden="true">${String.fromCharCode(65 + index)}</span><span>${escapeHTML(option)}</span>
    </button>`
  ).join('');
  return `<section class="daily-card check-card" id="daily-check">
    <p class="eyebrow">QUICK CHECK</p>
    <h2>${safeInline(question.q)}</h2>
    ${question.code ? `<pre class="quiz-code"><code>${escapeHTML(question.code)}</code></pre>` : ''}
    <div class="choices" role="group" aria-label="Choose one answer">${choices}</div>
    ${savedChoice !== undefined ? `<p class="answer-note ${correct ? 'answer-right' : 'answer-try'}" role="status">${correct ? 'That’s it. ' : 'Good try. '}${safeInline(question.explain)}</p>
      ${correct ? '<div class="done-actions"><button class="button primary" type="button" data-done>Finish check</button></div>'
        : '<p class="fine-print">Try another answer, or skip for now. This attempt earns no new completion.</p>'}` :
      '<p class="fine-print">Choose an answer to check your reasoning.</p>'}
  </section>`;
}

function bindCheck(item) {
  const question = questionFor(item, questions);
  if (!question) return;
  document.querySelectorAll('[data-choice]').forEach(button => button.addEventListener('click', () => {
    const next = setDailyChoice(state, item.id, Number(button.dataset.choice));
    saveState(next);
    $('#daily-check').outerHTML = renderCheck(item);
    bindCheck(item);
    $('[data-choice="' + button.dataset.choice + '"]')?.focus({preventScroll: true});
  }));
  $('[data-done]')?.addEventListener('click', () => finishLesson(item));
}

function audioStatus(message) {
  const status = $('#audio-status'), button = $('#play-toggle');
  if (!status || !button) return;
  status.textContent = message;
  button.textContent = playing ? 'Pause' : 'Play';
  button.setAttribute('aria-label', playing ? 'Pause lesson audio' : `Play ${findActive().title}`);
}

function bestEnglishVoice() {
  if (!window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices().filter(voice => voice.localService && /^en(?:-|$)/i.test(voice.lang));
  return voices.find(voice => /^en-US$/i.test(voice.lang)) || voices.find(voice => /^en-GB$/i.test(voice.lang)) || voices[0] || null;
}

function speakFrom(offset = 0, retryForVoice = true) {
  const speech = window.speechSynthesis;
  const voice = bestEnglishVoice();
  if (!speech || !window.SpeechSynthesisUtterance) {
    pendingSpeech = false;
    playing = false;
    audioStatus('No local English preview voice is available. The transcript is below.');
    return;
  }
  if (!voice) {
    playing = false;
    pendingSpeech = retryForVoice;
    if (retryForVoice && !voiceRetryTimer) {
      voiceRetryTimer = setTimeout(() => {
        voiceRetryTimer = 0;
        if (pendingSpeech) speakFrom(speechOffset, false);
      }, 600);
    }
    audioStatus(retryForVoice ? 'Looking briefly for a local English preview voice…' : 'No local English preview voice is available. The transcript is below.');
    return;
  }
  clearTimeout(voiceRetryTimer);
  voiceRetryTimer = 0;
  pendingSpeech = false;
  speech.cancel();
  speechOffset = Math.max(0, Math.min(speechText.length, offset));
  const startOffset = speechOffset;
  speechUtterance = new SpeechSynthesisUtterance(speechText.slice(speechOffset));
  speechUtterance.voice = voice;
  speechUtterance.lang = voice.lang;
  speechUtterance.rate = speeds[speedIndex];
  speechUtterance.onboundary = event => {
    if (Number.isFinite(event.charIndex)) speechOffset = Math.min(speechText.length, startOffset + event.charIndex);
  };
  speechUtterance.onend = () => {
    playing = false;
    usingSpeech = false;
    audioStatus('Preview finished · come back whenever you like.');
  };
  speechUtterance.onerror = () => {
    playing = false;
    usingSpeech = false;
    audioStatus('Preview voice stopped. The transcript is still here.');
  };
  usingSpeech = true;
  playing = true;
  audioStatus('Preview voice · optional neural MP3s available');
  speech.speak(speechUtterance);
}

function startPreview(item) {
  speechText = audioScripts[item.id] || item.text || textFromHTML(item.html);
  speechOffset = 0;
  speakFrom();
}

function stopAudio() {
  playbackGeneration++;
  clearTimeout(voiceRetryTimer);
  voiceRetryTimer = 0;
  pendingSpeech = false;
  if (audio) {
    audio.pause();
    audio.onerror = null;
    audio.onended = null;
    audio.ontimeupdate = null;
    audio.removeAttribute('src');
    audio.load();
  }
  if (speechUtterance) {
    speechUtterance.onboundary = null;
    speechUtterance.onend = null;
    speechUtterance.onerror = null;
    speechUtterance = null;
  }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  playing = false;
  usingSpeech = false;
}

async function playLesson(item) {
  const generation = playbackGeneration;
  if (playing) {
    if (usingSpeech && window.speechSynthesis) window.speechSynthesis.pause();
    else if (audio && !audio.paused && audio.currentSrc) audio.pause();
    playing = false;
    audioStatus('Paused · ready when you are.');
    return;
  }
  if (usingSpeech && window.speechSynthesis) {
    window.speechSynthesis.resume();
    playing = true;
    audioStatus('Preview voice · optional neural MP3s available');
    return;
  }
  if (audio && audio.currentSrc && audio.paused && audio.currentTime > 0) {
    playing = true;
    audio.playbackRate = speeds[speedIndex];
    try {
      await audio.play();
      if (generation === playbackGeneration) audioStatus('Playing the lesson audio.');
    } catch {
      if (generation === playbackGeneration) startPreview(item);
    }
    return;
  }
  const source = new URL(`./audio/${encodeURIComponent(item.id)}.mp3`, document.baseURI).href;
  audio.playbackRate = speeds[speedIndex];
  audioStatus('Checking for an optional audio file…');
  const result = await playStaticOrPreview(audio, source, () => {
    if (generation === playbackGeneration) startPreview(item);
  });
  if (generation !== playbackGeneration) return;
  if (result === 'file') {
    playing = true;
    audio.playbackRate = speeds[speedIndex];
    audioStatus('Playing the lesson audio.');
  }
}

function bindAudio(item) {
  $('#play-toggle').addEventListener('click', () => playLesson(item));
  $('#back-15').addEventListener('click', () => {
    if (audio && audio.currentSrc && !audio.paused) audio.currentTime = Math.max(0, audio.currentTime - 15);
    else if (speechText && playing) speakFrom(Math.max(0, speechOffset - 180));
    else audioStatus('Play first to go back 15 seconds.');
  });
  $('#speed-cycle').addEventListener('click', event => {
    speedIndex = (speedIndex + 1) % speeds.length;
    event.currentTarget.textContent = speedLabel(speeds[speedIndex]);
    if (audio) audio.playbackRate = speeds[speedIndex];
    if (playing && speechText) speakFrom(speechOffset);
  });
  audio.onended = () => { playing = false; audioStatus('Audio finished · take the idea with you.'); };
  audio.ontimeupdate = () => {
    const progress = $('#audio-progress');
    if (audio.duration) {
      progress.value = audio.currentTime / audio.duration;
      progress.setAttribute('aria-label', `Audio progress ${Math.round(progress.value * 100)} percent`);
    }
  };
}

function finishLesson(item) {
  if (!canFinish(state, item.id, questionFor(item, questions))) return;
  stopAudio();
  const next = completeToday(state, item.id, items);
  if (items[state.currentDay] !== item && !state.completed.includes(items[state.currentDay].id)) {
    next.currentDay = state.currentDay;
  }
  const saved = saveState(next);
  renderToday();
  const banner = $('#completion-banner');
  banner?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  if (saved) announce('Quick check saved. Coding practice is tracked separately.');
}

function renderToday() {
  const item = findActive();
  const content = presentationFor(item, graph);
  const activity = renderWidget(item, graph, studio);
  const complete = state.completed.includes(item.id);
  const skipped = state.skipped?.includes(item.id);
  const hasNext = nextOpen(state, items, dayIndex(item.id)) >= 0;
  const resume = items[state.currentDay];
  $('#screen').innerHTML = `<section class="today-view" aria-labelledby="today-title">
    <div class="today-heading">
      <div class="today-heading-copy">
        <p class="eyebrow">${skipped ? 'Skipped · revisit' : complete ? 'Review' : item === resume ? 'Today' : 'Map preview'} · Step ${dayIndex(item.id) + 1}${item.minutes ? ' · ' + escapeHTML(item.minutes) + ' min reading' : ''}</p>
        <h1 id="today-title">${escapeHTML(item.title)}</h1>
        ${practiceLink(item)}
        <div class="step-actions">
          ${!complete ? '<button class="text-button" id="skip-step" type="button">Skip for now</button>' : ''}
          ${resume && item !== resume && !state.completed.includes(resume.id) ? `<button class="text-button" id="resume-step" type="button">Resume · ${escapeHTML(resume.title)}</button>` : ''}
        </div>
      </div>
      <figure class="today-buddy" aria-hidden="true">
        <svg class="today-buddy-art" viewBox="0 0 160 160" role="presentation">
          <ellipse cx="80" cy="143" rx="43" ry="8" fill="var(--line)" opacity=".55"/>
          <path d="M80 17v15" stroke="var(--amber)" stroke-width="5" stroke-linecap="round"/>
          <circle cx="80" cy="14" r="7" fill="var(--green)"/>
          <rect x="36" y="34" width="88" height="82" rx="27" fill="var(--surface-raised)" stroke="var(--line)" stroke-width="3"/>
          <path d="M48 59c0-13 10-23 23-23h18c13 0 23 10 23 23v6H48z" fill="var(--amber)"/>
          <circle cx="64" cy="76" r="5" fill="var(--ink)"/>
          <circle cx="96" cy="76" r="5" fill="var(--ink)"/>
          <path d="M69 94c7 8 15 8 22 0" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/>
          <circle cx="50" cy="89" r="5" fill="var(--green)" opacity=".65"/>
          <circle cx="110" cy="89" r="5" fill="var(--green)" opacity=".65"/>
          <path d="M44 120l-9 13M116 120l9 13" stroke="var(--amber)" stroke-width="7" stroke-linecap="round"/>
          <path d="M63 117v15M97 117v15" stroke="var(--line)" stroke-width="7" stroke-linecap="round"/>
        </svg>
        <figcaption>Byte is cheering you on.</figcaption>
      </figure>
    </div>
    <details class="listen-panel"${item.kind === 'briefing' ? ' open' : ''}>
      <summary>Listen or read the transcript</summary>
    <section class="audio-card" aria-label="Cook mode lesson audio">
      <div class="audio-heading"><div><p class="eyebrow">COOK MODE · ${escapeHTML(item.kind === 'briefing' ? 'LISTENING EXTRA' : item.section)}</p>
        <h2 id="active-title">${escapeHTML(curiousTitle(item))}</h2><p class="audio-original">${escapeHTML(item.title)}</p></div>
        <span class="voice-badge">Preview voice · optional neural MP3s available</span></div>
      <button id="play-toggle" class="play-giant" type="button" aria-label="Play ${escapeHTML(item.title)}">Play</button>
      <div class="transport"><button id="back-15" class="button secondary" type="button" aria-label="Go back 15 seconds">−15s</button>
        <button id="speed-cycle" class="speed-chip" type="button" aria-label="Cycle playback speed">${speedLabel(speeds[speedIndex])}</button>
        <span id="audio-status" role="status" aria-live="polite">Audio file first; local preview if it is missing.</span></div>
      <progress id="audio-progress" value="0" max="1" aria-label="Audio progress"></progress>
      <details class="transcript"><summary>Transcript</summary><p>${escapeHTML(audioScripts[item.id] || item.text || textFromHTML(item.html))}</p></details>
    </section>
    </details>
    <div class="daily-flow">
      <article class="daily-card hook-card"><p class="eyebrow">THE IDEA</p><h2>${escapeHTML(content.hook)}</h2>
        <p>${escapeHTML(content.intuition)}</p><p class="takeaway"><strong>Keep this:</strong> ${escapeHTML(content.takeaway)}</p>
      </article>
      <article class="daily-card widget-card"><p class="eyebrow">TRY IT</p>
        <h2>${escapeHTML(activity.title)}</h2><div id="daily-widget" data-widget-id="${escapeHTML(activity.id)}">${activity.markup}</div></article>
      ${renderCheck(item)}
    </div>
    ${complete ? `<section class="completion-banner" id="completion-banner" role="status"><p class="eyebrow">DAILY PROGRESS</p><h2>Lesson recorded</h2>
      <p>${saveUnavailable ? 'Your completion is kept for this visit, but browser storage is unavailable.' : 'Your progress is saved on this device.'} Coding tests and rewrites are separate.</p>
      <div class="completion-actions"><button id="stop-today" class="button secondary" type="button">Stop here</button>
      ${hasNext ? '<button id="next-lesson" class="button primary" type="button">Next lesson</button>' : '<a class="button primary" href="#map">Review the path</a>'}</div></section>` : ''}
    <details class="go-deeper daily-card"><summary>Go deeper · optional lesson reading</summary>
      <div class="deep-content">${item.html ? sanitizeLessonHTML(item.html) : `<p>${escapeHTML(item.text || '')}</p>`}</div></details>
    <div class="today-foot"><button class="text-button" type="button" data-open-map>See the whole learning path</button>
      <a class="button secondary daily-dsa-link" href="#dsa">Open the A2Z DSA tracker</a>
      <span>${state.completed.length} of ${items.length} recorded</span></div>
  </section>`;
  $('#skip-step')?.addEventListener('click', () => {
    const next = skipLesson(state, item.id, items);
    if (item !== resume && !state.completed.includes(resume.id)) next.currentDay = state.currentDay;
    const saved = saveState(next);
    if (items[next.currentDay].id === item.id) {
      stopAudio();
      location.hash = '#map';
    } else setActive(items[next.currentDay].id);
    if (saved) announce('Skipped · ' + item.title + '. Find this step again in Map.');
  });
  $('#resume-step')?.addEventListener('click', () => setActive(resume.id));
  bindAudio(item);
  bindWidget($('#daily-widget'), activity.id);
  bindCheck(item);
  $('[data-open-map]').addEventListener('click', () => { location.hash = '#map'; });
  $('#stop-today')?.addEventListener('click', () => {
    stopAudio();
    announce(saveUnavailable ? 'Storage unavailable. Keep this tab open.' : 'All set. Your place is saved for next time.');
  });
  $('#next-lesson')?.addEventListener('click', () => {
    const next = state.completed.includes(resume.id) ? items[nextOpen(state, items, dayIndex(item.id))] : resume;
    if (next) setActive(next.id);
    else announce('You reached the end of this path. Pick any lesson from Map.');
  });
}

function renderMap() {
  const grouped = new Map();
  for (const item of items) {
    if (!grouped.has(item.section)) grouped.set(item.section, []);
    grouped.get(item.section).push(item);
  }
  let sequence = 0;
  $('#screen').innerHTML = `<section class="map-view" aria-labelledby="map-title">
    <p class="eyebrow">MAP · LESSONS AND LISTENING</p><h1 id="map-title">Your learning path</h1>
    <p class="subtitle">Skipped steps stay open. Revisit one here or continue in order. Coding results are separate.</p>
    <p class="gap-count">${state.skipped?.length || 0} skipped</p>
    <div class="map-progress"><span>${state.completed.length} / ${items.length} recorded</span><div class="budget-track"><span style="width:${Math.round(state.completed.length / items.length * 100)}%"></span></div></div>
    ${[...grouped].map(([section, rows]) => `<section class="path-section"><h2>${escapeHTML(section)}</h2><ol class="path-list">
      ${rows.map(item => {
        const index = sequence++, done = state.completed.includes(item.id);
        const active = item.id === items[state.currentDay]?.id;
        const gap = state.skipped?.includes(item.id);
        const label = done ? 'Recorded' : gap ? (active ? 'Skipped · Due' : 'Skipped') : active ? 'Today' : 'Open';
        return `<li class="${done ? 'path-done' : ''} ${gap ? 'path-skipped' : ''} ${active ? 'path-current' : ''}">
          <button type="button" class="path-node" data-path-id="${escapeHTML(item.id)}" aria-label="${label}: ${escapeHTML(item.title)}">
            <span class="path-mark" aria-hidden="true">${done ? '✓' : String(index + 1).padStart(2, '0')}</span>
            <span class="path-copy"><strong>${escapeHTML(curiousTitle(item))}</strong><small>${escapeHTML(item.title)}</small></span>
            <span class="path-status">${label}</span>
          </button></li>`;
      }).join('')}
    </ol></section>`).join('')}
  </section>`;
  document.querySelectorAll('[data-path-id]').forEach(button => button.addEventListener('click', () => setActive(button.dataset.pathId)));
}

function buildUrl() {
  return `${location.origin}${location.pathname}#sync=${encodeSyncPayload(state, ids())}`;
}

async function copyText(value, success) {
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
    else {
      const field = document.createElement('textarea');
      field.value = value;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      field.select();
      const copied = document.execCommand('copy');
      field.remove();
      if (!copied) throw new Error('Clipboard unavailable');
    }
    announce(success);
  } catch {
    announce('Could not copy automatically. Select and copy the text from the field below.');
    const field = $('#copy-fallback');
    if (field) { field.hidden = false; field.value = value; field.focus(); field.select(); }
  }
}

function ollamaPanel() {
  if (!usesStudioBridge()) return `<p class="fine-print" role="status">Local AI is disabled on the hosted and mobile page. To use the V100, open the local Studio on your personal laptop after starting its approved SSH tunnel.</p>`;
  if (!ollamaChecked) return `<p class="fine-print">No model is contacted until you choose this button.</p><button id="ollama-check" class="button secondary" type="button">Check Ollama connection</button>`;
  if (!ollamaAvailable) return `<p class="fine-print" role="status">No local Ollama response. That’s okay; the companion works without it.</p>
    ${ollamaInstructions()}<button id="ollama-check" class="button secondary" type="button">Check again</button>`;
  return `<p class="local-only">Connected to ${escapeHTML(ollamaTarget)} · cloud models are excluded.</p>${ollamaTarget === 'V100 via SSH tunnel' ? '<p class="fine-print">Shared GPU: use only during an administrator-approved allocation. The tunnel does not reserve or cap GPU resources.</p>' : ''}<details class="tutor-drawer">
    <summary>Open the optional local tutor</summary>
    <label class="widget-label" for="ollama-model">Installed local model</label><select id="ollama-model" class="widget-input"></select>
    <div class="actions"><button id="explain-differently" class="button secondary" type="button">Explain differently</button>
      <button id="quiz-harder" class="button secondary" type="button">Quiz me harder</button></div>
    <label class="widget-label" for="tutor-question">Ask about this lesson</label><textarea id="tutor-question" class="widget-input" maxlength="600" placeholder="What is the simplest way to remember this?"></textarea>
    <button id="ask-local" class="button primary" type="button">Ask this local model</button><p id="tutor-answer" class="tutor-answer" role="status" aria-live="polite"></p></details>`;
}

function ollamaInstructions() {
  if (usesStudioBridge()) return `<div class="instructions">
    <p>To use the V100, first get an approved time slot. It is shared hardware; an SSH tunnel does not isolate or reserve the GPU.</p>
    <p>PowerShell window 1 — substitute your SSH alias and keep this tunnel open:</p><pre><code>ssh -N -L 11435:127.0.0.1:11434 YOUR_SSH_ALIAS</code></pre>
    <p>PowerShell window 2 — from <code>llm-from-zero</code>, stop the current server and start it with the tunnel target:</p>
    <pre><code>$env:LFZ_OLLAMA_PORT='11435'
node tools/serve.mjs</code></pre>
    <p>The laptop bridge remains bound to loopback. It forwards only model-list and tutor requests to the configured local port; it does not change the V100 container.</p>
  </div>`;
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  const android = /android/i.test(navigator.userAgent);
  const windowsFirst = /win/i.test(platform);
  const windows = `<details ${windowsFirst ? 'open' : ''}><summary>Windows PowerShell</summary><pre><code>$env:OLLAMA_ORIGINS="https://manojhunasimarad.github.io"
ollama serve</code></pre></details>`;
  const unix = `<details ${windowsFirst ? '' : 'open'}><summary>macOS / Linux</summary><pre><code>OLLAMA_ORIGINS="https://manojhunasimarad.github.io" ollama serve</code></pre></details>`;
  return `<div class="instructions"><p>${android ? 'On Android, these commands belong on the laptop that runs Ollama; this phone cannot reach that laptop through the local-only connection.' : 'Set the exact production origin, then restart Ollama.'} Do not use a wildcard or a LAN address.</p>
    ${windows}${unix}<p class="fine-print">For local development only, append <code>,http://localhost:&lt;port&gt;</code> to the origin list.</p></div>`;
}

function tutorPrompt(item) {
  const content = presentationFor(item, graph);
  return `Act as a calm, concise Socratic tutor for this lesson: ${item.title}. Ask one question at a time and wait. Do not write the solution or code. Ask what I expect first; give one small hint only after I try or ask. Never claim to run tests or access other notes or the internet. Use only this context: ${content.intuition} Takeaway: ${content.takeaway}`;
}

function mountBuild() {
  const item = findActive();
  const task = starterTask(item);
  const exercise = practiceLink(item) || `<a class="build-link practice-step" href="./index.html#/practice/python" target="_blank" rel="noopener">
    <span>Browse the practice catalog</span><span aria-hidden="true">→</span></a>`;
  $('#screen').innerHTML = `<section class="build-view" aria-labelledby="build-title">
    <p class="eyebrow">BUILD · ONE HANDS-ON STEP</p><h1 id="build-title">Build the next piece</h1>
    <p class="subtitle">Start from the lesson you are on. Practice opens in another tab, so this guided Studio stays right here.</p>
    <article class="build-card build-next">
      <p class="eyebrow">CURRENT LESSON · ${escapeHTML(item.title)}</p>
      <h2>${task ? `Try: ${escapeHTML(task.title)}` : 'Choose a small coding exercise'}</h2>
      <p>${task ? 'Try it yourself and run its tests. The tutor can offer hints, but it cannot count as a passing result.' : 'There is no linked exercise for this lesson yet. Browse the practice catalog and choose one task.'}</p>
      ${exercise}
    </article>
    <article class="build-card ollama-card"><p class="eyebrow">OPTIONAL TUTOR · LOCAL MODEL</p><h2>Ask about this lesson</h2>
      <p>The tutor receives the lesson summary and your question only. It cannot run code, use tools, or change your files.</p>
      <div id="ollama-panel">${ollamaPanel()}</div>
    </article>
    <details class="build-card build-more">
      <summary>More tools and settings</summary>
      <section class="build-grid">
      <article class="build-card"><p class="eyebrow">FULL WORKSPACE</p><h2>Open the larger app</h2><p>These links open in a new tab; this guided page remains available to return to.</p>
        <div class="link-stack"><a class="build-link" href="./index.html#/practice/python" target="_blank" rel="noopener">All Python practice <span>→</span></a>
        <a class="build-link" href="./index.html#/etl?goal=whole" target="_blank" rel="noopener">ETL project path <span>→</span></a>
        <a class="build-link" href="./index.html#/projects" target="_blank" rel="noopener">Resume projects <span>→</span></a></div>
      </article>
      <article class="build-card"><p class="eyebrow">CLASSIC STUDIO</p><h2>Legacy tools</h2><p>Older lessons, notebook and source search remain available.</p>
        <div class="link-stack"><a class="build-link" href="./studio-legacy.html" target="_blank" rel="noopener">Classic studio <span>→</span></a>
        <a class="build-link" href="./studio-legacy.html#library" target="_blank" rel="noopener">Legacy lessons &amp; listening <span>→</span></a>
        <a class="build-link" href="./studio-legacy.html#notebook" target="_blank" rel="noopener">Reuse notebook <span>→</span></a>
        <a class="build-link" href="./studio-legacy.html#lab" target="_blank" rel="noopener">Ask your sources <span>→</span></a>
        <a class="build-link" href="./studio-legacy.html#setup" target="_blank" rel="noopener">Legacy setup reference <span>→</span></a></div>
      </article>
      <article class="build-card"><p class="eyebrow">PHONE ↔ LAPTOP</p><h2>Move progress without an account</h2><p>A link carries the new companion state in its fragment. The fragment is not sent to a server when opened.</p>
        <button id="copy-sync" class="button primary" type="button">Copy Sync Link</button>
        <textarea id="copy-fallback" class="copy-fallback" hidden readonly aria-label="Sync link to copy"></textarea>
        <p class="fine-print">Personal devices only. Links include lesson progress, skipped steps and quiz choices. Open on the same Studio version. Code and files stay here.</p>
        <button id="reset-progress" class="button danger" type="button">Reset Progress</button>
        <p class="fine-print">Reset affects only this daily companion key. The legacy notebook, practice, ETL and project data are left untouched.</p>
      </article>
      <article class="build-card"><p class="eyebrow">ANDROID · OPTIONAL</p><h2>AI Edge Gallery companion</h2>
        <p>Copy a short, voice-friendly tutor prompt for the active lesson. Paste it into your on-device companion app.</p>
        <button id="copy-edge-prompt" class="button secondary" type="button">Copy Tutor Prompt for AI Edge Gallery</button>
      </article>
      <article class="build-card"><p class="eyebrow">OPTIONAL BUILD-TIME AUDIO</p><h2>Make neural MP3s when you want them</h2>
        <p>Run <code>pip install edge-tts</code> then <code>python generate_audio.py</code> on your laptop. This optional script sends the five authored scripts to Microsoft’s online TTS endpoint; the live app never does.</p>
        <p class="fine-print">For strict local-only synthesis, use Piper or Kokoro. MP3s stay in the ignored audio folder and are not precached.</p>
      </article>
      </section>
    </details>
  </section>`;
  $('#copy-sync').addEventListener('click', () => {
    try { copyText(buildUrl(), 'Sync link copied. Open it on your other device to merge progress.'); }
    catch (error) { announce(error.message); }
  });
  $('#reset-progress').addEventListener('click', () => {
    if (!window.confirm('Reset only this daily companion’s completions, streak and lesson place? Your legacy notebook, practice and project progress will remain untouched.')) return;
    state = {
      schemaVersion: 1, updatedAt: new Date().toISOString(), completed: [], currentDay: 0,
      streak: 0, lastDoneDate: null, quizPicked: {}
    };
    activeId = items[0]?.id || null;
    if (saveState(state)) announce('Daily companion progress reset. Legacy progress was not changed.');
    mountBuild();
  });
  $('#copy-edge-prompt').addEventListener('click', () => copyText(tutorPrompt(findActive()), 'Tutor prompt copied. It includes only the active lesson’s short context.'));
  $('#ollama-check')?.addEventListener('click', async () => {
    const check = $('#ollama-check');
    check.disabled = true;
    check.textContent = 'Checking this device…';
    const result = await discoverLocalModels();
    ollamaChecked = true;
    ollamaAvailable = result.ok && result.models.length > 0;
    ollamaModels = result.models;
    ollamaTarget = result.target || 'Ollama on this device';
    mountBuild();
    if (!ollamaAvailable) announce('No local model found. The daily lesson works without Ollama.');
  });
  if (ollamaAvailable) {
    const select = $('#ollama-model');
    select.replaceChildren(...ollamaModels.map(name => new Option(name, name)));
    $('#explain-differently').addEventListener('click', () => askLocal('Explain this idea with a different everyday analogy. Keep it short and spoken.'));
    $('#quiz-harder').addEventListener('click', () => askLocal('Ask me one harder question about this lesson. Wait for my answer before explaining.'));
    $('#ask-local').addEventListener('click', () => askLocal($('#tutor-question').value.trim()));
  }
}

async function askLocal(question) {
  if (!usesStudioBridge()) {
    $('#tutor-answer').textContent = 'Local AI is disabled on the hosted and mobile page. Open the local Studio on your personal laptop to use its approved tunnel.';
    return;
  }
  if (!question) {
    $('#tutor-answer').textContent = 'Add a question first.';
    return;
  }
  const item = findActive();
  const lessonContext = `${item.title}\n${presentationFor(item, graph).intuition}\n${presentationFor(item, graph).takeaway}`;
  const answer = $('#tutor-answer');
  answer.textContent = `Asking ${ollamaTarget}…`;
  try {
    const messages = [
      {role: 'system', content: `You are a Socratic tutor. Ask one question at a time. Do not write the solution or code. Ask what the learner expects first; give one small hint only after they try or ask. Never claim to run tests or access other notes. Use only this lesson context:\n${lessonContext}`},
      {role: 'user', content: question}
    ];
    const response = await fetch('/studio-api/chat', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-LFZ-Studio': '1'},
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({model: $('#ollama-model').value, messages})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Local Ollama did not accept the request.');
    if (typeof data.answer !== 'string') throw new Error('The local model returned no answer.');
    answer.textContent = data.answer;
  } catch (error) {
    answer.textContent = error.name === 'TimeoutError'
      ? 'The tutor timed out. Your lesson and progress are unchanged.'
      : `${error.message || 'The local tutor is unavailable.'} Your lesson and progress are unchanged.`;
  }
}

function renderRoute() {
  if (location.hash.startsWith('#sync=')) {
    stopAudio();
    try {
      const incoming = decodeSyncPayload(location.hash.slice(6), ids());
      const merged = mergeSyncState(state, incoming, ids());
      if (saveState(merged.state)) announce('Progress merged. ' + merged.added + (merged.added === 1 ? ' new completion.' : ' new completions.'));
      activeId = items[state.currentDay]?.id;
    } catch (error) {
      announce(error.message || 'That sync link could not be imported.');
    } finally {
      history.replaceState(null, '', `${location.pathname}${location.search}#build`);
    }
  }
  const route = location.hash.slice(1);
  const page = ['today', 'map', 'build', 'dsa'].includes(route) ? route : 'today';
  if (page !== 'today') stopAudio();
  if (page !== 'dsa') {
    dsaCleanup?.();
    dsaCleanup = null;
  }
  document.querySelectorAll('[data-tab]').forEach(link => {
    if (link.dataset.tab === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (route === 'setup') {
    location.replace('./studio-legacy.html#setup');
    return;
  }
  if (page === 'map') renderMap();
  else if (page === 'build') mountBuild();
  else if (page === 'dsa') {
    dsaCleanup?.();
    dsaCleanup = mountDsa($('#screen'), dsaCatalog);
  }
  else renderToday();
  const title = $('#screen h1');
  if (location.hash && title) {
    title.tabIndex = -1;
    title.focus({preventScroll: true});
  }
  window.scrollTo(0, 0);
}

async function boot() {
  try {
    const files = ['lessons', 'studio', 'learning-graph', 'quiz', 'daily-audio-scripts'];
    const [responses, dsaResponse] = await Promise.all([
      Promise.all(files.map(async name => {
        const response = await fetch(`./content/${name}.json`);
        if (!response.ok) throw new Error(`Could not load ${name}.json`);
        return response.json();
      })),
      fetch('content/dsa-tracker.json').then(response => {
        if (!response.ok) throw new Error('Could not load dsa-tracker.json');
        return response.json();
      })
    ]);
    const course = responses[0];
    studio = responses[1];
    graph = responses[2];
    questions = responses[3].questions;
    audioScripts = responses[4].scripts;
    dsaCatalog = dsaResponse;
    items = orderedDailyItems(course, studio);
    const lessonIds = ids();
    try {
      const saved = localStorage.getItem(DAILY_KEY);
      state = saved === null ? migrateLegacyProgress(localStorage, items, graph, studio) : readDailyState(saved, lessonIds);
      if (saved === null) {
        saveState(state);
        if (state.completed.length) announce(`${state.completed.length} previously demonstrated lesson${state.completed.length === 1 ? '' : 's'} carried forward; earlier records remain unchanged.`);
      }
    } catch (error) {
      state = migrateLegacyProgress({getItem: () => null, key: () => null, get length() { return 0; }}, items, graph, studio);
      announce(error.message || 'Daily progress could not be read; older records have not been changed.');
    }
    $('#streak-pill').textContent = `${state.streak} day${state.streak === 1 ? '' : 's'} · streak`;
    activeId = items[state.currentDay]?.id || items[0]?.id;
    if (location.hash === '#setup') {
      location.replace('./studio-legacy.html#setup');
      return;
    }
    window.addEventListener('hashchange', renderRoute);
    renderRoute();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  } catch (error) {
    $('#screen').innerHTML = `<section class="load-error"><h1>The learning path could not open.</h1><p>${escapeHTML(error.message)}</p><button class="button primary" onclick="location.reload()">Try again</button></section>`;
  }
}

function stopForPageExit() {
  if (audio) audio.pause();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

window.addEventListener('pagehide', stopForPageExit);
window.speechSynthesis?.addEventListener?.('voiceschanged', () => {
  if (pendingSpeech) {
    clearTimeout(voiceRetryTimer);
    voiceRetryTimer = 0;
    speakFrom(speechOffset, false);
  } else if (playing && speechText && speechUtterance) speakFrom(speechOffset, false);
});
boot();
