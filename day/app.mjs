// Dinachari: the page. The rules are in core.mjs, the other apps' data in sources.mjs, sync in
// sync.mjs, the screens in views.mjs. This file keeps the state, handles taps and forms, and runs the
// system services: timers that ring, reminders, notifications, the screen wake lock, the app badge,
// install, sharing, backups, sync and reading Kitchen's plan in the background.

import * as C from './core.mjs';
import * as Src from './sources.mjs';
import * as Sync from './sync.mjs';
import * as V from './views.mjs';
import { snapshot as keepSnapshot, restore as keepRestore } from './preserve.mjs';
import { MODE_IDS } from './learn.mjs';
import { BY_ID, CONCEPTS } from './learn-index.mjs';
import * as J from './journey.mjs';
import { mount as mountJourney } from './journey-view.mjs';
import * as Focus from './session-view.mjs';
import * as R from './research.mjs';
import * as P from './phone.mjs';
import * as CL from './clean.mjs';
import * as PL from './plan.mjs';
import * as GO from './goals.mjs';
import * as CA from './care.mjs';
import * as RV from './revise.mjs';
import * as CM from './commute.mjs';
import * as PV from './plan-view.mjs';
import * as DB from './doubts.mjs';

export const VERSION = '1.0.0';
const KEY = 'day.v1', TIMERS = 'day.timers', FIRED = 'day.fired', UI = 'day.ui', SEEN = 'day.routine.seen';
const store = window.localStorage;
const $ = (s, el = document) => el.querySelector(s);
const read = (k, d) => { try { const v = store.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { store.setItem(k, JSON.stringify(v)); return true; } catch { toast('Could not save on this device: its storage is full or blocked.'); return false; } };
const android = typeof window.KitchenAndroid === 'object' && window.KitchenAndroid;
// The Android app (android/): alarms that ring with the app closed. Present only inside that app.
const native = typeof window.DinachariNative === 'object' && window.DinachariNative;
export const APK_URL = 'https://github.com/manojhunasimarad/manojhunasimarad.github.io/releases/latest/download/Dinachari.apk';
const device = /Android/i.test(navigator.userAgent) ? 'your Android phone' : /Windows/i.test(navigator.userAgent) ? 'your Windows laptop' : 'another device';

let S = C.normState(read(KEY, null));
let timers = (read(TIMERS, []) || []).filter(t => t && t.id && Number.isFinite(t.start));
let ui = { tab: 'today', fullDay: false, theme: 'auto', introDone: false, ...read(UI, {}) };
let x = null, routineFrom = false, installEvt = null, kitchenBusy = false, kitchenTried = 0, syncTimer = null;
let syncState = { busy: false, error: '', report: '' }, undoSnap = null, extras = { offline: [], persisted: false, storageUse: '' };
const tabs = ['today', 'journey', 'cook', 'learn', 'trade', 'me', 'settings', 'research'];
const learnOpen = new Set();   // the ETL concept deck: which step and concept sections are open (kept across redraws)
const tabOf = t => t === 'prep' ? 'journey' : t;   // the old Disney tab's address opens Journey
ui.tab = tabOf(ui.tab);
if (!tabs.includes(ui.tab)) ui.tab = 'today';
let jLayout = null, jLoading = null, jErr = '', jAnimated = false, jAnimTimer = null, jLastHtml = '', jRetryAt = 0;

function save({ sync = true } = {}) { write(KEY, S); if (sync) scheduleSync(); }
const saveTimers = () => { const ok = write(TIMERS, timers); setTimeout(() => syncNative(), 50); return ok; };
const saveUi = () => write(UI, ui);
const snapshot = () => { undoSnap = JSON.stringify(S); };

/* ================================================================== the context for the screens */
function autosFor(date, { k, d, l, llm, st }) {
  const a = {}, rounds = Src.roundsOn(store, date);
  if (rounds.length) a.study = `${rounds.length} study round${rounds.length > 1 ? 's' : ''}, ${rounds.reduce((n, r) => n + (+r.mins || 0), 0)} min`;
  else if (llm && llm.steps && llm.steps.done >= 3) a.study = `${llm.steps.done} of 5 study steps`;
  const cooked = C.all(S, 'cook').filter(c => c.at && C.dayOf(c.at) === date), eaten = Src.eatenOn(k.state, date);
  if (cooked.length) a.cook = 'Cooked ' + cooked[0].dish;
  else if (eaten.length) a.cook = eaten.map(sl => ({ b: 'Breakfast', l: 'Lunch', d: 'Dinner' })[sl]).join(', ') + ' eaten, from Kitchen';
  const t = Src.tradedOn(d, l, date); if (t) a.trade = t;
  const open = C.get(S, C.OPEN_SLEEP);
  const night = open && C.dayOf(open.bed) === date ? { bed: open.bed } : C.nights(S).find(n => n.bed && C.dayOf(n.bed) === date);
  if (night && C.bedOnTime(night, st.routine)) a.bed = 'In bed at ' + C.clock(night.bed);
  const book = C.all(S, 'book').find(b => b.kind !== 'study' && b.log && b.log[date] != null);
  if (book) a.read = 'Read ' + book.title;
  const acts = C.all(S, 'act').filter(v => v.at && C.dayOf(v.at) === date), mins = acts.reduce((n, v) => n + (+v.mins || 0), 0);
  if (mins >= 30) a.move = `${mins} min: ${[...new Set(acts.map(v => v.type.toLowerCase()))].join(', ')}`;
  return a;
}
function adoptRoutineFromLlm() {
  const lr = Src.llmRoutine(store);
  if (!lr) return;
  const hsh = C.hash(JSON.stringify(lr)), seen = store.getItem(SEEN);
  if (seen === hsh) return;
  store.setItem(SEEN, hsh);
  const cur = C.get(S, 'settings');
  if (!cur || seen) { C.patch(S, 'settings', { ...(cur || {}), routine: C.normRoutine(lr) }); routineFrom = !cur; save(); }
}
function pushRoutineToLlm(routine) {
  const merged = { ...(Src.llmRoutine(store) || {}), ...C.normRoutine(routine) };
  if (Src.writeLlmRoutine(store, merged)) store.setItem(SEEN, C.hash(JSON.stringify(merged)));
}
async function systemExtras() {
  const out = { offline: [], persisted: false, storageUse: '' };
  try {
    const regs = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : [];
    const scopes = regs.map(r => new URL(r.scope).pathname), has = p => scopes.includes(p);
    const cached = async u => { try { return !!(window.caches && await caches.match(u)); } catch { return false; } };
    out.offline = [
      { name: 'Dinachari', ok: has('/'), how: 'Reload this page once while online.' },
      { name: 'Kitchen From Zero', ok: has('/Kitchen/'), how: 'Open it once while online.' },
      { name: 'LLM From Zero', ok: has('/llm-from-zero/'), how: 'Open it once while online; its Settings can save everything for offline, Python included.' },
      { name: 'Dalal Dojo desk', ok: has('/') && await cached('/dalal-dojo/'), how: 'Open it once from here while online.' },
      { name: 'Dojo lessons and lab', ok: has('/') && await cached('/dalal-dojo-lessons/'), how: 'Open it once from here while online.' }
    ];
  } catch {}
  try { out.persisted = !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()); } catch {}
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); out.storageUse = `Using ${(e.usage / 1048576).toFixed(1)} MB here.`; } } catch {}
  return out;
}

async function gather() {
  adoptRoutineFromLlm();
  const now = Date.now(), today = C.dayOf(now), yesterday = C.addDays(today, -1), tomorrow = C.addDays(today, 1);
  const st = C.settingsOf(S), minute = C.dayMinute(now);
  const k = Src.kitchen(store), d = Src.dojo(store), l = Src.dojoLessons(store);
  const [llm, llmT] = await Promise.all([Src.llm(store, today, st.routine), Src.llm(store, tomorrow, st.routine)]);
  const habitDefs = C.habitsOf(st), ctx = { k, d, l, st };
  const autoToday = autosFor(today, { ...ctx, llm }), autoYest = autosFor(yesterday, ctx);
  if (C.keepAutoTicks(S, today, habitDefs, autoToday) + C.keepAutoTicks(S, yesterday, habitDefs, autoYest)) save();
  const day = Src.mealsOn(k, today), prep = Src.prepList(k);
  const items = C.buildDay({ date: today, settings: st, study: llm.blocks, meals: day ? day.meals : [], prep, now: minute });
  const list = C.nights(S), open = C.get(S, C.OPEN_SLEEP);
  const log = read('lfz-clock-log', []), studyMins = {}, studyRounds = {};
  for (const r of Array.isArray(log) ? log : []) if (r && r.at) { const dd = C.dayOf(r.at); studyMins[dd] = (studyMins[dd] || 0) + (+r.mins || 0); studyRounds[dd] = (studyRounds[dd] || 0) + 1; }
  // what the other apps saw, for every day the history and the week show (only today and yesterday are saved)
  const autoMap = { [today]: autoToday, [yesterday]: autoYest }, autoOf = dd => autoMap[dd] || (autoMap[dd] = dd > today ? {} : autosFor(dd, ctx));
  const tradeDays = new Set(C.all(S, 'hab').filter(r => r.h === 'trade' && r.on).map(r => r.d));
  const traded = autoToday.trade || '';
  if (traded) tradeDays.add(today);
  const habitHistory = {};
  for (const dd of C.lastDays(today, 14)) habitHistory[dd] = Object.fromEntries(C.habitDay(S, dd, habitDefs, autoOf(dd)).map(hb => [hb.id, hb.on]));
  const dates = C.weekDates(today);
  const facts = C.weekFacts(S, dates, st, dd => ({ auto: autoOf(dd), study: { rounds: studyRounds[dd] || 0, mins: studyMins[dd] || 0 },
    meals: Src.eatenOn(k.state, dd).length, trade: tradeDays.has(dd) }));
  const sync = { ...Sync.signIn(store), meta: Sync.readMeta(store), ...syncState };
  const cleanRecs = C.all(S, 'cleandone');
  const clean = { list: CL.jobsOn(today, cleanRecs, st.phone.cleanOff), kitchen: kitchenJobs(today), at: C.isWeekend(today) ? st.phone.cleanWeekendAt : st.phone.cleanAt };
  x = {
    version: VERSION, now, today, minute, st, tab: ui.tab, ui, android: !!android, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    dayKind: C.dayKind(st.routine, today), fast: st.fastDays.includes(C.weekday(today)),
    hasSettings: !!C.get(S, 'settings'), routineFrom,
    items, nn: C.nowNext(items, minute), habits: C.habitDay(S, today, habitDefs, autoToday), habitDefs, habitHistory,
    sleep: { open, list, wokeToday: list.find(n => n.date === today) || null, stats: C.sleepStats(list, st.routine, today) },
    kitchen: { ...k, day, tomorrow: Src.mealsOn(k, tomorrow), refreshing: kitchenBusy },
    prep, llm, llmTomorrow: llmT.blocks, streak: Src.studyStreak(store, today), studyMins,
    dojo: d, lessons: l, traded, tradeDays,
    top3: (C.get(S, 'top3:' + today) || {}).items || [], top3Of: date => (C.get(S, 'top3:' + date) || {}).items || [],
    review: C.get(S, 'rev:' + today), weekReview: C.get(S, 'wrev:' + C.isoWeek(today)),
    reviews: C.all(S, 'rev').filter(r => r.d).sort((a, b) => (a.d < b.d ? 1 : -1)),
    week: { dates, facts }, cookBook: C.cookBook(S),
    acts: C.all(S, 'act').sort((a, b) => b.at - a.at), books: C.all(S, 'book').sort((a, b) => b.u - a.u), tnotes: C.all(S, 'tnote').sort((a, b) => b.at - a.at),
    weights: Src.weights(k.state), timers, sync,
    notif: 'Notification' in window ? Notification.permission : 'unsupported',
    installed: matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true,
    canInstall: !!installEvt, ...extras,
    clean, cleanRecs, native: !!native, apk: APK_URL, isAndroid: /Android/i.test(navigator.userAgent),
    phone: native ? P.readStatus(safeCall(() => native.status(), '{}')) : null
  };
  gatherPlan(x);
  return x;
}
let gathering = null;
function refresh() {
  if (!gathering) gathering = gather().then(() => { gathering = null; render(); maybeRefreshKitchen(); badge(); syncNative(); }).catch(e => { gathering = null; console.error(e); });
  return gathering;
}
const safeCall = (fn, d) => { try { const v = fn(); return v == null ? d : v; } catch { return d; } };

