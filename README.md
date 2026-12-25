# Coach Concours BF

An open agentic website for candidates preparing Burkina Faso's national civil-service
exams. Entry to the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).

**Live site:** https://coach-concours-bf.zongorene08.workers.dev/
**Agent manifest:** https://coach-concours-bf.zongorene08.workers.dev/agent-manifest.json

## What it does

The page works on its own, without the assistant:

- **Practice**: pick a subject, a topic and a number of questions, answer, and get the
  correction and its explanation. A session panel tracks results by topic.
- **Find an exam**: search a catalogue of 341 exams by title.
- **Revision plan**: exam date and hours per week give the weeks left and the weakest
  topics first.

The assistant at the bottom of the page is a network of three agents that runs in the
visitor's browser, with the visitor's own model key:

| Agent | Role |
|---|---|
| `coach` (front agent) | Asks which exam and when, looks it up, routes to the other two |
| `examinateur` | Draws questions, waits for the answer, has the page grade it, reads the explanation |
| `planificateur` | Turns the session's mistakes into a week-by-week plan |

Five site actions back the agents: `list_subjects`, `find_exam`, `draw_questions` and
`revision_plan` read; `check_answer` grades an answer and updates the session panel.
The correct answer is never sent to the model before the candidate answers: drawing a
question does not return it, and grading happens in the page.

## How it is built

- Follows the Worldwide Agentic Web MVP specification: public `agent-manifest.json`,
  public network file (`coach_concours_bf.network.json`, compiled from
  `coach_concours_bf.hocon`), `links.json`, `agent-mcp.json`, `.well-known/` files.
- Runs on the nsDeploy reference runtime (`site/runtime/`, Apache 2.0, as modified by
  the [agentic-web kit](https://github.com/cognizant-ai-labs/agentic-web)).
- Default model route: Otari. Visitors can also bring their own key.
- No application server. Static files only, hosted on Cloudflare Workers static assets
  (`wrangler.jsonc`). Security headers are in `site/_headers`.
- Question bank: static JSON files by subject in `site/data/` (10,552 questions,
  114 topics). `tools/export_content.py` exports them from the Réussite Concours
  content and drops filler items.

## Run locally

```sh
npx serve site                      # or any static file server
node --test "site/tests/*.test.mjs"  # page and action tests
cd site && node --test coach-logic.test.mjs
```

Deploy: `npx wrangler deploy`.

Conformance (from a clone of the agentic-web kit):

```sh
node conformance/check_site.mjs https://coach-concours-bf.zongorene08.workers.dev/
```

Result on the public URL: **PASS**.

## Content notice

The questions are preparation material written for the Réussite Concours platform, not
official past papers. Official dates, registrations and results are on
[concours.gov.bf](https://www.concours.gov.bf/).

## Licence

Code: Apache License 2.0 (`LICENSE`). The question bank in `site/data/` is content by
René Zongo from Réussite Concours and is not covered by the Apache licence.

Author: René Zongo, Bobo-Dioulasso, Burkina Faso.
