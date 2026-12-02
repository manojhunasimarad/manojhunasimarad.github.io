// Rendering smoke tests against an inert DOM sink. Browser interaction is checked separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createLearning} from '../learning-ui.mjs';
const json=async n=>JSON.parse(await fs.readFile(new URL('../content/'+n+'.json',import.meta.url),'utf8'));
const [graph,course,studio]=await Promise.all(['learning-graph','lessons','studio'].map(json));
test('Every learning route renders all 75 topic connections, unknown-topic fallback and source corpus',async()=>{
  const originals={fetch:globalThis.fetch,document:globalThis.document,localStorage:globalThis.localStorage};
  const screen={innerHTML:''},sink={};
  try{
    globalThis.fetch=async()=>({ok:true,json:async()=>graph});
    globalThis.localStorage={getItem:k=>k==='lfz-start-v1'?JSON.stringify({route:'coder',at:1}):null};   // past the first-visit start choice
    globalThis.document={querySelector:s=>s==='#screen'?screen:sink,querySelectorAll:()=>[]};
    const ui=await createLearning({notice:()=>{},download:()=>{},listen:()=>{},items:[...studio.episodes,...course.lessons]});
    for(const route of ['today','roadmap','projects','progress',...graph.nodes.map(n=>'topic/'+n.id),...graph.nodes.map(n=>'topic/'+n.id+'?review')]){assert.equal(ui.render(route),true,route);assert(/<h1[ >]/.test(screen.innerHTML),route);assert(!screen.innerHTML.includes('undefined'),route);}
    ui.render('topic/missing');assert(screen.innerHTML.includes('Topic not found'));
    assert.equal(ui.render('library'),false);assert.equal(ui.documents().length,75);
    ui.render('topic/python');assert(screen.innerHTML.includes('#topic/text'));assert(screen.innerHTML.includes('#topic/probability'));
  }finally{Object.assign(globalThis,originals);}
});

// Audit B02: what the Start button says must be what it starts, for every budget, with and without a due recall.
test('Today and topic Start buttons start exactly the plan they describe, for every budget and recall state',async()=>{
  const {budgetPlan,describePlan,BUDGETS}=await import('../clock-core.mjs');
  const {emptyState}=await import('../learning-engine.mjs');
  const originals={fetch:globalThis.fetch,document:globalThis.document,localStorage:globalThis.localStorage};
  const screen={innerHTML:''},sink={};
  try{
    for(const minutes of BUDGETS)for(const withDue of [false,true]){
      const base=emptyState(),store={'lfz-start-v1':JSON.stringify({route:'coder',at:1}),'lfz-learning-v1':JSON.stringify({...base,settings:{track:'apps',minutes,weeklyDays:5,updated:5},topics:withDue?{python:{status:'learning',due:'2000-01-01',step:0,updated:5,answer:'x',evidence:'y'}}:{}})};
      globalThis.fetch=async()=>({ok:true,json:async()=>graph});
      globalThis.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];},key:()=>null,length:0};
      globalThis.document={querySelector:s=>s==='#screen'?screen:sink,querySelectorAll:()=>[]};
      const ui=await createLearning({notice:()=>{},download:()=>{},listen:()=>{},items:[...studio.episodes,...course.lessons]});
      for(const route of ['today','topic/python','topic/python?review']){
        ui.render(route);
        const m=screen.innerHTML.match(/data-coach-start[^>]*data-plan="([\d,]+)"[^>]*>▶ Start with a timer · ([^<]+)</);
        assert(m,`${route} @${minutes}: start button`);
        const p=describePlan(m[1].split(',').map(Number));
        assert.equal(m[2].replace(/&amp;/g,'&'),p.label,`${route} @${minutes}: label matches plan`);
        assert(p.total<=minutes,`${route} @${minutes}: never longer than the budget`);
        if(route==='today'||route==='topic/python')assert.deepEqual(p.plan,budgetPlan(minutes).plan,`${route} @${minutes}`);
        assert(!/2 × 25 min|25-min round/.test(screen.innerHTML),`${route} @${minutes}: no hard-coded 25-minute promise`);
      }
      ui.render('today');assert(/class="button primary" href="#(lesson|topic)\/[^"]+">Start the lesson →/.test(screen.innerHTML),'starting without a timer stays the main action');
      assert.equal(/RECALL · \d+ MIN/.test(screen.innerHTML),withDue,'the due-recall state is really exercised');
    }
  }finally{Object.assign(globalThis,originals);}
});

// Audit B03: no automatic tour; a first visit gets a short start choice that leads straight to a lesson.
test('first visit shows the start choice; after a choice, Today shows one concrete next lesson',async()=>{
  const originals={fetch:globalThis.fetch,document:globalThis.document,localStorage:globalThis.localStorage};
  const screen={innerHTML:''},sink={},store={};
  try{
    globalThis.fetch=async()=>({ok:true,json:async()=>graph});
    globalThis.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}};
    globalThis.document={querySelector:s=>s==='#screen'?screen:sink,querySelectorAll:()=>[]};
    const ui=await createLearning({notice:()=>{},download:()=>{},listen:()=>{},items:[...studio.episodes,...course.lessons]});
    ui.render('today');
    assert.match(screen.innerHTML,/I'm new to programming/);
    assert.match(screen.innerHTML,/data-start-route="beginner"/);
    assert.match(screen.innerHTML,/name="sc-lang" value="cpp"/);
    assert.doesNotMatch(screen.innerHTML,/Docker|token|sync your|ETL quick check/i,'no setup before the first lesson');
    store['lfz-start-v1']=JSON.stringify({route:'beginner',lang:'python',at:1});
    ui.render('today');
    assert.match(screen.innerHTML,/LESSON 1 OF \d+ IN PYTHON ESSENTIALS/);
    assert.match(screen.innerHTML,/href="#lesson\/py-01">Start the lesson/);
    assert.match(screen.innerHTML,/<details class="td-more">/,'plan details are optional');
    ui.render('today?start');assert.match(screen.innerHTML,/I'm new to programming/,'the start choice can be reopened');
  }finally{Object.assign(globalThis,originals);}
});