/* ================================================================== the Android app's alarms */
// Inside the Android app, Dinachari hands the phone a plan (day/phone.mjs) whenever it changes; the phone rings
// it with the app closed. What happened there (woke up at 06:04, went to bed at 22:41) comes back as events.
let nativeHash = '', nativeAt = 0;
function phonePlan() {
  if (!x) return null;
  const k = x.kitchen, st = x.st;
  return P.buildPlan({
    now: Date.now(), today: x.today, st, top3Of: x.top3Of, mealsOn: d => Src.mealsOn(k, d), kitchenUsed: !!k.summary,
    prep: x.prep, tonight: k.summary && k.summary.tonight, timers, cleanRecs: x.cleanRecs, kitchenJobs,
    nextStudy: x.j && x.j.next ? x.j.next.title : '', sleepOpen: !!x.sleep.open, reviewed: !!x.review,
    commute: x.rides && x.rides.office && x.rides.office.rec ? CM.advice(x.rides.office) : '',
    dayPlans: (x.plans || []).filter(p => p.date >= x.today).map(p => {
      const near = p.date <= C.addDays(x.today, 1), input = planInput(p.date, st, x.today);
      return { plan: p,
        late: near && p.kind !== 'rest' && input.wakeAt == null ? PL.lateVariants(input, p) : [],
        lateHome: near && (p.kind === 'office' || p.kind === 'home') && input.homeAt == null ? PL.lateVariants(input, p, 'home') : [] };
    })
  });
}
function syncNative(force = false) {
  if (!native || !x) return;
  const plan = phonePlan(); if (!plan) return;
  const json = JSON.stringify(plan), hsh = C.hash(json);
  if (!force && hsh === nativeHash && Date.now() - nativeAt < 30 * 60000) return;
  nativeHash = hsh; nativeAt = Date.now();
  const st = safeCall(() => native.sync(json), '');
  if (st && x) x.phone = P.readStatus(st);
}
function applyNativeEvents() {
  if (!native) return false;
  let changed = false;
  for (const e of P.eventsToLog(safeCall(() => native.events(), '[]'))) {
    if (e.type === 'wake') {
      const date = C.ymd(new Date(e.at)), old = C.get(S, 'sleep:' + date);
      if (old && old.wake) continue;                       // already logged by hand
      C.wakeUp(S, e.at); changed = true;
      toast(`Good morning. Wake-up at ${C.clock(e.at)} logged from the alarm.`);
    } else if (e.type === 'bed') {
      if (C.get(S, C.OPEN_SLEEP)) continue;
      C.goToBed(S, e.at); changed = true;
      toast(`Bedtime ${C.clock(e.at)} logged when the phone went on charge.`);
    } else if (e.type === 'missed') toast(`The wake-up alarm at ${C.clock(e.at)} rang for 15 minutes with no answer.`);
    else if (e.type === 'focus' && e.mins > 0) {
      C.put(S, { id: 'focus:' + e.at, k: 'focus', d: C.dayOf(e.at), at: e.at, track: e.track || 'job', mins: e.mins, planned: e.planned, pickups: e.pickups, title: e.title || '' }); changed = true;
      toast(`${e.mins} min of ${e.title || 'study'} counted${e.pickups ? `, picked up ${e.pickups}×` : ', phone down the whole time'}.`);
    } else if (e.type === 'focus-missed') {
      const b = String(e.id || '').split(':').pop();
      if (b) { C.put(S, { id: `focusmiss:${C.dayOf(e.at)}:${b}`, k: 'focusmiss', d: C.dayOf(e.at), b, at: e.at }); changed = true; }
      toast(`The ${e.title || 'study'} block didn’t start: the phone was never put face down.`);
    }
    else if (e.type === 'ride' && e.start) {
      let t = null;
      try { t = JSON.parse(native.trips(String(e.start)) || '[]').find(r => String(r.id) === String(e.id)); } catch {}
      if (t) {
        const sm = CM.summarise(t), d = C.dayOf(t.start);
        C.put(S, { ...sm, id: 'ride:' + sm.id, k: 'ride', d }); changed = true;
        if (sm.dir === 'home' && !C.get(S, 'home:' + d)) C.put(S, { id: 'home:' + d, k: 'home', d, at: t.end, via: 'ride' });
        toast(`Ride ${sm.dir === 'home' ? 'home' : 'to the office'} logged: ${sm.mins} min, ${(sm.dist / 1000).toFixed(1)} km.`);
      }
    } else if (e.type === 'late' && e.date) {
      const v = e.where === 'lateHome' ? 'home' : 'up', base = x && x.plans ? x.plans.find(p => p.date === e.date) : null;
      const vs = base ? PL.lateVariants(planInput(e.date, C.settingsOf(S), x.today), base, v) : [];
      const pick = vs.filter(w => w.min <= e.variant).pop();
      C.put(S, { id: `late:${e.date}:${v}`, k: 'late', d: e.date, at: e.at, where: v, mins: e.mins, say: pick ? pick.say : '' }); changed = true;
    }
  }
  if (changed) save();
  return changed;
}
window.dinachariNativeChanged = () => { applyNativeEvents(); refresh(); };
// Back on the phone: close a sheet or the focus session before leaving the page.
window.dinachariBack = () => {
  if (dlg().open) { closeSheet(); return true; }
  const ex = document.querySelector('#focus [data-s="quit"]');
  if (document.body.classList.contains('in-focus') && ex) { ex.click(); return true; }
  return false;
};

/* ================================================================== Kitchen's cleaning jobs */
// Kitchen From Zero keeps the kitchen's own jobs (src/care.js, the same file Kitchen runs); Dinachari shows the
// bigger ones that are due next to the rooms' jobs, once Clean & water has been opened in Kitchen.
let kcare = null, kcareTried = false;
function loadKitchenCare() {
  if (kcare || kcareTried) return;
  kcareTried = true;
  import('/Kitchen/src/care.js').then(() => { kcare = globalThis.KitchenCare || null; if (kcare) refresh(); }).catch(() => {});
}
/* ================================================================== the day plan, goals, food, rides, phone use */
const minuteOfDay = (ms, date) => Math.round((ms - C.atMinute(date, 0)) / 60000);
const planCtx = { intensity: null, homeCommute: null };      // the first week's gentler start; the ride time your rides taught
function planInput(date, st, today) {
  const sleepRec = C.get(S, 'sleep:' + date), homeRec = C.get(S, 'home:' + date);
  return {
    date, st, cleanRecs: C.all(S, 'cleandone'), intensity: planCtx.intensity, homeCommute: planCtx.homeCommute,
    wakeAt: date === today && sleepRec && sleepRec.wake ? minuteOfDay(sleepRec.wake, date) : null,
    homeAt: date === today && homeRec ? minuteOfDay(homeRec.at, date) : null,
    skips: C.all(S, 'skip').filter(r => r.d === date).map(r => r.b), off: C.get(S, 'off:' + date) || null
  };
}
function gatherPlan(x) {
  const { st, today, minute } = x, planSt = PL.normPlan(st.plan);
  x.planOn = planSt.on; x.planSt = planSt; x.foodSt = CA.normFood(st.food);
  const mon = C.addDays(today, -((C.weekday(today) + 6) % 7)), dates = [];
  for (let d = mon; d <= C.addDays(today, 6); d = C.addDays(d, 1)) dates.push(d);
  let since = C.get(S, 'plansince');
  if (!since) { since = { id: 'plansince', k: 'plansince', d: today }; C.put(S, since); save(); }
  // week one: Steady, to build the habit before the hours (unless you picked an intensity yourself)
  x.rampUntil = planSt.chosen || planSt.intensity !== 'push' ? '' : C.addDays(since.d, 7);
  planCtx.intensity = x.rampUntil && today < x.rampUntil ? 'steady' : null;
  if (!(x.rampUntil && today < x.rampUntil)) x.rampUntil = '';
  // the ride home: what your own rides say, once there are four
  const homeRides = C.all(S, 'ride').filter(r => r.dir === 'home' && r.mins > 5 && r.mins < 180).map(r => r.mins).sort((a, b) => a - b);
  planCtx.homeCommute = homeRides.length >= 4 ? homeRides[Math.floor((homeRides.length - 1) / 2)] : null;
  x.homeCommute = planCtx.homeCommute ?? planSt.homeCommute; x.homeCommuteLearned = planCtx.homeCommute != null;
  let plans = dates.map(d => PL.dayPlan(planInput(d, st, today)));
  const focus = C.all(S, 'focus').map(f => ({ d: f.d, track: f.track, mins: f.mins }));
  const rounds = dates.filter(d => d <= today).flatMap(d => Src.roundsOn(store, d).map(r => ({ d, track: 'job', mins: +r.mins || 0 })));
  const ledger = PL.weekLedger({ today, minute, plans, done: [...focus, ...rounds], since: since.d });
  plans = plans.map(p => C.weekday(p.date) === 6 && p.date >= today && ledger.owe ? PL.dayPlan({ ...planInput(p.date, st, today), catchUp: ledger.owe }) : p);
  x.plans = plans; x.plan = plans.find(p => p.date === today); x.ledger = ledger;
  x.homeLogged = !!C.get(S, 'home:' + today);
  const late = C.all(S, 'late').filter(r => r.d === today).sort((a, b) => b.at - a.at)[0];
  x.lateToday = late && late.say ? late.say : '';
  x.studyToday = focus.filter(f => f.d === today).reduce((n, f) => n + (+f.mins || 0), 0);
  // goals
  const dsa = C.all(S, 'dsa');
  const jobWeek = {};
  for (const j of C.all(S, 'jobact')) if (j.d >= mon) jobWeek[j.a] = (jobWeek[j.a] || 0) + 1;
  x.goals = {
    a2z: GO.a2z({ recs: dsa, base: planSt.a2zBase, perWeek: planSt.a2zPerWeek, today }),
    revise: RV.due(dsa, C.atMinute(today, 24 * 60) - 1), job: jobWeek,
    paper: GO.paperPlan((C.get(S, 'flpaper') || {}).done || {}, today)
  };
  // food, supplies, body
  x.food = { week: Array.from({ length: 7 }, (_, i) => { const d = C.addDays(today, i); return { date: d, ...CA.foodFor(d, st.food) }; }) };
  x.food.steps = (x.food.week.find(d => d.batch) || {}).batch ? x.food.week.find(d => d.batch).batch.steps : [];
  x.supplies = CA.supplies(C.all(S, 'supply').map(r => ({ item: r.item, d: r.d })), today, st.food);
  x.bodyJobs = CA.routineDue(C.all(S, 'bodyjob').map(r => ({ item: r.item, d: r.d })), today);
  // rides
  const names = (C.get(S, 'routenames') || {}).names || {};
  const list = CM.routes(C.all(S, 'ride'), names);
  x.rides = { list, names, office: list.length ? CM.analyse(list, 'office', C.toMin(st.routine.workStart)) : null, home: list.length ? CM.analyse(list, 'home') : null };
  x.rideStatus = native ? JSON.parse(safeCall(() => native.rideStatus(), '{}') || '{}') : null;
  // questions, when the plan and your days disagree
  const last = Array.from({ length: 10 }, (_, i) => C.addDays(today, -i));
  const wakes = last.filter(d => C.dayKind(st.routine, d) !== 'off').map(d => { const s = C.get(S, 'sleep:' + d); return s && s.wake ? { d, min: minuteOfDay(s.wake, d) } : null; }).filter(Boolean);
  const homes = last.filter(d => C.dayKind(st.routine, d) === 'office').map(d => { const h = C.get(S, 'home:' + d); return h && h.via !== 'late' ? { d, min: minuteOfDay(h.at, d) } : null; }).filter(Boolean);
  const titles = {};
  for (const p of plans) for (const b of p.blocks) titles[b.id] = titles[b.id] || { title: b.title, ideal: b.ideal, kind: b.kind };
  const misses = [...C.all(S, 'skip').map(s => ({ d: s.d, b: s.b })), ...C.all(S, 'focusmiss').map(f => ({ d: f.d, b: f.b }))]
    .filter(m => titles[m.b] && ['study', 'move', 'read'].includes(titles[m.b].kind)).map(m => ({ ...m, ...titles[m.b] }));
  const answered = Object.fromEntries(C.all(S, 'doubt').map(a => [a.q, a.d]));
  x.doubts = DB.doubts({ today, st, wakes, homes, misses, over: x.plan ? x.plan.over : 0, answered });
  x.usageToday = usageCache.today; x.usageWeek = usageCache.week;
}

