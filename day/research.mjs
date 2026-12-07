// Research desk: a process for reading, reproducing and reporting on papers, starting with federated learning.
// You fill in the details; the desk lays out every step, builds the search links, keeps the literature matrix
// and writes the brief for your guide from your own notes. It never writes the notes for you: an empty field
// stays visibly empty in the brief.
//
// Records: 'paper:<id>' in day.v1 { f: { field: text }, t: { tickId: true }, at }.

import { esc as h } from './core.mjs';

const q = encodeURIComponent;
export const FIND = topic => [
  ['Google Scholar', `https://scholar.google.com/scholar?q=${q(topic)}`, 'Citations; “Cited by” shows who built on it.'],
  ['Semantic Scholar', `https://www.semanticscholar.org/search?q=${q(topic)}`, 'TL;DRs, influential citations, the PDF.'],
  ['arXiv', `https://arxiv.org/search/?query=${q(topic)}&searchtype=all`, 'Newest preprints first; check the version date.'],
  ['Papers with Code', `https://paperswithcode.com/search?q_meta=&q_type=&q=${q(topic)}`, 'Is there code? Which datasets and numbers?'],
  ['Connected Papers', `https://www.connectedpapers.com/search?q=${q(topic)}`, 'A graph of related work around one paper.'],
  ['O’Reilly', `https://learning.oreilly.com/search/?q=${q(topic)}&type=book`, 'Books for the background the paper assumes.'],
  ['Udemy', `https://www.udemy.com/courses/search/?q=${q(topic)}&sort=highest-rated`, 'A hands-on course when you need to build, not read.'],
  ['LinkedIn Learning', `https://www.linkedin.com/learning/search?keywords=${q(topic)}`, 'Short overviews before a meeting with your guide.']
];

export const STARTERS = [
  { id: 'fedavg', title: 'Communication-Efficient Learning of Deep Networks from Decentralized Data', authors: 'McMahan, Moore, Ramage, Hampson, Agüera y Arcas', year: '2017', venue: 'AISTATS', link: 'https://arxiv.org/abs/1602.05629', note: 'FedAvg. Start here: everything else is compared to it.' },
  { id: 'noniid', title: 'Measuring the Effects of Non-Identical Data Distribution for Federated Visual Classification', authors: 'Hsu, Qi, Brown', year: '2019', venue: 'arXiv', link: 'https://arxiv.org/abs/1909.06335', note: 'The Dirichlet α split most non-IID experiments use.' },
  { id: 'fedprox', title: 'Federated Optimization in Heterogeneous Networks', authors: 'Li, Sahu, Zaheer, Sanjabi, Talwalkar, Smith', year: '2020', venue: 'MLSys', link: 'https://arxiv.org/abs/1812.06127', note: 'FedProx: a fix for clients that differ.' },
  { id: 'scaffold', title: 'SCAFFOLD: Stochastic Controlled Averaging for Federated Learning', authors: 'Karimireddy, Kale, Mohri, Reddi, Stich, Suresh', year: '2020', venue: 'ICML', link: 'https://arxiv.org/abs/1910.06378', note: 'Client drift, corrected with control variates.' },
  { id: 'open', title: 'Advances and Open Problems in Federated Learning', authors: 'Kairouz, McMahan, et al.', year: '2021', venue: 'Foundations and Trends in ML', link: 'https://arxiv.org/abs/1912.04977', note: 'The survey: use it as a map, not to read end to end.' },
  { id: 'flare', title: 'NVIDIA FLARE: Federated Learning from Simulation to Real-World', authors: 'Roth et al.', year: '2022', venue: 'arXiv', link: 'https://arxiv.org/abs/2210.13291', note: 'The framework your guide mentioned: simulator first, then real sites.' }
];

