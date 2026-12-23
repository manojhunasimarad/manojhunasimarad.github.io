import {
  DAILY_KEY, completeToday, decodeSyncPayload, discoverLocalModels, encodeSyncPayload,
  mergeSyncState, migrateLegacyProgress, orderedDailyItems, presentationFor, curiousTitle,
  questionFor, readDailyState, setDailyChoice
} from './daily-core.mjs';
import {playStaticOrPreview} from './daily-audio.mjs';

const $ = selector => document.querySelector(selector);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));
const audio = $('#lesson-audio');
let items = [], graph, studio, questions = [], audioScripts = {}, state, activeId = null, speedIndex = 0;
let speechText = '', speechOffset = 0, speechUtterance = null, playing = false, usingSpeech = false, pendingSpeech = false, voiceRetryTimer = 0, theme = 'dark';
let ollamaModels = [], ollamaChecked = false, ollamaAvailable = false, playbackGeneration = 0, saveUnavailable = false;
const speeds = [1, 1.25, 1.5];
const speedLabel = value => `${value}×`;
const ids = () => items.map(item => item.id);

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

function setActive(id, navigate = true) {
  const item = items.find(row => row.id === id);
  if (!item) return;
  stopAudio();
  activeId = id;
  const index = dayIndex(id);
  if (state.currentDay !== index) saveState({...state, updatedAt: new Date().toISOString(), currentDay: index});
  if (navigate) location.hash = '#today';
  else renderToday();
}

function topicForWidget(item) {
  if (/^py-0[1-7]/.test(item.id)) return 'tokens';
  if (/^(gen-01|gen-03|s4-01|s5-01|s6-01|py-08)$/.test(item.id)) return 'temperature';
  if (/^(gen-02|rp-01|rp-02|rp-05)$/.test(item.id)) return 'embeddings';
  if (/^(gen-04|rp-03|rp-04|rp-07)$/.test(item.id)) return 'attention';
  return 'budget';
}

function widgetMarkup(item) {
  switch (topicForWidget(item)) {
    case 'tokens':
      return `<label class="widget-label" for="widget-text">Try a sentence</label>
        <input id="widget-text" class="widget-input" value="A small model reads useful pieces of text" maxlength="160">
        <p id="widget-output" class="widget-output" aria-live="polite"></p>
        <p class="fine-print">A rough word-and-punctuation sketch, not a model tokenizer.</p>`;
    case 'temperature':
      return `<label class="widget-label" for="widget-temp">Sampling temperature <output id="widget-temp-value">0.7</output></label>
        <input id="widget-temp" type="range" min="0" max="2" step="0.1" value="0.7">
        <div class="probability-bars" id="widget-probabilities" aria-label="Illustrative next-token probabilities"></div>
        <p class="fine-print">Illustration only: lower temperature concentrates probability; it does not verify facts.</p>`;
    case 'embeddings':
      return `<label class="widget-label" for="widget-pair">Compare two short phrases</label>
        <select id="widget-pair" class="widget-input">
          <option value="0">“A puppy runs” / “A dog is moving”</option>
          <option value="1">“A puppy runs” / “A database stores rows”</option>
          <option value="2">“A database stores rows” / “A table keeps records”</option>
        </select>
        <div class="similarity" role="img" aria-label="Illustrative similarity"><span id="similarity-bar"></span></div>
        <p id="similarity-caption" class="widget-output" aria-live="polite"></p>
        <p class="fine-print">Illustrative scores, not embeddings computed by a model.</p>`;
    case 'attention':
      return `<p class="widget-label">Where should the reader look?</p>
        <div class="attention-sentence" id="attention-sentence"><span>Opening</span><span class="middle">important middle</span><span>ending</span></div>
        <button id="attention-toggle" class="button secondary" type="button" aria-pressed="false">Bring the middle into focus</button>
        <p id="attention-caption" class="widget-output" aria-live="polite">Long prompts can hide useful details in the middle.</p>`;
    default:
      return `<label class="widget-label" for="widget-budget">Context budget <output id="widget-budget-value">4,000</output> tokens</label>
        <input id="widget-budget" type="range" min="1000" max="16000" step="500" value="4000">
        <div class="budget-track" aria-hidden="true"><span id="budget-fill"></span></div>
        <p id="budget-caption" class="widget-output" aria-live="polite"></p>
        <p class="fine-print">A bigger context can hold more, but costs memory and attention.</p>`;
  }
}