/* phone use: read from the phone on demand, kept per day */
const usageCache = { today: null, week: null, at: 0 };
function readUsage(force = false) {
  if (!native || !x || !x.phone || !x.phone.usage) return;
  if (!force && Date.now() - usageCache.at < 5 * 60000) return;
  usageCache.at = Date.now();
  const dayUse = d => PV.classifyUsage(JSON.parse(safeCall(() => native.usage(String(C.atMinute(d, 4 * 60)), String(C.atMinute(C.addDays(d, 1), 4 * 60))), '{}') || '{}'));
  usageCache.today = dayUse(x.today);
  const days = C.lastDays(x.today, 7).sort();
  usageCache.week = days.map(d => {
    let rec = C.get(S, 'screen:' + d);
    if (!rec && d < x.today) { const u = dayUse(d); rec = { id: 'screen:' + d, k: 'screen', d, reels: u.reelsMins, learn: u.learnMins, unlocks: u.unlocks, screen: u.screen }; C.put(S, rec); }
    const u = d === x.today ? usageCache.today : rec;
    const study = C.all(S, 'focus').filter(f => f.d === d).reduce((n, f) => n + (+f.mins || 0), 0);
    return { date: d, reels: d === x.today ? u.reelsMins : u.reels, study };
  });
  save();
  x.usageToday = usageCache.today; x.usageWeek = usageCache.week;
}

function kitchenJobs(date) {
  const care = Src.kitchenCare(store);
  if (!care) return [];
  if (!kcare) { loadKitchenCare(); return []; }
  try {
    return kcare.dueOn(care, date, null).filter(j => j.task.every > 1).slice(0, 3)
      .map(j => ({ id: j.task.id, t: j.task.t, s: j.task.s || '', how: j.task.how, late: j.late }));
  } catch { return []; }
}

/* ================================================================== drawing */
let lastRender = 0, consumedForm = null;
function render() {
  if (!x) return;
  x.dlearn = new Set(C.all(S, 'dlearn').filter(r => r.done).map(r => r.id.slice(7)));
  x.dquiz = new Map(C.all(S, 'dquiz').map(r => [r.id.slice(6), r]));
  x.dopen = learnOpen; x.dmode = MODE_IDS.includes(ui.dmode) ? ui.dmode : 'plain';
  x.tab = ui.tab; x.timers = timers; x.ui = ui; x.canInstall = !!installEvt; x.now = Date.now(); Object.assign(x, extras);
  x.sync = { ...Sync.signIn(store), meta: Sync.readMeta(store), ...syncState };
  document.documentElement.dataset.tab = ui.tab;
  $('#top').innerHTML = V.topbar(x);
  $('#side').innerHTML = V.side(x);
  $('#tabs').innerHTML = V.nav(x);
  $('#timers').innerHTML = V.timersBar(x);
  document.body.classList.toggle('has-timers', timers.length > 0);
  journeyModel();
  x.papers = C.all(S, 'paper').sort((a, b) => a.at - b.at);
  if (ui.tab === 'me') readUsage();
  const view = { research: R.view, today: V.today, journey: V.journey, cook: V.cook, learn: V.learn, trade: V.trade, me: V.me, settings: V.settings }[ui.tab] || V.today;
  // Redrawing the same tab keeps unsaved edits, focus, selection and open sections (audit B09). The form
  // the person just submitted is left out, so a successful save or "add" can clear its fields.
  const main = $('#main'), snap = main.dataset.tab === ui.tab ? keepSnapshot(main, ui.tab) : null;
  if (snap && consumedForm) snap.fields = snap.fields.filter(f => !f.key.startsWith(consumedForm + '|'));
  const html = view(x);
  // Journey redraws only when something on it changed, so its motion is not restarted by a quiet refresh.
  if (!(ui.tab === 'journey' && main.dataset.tab === 'journey' && html === jLastHtml && !consumedForm)) {
    main.innerHTML = html; main.dataset.tab = ui.tab;
    if (snap) keepRestore(main, snap, ui.tab);
  }
  jLastHtml = ui.tab === 'journey' ? html : '';
  if (ui.tab === 'journey' && x.j) {
    mountJourney(main, { focus: ui.jnode, next: x.j.next && x.j.next.id, animate: x.jAnim });
    if (x.jAnim && !jAnimTimer) jAnimTimer = setTimeout(() => { jAnimated = true; }, 2600);
  }
  consumedForm = null;
  document.title = ui.tab === 'today' ? 'Dinachari' : `${{ cook: 'Cook', learn: 'Learn', trade: 'Trade', journey: 'Journey', research: 'Research desk', me: 'Me', settings: 'Settings' }[ui.tab]} · Dinachari`;
  lastRender = Date.now();
}
const typing = () => { const a = document.activeElement; return a && a !== document.body && $('#main').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox'; };
function softRender() { if (!x || typing() || $('#sheet').open) return; x.now = Date.now(); x.minute = C.dayMinute(x.now); x.items.forEach(it => { it.past = (it.end ?? it.start) < x.minute; }); x.nn = C.nowNext(x.items, x.minute); render(); }
// Changing tab adds a history entry so Back and Forward walk through the tabs (audit B10). Arriving from
// Back/Forward (fromHistory) must not add another one.
function setTab(t, focus, fromHistory = false) {
  ui.tab = tabs.includes(t) ? t : 'today'; saveUi();
  render(); window.scrollTo(0, 0);
  const want = ui.tab === 'today' ? '' : ui.tab;
  if (!fromHistory && location.hash.slice(1) !== want) history.pushState({ tab: ui.tab }, '', ui.tab === 'today' ? location.pathname + location.search : '#' + ui.tab);
  if (focus) setTimeout(() => { const el = document.getElementById(focus); if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); (el.querySelector('input, button') || el).focus({ preventScroll: true }); } }, 60);
  else $('#main').focus({ preventScroll: true });
}

/* ================================================================== Journey: the learning map */
function journeyModel() {
  const data = J.loaded();
  x.jerr = jErr;
  if (!data) {
    x.j = null;
    // a failed load waits 30 s before the next try, so being offline never turns into a request loop
    if (!jLoading && Date.now() >= jRetryAt) jLoading = J.load().then(() => { jErr = ''; render(); }).catch(e => { jErr = e.message || 'offline'; jLoading = null; jRetryAt = Date.now() + 30000; render(); });
    return;
  }
  const ticks = new Set(C.all(S, 'jtick').filter(r => r.done).map(r => r.id.slice(6)));
  x.j = J.model(data, J.readProgress(store), { today: x.today, ticks, focus: ui.jnode || null, track: ui.jtrack || 'all' });
  x.jlayout = jLayout || (jLayout = J.layout(data.graph.nodes, x.j.ix));
  x.jAnim = !jAnimated;
  x.learnDeck = ui.tab === 'journey' ? V.learnBlock(x) : '';
}

/* ================================================================== the focus session */
function openFocus() {
  if (document.body.classList.contains('in-focus')) return;
  const recs = k => C.all(S, k);
  Focus.open({
    read: k => (ui[k] || null), write: (k, v) => { ui[k] = v; saveUi(); },
    mode: () => (MODE_IDS.includes(ui.dmode) ? ui.dmode : 'plain'), setMode: m => { ui.dmode = m; saveUi(); },
    today: () => C.dayOf(Date.now()),
    srs: () => new Map(recs('srs').map(r => [r.id.slice(4), r])),
    setSrs: (id, v) => { C.patch(S, 'srs:' + id, v); save(); },
    learned: () => new Set(recs('dlearn').filter(r => r.done).map(r => r.id.slice(7))),
    setLearned: id => { C.patch(S, 'dlearn:' + id, { done: true }); save(); },
    solved: () => new Set(recs('sqlok').map(r => r.id.slice(6))),
    setSolved: id => { C.patch(S, 'sqlok:' + id, { done: true }); save(); },
    saveSession: rec => { C.put(S, { id: 'sess:' + rec.at.toString(36), k: 'sess', ...rec }); save(); },
    toast, buzz, chime: n => { unlockAudio(); chime(n); },
    done: () => refresh()
  });
}

/* ================================================================== the ETL concept deck: opening a concept */
function refocus(sel) { const el = $('#main').querySelector(sel); if (el) el.focus({ preventScroll: true }); }
function openConcept(id) {
  const k = BY_ID.get(id); if (!k) return;
  learnOpen.add('jdeck'); learnOpen.add('step:' + k.step); learnOpen.add(k.id);
  if (ui.tab !== 'journey') { ui.tab = 'journey'; saveUi(); }
  render();
  const el = document.getElementById('lc-' + k.id);
  if (el) { el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); (el.querySelector('summary') || el).focus({ preventScroll: true }); }
}

