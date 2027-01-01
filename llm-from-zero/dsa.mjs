import {
  DSA_PROGRESS_KEY, DSA_STATUSES, readDsaProgress, serializeDsaProgress,
  summarizeDsaProgress, updateDsaProgress
} from './dsa-core.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

const statusNames = {
  not_started: 'Not started',
  in_progress: 'In progress',
  done: 'Done'
};

const hostNames = [
  ['leetcode.com', 'LeetCode'],
  ['geeksforgeeks.org', 'GeeksforGeeks'],
  ['codingninjas.com', 'Coding Ninjas'],
  ['takeuforward.org', 'Take U Forward'],
  ['youtube.com', 'YouTube'],
  ['interviewbit.com', 'InterviewBit'],
  ['spoj.com', 'SPOJ'],
  ['naukri.com', 'Naukri']
];

function safeSource(url) {
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const source = hostNames.find(([domain]) => host === domain || host.endsWith(`.${domain}`));
    return source ? {url: parsed.href, label: source[1]} : null;
  } catch {
    return null;
  }
}

function catalogItems(catalog) {
  if (!catalog || catalog.schemaVersion !== 1 || !Array.isArray(catalog.items) || !Array.isArray(catalog.sections)) {
    throw new TypeError('The offline DSA tracker data is not in the expected format.');
  }
  for (const item of catalog.items) {
    if (!item || typeof item.id !== 'string' || typeof item.section !== 'string' || !Number.isInteger(item.number) ||
      !Array.isArray(item.sourceUrls) || item.sourceUrls.some(url => !safeSource(url))) {
      throw new TypeError('The offline DSA tracker contains an invalid item or source link.');
    }
  }
  return catalog.items;
}

