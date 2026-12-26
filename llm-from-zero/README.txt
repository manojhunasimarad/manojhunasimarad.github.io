LLM FROM ZERO — LOCAL LEARNING BUILD 5.6.0

Source: https://github.com/manojhunasimarad/manojhunasimarad.github.io/tree/main/llm-from-zero
Baseline commit: 94c4cb8df1e4408826a520516b5a97593ff69ab4

Node.js 22+ is needed for the studio server; there are no npm dependencies.
Start: node tools/serve.mjs (or START-STUDIO.cmd)
Open: http://127.0.0.1:8765/studio.html
Native practice: node tools/launch-native.mjs --port 8770 (Python 3.10+)
Native practice data: py/data/

Tests: npm test (the checked suite list in package.json, including lesson activities and focus logging)
Native and sync checks: python tools/check-native.py
All reference exercises: python tools/audit-exercises.py
Windows audio: node tools/export-audio.mjs

Daily companion (5.6):
Card 2 resolves explicit lesson activities, then concept/topic activities, then a reflection; unknown IDs fail rather than defaulting to budget. Lessons include a GitHub Flow simulator and a three-step path for using the Student Developer Pack, existing O'Reilly/Udemy access, and source verification to produce tested work.
The Study clock records timer-running time and manually marked interruptions in this browser. It cannot verify attention or control operating-system Do Not Disturb. See AGENTS.md and LEARNING-SYSTEM.md before changing curriculum, resources or focus logging.
studio.html is the mobile-first Today / Map / Build companion; the previous studio is preserved as studio-legacy.html.
The first visit uses same-origin course JSON, browser storage and local files only. It does not need Python, a model or audio.
Progress for the new companion is stored separately in localStorage as lfz-daily-v1. Existing lesson, notebook, ETL,
project and practice stores are preserved. Copy Sync Link uses a validated URL fragment; it does not call a backend.
Optional GitHub sign-in and private-Gist sync are available from Settings. Sync carries learning progress, notes, daily-map choices, saved exercise drafts and practice work across devices. Focus logs, local tutor settings, credentials and model files stay local. A secret Gist is unlisted, not encrypted; keep secrets out of notes and code. Local file/QR backups remain available.

Optional MP3 previews:
  pip install edge-tts
  python generate_audio.py
This optional build-time script sends only the authored lesson scripts to Microsoft's online edge-tts endpoint when you run it.
The live web app never calls that service. Generated audio/ files are ignored by Git and are not precached by the service worker.
For synthesis that stays on-device, use a local Piper or Kokoro installation and produce the same audio/<lesson-id>.mp3 paths.

Optional local model:
The hosted GitHub Pages and mobile pages do not contact a model. Use the local Node Studio only on a personal device; its bridge is loopback-only and requires an explicit user action.

Optional private GPU via SSH tunnel (personal laptop only; allocation required):
The GPU is shared, and the tunnel does not reserve or limit GPU use. Get an administrator-approved slot before asking the model to generate. Do not change the remote Docker container or host configuration.
PowerShell window 1: ssh -N -L 11435:127.0.0.1:11434 YOUR_SSH_ALIAS
PowerShell window 2, from this directory: $env:LFZ_PORT='8766'; $env:LFZ_OLLAMA_PORT='11435'; node tools/serve.mjs
Open http://127.0.0.1:8766/studio.html#build and choose "Check Ollama connection". The laptop server forwards only same-origin model-list and tutor requests through the loopback tunnel; it does not expose the model publicly. Stop the tunnel with Ctrl+C when finished.
For local Ollama instead, omit LFZ_OLLAMA_PORT; the server defaults to 127.0.0.1:11434.

The studio opens without Python. Practice in the static browser version needs its initial Pyodide download; native practice avoids it. Studio search and evidence notes work without a model. Ollama is optional and no model is downloaded automatically. The Node bridge uses only loopback and is not served by GitHub Pages.

Android: copy exported audio files to a media player for background playback. Browser narration can be interrupted by phone locking. Publish the static source files to your Pages course folder before expecting the new studio on the public URL. Audio is separate and should not be pushed as large Git files.