/* ================================================================== feedback */
let toastTimer = null;
function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${C.esc(msg)}</span>${action ? `<button type="button" class="toast-btn" data-act="${C.esc(action.act)}">${C.esc(action.label)}</button>` : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), action ? 8000 : 4500);
}
let audio = null;
function unlockAudio() {
  if (audio) { if (audio.state === 'suspended') audio.resume().catch(() => {}); return; }
  try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
}
function chime(times = 3) {
  if (!audio) return;
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  const t0 = audio.currentTime + 0.05;
  for (let i = 0; i < times; i++) {
    const o = audio.createOscillator(), g = audio.createGain(), t = t0 + i * 0.45;
    o.type = 'sine'; o.frequency.value = i % 2 ? 660 : 880;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.28, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.4);
  }
}
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };
const ACTIONS = { sleep: [{ action: 'sleep', title: 'Going to sleep' }], wake: [{ action: 'wake', title: 'I’m awake' }], review: [{ action: 'review', title: 'Review now' }],
  timer: [{ action: 'timer-stop', title: 'Stop' }], cook: [{ action: 'cook', title: 'Open' }], trade: [{ action: 'trade', title: 'Open' }] };
const ACT_LABEL = { sleep: 'Going to sleep', wake: 'I’m awake', review: 'Review now', cook: 'Open Cook', trade: 'Open Trade', 'timer-stop': 'Stop' };
async function notify({ title, body, short = '', act = '', tag = '', force = false }) {
  const visible = document.visibilityState === 'visible';
  if (visible) toast(`${title}: ${short || body}`, ACT_LABEL[act] ? { act: act === 'cook' || act === 'trade' ? 'goto-' + act : act, label: ACT_LABEL[act] } : null);
  if (!('Notification' in window) || Notification.permission !== 'granted' || (visible && !force)) return;
  const opts = { body, tag: tag || act || 'dinachari', icon: '/day/icons/icon-192.png', badge: '/day/icons/badge-96.png', data: { act }, renotify: true, actions: ACTIONS[act] || [], requireInteraction: act === 'timer' };
  try {
    const reg = 'serviceWorker' in navigator ? await Promise.race([navigator.serviceWorker.getRegistration('/'), new Promise(r => setTimeout(r, 1500))]) : null;
    if (reg) { await reg.showNotification(title, opts); return; }
  } catch {}
  try { new Notification(title, { body, tag: opts.tag, icon: opts.icon }); } catch {}
}
async function badge() {
  if (!x || !('setAppBadge' in navigator)) return;
  const n = x.prep.filter(t => !t.done && t.start && t.start <= Date.now() && t.by > Date.now() - 36e5).length + timers.filter(t => C.timerDone(t)).length + x.top3.filter(t => !t.done).length;
  try { n ? await navigator.setAppBadge(n) : await navigator.clearAppBadge(); } catch {}
}

