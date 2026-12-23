// Journey: one main timeline for learning, building and showcasing, and a map of how every idea connects.
//
// The ideas, their prerequisites and the projects come from LLM From Zero's own content
// (/llm-from-zero/content/learning-graph.json, projects.json, roles.json), and progress from its own saved
// state (lfz-learning-v1: a topic is "demonstrated" once you wrote an explanation and evidence there).
// Dinachari only reads those. Its own records are the build and showcase ticks, 'jtick:<build>:<b|s><i>'
// in day.v1, so they sync like everything else.
//
// Pure functions below (model, layout, closures) take the data as arguments, so the tests can run them.

export const SRC = {
  graph: '/llm-from-zero/content/learning-graph.json',
  projects: '/llm-from-zero/content/projects.json',
  roles: '/llm-from-zero/content/roles.json'
};
export const topicHref = id => '/llm-from-zero/studio.html#topic/' + encodeURIComponent(id);

/* ------------------------------------------------------------------ lanes on the map */
export const LANES = [
  { group: 'Foundations', short: 'Foundations', k: 'f' },
  { group: 'Language & transformers', short: 'Language', k: 'l' },
  { group: 'Applications', short: 'AI apps', k: 'a' },
  { group: 'RAG project', short: 'RAG', k: 'r' },
  { group: 'Model building', short: 'Models', k: 'm' },
  { group: 'Systems', short: 'Systems', k: 's' },
  { group: 'Federated learning project', short: 'Federated', k: 'fl' },
  { group: 'GPU ML project', short: 'GPU', k: 'g' },
  { group: 'Data engineering', short: 'Data eng', k: 'd' }
];
const LANE_OF = Object.fromEntries(LANES.map((l, i) => [l.group, i]));
export const laneKey = group => (LANES[LANE_OF[group]] || LANES[0]).k;

const SHORT = {
  'word2vec': 'Word2Vec', 'de-sql': 'SQL basics', 'de-kafka': 'Kafka', 'flp-fedavg': 'FedAvg', 'gp-cuml': 'RAPIDS cuML',
  'gp-speedup': 'Honest speedups', 'gp-cuda-logreg': 'CUDA logistic reg.', 'gp-metrics': 'Stratified metrics', 'gp-pipeline': 'Leak-free pipeline',
  'rp-serving': 'FastAPI serving', 'rp-eval': 'Retrieval eval', 'rp-react': 'ReAct agent', 'rp-grounded': 'Grounded answers',
  'rp-vectorsearch': 'Vector search', 'rp-chunking': 'Chunking', 'flp-flower': 'Flower', 'flp-grpc': 'gRPC fleet',
  'flp-containers': 'Mixed fleet', 'flp-ros2': 'ROS2 features', 'flp-noniid': 'Non-IID clients', 'de-postgres': 'Load Postgres',
  'de-cleaning': 'Bronze → silver', 'de-dimensional': 'Star schema, SCD2', 'de-quality': 'Quality as code', 'de-dashboard': 'Dashboard',
  'de-spark-tuning': 'Spark tuning', 'de-sql-tuning': 'Indexes, plans', 'de-orchestration': 'Airflow', 'de-streaming': 'Streaming',
  'de-cloud': 'Databricks, Snowflake', 'de-modeling': 'Keys, grain, NF', 'de-profiling': 'Profiling', 'de-docker': 'Docker',
  'de-sql-windows': 'Window functions', 'de-analytics': 'Analytics SQL', 'de-spark': 'Spark', 'de-capstone': 'ETL capstone',
  'rp-capstone': 'RAG capstone', 'flp-capstone': 'FL capstone', 'gp-capstone': 'GPU capstone', 'multiagent': 'Multi-agent, MCP',
  'alignment': 'RLHF, alignment', 'llm-use': 'Use a local LLM', 'safety': 'Safety, privacy', 'evaluation': 'Evaluation sets',
  'rag': 'RAG, keyword', 'hybrid': 'Hybrid retrieval', 'pretraining': 'Pretrain tiny LM', 'finetuning': 'Fine-tuning, LoRA',
  'edge': 'Laptop, Pi delivery', 'optimization': 'Inference speed', 'scaling': 'Scaling laws', 'distributed': 'Distributed training',
  'quantization': 'Quantization', 'neural': 'Neural networks', 'supervised': 'Supervised ML', 'unsupervised': 'Unsupervised ML',
  'pytorch': 'PyTorch', 'tensorflow': 'TensorFlow', 'git': 'Git', 'linux': 'Linux, terminal', 'python': 'Python',
  'statistics': 'Statistics', 'calculus': 'Calculus', 'linear': 'Linear algebra', 'text': 'Text processing', 'embeddings': 'Embeddings',
  'attention': 'Attention', 'multihead': 'Multi-head', 'position': 'Positions', 'transformer': 'Transformer', 'agents': 'Agents',
  'tokenization': 'Tokenization', 'probability': 'Probability', 'rl': 'Reinforcement learning'
};
export const short = n => SHORT[n.id] || (n.title.length > 20 ? n.title.slice(0, 19) + '…' : n.title);