Studio and practice progress retain their separate manual backups. With GitHub sync connected, compatible progress is merged when a page opens and when you leave it; focus logs and machine-specific settings are excluded. Studio can import practice lesson completion as evidence; verified mastery remains a user decision. Imported text documents are session-only.

Preserve upstream and vendor licensing. No new top-level license is asserted. See the external REVIEW.html and START-HERE.html delivered alongside this source for the full review and setup instructions.

Version 4.2.0 adds Today, a 36-topic curriculum, projects, recall, evidence and quiz tests from 325 questions. Learning-plan backups include new quiz scores. Read REVIEW.html for the full 16-section report.

Version 4.3.0 adds a separate section for the e-commerce ETL project (github.com/manojhunasimarad/ETL): the ETL project page (#/etl), 13 Data engineering lessons, 26 exercises in Python and SQLite, 31 quiz questions and 19 topics on the learning map (55 in all). On the ETL page you pick a goal, one step of the project or the whole of it, and see only what it needs: the prerequisite graph is walked backwards from the goal, the walk stops at topics you know (marked, demonstrated in the learning desk, or tested out of by solving the topic's checkpoint exercise), the rest is put in topological order and the longest chain of study hours is marked. The graph rules are in etl-core.mjs and tested in tools/etl.test.mjs.

Version 4.5.0 adds sync across devices and a colour theme switch. Sync keeps the learning plan, Learn & listen notes, daily-map choices, exercise drafts, ETL and project progress, and (from the practice app) exercises and recall in one secret Gist in your own GitHub account. Focus logs, local tutor settings and model files are excluded. Data merges without deleting progress (cloud-sync.mjs, sync-ui.mjs, tested in tools/sync.test.mjs). The theme follows the device by default; the header button switches System, Light and Dark, per device (theme.js).

Version 4.6.0 adds "Download everything for offline" (Your free setup in the studio, Your devices in Settings): the service worker saves the app, all content, Python and NumPy, and the page asks the browser to keep that storage (offline.mjs, downloadAll in sw.js). Voices, exported audio, Open-Deep-ML problems and uploaded papers are listed there with their own steps.

Version 4.7.0 adds the resume projects (content/projects.json, #/projects): the RAG & agentic knowledge assistant, the federated learning testbed and the GPU-accelerated ML pipeline, each with the ETL page's goal-based plan and "check what you know" (now one page over a project spec), 20 topics on the learning map, 20 lessons under Learn, 34 quiz questions and a studio track each. Sync carries their plans and checks. Work mode for sync keeps the GitHub token in session storage only, so a work or shared computer forgets it when the browser closes. Tests: tools/projects.test.mjs.

Version 4.8.0 adds Sign in with GitHub for sync (auth.mjs, auth.html; the helper that holds the OAuth secret is ../auth-worker/worker.js on Cloudflare Workers, set up as in ../auth-worker/README.md). Until it is configured, the sync panel keeps token paste. Sign out revokes the token. Tests: tools/auth.test.mjs.
Version 4.9.0 gives both pages one navigation and adds the Study clock. The header (site-nav.mjs, site.css) has six sections, Today, Learn, Practice, Review, Projects and Progress, each with its own tabs; a gear for setup and settings; search over pages, topics, lessons and exercises (Ctrl+K or /, and g then a letter to jump to a section); and a bottom tab bar on phones. Tabs that open the practice app are marked Py. Both pages share one set of light and dark colours, and the learning map is drawn in theme colours. The two laptop servers now serve theme.js and the sync and offline modules (they did not, so the studio and dark mode broke when started locally); a test checks every file the pages load is served and saved for offline. The Study clock (studio.html#clock, clock-core.mjs, clock.mjs) builds a weekly learn → recall → use timetable from your routine, runs a timer with body breaks and recall prompts that keeps going on every page, and exports the week as a calendar file with alarms or as a list for the phone's Clock app (tools/clock.test.mjs).

Version 4.10.0 adds "What now?" (coach-core.mjs, coach.mjs, tools/coach.test.mjs). When you open the site (after 45 minutes away, with no timer running) a card says what to do at this moment, from your Study clock routine and your learning plan: during a study block, which page to open and the timer plan that fits the minutes left; before a block, how to get ready; at work, that work comes first; in free time, one optional round; in the last hour before sleep, a 10-minute recall or nothing; at night, sleep. One button starts the timer and opens the page. The rule for when to press Start is on the card and on the Study clock: the moment the material is open, not while choosing. While a page is open the site also rings 5 minutes before and at the start of each block, at sleep time, and after 90 seconds on a lesson, topic, exercise or recall page with no timer running. "What now?" in the header reopens the card; both automatic parts can be switched off on the Study clock. Finished rounds are counted (lfz-clock-log) and "Log it on Today" fills in the log form. Today and every topic page have a button that starts the timer with the topic; a second timer asks before replacing the running one.

Version 5.0.0 freezes the site so the time goes into learning. From here on, only fixes and content change: no new features, no redesigns.
- First-visit tour (tour.mjs): a pop-up sequence with a numbered stepper, Back and Next, the arrow keys and a swipe on phones. It shows what each section is for, sets the goal and time, points at the progress bar and "What now?", and ends at the first session. Reopen it from Settings or search.
- Daily start (coach.mjs): "What now?" became three steps: where you are (goal progress, today's five steps, last session's note), do now (the advice and one button that starts the timer and opens the page), finish well. It opens by itself when you come back after 45 minutes, as before.
- Progress bar on every page (rail.mjs, rules in journey-core.mjs, tests in tools/journey.test.mjs): goal progress and hours left, the topic to work on now, the ETL guide's ticks, and today's five steps (plan, learn, use, recall, log), ticked by timer rounds, time on lesson and exercise pages, solved exercises, guide ticks, recall reviews and the session log, or by hand. Known topics now include topics marked known and topics tested out of with exercises, so Today, the bar, the daily start and Progress & reviews agree.
- ETL step guide (etl-guide.mjs, content/etl-guide.json, studio.html#etl): all eleven steps of github.com/manojhunasimarad/ETL with what you learn, commands with where they run, expected output, questions with answers and 88 tick boxes; ticks sync (lfz-etl-guide.json in the gist). The ETL project page links each step to it, and step 11 (LLM enrichment) is on it.
- Today uses two columns on a laptop and the full width on large screens; the old sidebar styles no longer leak into the new columns.
- Fixed: the phone bottom tab bar had zero height in light mode (the theme's --tabbar-h won over the phone rule).

Version 5.1.0 ends the freeze for one feature: the ETL step guide shows one step at a time and unlocks the next only when the current one is proven.
- Growing pipeline map (etl-map.mjs): one picture of the whole pipeline (laptop, sources, Postgres, Spark, gold, dashboard, Kafka, quality gates, tuning, cloud, LLM labels, GPU, Airflow as a bracket around steps 2–5). Finished parts are solid, the part to do now is marked NOW, locked parts are dashed outlines with only their name. A part finished since the last visit pops in. Tap a part to open it. On the All steps page it sits next to one "Do this now" card; finished steps fold into "Done", and only the next two locked steps are listed.
- Proof boxes (etl-proof-core.mjs, etl-proof.mjs, content/etl-proofs.json): 60 of the 88 boxes cannot be ticked by hand. ▶ run + paste: paste what your terminal printed; it must contain the exact lines and numbers a real run prints (the generator is seeded), and hints explain the usual mistakes (wrong --orders, counting rows instead of ids, system Python, Docker not running). ⎇ GitHub: the page reads your public repository at the newest commit of main (STORIES.md gaps, RESULTS.md rows, the pushed "your turn" function, CI green, your laptop on the same commit). Pasted text is never saved, and a paste that contains a key or password is refused and wiped. Unticking a proof box forgets its proof. The repository can be changed for a fork (All steps page).
- Finishing a step shows what it unlocked, with the map.
Tests: tools/proof.test.mjs (real step-1 output from the repository at 671d71d, the other outputs from its print formats).