function bindWidget(item) {
  const type = topicForWidget(item);
  if (type === 'tokens') {
    const input = $('#widget-text');
    const update = () => {
      const pieces = input.value.match(/[A-Za-z0-9]+|[^\sA-Za-z0-9]/g) || [];
      $('#widget-output').textContent = `${pieces.length} rough pieces · ${pieces.slice(0, 12).join(' · ')}${pieces.length > 12 ? ' · …' : ''}`;
    };
    input.addEventListener('input', update);
    update();
  } else if (type === 'temperature') {
    const slider = $('#widget-temp');
    const update = () => {
      const temperature = Number(slider.value);
      const logits = [2.4, 1.5, 0.6];
      const scaled = temperature === 0 ? logits.map((_, index) => index === 0 ? 1 : 0) :
        logits.map(value => Math.exp(value / Math.max(0.05, temperature)));
      const total = scaled.reduce((sum, value) => sum + value, 0);
      $('#widget-temp-value').value = temperature.toFixed(1);
      $('#widget-probabilities').innerHTML = scaled.map((value, index) =>
        `<span class="probability-row"><b>${['next', 'also', 'unlikely'][index]}</b><i><em style="width:${Math.round(value / total * 100)}%"></em></i><small>${Math.round(value / total * 100)}%</small></span>`
      ).join('');
    };
    slider.addEventListener('input', update);
    update();
  } else if (type === 'embeddings') {
    const values = [[0.82, 'Related phrases can point in a similar direction.'], [0.09, 'These phrases are about different things.'], [0.78, 'Different wording can still describe a similar idea.']];
    const update = () => {
      const [score, text] = values[Number($('#widget-pair').value)];
      $('#similarity-bar').style.width = `${Math.round(score * 100)}%`;
      $('#similarity-caption').textContent = `${text} Example similarity: ${score.toFixed(2)}.`;
    };
    $('#widget-pair').addEventListener('change', update);
    update();
  } else if (type === 'attention') {
    $('#attention-toggle').addEventListener('click', event => {
      const button = event.currentTarget;
      const focused = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(focused));
      $('#attention-sentence').classList.toggle('focus-middle', focused);
      button.textContent = focused ? 'Show the full sentence' : 'Bring the middle into focus';
      $('#attention-caption').textContent = focused ? 'The middle is easier to notice; it is still only one part of the context.' :
        'Long prompts can hide useful details in the middle.';
    });
  } else {
    const slider = $('#widget-budget');
    const update = () => {
      const budget = Number(slider.value);
      const used = Math.min(9600, Math.round(budget * 0.62));
      $('#widget-budget-value').value = budget.toLocaleString();
      $('#budget-fill').style.width = `${Math.round(used / 16000 * 100)}%`;
      $('#budget-caption').textContent = `${used.toLocaleString()} tokens used in this example · ${(budget - used).toLocaleString()} left`;
    };
    slider.addEventListener('input', update);
    update();
  }
}

function renderCheck(item) {
  const question = questionFor(item, questions);
  const savedChoice = state.quizPicked[item.id];
  if (!question) return `<section class="daily-card check-card"><p class="eyebrow">ONE QUICK CHECK</p><p>This lesson has no matching check yet. You can still stop here without losing your place.</p><button class="button primary" type="button" data-done="${escapeHTML(item.id)}">Done for today</button></section>`;
  const correct = savedChoice === question.answer;
  const choices = question.options.map((option, index) =>
    `<button type="button" class="choice ${savedChoice === index ? (correct ? 'is-correct' : 'is-picked') : ''}" data-choice="${index}" aria-pressed="${savedChoice === index}">
      <span class="choice-mark" aria-hidden="true">${String.fromCharCode(65 + index)}</span><span>${escapeHTML(option)}</span>
    </button>`
  ).join('');
  return `<section class="daily-card check-card" id="daily-check">
    <p class="eyebrow">CARD 3 · ONE QUICK CHECK</p>
    <h2>${safeInline(question.q)}</h2>
    ${question.code ? `<pre class="quiz-code"><code>${escapeHTML(question.code)}</code></pre>` : ''}
    <div class="choices" role="group" aria-label="Choose one answer">${choices}</div>
    ${savedChoice !== undefined ? `<p class="answer-note ${correct ? 'answer-right' : 'answer-try'}" role="status">${correct ? 'That’s it. ' : 'Good try. '}${safeInline(question.explain)}</p>
      <div class="done-actions"><button class="button primary" type="button" data-done="${escapeHTML(item.id)}">Done for today</button></div>` :
      '<p class="fine-print">Pick one answer to see the explanation. That is enough for today.</p>'}
  </section>`;
}