/* ------------------------------------------------------------------ what you already know
   Prior knowledge from Manoj's own work, tied to the ideas it makes easier. New ideas stick when they
   hang on something you already understand, so the map shows these as bridges. */
export const BRIDGES = {
  linux: 'Years of Linux and QNX bring-up at LTTS and KPIT. You already live in a shell; prove it and move on.',
  git: 'KPIT’s CI/CD pipelines ran on Git. Reproducible work is the same habit with notebooks and data.',
  'de-docker': 'You ran Linux, Android and QNX side by side on a Xen and a QNX hypervisor. A container is the light version of that isolation.',
  'de-kafka': 'IEEE 1722 / AVTP at KPIT: ordered, timestamped packets on a stream. Kafka is a durable, replayable log of exactly that.',
  'de-streaming': 'Audio and video streams in SA8295 bring-up arrive late and out of order too. Watermarks are how a data stream decides when to stop waiting.',
  'de-cloud': 'You deployed on AWS with CI/CD at KPIT. Databricks and Snowflake are managed compute and storage on the same clouds.',
  'de-orchestration': 'A build pipeline is a graph of jobs that wait on each other. Airflow is that graph for data, with retries and schedules.',
  'de-spark-tuning': 'With Incredibuild you cut an EC2 build from 24+ hours to 3 by spreading work over machines. Spark tuning is the same fight: split work evenly, move little data.',
  distributed: 'The 24 h → 3 h build at LTTS was distributed work with a network cost. Data and model parallel training trade compute for communication the same way.',
  optimization: 'Profiling a slow build before fixing it is the same move as profiling inference before you quantize or batch.',
  'flp-ros2': 'ROS2 at KPIT and on the Qualcomm board: you know topics and QoS. Here they become training features.',
  'flp-grpc': 'AUTOSAR Adaptive is service-oriented: one process calls another over the network. gRPC is that, with a schema.',
  'flp-containers': 'Raspberry Pi plus x86 machines at KPIT is already a mixed-architecture fleet.',
  edge: 'You brought up ADAS, audio and display on a Qualcomm SA8295. Running a model on a Pi or a phone is the same discipline: memory, latency, the target board.',
  quantization: 'On an automotive SoC every megabyte and millisecond is budgeted. Quantization is how a model fits that budget.',
  'de-profiling': 'Telemetry ingestion at KPIT: you checked what arrived before trusting it. Profiling writes that check down.',
  'de-quality': 'Your Philips work on data-quality and mismatch checks is this topic, done in production.',
  probability: 'Dalal Dojo trades are bets with odds. Expected value and variance are the language for them.',
  statistics: 'Every paper-trade P&L in Dalal Dojo is a noisy measurement. Statistics tells you whether a strategy or a model really got better.',
  'de-sql-windows': 'A moving average on a trading chart is a window function: the same row, looking at its neighbours.',
  'de-modeling': 'Your Kitchen app already has grain: one row per meal, per day. Keys and normal forms make that explicit.',
  'de-dimensional': 'Kitchen again: cooked dishes are facts; days, recipes and ingredients are dimensions.',
  'gp-cuda-logreg': 'The MTech parallel processing course is where threads, blocks and memory coalescing came from.',
  linear: 'The MTech maths you chose the program for. Vectors and matrices are the shapes every model is made of.',
  calculus: 'MTech maths again: gradients are just “which way is downhill”, computed for every weight.',
  rl: 'Your main target role is robotics and edge AI. RL is how a robot learns a policy, and ROS2 is how it ships.'
};

