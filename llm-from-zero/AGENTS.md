# Agent instructions

Read `README.txt` for setup and `LEARNING-SYSTEM.md` before changing curriculum or external resources.

## Purpose and architecture

LLM From Zero is a local-first, mobile-friendly course that should turn study into explainable, tested work. It is not a feed reader and does not treat time spent, videos watched, stars, course ratings or AI output as proof of mastery.

- `daily.mjs` renders the daily companion; `daily-core.mjs` holds ordering, presentation, quick-check and progress rules.
- `daily-widget-registry.mjs` resolves explicit lesson activity, then concept/topic activity, then reflection. `daily-widgets.mjs` contains rendering and per-mount interaction state.
- `content/lessons.json`, `content/studio.json` and `content/learning-graph.json` define lessons, outcomes and paths. Give every new daily lesson an objective and explicit `widgetId`.
- The Study clock is in `clock-core.mjs` and `clock.mjs`; `coach.mjs` stores its local focus log. Time is timer-running time; interruption markers are manual. Do not claim OS DND control or inferred attention.
- `SyllabusIQ` is a separate project. It can save discovery leads; a lead is not verified research evidence.

## Curriculum and sources

- Every activity must practise its stated objective. Prefer a task, prediction, choice or manipulation; use reflection only when it genuinely fits.
- External material is linked, not copied. Verify the original publisher, author, version/date, lesson fit, prerequisites, runnable exercises and license. Course-provider catalogs and Student Pack offers change; do not promise access from a public link.
- Use GitHub Education's current Pack and Skills pages as official starting points. O'Reilly and Udemy are optional because the learner already has access; do not recommend another paid service without identifying a specific unmet need and asking first.
- Treat papers, official documentation, source code, courses and social posts according to `LEARNING-SYSTEM.md`. A social post, star count, rating or trending label is never sufficient evidence.
- Do not scrape social sites, expose private learning notes, add remote analytics, or copy copyrighted books, videos or course material.

## Validation

Run `npm test` from this directory after content or code changes. Widget coverage tests require every lesson to resolve a registered activity whose task is rendered. Add focused tests for new interaction behavior and state isolation. When changing static assets or content, update `LFZ_CONFIG.build` in `config.js` so installed offline copies refresh; confirm new modules are served and precached.

Preserve unrelated work. Stage and commit only files intended for the change.