/* ================================================================== timers and reminders */
function startTimer(opt) {
  unlockAudio();
  const t = opt.up ? C.newStopwatch(opt) : C.newTimer(opt);
  timers.push(t); saveTimers(); keepAwake();
  toast(t.up ? `Stopwatch started for ${t.dish || 'your dish'}.` : `${t.label}: ${C.fmtLeft(t.secs)}. It rings here, even in the background.`);
  render();
}
function stopTimer(id) { timers = timers.filter(t => t.id !== id); saveTimers(); keepAwake(); render(); badge(); }
function ringTimer(t) {
  t.rang = Date.now(); t.rings = 1; saveTimers();
  if (native) { render(); badge(); return; }   // the phone rings it, with its voice
  chime(5); buzz([500, 200, 500, 200, 500]);
  notify({ title: `${t.label} is done`, body: `Your ${C.fmtDur(t.secs / 60)} timer has finished.`, act: 'timer', tag: 'timer-' + t.id, force: true });
  render(); badge();
}
let wakeLock = null;
async function keepAwake() {
  const want = C.settingsOf(S).keepAwake && timers.some(t => t.kind === 'cook' && !t.paused && !C.timerDone(t));
  if (android && android.keepAwake) { try { android.keepAwake(want); } catch {} return; }
  if (want && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
    try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch {}
  } else if (!want && wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
}
function checkReminders(now = Date.now()) {
  if (!x || native) return;     // in the Android app the phone rings them, even when Dinachari is closed
  const fired = read(FIRED, {});
  const list = C.remindersFor({ date: x.today, settings: x.st, items: x.items, prep: x.prep, openSleep: x.sleep.open, reviewed: !!x.review });
  for (const r of C.dueNow(list, fired, now)) { fired[r.key] = now; notify(r); if (r.act !== 'cook') chime(2); }
  for (const [k, at] of Object.entries(fired)) if (now - at > 3 * 864e5) delete fired[k];
  write(FIRED, fired);
}
let lastMinute = -1, lastReminder = 0, lastGather = Date.now();
function tick() {
  const now = Date.now();
  if (x && C.dayOf(now) !== x.today) { refresh(); return; }
  const hm = C.clock(now);
  document.querySelectorAll('[data-clock="hm"]').forEach(el => { if (el.textContent !== hm) el.textContent = hm; });
  for (const t of timers) {
    const el = document.querySelector(`[data-left="${CSS.escape(t.id)}"]`), done = C.timerDone(t, now);
    if (el) el.textContent = done ? 'Done' : C.fmtLeft(t.up ? C.elapsed(t, now) : C.timerLeft(t, now));
    if (done && !t.rang) ringTimer(t);
    else if (done && t.rang && !native && t.rings < 6 && now - t.rang > t.rings * 15000) { t.rings++; saveTimers(); chime(3); buzz([300, 150, 300]); }
  }
  const lt = x && x.llm.timer, lel = document.querySelector('[data-llm-left]');
  if (lt && lel) { const left = Math.max(0, (lt.phase === 'work' ? lt.work : lt.rest) - Math.floor((now - lt.start) / 1000)); lel.textContent = C.fmtLeft(left); }
  const m = C.dayMinute(now);
  if (m !== lastMinute) { lastMinute = m; softRender(); }
  if (now - lastReminder > 20000) { lastReminder = now; checkReminders(now); }
  if (now - lastGather > 3 * 60000 && document.visibilityState === 'visible' && !typing()) { lastGather = now; refresh(); }
}

/* ================================================================== Kitchen's plan, read in the background */
// Kitchen writes its summary whenever it is open. When the summary is old, Dinachari opens Kitchen in
// a hidden frame on this same site for a few seconds, which makes Kitchen write a fresh one.
function refreshKitchen(force = false) {
  const k = Src.kitchen(store);
  if (kitchenBusy || (!force && !k.used) || !document.body) return Promise.resolve(false);
  kitchenBusy = true; kitchenTried = Date.now(); if (x) { x.kitchen.refreshing = true; softRender(); }
  return new Promise(resolve => {
    const f = document.createElement('iframe');
    f.src = '/Kitchen/#today'; f.className = 'ghost-frame'; f.title = 'Kitchen From Zero, reading today’s plan'; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
    const done = ok => { window.removeEventListener('storage', on); clearTimeout(tm); f.remove(); kitchenBusy = false; refresh(); resolve(ok); };
    const on = e => { if (e.key === 'kfz.summary') setTimeout(() => done(true), 250); };
    const tm = setTimeout(() => done(false), 20000);
    window.addEventListener('storage', on);
    document.body.appendChild(f);
  });
}
function maybeRefreshKitchen() {
  if (!x || kitchenBusy || Date.now() - kitchenTried < 30 * 60000) return;
  const k = x.kitchen;
  if (!k.used) return;
  if (!k.summary || k.summary.date !== x.today || Src.summaryAge(k) > 3 * 36e5) refreshKitchen();
}

/* ================================================================== sync */
function scheduleSync(delay = 15000) {
  clearTimeout(syncTimer);
  if (!Sync.signIn(store).token || !Sync.readMeta(store).on) return;
  syncTimer = setTimeout(() => runSync(), delay);
}
async function runSync(manual = false) {
  if (syncState.busy) return;
  if (!Sync.signIn(store).token) { if (manual) setTab('settings', 'sync'); return; }
  if (!navigator.onLine && !manual) return;
  clearTimeout(syncTimer);
  syncState = { ...syncState, busy: true, error: '' }; render();
  try {
    const r = await Sync.syncNow({ state: S, store, device });
    const before = JSON.stringify((C.get(S, 'settings') || {}).routine || null);
    S = C.mergeStates(S, r.state).state; write(KEY, S);
    const after = (C.get(S, 'settings') || {}).routine;
    if (after && JSON.stringify(after) !== before) pushRoutineToLlm(after);
    syncState = { busy: false, error: '', report: Sync.describe(r.report) };
    if (r.downloaded.includes('kitchen')) refreshKitchen(true);
    if (manual || r.report.got.length || r.report.conflicts.length) toast(Sync.describe(r.report));
  } catch (e) {
    syncState = { busy: false, error: e.message || 'Sync failed.', report: '' };
    if (manual) toast(syncState.error);
  }
  refresh();
}
async function signInGitHub() {
  try {
    const auth = await import('/llm-from-zero/auth.mjs');
    if (!auth.configured()) throw new Error('not set up');
    location.href = auth.signInUrl({ back: location.origin + '/?synced=1#settings', base: location.origin + '/llm-from-zero/' });
  } catch {
    toast('Opening LLM From Zero’s sync settings: sign in there, then come back.');
    setTimeout(() => { location.href = '/llm-from-zero/studio.html#setup'; }, 1200);
  }
}
async function connectToken(token, work) {
  try {
    const cs = await import('/llm-from-zero/cloud-sync.mjs');
    await cs.connect(token, { work });
    toast('Connected. Syncing now.'); runSync(true);
  } catch (e) { toast(e.message || 'Could not connect that token.'); }
}
/* linking: the laptop shows a QR code, the phone app scans it */
let linkCloseT = 0;
async function showLink() {
  const sg = Sync.signIn(store);
  if (!sg.token) { toast('Sign in with GitHub here first; then the phone can link to it.'); setTab('settings', 'sync'); return; }
  const { default: qrcode } = await import('./vendor/qrcode.mjs');
  const code = Sync.linkCode({ token: sg.token, via: sg.via, from: device });
  const q = qrcode(0, 'M'); q.addData(code); q.make();
  openSheet(V.sheetLink(q.createSvgTag({ cellSize: 5, margin: 3, scalable: true })));
  clearTimeout(linkCloseT);
  linkCloseT = setTimeout(() => { if ($('#sheet').open && $('#sheet-form .link-qr')) { closeSheet(); toast('The link code was hidden. Show it again when the phone is ready.'); } }, 120000);
}
window.dinachariScanned = async text => {
  try {
    const l = Sync.readLink(text);
    const cs = await import('/llm-from-zero/cloud-sync.mjs');
    await cs.connect(l.token, { via: l.via });
    toast(`Linked${l.from ? ' with ' + l.from : ' with your laptop'}. Syncing now.`);
    runSync(true);
  } catch (e) { toast(e.message || 'Could not link. Show a new code on the laptop.'); }
};
async function signOut() {
  if (!confirm('Sign out of GitHub sync on this device? LLM From Zero uses the same sign-in, so it signs out too. Your data stays here.')) return;
  try { const auth = await import('/llm-from-zero/auth.mjs'); await auth.signOut(); }
  catch { store.removeItem('lfz-sync-v1'); try { sessionStorage.removeItem('lfz-sync-token'); } catch {} }
  syncState = { busy: false, error: '', report: '' }; toast('Signed out. Data stays on this device.'); refresh();
}

/* ================================================================== files */
function download(name, text, type = 'application/json') {
  if (android && android.saveFile && (type === 'application/json' || native)) { const p = android.saveFile(name, text); toast(p ? 'Saved to ' + p : 'Could not save the file.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
let pendingRestore = null;
async function startRestore(file) {
  try {
    const b = JSON.parse(await file.text());
    if (!b || b.app !== 'dinachari-site-backup' || !b.keys || typeof b.keys !== 'object') throw new Error('This is not a Dinachari backup file.');
    pendingRestore = b; openSheet(V.sheetRestore(b, Src.backupApps(b.keys)));
  } catch (e) { toast(e.message || 'Could not read that file.'); }
}
function applyRestore(apps) {
  const b = pendingRestore; if (!b) return false;
  const pick = { dinachari: k => k === KEY, kitchen: k => k.startsWith('kfz.'), llm: k => k.startsWith('lfz-'), dojo: k => k.startsWith('dojo.') || k.startsWith('dalal-dojo') };
  let n = 0;
  for (const [k, v] of Object.entries(b.keys)) {
    if (typeof v !== 'string' || Src.SECRET_KEYS.test(k)) continue;
    const app = Object.keys(pick).find(a => pick[a](k));
    if (!app || !apps.includes(app)) continue;
    if (k === KEY) { const theirs = C.normState(JSON.parse(v)); S = C.mergeStates(S, theirs).state; save(); n++; continue; }
    try { store.setItem(k, v); n++; } catch {}
  }
  pendingRestore = null;
  toast(`Restored ${n} saved item${n === 1 ? '' : 's'}.`);
  refresh();
  return true;
}

/* ================================================================== sheets */
const dlg = () => $('#sheet');
function openSheet(html) {
  const d = dlg(), f = $('#sheet-form');
  f.innerHTML = html;
  if (!d.open) d.showModal();
  const first = f.querySelector('.sheet-body input:not([type=hidden]):not([type=radio]):not([type=checkbox]), .sheet-body textarea');
  if (first && matchMedia('(pointer: fine)').matches) first.focus();
}
const closeSheet = () => { if (dlg().open) dlg().close(); };
const num = v => (v === '' || v == null ? null : Number.isFinite(+v) ? +v : null);
const parseLocal = v => { if (!v) return null; const t = new Date(v).getTime(); return Number.isFinite(t) ? t : null; };
const sheetForms = {
  dsa(fd) {
    const name = String(fd.get('name') || '').trim().slice(0, 80);
    if (!name) { toast('Name the problem.'); return false; }
    const at = Date.now(), grade = String(fd.get('grade') || 'good'), link = String(fd.get('link') || '').trim();
    const card = RV.firstReview(grade, at);
    C.put(S, { id: 'dsa:' + at, k: 'dsa', d: C.dayOf(at), at, step: String(fd.get('step') || 'basics'), name, link: /^https?:\/\//.test(link) ? link.slice(0, 300) : '', grade, mins: num(fd.get('mins')) || null, card });
    if (num(fd.get('mins')) >= 5) C.put(S, { id: 'focus:' + at, k: 'focus', d: C.dayOf(at), at, track: 'dsa', mins: num(fd.get('mins')), title: 'DSA: ' + name, logged: true });
    save(); toast(`Logged. It comes back for revision in ${RV.daysUntil(card, at)} days.`);
  },
  late(fd) {
    const mins = num(fd.get('mins')) || 30, where = fd.get('where') === 'home' ? 'home' : 'up', st = C.settingsOf(S), today = x.today;
    const base = x.plans.find(p => p.date === today);
    if (!base) return;
    if (where === 'up') {
      const open = C.get(S, C.OPEN_SLEEP), wakeAt = C.atMinute(today, base.wake0 + mins);
      const rec = C.get(S, 'sleep:' + today);
      if (open || !rec || !rec.wake) C.wakeUp(S, Math.min(Date.now(), wakeAt));
      else C.patch(S, 'sleep:' + today, { wake: Math.min(Date.now(), wakeAt) });
    } else C.put(S, { id: 'home:' + today, k: 'home', d: today, at: C.atMinute(today, base.home + mins), via: 'late' });
    const alt = PL.dayPlan(planInput(today, st, today));
    const words = PL.lateWords(base, alt, mins, where);
    C.put(S, { id: `late:${today}:${where}`, k: 'late', d: today, at: Date.now(), where, mins, say: words });
    save(); syncNative(true);
    if (!words) toast('Still fits: nothing had to move.');
    else if (native) safeCall(() => native.speak(words));
  },
  off(fd) {
    const today = x.today, reason = String(fd.get('reason') || 'Rest day').slice(0, 40);
    C.put(S, { id: 'off:' + today, k: 'off', d: today, reason });
    if (fd.get('sleepIn')) C.put(S, { id: 'off:' + C.addDays(today, 1), k: 'off', d: C.addDays(today, 1), reason, sleepIn: true });
    save(); toast('Today is off: no study owed, no streak broken. Rest well.'); syncNative(true);
  },
  routename(fd) {
    const id = String(fd.get('id') || ''), name = String(fd.get('name') || '').trim().slice(0, 40);
    const rec = C.get(S, 'routenames') || { id: 'routenames', k: 'routenames', names: {} };
    const names = { ...(rec.names || {}) };
    if (name) names[id] = name; else delete names[id];
    C.put(S, { ...rec, names }); save();
  },
  review(fd) {
    const date = fd.get('date');
    C.put(S, { id: 'rev:' + date, k: 'rev', d: date, mood: num(fd.get('mood')), energy: num(fd.get('energy')),
      win: (fd.get('win') || '').trim(), better: (fd.get('better') || '').trim(), learned: (fd.get('learned') || '').trim() });
    const next = C.addDays(date, 1), old = (C.get(S, 'top3:' + next) || {}).items || [];
    const items = fd.getAll('top').map(t => String(t).trim()).filter(Boolean).map(t => ({ t, done: !!(old.find(o => o.t === t) || {}).done }));
    if (items.length || old.length) C.put(S, { id: 'top3:' + next, k: 'top3', d: next, items });
    save(); toast(items.length ? 'Saved. Tomorrow’s three are on Today.' : 'Review saved.'); return true;
  },
  week(fd) {
    C.put(S, { id: 'wrev:' + fd.get('week'), k: 'wrev', w: fd.get('week'), well: (fd.get('well') || '').trim(), hard: (fd.get('hard') || '').trim(), focus: (fd.get('focus') || '').trim() });
    save(); toast('Weekly review saved.'); return true;
  },
  timer(fd) { const mins = num(fd.get('mins')); if (!mins) return false; startTimer({ label: (fd.get('label') || '').trim() || `${mins} min timer`, secs: mins * 60, kind: 'cook' }); return true; },
  cook(fd) {
    const id = fd.get('id') || '', old = id ? C.get(S, id) : null, dish = (fd.get('dish') || '').trim();
    if (!dish) return false;
    const again = fd.get('again');
    C.put(S, { ...(old || {}), id: id || undefined, k: 'cook', at: old ? old.at : (this._at || Date.now()), dish, mins: num(fd.get('mins')), est: num(fd.get('est')),
      rating: num(fd.get('rating')), again: again === 'yes' ? true : again === 'no' ? false : null, note: (fd.get('note') || '').trim() });
    if (this._timer) { stopTimer(this._timer); this._timer = null; }
    this._at = null; save(); toast(`Saved ${dish}.`); return true;
  },
  act(fd) { C.put(S, { k: 'act', at: Date.now(), type: fd.get('type') || 'Other', mins: num(fd.get('mins')) || 0, note: (fd.get('note') || '').trim() }); save(); toast('Activity logged.'); return true; },
  sleep(fd) {
    const bed = parseLocal(fd.get('bed')), wake = parseLocal(fd.get('wake'));
    if (!wake || (bed && bed >= wake) || (bed && wake - bed > 20 * 36e5)) { toast('Check the times: bedtime must be before waking, within 20 hours.'); return false; }
    const date = C.ymd(new Date(wake)), id = 'sleep:' + date, oldId = fd.get('id');
    snapshot();
    if (oldId && oldId !== id) C.remove(S, oldId);
    const old = C.get(S, id) || {};
    C.put(S, { ...old, id, k: 'sleep', d: date, bed, wake, q: num(fd.get('q')), note: (fd.get('note') || '').trim() });
    save(); toast('Night saved.', { act: 'undo', label: 'Undo' }); return true;
  },
  'wake-at'(fd) {
    const t = parseLocal(fd.get('wake'));
    if (!t || t > Date.now() + 60000) { toast('Pick a time that has already passed.'); return false; }
    snapshot(); const n = C.wakeUp(S, t); save();
    toast(n.bed ? `Good morning. You slept ${C.fmtDur((n.wake - n.bed) / 60000)}.` : 'Good morning. Wake-up logged.', { act: 'undo', label: 'Undo' }); return true;
  },
  book(fd) {
    const id = fd.get('id') || '', old = id ? C.get(S, id) : null, title = (fd.get('title') || '').trim();
    if (!title) return false;
    const page = num(fd.get('page')), log = { ...((old && old.log) || {}) };
    if (page != null && (!old || page !== old.page)) log[C.dayOf()] = page;
    C.put(S, { ...(old || {}), id: id || undefined, k: 'book', title, kind: fd.get('kind') === 'study' ? 'study' : 'other', pages: num(fd.get('pages')), page, log });
    save(); return true;
  },
  tnote(fd) { const text = (fd.get('text') || '').trim(); if (!text) return false; C.put(S, { k: 'tnote', at: Date.now(), text }); save(); toast('Noted.'); return true; },
  restore(fd) { return applyRestore(fd.getAll('app')); },
  top3(fd) {
    const date = fd.get('date'), old = (C.get(S, 'top3:' + date) || {}).items || [];
    C.put(S, { id: 'top3:' + date, k: 'top3', d: date, items: fd.getAll('top').map(t => String(t).trim()).filter(Boolean).map(t => ({ t, done: !!(old.find(o => o.t === t) || {}).done })) });
    save(); return true;
  }
};

/* ================================================================== forms on the pages */
const pageForms = {
  paper(fd) {
    const f = Object.fromEntries(['title', 'authors', 'year', 'venue', 'link', 'why'].map(k => [k, String(fd.get(k) || '').trim().slice(0, 300)]));
    if (!f.title) return;
    const id = 'paper:' + Date.now().toString(36);
    C.put(S, { id, k: 'paper', at: Date.now(), f, t: {} }); save(); ui.paper = id; saveUi();
    toast('Paper added. Next: your one question, then pass 1 (10 minutes).'); render();
  },
  rtopic(fd) { ui.rtopic = String(fd.get('topic') || '').trim().slice(0, 120); saveUi(); render(); },
  routine(fd) {
    const st = C.settingsOf(S), days = n => fd.getAll(n).map(Number);
    const routine = C.normRoutine({ wake: fd.get('wake'), sleep: fd.get('sleep'), workStart: fd.get('workStart'), workEnd: fd.get('workEnd'), commute: num(fd.get('commute')), workdays: days('workdays'), office: days('office') });
    C.patch(S, 'settings', { ...st, routine, windDown: num(fd.get('windDown')) ?? 30, reviewAt: fd.get('reviewAt') || '', tradeAt: fd.get('tradeAt') || '', fastDays: days('fastDays') });
    pushRoutineToLlm(routine); save();
    toast('Routine saved. LLM From Zero’s study clock uses it too.'); refresh();
  },
  habits(fd) {
    const names = fd.getAll('name'), ids = fd.getAll('id'), autos = fd.getAll('auto');
    const habits = names.map((n, i) => ({ id: ids[i] || 'h' + Date.now().toString(36) + i, name: String(n).trim(), ...(autos[i] ? { auto: autos[i] } : {}) })).filter(hb => hb.name);
    C.patch(S, 'settings', { ...C.settingsOf(S), habits }); save(); toast('Habits saved.'); refresh();
  },
  remind(fd) {
    const st = C.settingsOf(S);
    C.patch(S, 'settings', { ...st, remind: { bedtime: !!fd.get('bedtime'), review: !!fd.get('review'), prep: !!fd.get('prep'), morning: !!fd.get('morning') }, keepAwake: !!fd.get('keepAwake') });
    save(); toast('Reminders saved.'); refresh();
  },
  plan(fd) {
    const st = C.settingsOf(S);
    const plan = PL.normPlan({ ...st.plan, on: !!fd.get('on'), intensity: fd.get('intensity'), chosen: fd.get('intensity') !== (st.plan && st.plan.intensity || 'push') || !!(st.plan && st.plan.chosen),
      officeLeave: fd.get('officeLeave'), homeCommute: num(fd.get('homeCommute')), weekendWake: fd.get('weekendWake'), free: num(fd.get('free')),
      move: !!fd.get('move'), moveMins: num(fd.get('moveMins')), read: !!fd.get('read'), readMins: num(fd.get('readMins')),
      a2zBase: num(fd.get('a2zBase')), a2zPerWeek: num(fd.get('a2zPerWeek')),
      holidays: String(fd.get('holidays') || '').split(/[\s,]+/).filter(Boolean), rideAudio: !!fd.get('rideAudio'),
      morningCook: fd.getAll('morningCook').map(Number) });
    const batch = [0, 1].map(i => fd.has('batchDay' + i) ? { day: num(fd.get('batchDay' + i)), at: fd.get('batchAt' + i) || '', mins: num(fd.get('batchMins' + i)) } : null).filter(Boolean);
    const food = CA.normFood({ batch, orderBig: { day: num(fd.get('bigDay')), at: fd.get('bigAt') }, orderTop: { day: num(fd.get('topDay')), at: fd.get('topAt') } });
    C.patch(S, 'settings', { ...st, plan, food }); save(); toast('Saved. Today is re-planned.'); refresh();
  },
  phone(fd) {
    const st = C.settingsOf(S), old = st.phone;
    const off = Object.fromEntries(CL.HOME_JOBS.filter(j => !fd.getAll('cleanJob').includes(j.id)).map(j => [j.id, true]));
    const phone = C.normPhone({ ...old, name: fd.get('name'), wakeTask: fd.get('wakeTask'), snooze: num(fd.get('snooze')),
      check: !!fd.get('check'), voice: !!fd.get('voice'), bedCharge: !!fd.get('bedCharge'), leave: !!fd.get('leave'),
      clean: !!fd.get('clean'), cleanAt: fd.get('cleanAt'), cleanWeekendAt: fd.get('cleanWeekendAt'), mealPrep: !!fd.get('mealPrep'),
      mealPrepAt: fd.get('mealPrepAt'), cleanOff: off });
    C.patch(S, 'settings', { ...st, phone }); save();
    toast(native ? 'Saved. The phone has the new alarms.' : 'Saved. The Android app picks these up when you open it.'); refresh();
  },
  look(fd) {
    ui.theme = fd.get('theme') || 'auto'; saveUi(); applyTheme();
    C.patch(S, 'settings', { ...C.settingsOf(S), openApps: fd.get('openApps') || 'auto' }); save(); toast('Saved.'); refresh();
  },
  token(fd) { connectToken(String(fd.get('token') || ''), !!fd.get('work')); },
  'timer-custom'(fd) { const mins = num(fd.get('mins')); if (mins) startTimer({ label: (fd.get('label') || '').trim() || `${mins} min timer`, secs: mins * 60, kind: 'cook' }); },
  stopwatch(fd) {
    const dish = (fd.get('dish') || '').trim();
    const est = x && x.kitchen.day ? (x.kitchen.day.meals.flatMap(m => m.dishes).find(d => d.title.toLowerCase() === dish.toLowerCase()) || {}).mins || null : null;
    startTimer({ up: true, dish, label: dish || 'Cooking', est });
  }
};
function applyTheme() { const t = ui.theme; if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

/* ================================================================== taps */
function openApp(a, e) {
  const mode = C.settingsOf(S).openApps === 'auto' ? (matchMedia('(pointer: fine) and (min-width: 900px)').matches ? 'new' : 'same') : C.settingsOf(S).openApps;
  if (mode === 'new' && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); window.open(a.href, '_blank'); }
}
const handlers = {
  tab: el => setTab(el.dataset.tab, el.dataset.focus),
  'goto-cook': () => setTab('cook'), 'goto-trade': () => setTab('trade'),
  bed() {
    snapshot(); C.goToBed(S); save();
    toast(`Good night. Bedtime logged at ${C.clock(Date.now())}.`, { act: 'undo', label: 'Undo' }); refresh();
  },
  'bed-undo'() {
    const open = C.get(S, C.OPEN_SLEEP);
    if (open && open.bed) { const hb = C.get(S, `hab:${C.dayOf(open.bed)}:bed`); if (hb && hb.auto) C.remove(S, hb.id); }   // the automatic "in bed on time" tick it caused
    C.remove(S, C.OPEN_SLEEP); save(); toast('Bedtime removed.'); refresh();
  },
  wake() {
    snapshot(); const n = C.wakeUp(S); save();
    toast(n.bed ? `Good morning. You slept ${C.fmtDur((n.wake - n.bed) / 60000)}.` : 'Good morning. Wake-up logged.', { act: 'undo', label: 'Undo' }); refresh();
  },
  'wake-at'() { openSheet(V.sheetWakeAt(x)); },
  'sleep-rate'(el) { C.patch(S, el.dataset.id, { q: +el.dataset.q }); save(); toast('Thanks. Noted how you slept.'); refresh(); },
  'sleep-edit'(el) { const n = x.sleep.list.find(v => v.id === el.dataset.id); if (n) openSheet(V.sheetSleep(x, n)); },
  'sleep-new'() { openSheet(V.sheetSleep(x, null)); },
  habit(el) {
    const hb = x.habits.find(v => v.id === el.dataset.h); if (!hb) return;
    C.toggleHabit(S, x.today, hb.id, !hb.on); save(); buzz(15); refresh();
  },
  'full-day'() { ui.fullDay = !ui.fullDay; saveUi(); render(); },
  'timer-new'() { openSheet(V.sheetTimer(x)); },
  'timer-start'(el) { closeSheet(); startTimer({ label: el.dataset.label, secs: +el.dataset.mins * 60, kind: el.dataset.kind || 'cook' }); },
  'timer-stop'(el) { if (el.dataset.id) stopTimer(el.dataset.id); else { timers = timers.filter(t => !C.timerDone(t)); saveTimers(); render(); } },
  'timer-pause'(el) { timers = timers.map(t => t.id === el.dataset.id ? (t.paused ? C.resumeTimer(t) : C.pauseTimer(t)) : t); saveTimers(); keepAwake(); render(); },
  'timer-add'(el) { timers = timers.map(t => t.id === el.dataset.id ? { ...t, secs: Math.ceil(C.elapsed(t)) + (+el.dataset.mins || 5) * 60, rang: null, rings: 0 } : t); saveTimers(); render(); },
  'timer-save'(el) {
    const t = timers.find(v => v.id === el.dataset.id); if (!t) return;
    sheetForms._timer = t.id; sheetForms._at = t.start;
    timers = timers.map(v => v.id === t.id ? C.pauseTimer(v) : v); saveTimers();
    openSheet(V.sheetCook(x, { dish: t.dish, mins: Math.max(1, Math.round(C.elapsed(t) / 60)), est: t.est }));
  },
  'kitchen-refresh'() { refreshKitchen(true).then(ok => toast(ok ? 'Read today’s plan from Kitchen.' : 'Kitchen did not answer. Open it once while online.')); },
  async 'share-shop'() {
    const text = Src.shoppingText(x.kitchen);
    if (!text) { toast('Nothing on the list.'); return; }
    if (android && android.shareText) { android.shareText(text); return; }
    if (navigator.share) { try { await navigator.share({ title: 'Shopping list', text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast('Shopping list copied.'); } catch { toast('Could not share or copy here.'); }
  },
  review(el) { const date = el.dataset.date || x.today; openSheet(V.sheetReview(x, date, C.dayFacts(S, date, x.st, { auto: date === x.today ? Object.fromEntries(x.habits.filter(h => h.reason).map(h => [h.auto, h.reason])) : {}, study: { rounds: Src.roundsOn(store, date).length, steps: date === x.today && x.llm.steps ? x.llm.steps.done : null }, meals: Src.eatenOn(x.kitchen.state, date).length, trade: x.tradeDays.has(date) }), C.get(S, 'rev:' + date), C.get(S, 'top3:' + C.addDays(date, 1)))); },
  'week-review'() { openSheet(V.sheetWeek(x)); },
  'act-new'() { openSheet(V.sheetAct(x)); },
  'cook-new'() { sheetForms._timer = null; sheetForms._at = null; openSheet(V.sheetCook(x, null)); },
  'book-new'() { openSheet(V.sheetBook(x, null)); },
  'book-edit'(el) { openSheet(V.sheetBook(x, C.get(S, el.dataset.id))); },
  'book-pages'(el) {
    const b = C.get(S, el.dataset.id); if (!b) return;
    const page = Math.min(b.pages || Infinity, (b.page || 0) + (+el.dataset.n || 10));
    C.patch(S, b.id, { page, log: { ...(b.log || {}), [x.today]: page } }); save(); toast(`${b.title}: page ${page}.`); refresh();
  },
  'tnote-new'() { openSheet(V.sheetNote()); },
  del(el) {
    const r = C.get(S, el.dataset.id); if (!r) return;
    snapshot(); C.remove(S, r.id); save(); if (el.dataset.close) closeSheet();
    toast('Deleted.', { act: 'undo', label: 'Undo' }); refresh();
  },
  undo() { if (!undoSnap) return; S = C.normState(JSON.parse(undoSnap)); undoSnap = null; save(); toast('Undone.'); refresh(); },
  async notif() {
    if (!('Notification' in window)) { toast('This browser has no notifications.'); return; }
    const p = await Notification.requestPermission();
    toast(p === 'granted' ? 'Notifications on. Bedtime, prep and timers will ring.' : 'Notifications are blocked. You can allow them in the browser’s site settings.'); refresh();
  },
  'notif-test'() { notify({ title: 'Dinachari', body: 'This is how reminders look.', act: 'review', force: true }); chime(2); },
  async install() {
    if (!installEvt) { setTab('settings', 'install'); return; }
    installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null;
    if (r && r.outcome === 'accepted') toast('Installing Dinachari.'); refresh();
  },
  ics() { download('dinachari-routine.ics', C.routineIcs(x.st, { url: location.origin + '/' }), 'text/calendar'); toast('Open the file to add the routine to your calendar, with an alarm at each time.'); },
  sync() { runSync(true); },
  'link-show'() { showLink(); },
  'link-scan'() { if (native) safeCall(() => native.scanCode()); },
  signin: signInGitHub, signout: signOut,
  conflict(el) { if (Sync.resolve(el.dataset.id, el.dataset.choice, store)) { toast(el.dataset.choice === 'synced' ? 'Using the synced copy. Your old copy is kept for undo.' : 'Keeping this device’s copy. It is sent on the next sync.'); runSync(true); } },
  backup() { download(`dinachari-backup-${x.today}.json`, JSON.stringify(Src.siteBackup(store), null, 1)); },
  async persist() { const ok = navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; toast(ok ? 'The browser will keep this site’s data.' : 'The browser said no; install the app and try again.'); extras = await systemExtras(); refresh(); },
  'habit-add'() { const ul = $('.habit-edit'); if (!ul) return; const li = document.createElement('li'); li.innerHTML = '<input name="name" maxlength="60" placeholder="New habit" aria-label="New habit"><input type="hidden" name="id" value=""><input type="hidden" name="auto" value="">'; ul.append(li); li.querySelector('input').focus(); },
  'habit-del'(el) { el.closest('li').remove(); },
  'habit-reset'() { C.patch(S, 'settings', { ...C.settingsOf(S), habits: null }); save(); toast('Habits back to the defaults.'); refresh(); },
  'intro-done'() { ui.introDone = true; saveUi(); render(); },
  // Focus session
  session() { openFocus(); },
  // Research desk
  'paper-starter'(el) {
    const s = R.STARTERS.find(z => z.id === el.dataset.id); if (!s) return;
    const id = 'paper:' + Date.now().toString(36);
    C.put(S, { id, k: 'paper', at: Date.now(), f: { title: s.title, authors: s.authors, year: s.year, venue: s.venue, link: s.link }, t: {} }); save();
    ui.paper = id; saveUi(); render(); toast('Added. Start with Frame: why you are reading it, and your one question.');
    setTimeout(() => { const c = document.getElementById(id.replace(':', '-')) || document.getElementById('paper-' + id); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
  },
  'paper-del'(el) {
    const id = el.dataset.id;
    if (ui.paperDel !== id) { ui.paperDel = id; render(); return; }
    ui.paperDel = null; C.remove(S, id); save(); render(); toast('Paper deleted.');
  },
  async 'paper-copy'(el) { const p = C.get(S, el.dataset.id); if (!p) return; try { await navigator.clipboard.writeText(R.brief(p, x.today)); toast('Brief copied. Paste it into an email or a doc for your guide.'); } catch { toast('Copy is blocked here; use Download.'); } },
  'paper-md'(el) { const p = C.get(S, el.dataset.id); if (!p) return; download(`brief-${(p.f.title || 'paper').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.md`, R.brief(p, x.today), 'text/markdown'); },
  // Journey
  jnode(el) {
    const id = el.dataset.id || null, inMap = !!el.closest('.j-svg');
    ui.jnode = id && !(inMap && ui.jnode === id) ? id : null; saveUi();
    if (ui.tab !== 'journey') { setTab('journey'); }
    render();
    if (id && !inMap) { const sec = document.getElementById('j-map'); if (sec) sec.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  },
  jtrack(el) { ui.jtrack = el.dataset.track || 'all'; saveUi(); render(); refocus(`[data-act="jtrack"][data-track="${CSS.escape(ui.jtrack)}"]`); },
  // the ETL concept deck
  dmode(el) { if (!MODE_IDS.includes(el.dataset.mode)) return; ui.dmode = el.dataset.mode; saveUi(); render(); refocus(`[data-act="dmode"][data-mode="${el.dataset.mode}"]`); },
  dq(el) {
    const k = BY_ID.get(el.dataset.id), i = +el.dataset.i;
    if (!k || !(i >= 0 && i < k.o.length)) return;
    C.patch(S, 'dquiz:' + k.id, { pick: i, ok: i === k.a }); save(); buzz(i === k.a ? 15 : [10, 40, 10]); render(); refocus(`[data-act="dq-reset"][data-id="${k.id}"]`);
  },
  'dq-reset'(el) { if (!BY_ID.has(el.dataset.id)) return; C.remove(S, 'dquiz:' + el.dataset.id); save(); render(); refocus(`#lc-${el.dataset.id} .lc-opt`); },
  dopen(el) { openConcept(el.dataset.id); },
  dsurprise() {
    const todo = CONCEPTS.filter(k => !x.dlearn.has(k.id)), pool = todo.length ? todo : CONCEPTS;
    openConcept(pool[Math.floor(Math.random() * pool.length)].id);
  },
  'dial-tip'() {},
  // the Android app
  'phone-fix'(el) { if (native) safeCall(() => native.fix(el.dataset.what || 'app')); },
  'phone-scan'() { if (native) safeCall(() => native.registerBarcode()); },
  'phone-forget'() { if (native) { safeCall(() => native.forgetBarcode()); toast('Code forgotten: the wake-up uses sums until you save another.'); refresh(); } },
  'phone-test'(el) {
    if (!native) return;
    syncNative(true);
    const at = safeCall(() => native.test(el.dataset.kind || 'note'), '');
    toast(at ? `It rings at ${at}. Lock the phone now to see it as it will be.` : 'Could not set the test.');
  },
  'clean-guide'(el) {
    const words = cleanGuide(el.dataset.id);
    if (!words) return;
    if (native) { safeCall(() => native.guide(JSON.stringify(words))); return; }
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(words.title + '. ' + words.steps.map((st, i) => `Step ${i + 1}. ${st}`).join(' '));
      u.lang = 'en-IN'; u.rate = 0.95; speechSynthesis.speak(u);
      toast('Reading the steps aloud.', { act: 'clean-quiet', label: 'Stop' });
    } else toast('This browser can’t read aloud.');
  },
  'clean-quiet'() { try { speechSynthesis.cancel(); } catch {} },
  // the day plan
  'plan-skip'(el) {
    const id = `skip:${x.today}:${el.dataset.id}`;
    if (C.get(S, id)) C.remove(S, id); else C.put(S, { id, k: 'skip', d: x.today, b: el.dataset.id });
    save(); refresh();
  },
  'plan-late'() { openSheet(PV.sheetLate(x)); },
  'doubt'(el) {
    const q = (x.doubts || []).find(z => z.id === el.dataset.id), o = q && q.options[+el.dataset.i];
    if (!o) return;
    const st = C.settingsOf(S);
    if (o.patch) C.patch(S, 'settings', DB.applyAnswer(st, o.patch));
    C.put(S, { id: 'doubt:' + q.id, k: 'doubt', q: q.id, d: x.today, choice: o.label });
    save(); toast(o.done); syncNative(true); refresh();
  },
  'plan-off'() { openSheet(PV.sheetOff(x)); },
  'plan-off-undo'() { C.remove(S, 'off:' + x.today); save(); refresh(); },
  'plan-home'() { C.put(S, { id: 'home:' + x.today, k: 'home', d: x.today, at: Date.now(), via: 'tap' }); save(); toast('Welcome home. The evening is re-planned from now.'); refresh(); },
  'plan-guide'(el) {
    const b = x.plan && x.plan.blocks.find(z => z.id === el.dataset.id);
    if (b && native) safeCall(() => native.guide(JSON.stringify({ id: 'block:' + b.id, kind: 'clean', title: b.title, say: b.say || b.note || '', steps: b.steps || [] })));
  },
  'focus-start'(el) {
    const b = x.plan && x.plan.blocks.find(z => z.id === el.dataset.id);
    if (!b) return;
    if (native) { safeCall(() => native.focusStart(JSON.stringify({ id: `block:${x.today}:${b.id}`, track: b.track, title: b.title, mins: b.mins }))); toast('Put the phone face down: the timer starts then.'); }
  },
  'focus-log'(el) {
    const b = x.plan && x.plan.blocks.find(z => z.id === el.dataset.id);
    if (!b) return;
    const at = Date.now();
    C.put(S, { id: 'focus:' + at, k: 'focus', d: x.today, at, track: b.track, mins: b.mins, title: b.title, logged: true });
    save(); toast(`${b.mins} min of ${b.title} counted.`); refresh();
  },
  // goals
  'dsa-log'() { openSheet(PV.sheetDsa(x)); },
  'dsa-revise'() { openSheet(PV.sheetRevise(x)); },
  'dsa-grade'(el) {
    const r = C.get(S, el.dataset.id);
    if (!r) return;
    const card = RV.review(r.card, el.dataset.grade, Date.now());
    C.patch(S, r.id, { card, revised: (r.revised || 0) + 1, lastRevised: x.today }); save();
    toast(`Back in ${RV.daysUntil(card)} days.`);
    x.goals.revise = x.goals.revise.filter(z => z.id !== r.id);
    if (x.goals.revise.length) openSheet(PV.sheetRevise(x)); else { closeSheet(); refresh(); }
  },
  'job-tick'(el) { const at = Date.now(); C.put(S, { id: 'jobact:' + at, k: 'jobact', d: x.today, at, a: el.dataset.a }); save(); refresh(); },
  'paper-done'(el) {
    const rec = C.get(S, 'flpaper') || { id: 'flpaper', k: 'flpaper', done: {} }, done = { ...(rec.done || {}) };
    if (done[el.dataset.id]) delete done[el.dataset.id]; else done[el.dataset.id] = x.today;
    C.put(S, { ...rec, done }); save(); refresh();
  },
  // food and supplies
  'supply-bought'(el) { C.put(S, { id: `supply:${el.dataset.item}:${x.today}`, k: 'supply', item: el.dataset.item, d: x.today }); save(); toast('Noted. Dinachari learns how long it lasts you.'); refresh(); },
  'order-share'() {
    const k = x.kitchen, list = k.summary ? Src.shoppingText(k) : '';
    const due = x.supplies.filter(s => s.due).map(s => '• ' + s.t).join('\n');
    const text = [list, due ? 'Supplies:\n' + due : ''].filter(Boolean).join('\n\n') || 'Nothing on the list yet: plan the batch dishes in Kitchen.';
    if (android && android.shareText) android.shareText(text); else if (navigator.share) navigator.share({ text }).catch(() => {}); else { navigator.clipboard && navigator.clipboard.writeText(text); toast('Copied the list.'); }
  },
  // rides
  'ride-start'(el) { if (native) { safeCall(() => native.rideStart(el.dataset.dir)); toast('The ride log starts when you set off.'); setTimeout(refresh, 1500); } },
  'ride-stop'() { if (native) { safeCall(() => native.rideStop()); setTimeout(refresh, 1500); } },
  'place-set'(el) { if (native) toast(safeCall(() => native.setPlace(el.dataset.name), false) ? `Saved: this is ${el.dataset.name === 'home' ? 'home' : 'the office'}.` : 'No location yet: allow location for Dinachari, then try again.'); },
  'route-name'(el) { const cur = (x.rides.names || {})[el.dataset.id] || ''; openSheet(`<header class="sheet-h"><h2>Name this route</h2><button class="icon-btn" value="cancel" formnovalidate aria-label="Close">✕</button></header><div class="sheet-body"><input type="hidden" name="id" value="${C.esc(el.dataset.id)}"><label>Name<input name="name" maxlength="40" value="${C.esc(cur)}" placeholder="e.g. via ORR"></label></div><footer class="sheet-f"><button class="btn primary" value="save" data-form="routename">Save</button></footer>`); },
  'rides-csv'() { download('dinachari-rides.csv', CM.toCsv(x.rides.list), 'text/csv'); },
  'ride-gpx'() {
    if (!native) return;
    let t = null;
    try { const all = JSON.parse(native.trips('0') || '[]'); t = all.sort((a, b) => b.start - a.start)[0]; } catch {}
    if (t) download(`ride-${C.dayOf(t.start)}-${t.dir}.gpx`, CM.toGpx(t), 'application/gpx+xml'); else toast('No ride on this phone yet.');
  },
  'usage-refresh'() { readUsage(true); render(); }
};
/** One job (or all of today's) as {title, say, steps} for the phone's step-by-step screen or the browser's voice. */
function cleanGuide(id) {
  if (!x) return null;
  const left = x.clean.list.filter(j => !j.done), one = left.find(j => j.job.id === id) || x.clean.list.find(j => j.job.id === id);
  if (one) return { id: 'clean:' + one.job.id, kind: 'clean', title: one.job.t, say: `About ${one.job.mins} minutes.`, steps: one.job.steps };
  const k = x.clean.kitchen.find(j => j.id === id);
  if (k) return { id: 'kclean:' + k.id, kind: 'clean', title: k.t, say: '', steps: [k.how] };
  const w = CL.cleanWords(x.clean.list, x.clean.kitchen);
  return w ? { id: 'clean:today', kind: 'clean', title: 'Cleaning today', say: w.say, steps: w.steps } : null;
}
function showTip(el) { const tip = $('#dial-tip'); if (tip) { tip.textContent = el.dataset.tip; tip.classList.add('show'); clearTimeout(showTip.t); showTip.t = setTimeout(() => tip.classList.remove('show'), 3500); } }

document.addEventListener('click', e => {
  unlockAudio();
  const tip = e.target.closest('[data-tip]');
  if (tip) { showTip(tip); return; }
  const el = e.target.closest('[data-act]');
  if (el && el.tagName !== 'INPUT' && handlers[el.dataset.act]) { e.preventDefault(); handlers[el.dataset.act](el, e); return; }
  const a = e.target.closest('a[data-app]');
  if (a) openApp(a, e);
});
document.addEventListener('pointerover', e => { const tip = e.target.closest && e.target.closest('[data-tip]'); if (tip && e.pointerType === 'mouse') showTip(tip); });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('input[data-act="prep"]')) {
    const ok = Src.markPrepDone(store, t.dataset.key, t.checked);
    if (!ok) { t.checked = !t.checked; toast('Open Kitchen once so this can be ticked.'); return; }
    buzz(15); toast(t.checked ? 'Ticked in Kitchen too.' : 'Unticked.'); refresh();
  } else if (t.matches('[data-paper]')) {
    const p = C.get(S, t.dataset.paper); if (!p) return;
    if (t.dataset.tick) C.patch(S, p.id, { t: { ...(p.t || {}), [t.dataset.tick]: t.checked } });
    else if (t.name && R.FIELDS.includes(t.name)) C.patch(S, p.id, { f: { ...p.f, [t.name]: t.value.slice(0, 3000) } });
    save(); if (t.dataset.tick) buzz(15); render();
  } else if (t.matches('input[data-act="jtick"]') && /^[a-z]+:[bs]\d$/.test(t.dataset.id)) {
    C.patch(S, 'jtick:' + t.dataset.id, { done: t.checked }); save(); buzz(15);
    if (t.checked) toast(t.dataset.id.includes(':s') ? 'Shown. That is the part most people skip.' : 'Built. It sticks because your hands did it.');
    render();
  } else if (t.matches('input[data-act="dlearn"]') && BY_ID.has(t.dataset.id)) {
    C.patch(S, 'dlearn:' + t.dataset.id, { done: t.checked }); save(); buzz(15); render(); refocus(`#lc-${t.dataset.id} input[data-act="dlearn"]`);
  } else if (t.matches('input[data-act="top3"]')) {
    const items = x.top3.map((it, i) => i === +t.dataset.i ? { ...it, done: t.checked } : it);
    C.put(S, { id: 'top3:' + x.today, k: 'top3', d: x.today, items }); save(); buzz(15); refresh();
  } else if (t.matches('input[data-act="clean"]') && CL.JOB[t.dataset.j]) {
    const id = `cleandone:${x.today}:${t.dataset.j}`;
    if (t.checked) C.put(S, { id, k: 'cleandone', d: x.today, j: t.dataset.j }); else C.remove(S, id);
    save(); buzz(15); if (t.checked) toast('Done. That’s today’s cleaning off your mind.'); refresh();
  } else if (t.matches('input[data-act="body-done"]')) {
    const id = `bodyjob:${t.dataset.id}:${x.today}`;
    if (t.checked) C.put(S, { id, k: 'bodyjob', item: t.dataset.id, d: x.today }); else C.remove(S, id);
    save(); buzz(15); refresh();
  } else if (t.matches('input[data-act="kclean"]')) {
    const ok = Src.markCareDone(store, t.dataset.id, x.today, t.checked);
    if (!ok) { t.checked = !t.checked; toast('Open Kitchen once so this can be ticked.'); return; }
    buzz(15); toast(t.checked ? 'Ticked in Kitchen too.' : 'Unticked.'); refresh();
  } else if (t.matches('input[data-act="restore"]') && t.files && t.files[0]) { startRestore(t.files[0]); t.value = ''; }
});
document.addEventListener('toggle', e => {   // toggle does not bubble: listen while it travels down
  const d = e.target;
  if (d && d.matches && d.matches('details[data-key]')) { if (d.open) learnOpen.add(d.dataset.key); else learnOpen.delete(d.dataset.key); }
}, true);
document.addEventListener('submit', e => {
  const f = e.target;
  if (f.id === 'sheet-form') {
    const sub = e.submitter;
    if (!sub || sub.value !== 'save') return;
    e.preventDefault();
    const fn = sheetForms[sub.dataset.form];
    if (fn && fn.call(sheetForms, new FormData(f)) !== false) { closeSheet(); refresh(); }
    return;
  }
  const pf = f.dataset && pageForms[f.dataset.form];
  if (pf) { e.preventDefault(); consumedForm = 'f:' + f.dataset.form; pf(new FormData(f)); }
});
const keyBurst = { last: -1e9, until: 0, pending: null };
document.addEventListener('keydown', e => {
  // Typing that missed its box arrives as a burst of keys: never treat a burst as shortcuts (one stray sentence
  // once logged a bedtime). A shortcut is a lone key: it runs after a short pause, and any key that follows
  // cancels it.
  clearTimeout(keyBurst.pending); keyBurst.pending = null;
  const t0 = keyBurst.last; keyBurst.last = e.timeStamp;
  if (e.timeStamp - t0 < 700 || keyBurst.until > e.timeStamp) { keyBurst.until = e.timeStamp + 1200; return; }
  if (document.body.classList.contains('in-focus')) return;
  if (e.ctrlKey || e.metaKey || e.altKey || dlg().open || (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]'))) return;
  const k = e.key.toLowerCase();
  let fn = null;
  if (/^[1-9]$/.test(k) && V.TABS[+k - 1]) fn = () => setTab(V.TABS[+k - 1].id);
  else if (k === 't') fn = () => handlers['timer-new']();
  else if (k === 'f') fn = () => openFocus();
  else if (k === 'r') fn = () => handlers.review({ dataset: {} });
  else if (k === ',') fn = () => setTab('settings');
  else if (k === 's') fn = () => { if (x.sleep.open) handlers.wake(); else handlers.bed(); };
  else return;
  e.preventDefault();
  keyBurst.pending = setTimeout(() => { keyBurst.pending = null; if (!typing() && !dlg().open && !document.body.classList.contains('in-focus')) fn(); }, 450);
});
dlg().addEventListener('close', () => {
  if (sheetForms._timer) { timers = timers.map(t => t.id === sheetForms._timer ? C.resumeTimer(t) : t); saveTimers(); sheetForms._timer = null; render(); }
});

/* ================================================================== the browser around us */
window.addEventListener('storage', e => {
  if (e.key === KEY && e.newValue) { S = C.normState(JSON.parse(e.newValue)); refresh(); }
  else if (e.key === TIMERS) { timers = read(TIMERS, []); render(); }
  else if (e.key && /^(kfz\.(summary|state)|lfz-|dojo\.|dalal-dojo)/.test(e.key)) { clearTimeout(window.__dayStorageT); window.__dayStorageT = setTimeout(refresh, 400); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { applyNativeEvents(); keepAwake(); refresh(); checkReminders(); }
  else if (syncTimer) runSync();
});
window.addEventListener('online', () => scheduleSync(2000));
// Linked devices stay close: while Dinachari is open and signed in, pull changes every three minutes.
setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine && Sync.signIn(store).token && Sync.readMeta(store).on) runSync(); }, 3 * 60000);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; render(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('Dinachari is installed.'); refresh(); });
const tabFromUrl = () => { const t = tabOf(location.hash.slice(1) || 'today'); if (tabs.includes(t) && t !== ui.tab) setTab(t, null, true); };
window.addEventListener('hashchange', tabFromUrl);
window.addEventListener('popstate', tabFromUrl);
function doAction(act) {
  if (!act) return;
  if (act === 'wake') { if (x.sleep.open || !x.sleep.wokeToday) handlers.wake(); else toast('Your wake-up is already logged.'); }
  else if (act === 'sleep') { if (!x.sleep.open) handlers.bed(); }
  else if (act === 'timer') handlers['timer-new']();
  else if (act === 'focus') openFocus();
  else if (act === 'timer-stop') { timers = timers.filter(t => !C.timerDone(t)); saveTimers(); render(); }
  else if (act === 'review') handlers.review({ dataset: {} });
  else if (tabs.includes(act)) setTab(act);
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'do') doAction(e.data.act); });
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(() => systemExtras()).then(v => { extras = v; if (ui.tab === 'settings') refresh(); }).catch(() => {}); });
}

/* ================================================================== start */
(async function start() {
  applyTheme();
  const q = new URLSearchParams(location.search), h0 = tabOf(location.hash.slice(1));
  if (tabs.includes(h0)) ui.tab = h0;
  applyNativeEvents();
  await gather(); render(); syncNative(true);
  // The first entry must describe the tab on screen (the last-used tab can open without a hash), so Back to it
  // shows the same tab. This is the one place a replace is right: it canonicalises, it is not a navigation.
  if ((h0 || 'today') !== ui.tab) history.replaceState({ tab: ui.tab }, '', ui.tab === 'today' ? location.pathname + location.search : '#' + ui.tab);
  const act = q.get('do');
  if (q.has('do') || q.has('synced')) history.replaceState(null, '', location.pathname + location.hash);
  if (act) doAction(act);
  setInterval(tick, 1000);
  keepAwake(); checkReminders(); badge();
  extras = await systemExtras();
  if (q.has('synced')) runSync(true); else if (Sync.signIn(store).token && Sync.readMeta(store).on) setTimeout(() => runSync(), 1500);
  maybeRefreshKitchen();
})();