/* ------------------------------------------------------------------ what you built, and what shows it */
export const BUILDS = [
  { id: 'etl', title: 'E-commerce ETL pipeline', target: 'de-capstone', repo: 'https://github.com/manojhunasimarad/ETL', when: 'Nov 2026', deck: true,
    pitch: 'Batch and streaming: source files to a tested star schema, a dashboard, Airflow and a Kafka stream.',
    build: ['Run the whole pipeline in Docker from a clean clone', 'Rebuild one step yourself (SCD Type 2 is a good one) without looking'],
    show: ['Every resume number is a row of RESULTS.md: data, command, machine, date', 'A two-minute story per step, said out loud (STORIES.md)'] },
  { id: 'rag', title: 'RAG assistant over in-vehicle docs', target: 'rp-capstone', repo: 'https://github.com/manojhunasimarad/auto-rag-assistant', when: 'Nov 2026',
    pitch: 'Chunking, exact vector search, grounded answers with citations, a ReAct agent and FastAPI.',
    build: ['Run build_index, eval_retrieval and the API end to end', 'Rewrite the chunker and the cosine search yourself, tests passing'],
    show: ['README opens with a three-sentence pitch and the hit rate and MRR', 'One honest limitation, in your own words'] },
  { id: 'fl', title: 'Federated testbed for vehicle clients', target: 'flp-capstone', repo: null, privateRepo: 'automotive-fl', when: 'Oct 2026',
    pitch: 'FedAvg with Flower over gRPC, three different vehicle clients, features from ROS2 topics.',
    build: ['Replace the fixed evaluate with a held-out split', 'Run 5 rounds on 3 clients; record loss and accuracy per round'],
    show: ['A public write-up or demo video (the repo is private)', 'Say what is still synthetic, next to the numbers'] },
  { id: 'gpu', title: 'GPU ML pipeline (heart disease)', target: 'gp-capstone', repo: 'https://github.com/manojhunasimarad/heart-disease-gpu', when: 'Dec 2025',
    pitch: 'A leak-free CPU baseline, the same data on cuML, and logistic regression as hand-written CUDA kernels.',
    build: ['Rerun CPU and GPU on a T4 with warm-ups and repeats', 'Write the CUDA logistic-regression kernel again from memory'],
    show: ['A timing table with repeats, limits written beside it', 'Explain the speedup with Amdahl’s law in one minute'] },
  { id: 'tiny', title: 'A tiny language model you can explain', target: 'pretraining', repo: null, when: 'Next',
    pitch: 'Not built yet: a deliberately small decoder, trained and explained shape by shape.',
    build: ['Train a small decoder; save its settings and checkpoint', 'Plot held-out loss against training loss'],
    show: ['Document the tokenizer, tensor shapes and causal mask', 'Publish the notebook with a one-page write-up'] }
];

/* Where it can lead: role id (roles.json) → the ideas that role leans on hardest. */
export const ROLE_TARGETS = {
  robotics: ['rl', 'edge', 'quantization', 'flp-ros2', 'pytorch'],
  llm: ['agents', 'multiagent', 'finetuning', 'hybrid', 'rp-capstone'],
  rl: ['rl', 'alignment', 'pytorch'],
  fl: ['flp-capstone', 'safety', 'distributed'],
  ds: ['supervised', 'statistics', 'evaluation', 'de-analytics', 'gp-capstone'],
  mlops: ['de-orchestration', 'de-cloud', 'rp-serving', 'optimization', 'de-capstone']
};

/* The story so far. Dates are the ones you gave; built projects use the repo's last update. */
export const PAST = [
  { when: '2021', title: 'LTTS: from intern to engineer', text: 'AUTOSAR Adaptive bring-up on a Renesas H3 board, then the Qualcomm SA8295 for Marelli: drivers, display, audio, video, ADAS, Alexa, and a QNX hypervisor running Linux, ROS2 and Android.', ties: ['linux', 'edge', 'flp-ros2', 'quantization'] },
  { when: 'LTTS', title: 'A 24-hour build down to 3', text: 'You worked with the Incredibuild team to spread an AWS EC2 build over machines. Two annual awards in two years.', ties: ['distributed', 'de-orchestration', 'de-spark-tuning'] },
  { when: '2024–25', title: 'KPIT: streams, hypervisors and the cloud', text: 'IEEE 1722 / AVTP packet streams, Xen, QNX, ROS2 and AUTOSAR Adaptive, deployed on AWS with CI/CD. Top customer satisfaction four quarters running.', ties: ['de-kafka', 'de-streaming', 'de-docker', 'de-cloud', 'git'] },
  { when: '2025', title: 'Back to learn: MTech at NITK', text: 'You left a good job for the maths, the intuition behind ML and deep learning, generative AI and parallel processing.', ties: ['linear', 'calculus', 'neural', 'gp-cuda-logreg'] }
];

