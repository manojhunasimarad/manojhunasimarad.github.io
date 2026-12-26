# Learning system: discover, verify, build

**Reviewed 2026-12-26.** The goal is durable ability to explain, implement and test a skill, not completion of a video playlist. Use this as the decision rule for both the learner and future content editors.

## One learning loop

1. Choose one concrete project question or a small skill gap.
2. Recall what you already know before opening another explanation.
3. Use one primary resource that fits the gap; avoid parallel course browsing.
4. Build a small artifact, run a test or reproduce a claim, and write down the result and its limits.
5. Explain the result without the lesson open, then schedule a later recall.
6. Save the artifact, source and next step in the existing project or learning log.

The daily path supports this with a lesson objective, a hands-on Card 2 activity, a quick check, and project work. Completing a course, installing a tool or accepting a Copilot suggestion is not mastery evidence.

## Use existing learning access first

- **GitHub Education:** check student verification and current benefits at the [Student Developer Pack](https://education.github.com/pack) and [student benefits guide](https://docs.github.com/en/education/about-github-education/github-education-for-students/about-github-education-for-students). The current Pack page lists curated Experiences, including Intro to GitHub, Intro to Open Source, AI Prompting and Technical Writing, and Data Science and Machine Learning. Use the Experience that supports the project you are doing now.
- **GitHub workflow:** the [Intro to GitHub Experience](https://education.github.com/experiences/intro_to_github), [GitHub Skills exercise](https://github.com/skills/introduction-to-github), and [GitHub Flow documentation](https://docs.github.com/en/get-started/using-github/github-flow) provide a verified, beginner-friendly branch/commit/pull-request exercise. Complete it on a small real change and run the repository's tests.
- **Copilot and Codespaces:** the official student guide currently states that verified students can get free Copilot and up to 180 personal Codespaces core-hours per month. Eligibility and allowances can change; check the signed-in account and current billing page. Use Copilot to ask for explanations or test ideas, then inspect and run the result. Use Codespaces for a bounded cloud exercise; use local hardware for experiments that need local data or device measurements.
- **O'Reilly and Udemy:** the learner reports existing access. Use one as optional support for a specific objective, not as another parallel curriculum. A reference-oriented chapter can help with a focused explanation; a structured course can help with a guided sequence. Keep the coding artifact in the learner's repository either way.
- **No extra paid platform is recommended now.** O'Reilly and Udemy course catalogs returned HTTP 403 to anonymous catalog checks on this review date, so no specific title, current availability, quality or subscription terms were independently verified. Open the catalogs while signed in and check the actual course page before choosing; these links are directories, not endorsements: [O'Reilly Learning](https://learning.oreilly.com/) and [Udemy LLM course search](https://www.udemy.com/courses/search/?q=large%20language%20models).

### Choose a course only if it passes this check

Match it to one outcome; check the latest update and exact library/model version; inspect the syllabus, prerequisites and runnable exercises; follow references to official documentation or original research; check repository and dataset licenses; decide in advance what small artifact will prove the work. Course ratings and popularity are weak discovery signals, not quality guarantees. Keep one primary course per gap and stop when the artifact and test are complete.

## Research and social discovery

Use source types for different jobs:

1. **Original evidence:** a paper or preprint, official specification/documentation, dataset record, or maintained source code that supports the claim. Record stable URL/DOI, authors, date/version, method, data, result and limitations.
2. **Guided explanation:** a textbook, course or lecture to understand the evidence and practise the skill. Record the exact chapter/lesson and the implementation task it supports.
3. **Discovery only:** X, Reddit, LinkedIn, Facebook, YouTube, Hacker News, DEV and influencer or academic posts can suggest questions and point to sources. Follow the link to the original before relying on a claim. Followers, stars, votes, shares, recency and "trending" do not establish correctness, impact or reproducibility.

For a research idea, save one source-backed claim, one competing explanation or limitation, and one falsifiable test. Separate source text from your own interpretation, respect content and data licenses, and preserve negative results. SyllabusIQ can save GitHub repositories as **leads**; a lead is not verified evidence. Its license filter means GitHub detected license metadata, not that every file or dataset may be copied. Measured star growth is the delta between snapshots, not an official trend score or a quality ranking.

Do not build a continuously scraped influencer feed. Curate only a small number of resources when they directly support a named lesson objective and have been checked against the original source. The 121-entry creator inventory in `content/resources.json` is mostly an unreviewed pool; only entries explicitly reviewed and selected belong in lessons.

## Focus and sustainable practice

Before a timer round, pick one visible next action, close or silence notifications, and enable operating-system DND manually if appropriate. A 25/5 or 50/10 rhythm is a starting option, not a universal optimum; adjust to the work and take movement/eye breaks. Keep the phone out of reach for a coding block. Afterward, log interruptions honestly and review patterns weekly rather than optimizing for a streak.

The focus log is local to this browser and measures time the timer ran. Pausing during a work phase records a manual interruption; it cannot detect every distraction or prove attention, and it cannot toggle system DND. Do not add hidden-tab surveillance or send study logs to a service.