/* The process. Each stage: what to do, how long, the fields you fill, and when it counts as done. */
export const STAGES = [
  { id: 'frame', name: 'Frame', time: '5 min', do: 'Before reading, write why you are reading it and the one question you want answered. A question turns reading into searching.',
    fields: [['why', 'Why this paper (who suggested it, what for)'], ['question', 'My one question for this paper']] },
  { id: 'pass1', name: 'Pass 1: the shape', time: '10 min', do: 'Title, abstract, introduction, headings, conclusion, a glance at the references. Nothing else. Then answer the five Cs (Keshav, “How to Read a Paper”).',
    fields: [['category', 'Category: what kind of paper (new method, analysis, system, survey)'], ['context', 'Context: which papers it builds on'], ['correct', 'Correctness: do the assumptions look valid'], ['contrib', 'Contributions: the main claims, in a list'], ['clarity', 'Clarity: well written? worth a second pass?']] },
  { id: 'pass2', name: 'Pass 2: the content', time: '45–60 min', do: 'Read it all, skip the proofs. Study every figure and table: axes, error bars, what is compared to what. Mark the references you do not know.',
    fields: [['problem', 'The problem, in one sentence'], ['method', 'The method, in my words'], ['setup', 'Setup: data, number of clients, split (IID / non-IID, α), model, rounds, metric'], ['result', 'The key result, with the number'], ['figure', 'The figure or table that matters most, and what it shows']] },
  { id: 'replicate', name: 'Pass 3: reproduce', time: '2–6 h, over days', do: 'Rebuild it yourself. Simulate first on your laptop, then one change of your own. A number you reproduced is worth ten you read.',
    ticks: [['code', 'Found the code (or wrote the core loop myself)'], ['env', 'Environment runs: pip install, one example job finishes'], ['base', 'Reproduced a baseline (FedAvg, IID)'], ['paper', 'Reproduced one number from the paper, within noise'], ['change', 'Changed one thing (α, clients, local epochs) and measured it']],
    fields: [['codeLink', 'Link to the code I ran'], ['reproduced', 'What I reproduced: paper number vs mine'], ['changed', 'What I changed, and what happened']] },
  { id: 'critique', name: 'Critique', time: '15 min', do: 'Where would it fail? Which assumption is weakest? What would you test next? This is where research ideas come from.',
    fields: [['limits', 'Limitations: assumptions that may not hold'], ['gap', 'The gap I see: an experiment nobody ran']] },
  { id: 'connect', name: 'Connect', time: '10 min', do: 'Place it among the others: the literature matrix below fills itself from your notes. Pick the next paper from its references.',
    fields: [['next', 'Next to read (from its references)'], ['link', 'How it connects to my testbed or the vehicle setup']] },
  { id: 'brief', name: 'Brief your guide', time: '10 min', do: 'One page, assembled from your own notes. Read it aloud once before the meeting; whatever you stumble on, you do not own yet.' }
];
export const FIELDS = STAGES.flatMap(s => (s.fields || []).map(f => f[0]));

const filled = (p, f) => !!(p.f && String(p.f[f] || '').trim());
export function stageDone(p, s) {
  if (s.id === 'brief') return STAGES.slice(0, -1).every(x => stageDone(p, x));
  const fs = (s.fields || []).every(([f]) => filled(p, f)), ts = (s.ticks || []).every(([t]) => p.t && p.t[t]);
  return fs && ts;
}
export const progress = p => STAGES.filter(s => stageDone(p, s)).length;

/** The brief: only your words, empty parts marked as not written. */
export function brief(p, today) {
  const f = k => (p.f && String(p.f[k] || '').trim()) || '_(not written yet)_';
  const ticks = (STAGES.find(s => s.id === 'replicate').ticks).map(([t, l]) => `- [${p.t && p.t[t] ? 'x' : ' '}] ${l}`).join('\n');
  return `# Reading brief: ${p.f.title || 'Untitled'}
${p.f.authors || ''}${p.f.year ? ` (${p.f.year})` : ''}${p.f.venue ? `, ${p.f.venue}` : ''}${p.f.link ? `\n${p.f.link}` : ''}

Prepared ${today}.

**Why I read it:** ${f('why')}
**My question:** ${f('question')}

## The shape (pass 1)
- Category: ${f('category')}
- Context: ${f('context')}
- Contributions: ${f('contrib')}
- Correctness: ${f('correct')}

## What they did (pass 2)
- Problem: ${f('problem')}
- Method: ${f('method')}
- Setup: ${f('setup')}
- Key result: ${f('result')}
- The figure that matters: ${f('figure')}

## What I reproduced
${ticks}
- Code: ${f('codeLink')}
- Reproduced: ${f('reproduced')}
- My change: ${f('changed')}

## Limits, and the gap I see
- Limitations: ${f('limits')}
- Gap: ${f('gap')}

## Next
- Next to read: ${f('next')}
- Connection to my work: ${f('link')}
`;
}

export const MATRIX_COLS = [['problem', 'Problem'], ['method', 'Method'], ['setup', 'Setup'], ['result', 'Result'], ['limits', 'Limits'], ['gap', 'Gap']];