/* ------------------------------------------------------------------ loading */
let cache = null, loading = null;
export const loaded = () => cache;
export function load(fetchFn = globalThis.fetch) {
  if (cache) return Promise.resolve(cache);
  if (!loading) loading = Promise.all([SRC.graph, SRC.projects, SRC.roles].map(u => fetchFn(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); })))
    .then(([graph, projects, roles]) => (cache = { graph, projects: projects.projects || [], roles: roles.roles || [] }))
    .catch(e => { loading = null; throw e; });
  return loading;
}
export function readProgress(store = globalThis.localStorage) {
  try { const s = JSON.parse(store.getItem('lfz-learning-v1')) || {}; return { topics: s.topics || {}, projects: s.projects || {} }; }
  catch { return { topics: {}, projects: {} }; }
}

/* ------------------------------------------------------------------ the graph */
export function index(nodes) {
  const byId = new Map(nodes.map(n => [n.id, n])), kids = new Map(nodes.map(n => [n.id, []]));
  for (const n of nodes) for (const p of n.needs) if (kids.has(p)) kids.get(p).push(n.id);
  return { byId, kids };
}
function walk(start, next) {
  const seen = new Set(), stack = [...start];
  while (stack.length) { const id = stack.pop(); for (const m of next(id) || []) if (!seen.has(m)) { seen.add(m); stack.push(m); } }
  return seen;
}
export const ancestors = (ix, id) => walk([id], i => (ix.byId.get(i) || {}).needs);
export const descendants = (ix, id) => walk([id], i => ix.kids.get(i));
/** Everything you need to reach the targets, targets included. */
export const closure = (ix, targets) => { const s = new Set(targets.filter(t => ix.byId.has(t))); for (const t of [...s]) for (const a of ancestors(ix, t)) s.add(a); return s; };

export function depths(nodes, ix) {
  const d = new Map();
  const of = id => { if (d.has(id)) return d.get(id); d.set(id, 0); const n = ix.byId.get(id); const v = n && n.needs.length ? 1 + Math.max(...n.needs.filter(p => ix.byId.has(p)).map(of)) : 0; d.set(id, v); return v; };
  nodes.forEach(n => of(n.id));
  return d;
}
/** Columns by depth; rows ordered by lane, then pulled towards their parents (two barycentre sweeps). */
export function layout(nodes, ix, { colW = 172, rowH = 44, pad = 28 } = {}) {
  const d = depths(nodes, ix), cols = [];
  for (const n of nodes) (cols[d.get(n.id)] ||= []).push(n);
  cols.forEach(c => c.sort((a, b) => (LANE_OF[a.group] ?? 9) - (LANE_OF[b.group] ?? 9)));
  const row = new Map();
  const place = () => cols.forEach(c => c.forEach((n, i) => row.set(n.id, i - (c.length - 1) / 2)));
  place();
  for (let sweep = 0; sweep < 2; sweep++) {
    for (let ci = 1; ci < cols.length; ci++) {
      const bc = n => { const ps = n.needs.filter(p => row.has(p)); return ps.length ? ps.reduce((s, p) => s + row.get(p), 0) / ps.length : row.get(n.id); };
      cols[ci].sort((a, b) => bc(a) - bc(b) || (LANE_OF[a.group] ?? 9) - (LANE_OF[b.group] ?? 9));
      cols[ci].forEach((n, i) => row.set(n.id, i - (cols[ci].length - 1) / 2));
    }
  }
  const maxRows = Math.max(...cols.map(c => c.length));
  const pos = new Map();
  cols.forEach((c, ci) => c.forEach(n => pos.set(n.id, { x: pad + 12 + ci * colW, y: pad + ((maxRows - 1) / 2 + row.get(n.id)) * rowH, depth: ci })));
  return { pos, width: pad * 2 + (cols.length - 1) * colW + 150, height: pad * 2 + (maxRows - 1) * rowH, depth: d };
}

/* ------------------------------------------------------------------ the model the screen draws */
const statusOf = (topics, n, done) => done.has(n.id) ? 'done' : (topics[n.id] || {}).status === 'learning' ? 'learning' : n.needs.every(p => done.has(p)) ? 'ready' : 'locked';

