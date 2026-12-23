// Keep what the person is doing when a view is redrawn (audit B09).
// Dinachari redraws #main every minute so the clock, dial and "now/next" stay current. That used to wipe
// unsaved edits: a ticked office day or a changed commute went back to the saved value after 62 seconds.
// snapshot() records, before the redraw, every field the person has changed but not saved (its value differs
// from the value the view rendered), plus focus, text selection and which <details> are open. restore()
// puts them back into the freshly drawn view. Saved values are untouched: a field nobody edited shows the
// new rendered value.

function formKey(el, root) {
  const f = el.form || el.closest('form');
  if (!f) return '-';
  if (f.dataset.form) return 'f:' + f.dataset.form;
  if (f.id) return '#' + f.id;
  return 'n:' + [...root.querySelectorAll('form')].indexOf(f);
}
function fieldKey(el, root) {
  const f = formKey(el, root);
  const same = [...root.querySelectorAll('input, select, textarea')].filter(o => formKey(o, root) === f && (o.name || '') === (el.name || '') && (o.id || '') === (el.id || '') && (o.type === 'radio' ? o.value === el.value : true));
  return `${f}|${el.name || ''}|${el.id || ''}|${el.type === 'radio' ? el.value : ''}|${same.indexOf(el)}`;
}
const isToggle = el => el.type === 'checkbox' || el.type === 'radio';
function dirty(el) {
  if (el.disabled || el.type === 'file' || el.type === 'hidden' || el.type === 'password' && !el.value) return false;
  if (isToggle(el)) return el.checked !== el.defaultChecked;
  if (el.tagName === 'SELECT') return [...el.options].some(o => o.selected !== o.defaultSelected);
  return el.value !== el.defaultValue;
}
function detailsKey(d, root) {
  if (d.id) return '#' + d.id;
  if (d.dataset.key) return 'k:' + d.dataset.key;
  const s = d.querySelector('summary');
  return 's:' + (s ? s.textContent.trim().slice(0, 80) : [...root.querySelectorAll('details')].indexOf(d));
}

export function snapshot(root, scope = '') {
  if (!root) return null;
  const fields = [];
  for (const el of root.querySelectorAll('input, select, textarea')) {
    if (!dirty(el)) continue;
    fields.push({ key: fieldKey(el, root), checked: el.checked, value: el.value, selected: el.tagName === 'SELECT' ? [...el.options].map(o => o.selected) : null });
  }
  const a = root.ownerDocument.activeElement, focused = a && root.contains(a) && a !== root ? a : null;
  let focus = null;
  if (focused) {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(focused.tagName)) {
      let sel = null; try { sel = [focused.selectionStart, focused.selectionEnd, focused.selectionDirection]; } catch {}
      focus = { field: fieldKey(focused, root), sel };
    } else if (focused.id) focus = { id: focused.id };
    else if (focused.dataset && focused.dataset.act) focus = { act: focused.dataset.act, arg: focused.dataset.id || focused.dataset.arg || '' };
  }
  const details = [...root.querySelectorAll('details')].map(d => [detailsKey(d, root), d.open]);
  return { scope, fields, focus, details };
}

export function restore(root, snap, scope = '') {
  if (!root || !snap || snap.scope !== scope) return 0;
  const byKey = new Map();
  for (const el of root.querySelectorAll('input, select, textarea')) byKey.set(fieldKey(el, root), el);
  let restored = 0;
  for (const f of snap.fields) {
    const el = byKey.get(f.key); if (!el) continue;
    if (isToggle(el)) el.checked = f.checked;
    else if (el.tagName === 'SELECT' && f.selected) [...el.options].forEach((o, i) => { o.selected = !!f.selected[i]; });
    else el.value = f.value;
    if (dirty(el)) { el.dataset.unsaved = '1'; restored++; }
  }
  const open = new Map(snap.details);
  for (const d of root.querySelectorAll('details')) { const k = detailsKey(d, root); if (open.has(k)) d.open = open.get(k); }
  const fc = snap.focus;
  if (fc) {
    let el = null;
    if (fc.field) el = byKey.get(fc.field);
    else if (fc.id) el = root.ownerDocument.getElementById(fc.id);
    else if (fc.act) el = [...root.querySelectorAll(`[data-act="${CSS.escape(fc.act)}"]`)].find(b => (b.dataset.id || b.dataset.arg || '') === fc.arg) || null;
    if (el && root.contains(el)) {
      el.focus({ preventScroll: true });
      if (fc.sel && fc.sel[0] != null) { try { el.setSelectionRange(fc.sel[0], fc.sel[1], fc.sel[2] || 'none'); } catch {} }
    }
  }
  return restored;
}

// True when the view holds edits that are not saved yet (used to hold back a background redraw).
export function hasUnsaved(root) {
  return !!root && [...root.querySelectorAll('input, select, textarea')].some(dirty);
}