/* ------------------------------------------------------------------ the screen */
export function view(x) {
  const papers = x.papers || [], open = x.ui.paper, topic = x.ui.rtopic || 'federated learning non-IID NVIDIA FLARE';
  const loop = STAGES.map((s, i) => `<li><b>${i + 1} ${h(s.name)}</b><span>${h(s.time)}</span></li>`).join('');
  const starters = STARTERS.filter(s => !papers.some(p => p.f.link === s.link)).map(s => `<li><button type="button" class="linkish" data-act="paper-starter" data-id="${s.id}"><b>${h(s.title)}</b></button><span class="small muted"> ${h(s.authors)}, ${h(s.year)}. ${h(s.note)}</span></li>`).join('');
  return `<div class="page research"><h1 class="page-h">Research desk</h1>
    <div class="row-actions r-to-log"><button type="button" class="btn small" data-act="tab" data-tab="rlog">Research log: every guided session, step by step</button></div>
    <section class="block r-intro"><p>Your guide asked for federated learning research, and NVIDIA FLARE came up. This desk is the process, not the answers: you fill in each step, it lays out the next one, keeps the matrix and writes your brief from your own words.</p>
      <ol class="r-loop">${loop}</ol>
      <p class="small muted">Do pass 1 inside a 10-minute focus session; give pass 2 its own sitting; reproduce over several days. Two papers properly beat ten skimmed.</p></section>

    <section class="block"><header class="block-h"><h2>1. Find papers</h2></header>
      <form class="inline-form" data-form="rtopic"><label class="grow">Topic <input name="topic" value="${h(topic)}" maxlength="120"></label><button class="btn" type="submit">Update links</button></form>
      <ul class="r-find">${FIND(topic).map(([n, u, w]) => `<li><a href="${h(u)}" target="_blank" rel="noopener"><b>${h(n)}</b></a> <span class="small muted">${h(w)}</span></li>`).join('')}</ul>
      ${starters ? `<h3 class="sub-h">Starting list for federated learning</h3><p class="small muted">Tap one to add it with its details filled in. Read in this order.</p><ul class="r-starters">${starters}</ul>` : ''}</section>

    <section class="block"><header class="block-h"><h2>2. Add a paper</h2></header>
      <form class="r-new" data-form="paper"><label>Title <input name="title" required maxlength="300"></label><div class="fgrid"><label>Authors <input name="authors" maxlength="200"></label><label>Year <input name="year" maxlength="4" inputmode="numeric"></label><label>Venue <input name="venue" maxlength="80"></label></div>
        <label>Link <input name="link" type="url" maxlength="300" placeholder="https://arxiv.org/abs/…"></label><label>Why this paper <input name="why" maxlength="300" placeholder="My guide suggested it for…"></label>
        <button class="btn primary" type="submit">Add and start</button></form></section>

    <section class="r-papers" aria-label="Your papers">${papers.length ? papers.map(p => paperCard(p, open === p.id, x)).join('') : '<p class="muted">No papers yet. Add one, or tap FedAvg in the starting list.</p>'}</section>
    ${papers.length ? matrix(papers) : ''}
    ${flare()}</div>`;
}
function paperCard(p, isOpen, x) {
  const n = progress(p), cur = STAGES.find(s => !stageDone(p, s)) || STAGES[STAGES.length - 1];
  const stages = STAGES.map((s, i) => {
    const done = stageDone(p, s);
    const fields = (s.fields || []).map(([f, l]) => `<label class="r-field"><span>${h(l)}</span><textarea data-paper="${h(p.id)}" name="${f}" rows="${['method', 'setup', 'contrib', 'reproduced', 'changed', 'limits', 'gap'].includes(f) ? 3 : 2}" maxlength="3000">${h(p.f[f] || '')}</textarea></label>`).join('');
    const ticks = (s.ticks || []).map(([t, l]) => `<li><label><input type="checkbox" data-paper="${h(p.id)}" data-tick="${t}" name="pt-${h(p.id)}-${t}"${p.t && p.t[t] ? ' checked' : ''}><span>${h(l)}</span></label></li>`).join('');
    const extra = s.id === 'replicate' ? `<p class="small">Reproduce in Flower first (your testbed already uses it), then in NVIDIA FLARE’s simulator. See “Reproducing with NVIDIA FLARE” at the bottom.</p>` : s.id === 'brief' ? `<pre class="r-brief">${h(brief(p, x.today))}</pre><div class="row-actions"><button type="button" class="btn small" data-act="paper-copy" data-id="${h(p.id)}">Copy</button><button type="button" class="btn ghost small" data-act="paper-md" data-id="${h(p.id)}">Download .md</button></div>` : '';
    return `<details class="r-stage${done ? ' done' : ''}" data-key="rs:${h(p.id)}:${s.id}"${s === cur && isOpen ? ' open' : x.dopen && x.dopen.has(`rs:${p.id}:${s.id}`) ? ' open' : ''}><summary><span class="r-num">${done ? '✓' : i + 1}</span><b>${h(s.name)}</b><span class="small muted">${h(s.time)}</span></summary>
      <p class="small">${h(s.do)}</p>${ticks ? `<ul class="j-ticks">${ticks}</ul>` : ''}${fields}${extra}</details>`;
  }).join('');
  const del = x.ui.paperDel === p.id;
  return `<article class="block r-paper" id="paper-${h(p.id)}"><header class="r-paper-h"><div><h3>${p.f.link ? `<a href="${h(p.f.link)}" target="_blank" rel="noopener">${h(p.f.title)}</a>` : h(p.f.title)}</h3><p class="small muted">${h([p.f.authors, p.f.year, p.f.venue].filter(Boolean).join(' · '))}</p></div>
      <span class="count">${n} of ${STAGES.length}</span></header>
    <p class="r-now small"><b>Now:</b> ${h(cur.name)}, ${h(cur.time)}. ${h(cur.do)}</p>
    <div class="r-steps">${STAGES.map((s, i) => `<i class="${stageDone(p, s) ? 'done' : s === cur ? 'cur' : ''}" title="${h(s.name)}"></i>`).join('')}</div>
    ${stages}
    <div class="row-actions"><button type="button" class="btn ghost small" data-act="paper-del" data-id="${h(p.id)}">${del ? 'Tap again to delete' : 'Delete'}</button></div></article>`;
}
function matrix(papers) {
  const cell = (p, k) => { const v = String((p.f && p.f[k]) || '').trim(); return v ? h(v.length > 160 ? v.slice(0, 157) + '…' : v) : '<span class="muted">—</span>'; };
  return `<section class="block"><header class="block-h"><h2>Literature matrix</h2></header><p class="small muted">Built from your pass-2 and critique notes. Read across a column: the gaps between papers are where your own research question is.</p>
    <div class="r-matrix"><table><thead><tr><th>Paper</th>${MATRIX_COLS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${papers.map(p => `<tr><th>${h(p.f.title.length > 60 ? p.f.title.slice(0, 57) + '…' : p.f.title)}${p.f.year ? ` <span class="muted">(${h(p.f.year)})</span>` : ''}</th>${MATRIX_COLS.map(([k]) => `<td>${cell(p, k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
}
function flare() {
  return `<section class="block r-flare"><header class="block-h"><h2>Reproducing with NVIDIA FLARE</h2></header>
    <p class="small">FLARE is NVIDIA’s open-source federated learning SDK (version 2.9 at the end of 2026). Its simulator runs a server and several clients on one laptop, so you can reproduce a paper before touching real sites. It has FedAvg, FedProx, FedOpt and SCAFFOLD built in, and works with Flower, which your testbed already uses.</p>
    <ol class="small r-flare-steps">
      <li>Install it in a fresh environment: <code>python -m pip install nvflare</code></li>
      <li>Get the examples: <a href="https://github.com/NVIDIA/NVFlare/tree/main/examples" target="_blank" rel="noopener">github.com/NVIDIA/NVFlare/examples</a>. Start with <b>hello-pt</b> (FedAvg with PyTorch), then the CIFAR-10 example that splits data with a Dirichlet α.</li>
      <li>Run it in the simulator with two clients, and read the log until you can say what each line means. The current way to start a job is in the docs: <a href="https://nvflare.readthedocs.io/en/main/" target="_blank" rel="noopener">nvflare.readthedocs.io</a>.</li>
      <li>Reproduce one number from a paper (FedAvg at α = 0.5, say), then change one thing: α, the number of clients or local epochs. Write both numbers in the paper’s “Pass 3” fields.</li>
      <li>Only then port your Flower testbed’s client to FLARE’s Client API and compare the two runs.</li>
    </ol>
    <p class="small muted">Docs and versions change: check the What’s New page before you install. The Kaggle T4 you used for the GPU project is enough for CIFAR-10-sized runs.</p></section>`;
}