export function mountDsa(root, catalog) {
  const items = catalogItems(catalog);
  const sections = catalog.sections;
  let progress;
  let notice = '';
  let noticeError = false;
  let sectionFilter = 'all';
  let statusFilter = 'all';
  let reviewOnly = false;
  let search = '';
  let firstRender = true;

  try {
    progress = readDsaProgress(localStorage.getItem(DSA_PROGRESS_KEY), items);
  } catch (error) {
    progress = readDsaProgress(null, items);
    notice = `Saved progress could not be loaded: ${error.message}`;
    noticeError = true;
  }

  function persist(next) {
    progress = next;
    try {
      localStorage.setItem(DSA_PROGRESS_KEY, serializeDsaProgress(progress, items));
      notice = 'Progress saved on this device.';
      noticeError = false;
    } catch (error) {
      notice = `This browser could not save progress locally: ${error.message}`;
      noticeError = true;
    }
  }

  function filteredItems() {
    const needle = search.trim().toLowerCase();
    return items.filter(item => {
      const state = progress[item.id];
      if (sectionFilter !== 'all' && item.section !== sectionFilter) return false;
      if (statusFilter !== 'all' && state.status !== statusFilter) return false;
      if (reviewOnly && !state.needsReview) return false;
      if (needle && !`${item.id} ${item.section} ${item.difficulty}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }

  function render(focus = null) {
    const openSections = new Set([...root.querySelectorAll('details[data-dsa-section][open]')].map(el => el.dataset.dsaSection));
    const visible = filteredItems();
    const visibleBySection = new Map(sections.map(section => [section.name, visible.filter(item => item.section === section.name)]));
    const summary = summarizeDsaProgress(items, progress);
    const percent = summary.total ? Math.round(summary.done / summary.total * 100) : 0;
    const groups = sections.filter(section => sectionFilter === 'all' || section.name === sectionFilter).map((section, index) => {
      const matches = visibleBySection.get(section.name) || [];
      if (!matches.length) return '';
      const done = matches.filter(item => progress[item.id].status === 'done').length;
      const filtered = search.trim() || sectionFilter !== 'all' || statusFilter !== 'all' || reviewOnly;
      const open = Boolean(filtered) || openSections.has(section.name) || (firstRender && index === 0);
      return `<details class="dsa-group" data-dsa-section="${esc(section.name)}"${open ? ' open' : ''}>
        <summary><span>${esc(section.name)} <small>${matches.length} items</small></span><small>${done} of ${matches.length} done</small></summary>
        <div class="dsa-group-body">${matches.map(item => {
          const state = progress[item.id];
          const sources = item.sourceUrls.map(safeSource).filter(Boolean);
          return `<article class="dsa-item">
            <div><span class="dsa-item-label">Item #${String(item.number).padStart(2, '0')}</span>
              <span class="dsa-item-meta">${item.difficulty ? `${esc(item.difficulty)} · ` : ''}${esc(item.id)}</span>
            </div>
            <label class="dsa-control">Progress
              <select data-status-id="${esc(item.id)}" aria-label="Progress for ${esc(item.id)}">
                ${DSA_STATUSES.map(status => `<option value="${status}"${state.status === status ? ' selected' : ''}>${statusNames[status]}</option>`).join('')}
              </select>
            </label>
            <div class="dsa-links" aria-label="Source links">${sources.map(source =>
              `<a class="dsa-source" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">Open ${esc(source.label)}</a>`
            ).join('')}</div>
            <button class="dsa-review" type="button" data-review-id="${esc(item.id)}" aria-pressed="${state.needsReview}">
              ${state.needsReview ? 'Marked to review' : 'Mark to review'}
            </button>
          </article>`;
        }).join('')}</div>
      </details>`;
    }).join('');

    root.innerHTML = `<section class="dsa-view" aria-labelledby="dsa-title">
      <a class="dsa-back" href="#today">← Back to Today</a>
      <header class="dsa-hero"><div><p class="eyebrow">YOUR OFFLINE CHECKLIST</p>
        <h1 id="dsa-title">A2Z DSA tracker</h1></div>
        <div class="dsa-tools">
          <button class="button secondary" type="button" data-export>Export backup</button>
          <button class="button secondary" type="button" data-import>Restore backup</button>
          <input class="dsa-file-input" type="file" accept="application/json,.json" data-import-file aria-label="Choose a DSA progress backup">
        </div></header>
      <p class="dsa-intro">Track the workbook’s 455 items by section, status, and review flag. Progress and backups stay on this device. The tracker includes source links, not problem statements or solutions.</p>
      <div class="dsa-stats" aria-label="DSA progress summary">
        <div class="dsa-stat"><strong>${summary.done}</strong><span>Done</span></div>
        <div class="dsa-stat"><strong>${summary.inProgress}</strong><span>In progress</span></div>
        <div class="dsa-stat"><strong>${summary.notStarted}</strong><span>Not started</span></div>
        <div class="dsa-stat"><strong>${summary.needsReview}</strong><span>Marked to review</span></div>
      </div>
      <progress class="dsa-progress" value="${percent}" max="100" aria-label="${percent}% of DSA items complete"></progress>
      ${notice ? `<p class="dsa-notice" role="${noticeError ? 'alert' : 'status'}" data-error="${noticeError}">${esc(notice)}</p>` : ''}
      <div class="dsa-toolbar">
        <label class="dsa-control">Search section or item ID
          <input type="search" value="${esc(search)}" data-search placeholder="For example, 03-arrays">
        </label>
        <label class="dsa-control">Section
          <select data-section-filter><option value="all">All sections</option>${sections.map(section =>
            `<option value="${esc(section.name)}"${sectionFilter === section.name ? ' selected' : ''}>${esc(section.name)}</option>`
          ).join('')}</select>
        </label>
        <label class="dsa-control">Status
          <select data-status-filter><option value="all">All statuses</option>${DSA_STATUSES.map(status =>
            `<option value="${status}"${statusFilter === status ? ' selected' : ''}>${statusNames[status]}</option>`
          ).join('')}</select>
        </label>
        <button class="button${reviewOnly ? ' primary' : ' secondary'}" type="button" data-review-filter aria-pressed="${reviewOnly}">Review only</button>
      </div>
      <p class="dsa-count-line">${visible.length} of ${items.length} items match these filters</p>
      ${groups || '<p class="dsa-empty">No items match these filters. Try another section or status.</p>'}
      <p class="fine-print">Choosing a source opens its original site in a new tab; use your browser’s Back button to return to this tracker.</p>
    </section>`;
    firstRender = false;

    if (focus?.kind === 'status') root.querySelector(`[data-status-id="${focus.id}"]`)?.focus();
    else if (focus?.kind === 'review') root.querySelector(`[data-review-id="${focus.id}"]`)?.focus();
    else if (focus?.kind === 'search') {
      const input = root.querySelector('[data-search]');
      input?.focus();
      input?.setSelectionRange(focus.start, focus.end);
    } else if (focus?.kind === 'filter') root.querySelector(`[data-${focus.name}]`)?.focus();
  }

  async function importFile(file) {
    if (!file) return;
    try {
      const incoming = readDsaProgress(await file.text(), items);
      if (!window.confirm('Replace the DSA progress saved on this device with this backup?')) return;
      persist(incoming);
    } catch (error) {
      notice = `Backup was not restored: ${error.message}`;
      noticeError = true;
    }
    render();
  }

  function onInput(event) {
    if (!event.target.matches('[data-search]')) return;
    search = event.target.value;
    const start = event.target.selectionStart ?? search.length;
    const end = event.target.selectionEnd ?? start;
    render({kind: 'search', start, end});
  }

  function onChange(event) {
    const target = event.target;
    if (target.matches('[data-import-file]')) {
      importFile(target.files?.[0]);
      target.value = '';
      return;
    }
    if (target.matches('[data-status-id]')) {
      const id = target.dataset.statusId;
      persist(updateDsaProgress(progress, id, {status: target.value}));
      render({kind: 'status', id});
      return;
    }
    if (target.matches('[data-section-filter]')) sectionFilter = target.value;
    else if (target.matches('[data-status-filter]')) statusFilter = target.value;
    else return;
    render({kind: 'filter', name: target.matches('[data-section-filter]') ? 'section-filter' : 'status-filter'});
  }

  function onClick(event) {
    const target = event.target.closest('button');
    if (!target || !root.contains(target)) return;
    if (target.matches('[data-review-id]')) {
      const id = target.dataset.reviewId;
      persist(updateDsaProgress(progress, id, {needsReview: !progress[id].needsReview}));
      render({kind: 'review', id});
    } else if (target.matches('[data-review-filter]')) {
      reviewOnly = !reviewOnly;
      render({kind: 'filter', name: 'review-filter'});
    } else if (target.matches('[data-import]')) {
      root.querySelector('[data-import-file]')?.click();
    } else if (target.matches('[data-export]')) {
      try {
        const blob = new Blob([serializeDsaProgress(progress, items)], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `dsa-progress-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notice = 'Backup exported. Keep the file somewhere safe to restore it later.';
        noticeError = false;
      } catch (error) {
        notice = `Backup could not be exported: ${error.message}`;
        noticeError = true;
      }
      render();
    }
  }

  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('click', onClick);
  render();
  return () => {
    root.removeEventListener('input', onInput);
    root.removeEventListener('change', onChange);
    root.removeEventListener('click', onClick);
  };
}