function bindCheck(item) {
  const question = questionFor(item, questions);
  if (!question) {
    $('[data-done]')?.addEventListener('click', () => finishLesson(item));
    return;
  }
  document.querySelectorAll('[data-choice]').forEach(button => button.addEventListener('click', () => {
    const next = setDailyChoice(state, item.id, Number(button.dataset.choice));
    saveState(next);
    $('#daily-check').outerHTML = renderCheck(item);
    bindCheck(item);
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
  stopAudio();
  const next = completeToday(state, item.id, items);
  const saved = saveState(next);
  renderToday();
  const banner = $('#completion-banner');
  banner?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  if (saved) announce('Saved. That is today’s learning done.');
}

function renderToday() {
  const item = findActive();
  const content = presentationFor(item, graph);
  const complete = state.completed.includes(item.id);
  const question = questionFor(item, questions);
  $('#screen').innerHTML = `<section class="today-view" aria-labelledby="today-title">
    <div class="today-heading"><p class="eyebrow">TODAY · A SMALL, FINISHABLE STEP</p><h1 id="today-title">One idea. Then you’re done.</h1>
      <p class="subtitle">No setup, streak chores or perfect-day requirement.</p></div>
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
    <div class="daily-flow">
      <article class="daily-card hook-card"><p class="eyebrow">CARD 1 · THE CURIOUS BIT</p><h2>${escapeHTML(content.hook)}</h2>
        <p>${escapeHTML(content.intuition)}</p><p class="takeaway"><strong>Keep this:</strong> ${escapeHTML(content.takeaway)}</p>
      </article>
      <article class="daily-card widget-card"><p class="eyebrow">CARD 2 · TRY IT WITH ONE THUMB</p>
        <h2>${escapeHTML(widgetTitle(topicForWidget(item)))}</h2>${widgetMarkup(item)}</article>
      ${renderCheck(item)}
    </div>
    ${complete ? `<section class="completion-banner" id="completion-banner" role="status"><p class="eyebrow">DONE FOR TODAY</p><h2>You showed up. That counts.</h2>
      <p>${saveUnavailable ? 'Your completion is kept for this visit, but browser storage is unavailable.' : 'Your progress is saved on this device.'} Stop guilt-free or choose another small lesson.</p>
      <div class="completion-actions"><button id="stop-today" class="button secondary" type="button">Stop here</button>
      <button id="next-lesson" class="button primary" type="button">Next lesson</button></div></section>` : ''}
    <details class="go-deeper daily-card"><summary>Go deeper · optional lesson reading</summary>
      <div class="deep-content">${item.html ? sanitizeLessonHTML(item.html) : `<p>${escapeHTML(item.text || '')}</p>`}</div></details>
    <div class="today-foot"><button class="text-button" type="button" data-open-map>See the whole learning path</button>
      <span>${state.completed.length} of ${items.length} complete</span></div>
  </section>`;
  bindAudio(item);
  bindWidget(item);
  bindCheck(item);
  $('[data-open-map]').addEventListener('click', () => { location.hash = '#map'; });
  $('#stop-today')?.addEventListener('click', () => {
    stopAudio();
    announce('All set. Your place is saved for next time.');
  });
  $('#next-lesson')?.addEventListener('click', () => {
    const next = items[state.currentDay];
    if (next) setActive(next.id);
    else announce('You reached the end of this path. Pick any lesson from Map.');
  });
}

function widgetTitle(type) {
  return {
    tokens: 'Text becomes manageable pieces',
    temperature: 'One slider, different levels of surprise',
    embeddings: 'Similar meaning, different wording',
    attention: 'Can you find the detail in the middle?',
    budget: 'How much can fit in the context?'
  }[type];
}

function renderMap() {
  const grouped = new Map();
  for (const item of items) {
    if (!grouped.has(item.section)) grouped.set(item.section, []);
    grouped.get(item.section).push(item);
  }
  let sequence = 0;
  $('#screen').innerHTML = `<section class="map-view" aria-labelledby="map-title">
    <p class="eyebrow">MAP · EVERY LESSON, NOTHING LOST</p><h1 id="map-title">A path you can take one small step at a time.</h1>
    <p class="subtitle">Green means completed; the open marker is your current place. Your old notes and practice records stay where they are.</p>
    <div class="map-progress"><span>${state.completed.length} / ${items.length} complete</span><div class="budget-track"><span style="width:${Math.round(state.completed.length / items.length * 100)}%"></span></div></div>
    ${[...grouped].map(([section, rows]) => `<section class="path-section"><h2>${escapeHTML(section)}</h2><ol class="path-list">
      ${rows.map(item => {
        const index = sequence++, done = state.completed.includes(item.id);
        const active = index === state.currentDay;
        return `<li class="${done ? 'path-done' : ''} ${active ? 'path-current' : ''}">
          <button type="button" class="path-node" data-path-id="${escapeHTML(item.id)}" aria-label="${done ? 'Completed: ' : active ? 'Current: ' : 'Open: '}${escapeHTML(curiousTitle(item))}">
            <span class="path-mark" aria-hidden="true">${done ? '✓' : active ? '●' : String(index + 1).padStart(2, '0')}</span>
            <span class="path-copy"><strong>${escapeHTML(curiousTitle(item))}</strong><small>${escapeHTML(item.title)}</small></span>
            <span class="path-status">${done ? 'Done' : active ? 'Today' : 'Open'}</span>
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
  if (!ollamaChecked) return `<p class="fine-print">Nothing checks your computer until you choose this button.</p><button id="ollama-check" class="button secondary" type="button">Check Local Ollama</button>`;
  if (!ollamaAvailable) return `<p class="fine-print" role="status">No local Ollama response. That’s okay; the companion works without it.</p>
    ${ollamaInstructions()}<button id="ollama-check" class="button secondary" type="button">Check again</button>`;
  return `<p class="local-only">Connected to localhost only · no cloud models are shown.</p><details class="tutor-drawer">
    <summary>Open the optional local tutor</summary>
    <label class="widget-label" for="ollama-model">Installed local model</label><select id="ollama-model" class="widget-input"></select>
    <div class="actions"><button id="explain-differently" class="button secondary" type="button">Explain differently</button>
      <button id="quiz-harder" class="button secondary" type="button">Quiz me harder</button></div>
    <label class="widget-label" for="tutor-question">Ask about this lesson</label><textarea id="tutor-question" class="widget-input" maxlength="600" placeholder="What is the simplest way to remember this?"></textarea>
    <button id="ask-local" class="button primary" type="button">Ask this local model</button><p id="tutor-answer" class="tutor-answer" role="status" aria-live="polite"></p></details>`;
}

function ollamaInstructions() {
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
  return `Act as a calm, concise hands-free tutor for this lesson: ${item.title}. Explain the intuition in short spoken sentences, ask one question at a time, and wait for my answer. Use only this lesson context: ${content.intuition} Takeaway: ${content.takeaway} Do not claim you can access other notes or the internet.`;
}

function mountBuild() {
  $('#screen').innerHTML = `<section class="build-view" aria-labelledby="build-title">
    <p class="eyebrow">BUILD · OPTIONAL LAPTOP TIME</p><h1 id="build-title">When you have more energy.</h1>
    <p class="subtitle">Today’s lesson is complete without any of these tools. No setup is required to keep learning.</p>
    <section class="build-grid">
      <article class="build-card"><p class="eyebrow">HANDS-ON</p><h2>Practice and projects</h2><p>Open the existing drills or build routes when you are ready for a keyboard.</p>
        <div class="link-stack"><a class="build-link" href="./index.html#/practice/python">Python practice <span>→</span></a>
        <a class="build-link" href="./index.html#/etl?goal=whole">ETL project path <span>→</span></a>
        <a class="build-link" href="./index.html#/projects">Resume projects <span>→</span></a></div>
      </article>
      <article class="build-card"><p class="eyebrow">CLASSIC STUDIO</p><h2>Keep using the deeper tools</h2><p>Lessons, notebook, source search and the old studio remain available.</p>
        <div class="link-stack"><a class="build-link" href="./studio-legacy.html">Classic studio <span>→</span></a>
        <a class="build-link" href="./studio-legacy.html#library">Legacy lessons &amp; listening <span>→</span></a>
        <a class="build-link" href="./studio-legacy.html#notebook">Reuse notebook <span>→</span></a>
        <a class="build-link" href="./studio-legacy.html#lab">Ask your sources <span>→</span></a>
        <a class="build-link" href="./studio-legacy.html#setup">Legacy setup reference <span>→</span></a></div>
      </article>
      <article class="build-card"><p class="eyebrow">PHONE ↔ LAPTOP</p><h2>Move progress without an account</h2><p>A link carries the new companion state in its fragment. The fragment is not sent to a server when opened.</p>
        <button id="copy-sync" class="button primary" type="button">Copy Sync Link</button>
        <textarea id="copy-fallback" class="copy-fallback" hidden readonly aria-label="Sync link to copy"></textarea>
        <p class="fine-print">Completions merge by union. Older links never roll back a newer place or streak.</p>
        <button id="reset-progress" class="button danger" type="button">Reset Progress</button>
        <p class="fine-print">Reset affects only this daily companion key. The legacy notebook, practice, ETL and project data are left untouched.</p>
      </article>
      <article class="build-card"><p class="eyebrow">OPTIONAL LIGHT THEME</p><h2>Choose the evening contrast</h2>
        <button id="theme-toggle" class="button secondary" type="button">Switch to ${theme === 'dark' ? 'light' : 'dark'} mode</button>
      </article>
      <article class="build-card ollama-card"><p class="eyebrow">LOCAL AI · OPTIONAL</p><h2>A tutor that stays on your laptop</h2>
        <p>Model discovery and lesson prompts go only to <code>http://localhost:11434</code>, and only after you press Check.</p>
        <div id="ollama-panel">${ollamaPanel()}</div>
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
  $('#theme-toggle').addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('lfz-daily-theme-v1', theme); } catch { announce('Theme changed for this visit but could not be saved.'); }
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
  if (!question) {
    $('#tutor-answer').textContent = 'Add a question first.';
    return;
  }
  const item = findActive();
  const lessonContext = `${item.title}\n${presentationFor(item, graph).intuition}\n${presentationFor(item, graph).takeaway}`;
  const answer = $('#tutor-answer');
  answer.textContent = 'Asking the model on this device…';
  try {
    const response = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model: $('#ollama-model').value,
        stream: false,
        messages: [
          {role: 'system', content: `You are a calm voice tutor. Use only this lesson context:\n${lessonContext}`},
          {role: 'user', content: question}
        ]
      })
    });
    if (!response.ok) throw new Error('Local Ollama did not accept the request.');
    const data = await response.json();
    if (typeof data.message?.content !== 'string') throw new Error('The local model returned no answer.');
    answer.textContent = data.message.content;
  } catch {
    answer.textContent = 'The local tutor is unavailable right now. Your lesson and progress are still here.';
  }
}

function renderRoute() {
  const route = location.hash.slice(1);
  const page = ['today', 'map', 'build'].includes(route) ? route : 'today';
  if (page !== 'today') stopAudio();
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
  else renderToday();
  window.scrollTo(0, 0);
}

async function boot() {
  try {
    const files = ['lessons', 'studio', 'learning-graph', 'quiz', 'daily-audio-scripts'];
    const responses = await Promise.all(files.map(async name => {
      const response = await fetch(`./content/${name}.json`);
      if (!response.ok) throw new Error(`Could not load ${name}.json`);
      return response.json();
    }));
    const course = responses[0];
    studio = responses[1];
    graph = responses[2];
    questions = responses[3].questions;
    audioScripts = responses[4].scripts;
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
    try { theme = localStorage.getItem('lfz-daily-theme-v1') === 'light' ? 'light' : 'dark'; } catch {}
    document.documentElement.dataset.theme = theme;
    activeId = items[state.currentDay]?.id || items[0]?.id;
    const syncHash = location.hash.startsWith('#sync=') ? location.hash.slice(6) : null;
    if (syncHash !== null) {
      try {
        const incoming = decodeSyncPayload(syncHash, lessonIds);
        const merged = mergeSyncState(state, incoming, lessonIds);
        if (saveState(merged.state)) announce(merged.scalarsUpdated
          ? `Sync merged: ${merged.added} new completion${merged.added === 1 ? '' : 's'} and the newer lesson place and streak.`
          : `Sync merged: ${merged.added} new completion${merged.added === 1 ? '' : 's'}. Your newer lesson place and streak were kept.`);
      } catch (error) {
        announce(error.message || 'That sync link could not be imported.');
      } finally {
        history.replaceState(null, '', `${location.pathname}${location.search}#build`);
      }
    }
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