export function model(data, prog, { today, ticks = new Set(), focus = null, track = 'all' } = {}) {
  const nodes = data.graph.nodes, ix = index(nodes), topics = prog.topics || {};
  const done = new Set(nodes.filter(n => (topics[n.id] || {}).status === 'demonstrated').map(n => n.id));
  const status = new Map(nodes.map(n => [n.id, statusOf(topics, n, done)]));
  const unlockCount = new Map(nodes.map(n => [n.id, descendants(ix, n.id).size]));
  const due = nodes.filter(n => topics[n.id] && topics[n.id].due && topics[n.id].due <= today);

  // The next idea: one you started; else the ready idea that opens the most doors, the shorter one first.
  const learning = nodes.filter(n => status.get(n.id) === 'learning').sort((a, b) => (topics[b.id].updated || 0) - (topics[a.id].updated || 0));
  const ready = nodes.filter(n => status.get(n.id) === 'ready').sort((a, b) => unlockCount.get(b.id) - unlockCount.get(a.id) || a.hours - b.hours);
  const next = learning[0] || ready[0] || null;
  const why = next ? whyNext(ix, next, status.get(next.id), unlockCount.get(next.id)) : 'Every idea on the map is proven. Teach one: it is the best test there is.';
  const quick = ready.filter(n => BRIDGES[n.id] && n !== next).slice(0, 4);

  const tr = (data.graph.tracks || []).find(t => t.id === track);
  const visible = !tr || track === 'all' ? null : closure(ix, tr.targets);
  const f = focus && ix.byId.has(focus) ? focus : null;
  const ups = f ? ancestors(ix, f) : new Set(), downs = f ? descendants(ix, f) : new Set();

  const builds = BUILDS.map(b => {
    const need = closure(ix, [b.target]), got = [...need].filter(id => done.has(id)).length;
    const nextIdea = [...need].map(id => ix.byId.get(id)).filter(n => status.get(n.id) === 'learning' || status.get(n.id) === 'ready').sort((a, z) => (status.get(a.id) === 'learning' ? -1 : 0) - (status.get(z.id) === 'learning' ? -1 : 0) || unlockCount.get(z.id) - unlockCount.get(a.id))[0] || null;
    const bt = b.build.map((_, i) => ticks.has(`${b.id}:b${i}`)), st = b.show.map((_, i) => ticks.has(`${b.id}:s${i}`));
    return { ...b, learn: { got, of: need.size }, nextIdea, bt, st, proven: done.has(b.target) };
  });
  const sum = (arr, k) => arr.reduce((s, b) => s + b[k].filter(Boolean).length, 0), cnt = (arr, k) => arr.reduce((s, b) => s + b[k].length, 0);
  const stages = { learn: { got: done.size, of: nodes.length }, build: { got: sum(builds, 'bt'), of: cnt(builds, 'bt') }, show: { got: sum(builds, 'st'), of: cnt(builds, 'st') } };

  const roles = (data.roles || []).map(r => {
    const need = closure(ix, ROLE_TARGETS[r.id] || []), got = [...need].filter(id => done.has(id)).length;
    const step = [...need].map(id => ix.byId.get(id)).filter(n => status.get(n.id) === 'ready' || status.get(n.id) === 'learning').sort((a, z) => unlockCount.get(z.id) - unlockCount.get(a.id))[0] || null;
    return { ...r, got, of: need.size, step };
  }).sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0));

  const capsDone = builds.filter(b => b.proven).length, shownAll = builds.filter(b => b.st.every(Boolean)).length;
  const chapter = capsDone === 0 ? { n: 3, name: 'Prove what you built' } : shownAll < 3 ? { n: 4, name: 'Build what comes next' } : { n: 5, name: 'Show it and land the role' };

  return { nodes, ix, status, done, unlockCount, due, next, why, quick, ready, learning, visible, focus: f, ups, downs, builds, stages, roles, chapter, track: tr ? tr.id : 'all', tracks: data.graph.tracks || [] };
}

function whyNext(ix, n, st, unlocks) {
  const kids = (ix.kids.get(n.id) || []).map(id => short(ix.byId.get(id))).slice(0, 2);
  const opens = unlocks ? `It opens the way to ${unlocks} idea${unlocks > 1 ? 's' : ''}${kids.length ? ', starting with ' + kids.join(' and ') : ''}.` : 'Nothing depends on it, so it is a good one to finish a thread with.';
  if (st === 'learning') return `You already started it. ${opens}`;
  return `${n.needs.length ? 'Everything it builds on is proven. ' : 'It needs nothing first. '}${opens}`;
}
