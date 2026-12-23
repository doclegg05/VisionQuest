# External learning platforms, open content and standards for a course hub

Research date: 2026-12-18. Scope: how a small workforce program can give adult students one place to reach their courses, and what open source and open standards exist to build it.

## Summary and recommendation

- Most of the 11 outside platforms the program uses sell to K-12 districts and colleges. Their SSO and rostering run through Clever, ClassLink, SAML or LTI, all of which assume an institution with a roster system. A small program is not that institution (F1, F2).
- Only two platforms showed vendor documentation for a standard we could use: GMetrix supports LTI 1.3 and LTI 1.1 with score sync; Edgenuity lists SAML, LTI, Google and Clever SSO plus a paid-engineering API. For the other nine, no vendor page was found. Each is unverified until a vendor conversation (F1).
- LTI 1.3 requires the portal to act as the LMS (the "platform"). No Node or TypeScript library for the platform side was found. Existing libraries (ltijs and others) implement only the tool side (F5).
- Realistic result for now: a launcher with deep links, saved-login help, and a proof-of-progress step that the instructor confirms. True SSO is a per-vendor bonus, not the foundation (F3).
- Kolibri (MIT, offline-first, v0.19.5 on 2026-07-13) is the strongest open option for content the program can host itself. Its LTI or xAPI support could not be confirmed (F9).
- Recommended shape: build a thin launcher and progress ledger inside the portal; adopt Kolibri as an optional local content server; adopt Open Badges 3.0 for credentials the portal issues; use xAPI with an open source LRS only if a second source of activity data appears; do not embed a full LMS (Moodle, Open edX, Canvas). Evidence for AI tutors in adult basic education is weak and mostly vendor-reported (F13).

## Findings

### Part 1. The outside platforms

The program's own platform list (`src/lib/spokes/platforms.ts`) names 11: GMetrix and LearnKey, Edgenuity, Khan Academy, Aztec PLUS, Essential Education, Burlington English, USA Learns, CSM Learn, Through the Customer's Eyes (SkillPath), Bring Your A Game, and WV Tourism Works. The repo also lists Certiport as the exam and voucher channel for GMetrix.

**F1. Vendor capability table.** "Not found" means my searches returned no vendor page, not that the feature is absent.

| Platform | SSO / rostering | LTI | API or reporting | Deep links | Source |
|---|---|---|---|---|---|
| GMetrix (Certiport) | Launch works through LTI | LTI 1.3 recommended; LTI 1.1 legacy. Tested on Blackboard, Canvas, Brightspace, Moodle, Schoology | Scores sync to the LMS; no REST API found | Not stated | GMetrix LTI 1.3 article (modified 2026-08-13) |
| Edgenuity (Imagine Learning) | SAML, LDAP, ADFS, Google, Clever; ClassLink via OneRoster 1.1 or SFTP. Every SSO option needs a nightly roster import | Listed in SSO types | Imagine Edgenuity API (create users, enroll, return grades); needs engineering by the customer | Not found | Imagine Learning technical requirements; help center |
| Khan Academy | Clever or ClassLink rostering required for district partnerships (250 license minimum, US districts); Clever Instant Login | Not found | No public API found; Khan Academy forum threads describe API decommissioning (secondary) | Standard web links | Khan Academy support pages |
| Essential Education | Own accounts; bulk spreadsheet upload; SSO documented only for a partner product (MindPlay) | Not found | Study Time exports to spreadsheet. LACES can import Essential Education out-of-class hours, matched on email, first and last name | Not found | Essential Education help; LACES integration page |
| Aztec PLUS | Not found | Not found | Not found | Not found | No vendor page found |
| Burlington English | Not found | Not found | Not found | Not found | Only a state adult-ed list mentions it |
| USA Learns | Free; asks users to register | Not found | Not found | Public site links | USA Learns pages |
| CSM Learn, SkillPath course, Bring Your A Game, WV Tourism Works | Not found | Not found | Not found | Not found | Not searched beyond the repo's own entries |

Northstar Digital Literacy (not on the program's list but a likely addition) publishes a location agreement, not an API. Test taker data (names, emails, scores) belongs to the location under a limited license, and no LTI or export documentation was found.

**F2. SSO and rostering assume an institution.** Clever, ClassLink and OneRoster feeds come from a school's student information system. Edgenuity says every SSO option needs a nightly import. Khan Academy requires Clever or ClassLink. A WV adult education program with a few classrooms would have to run a roster feed of its own to use them. Whether the state adult education office or the program's host school could supply one is unknown.

**F3. What a small program can realistically get.** Ranked by effort and certainty:

1. **Manual launcher plus proof upload.** Works with all 11 platforms today. Student taps a card, signs in on the vendor site, returns, and attaches a certificate image, score screenshot or exported report. The instructor confirms. No vendor cooperation needed.
2. **Deep links plus saved-login help.** Direct links to a course or login page, and a private note of the student's username (never the password) or a reminder of how the login was set up. Needs only public URLs.
3. **LTI 1.3 launch with score return** for GMetrix, and possibly Edgenuity. Requires the portal to be the LTI platform (F5) and a vendor-side registration.
4. **True SSO** (SAML or OIDC) is available only where the vendor offers it to a non-district customer. Unknown for 9 of 11.

### Part 2. Standards and libraries

**F4. Standards status, 2026.**

| Standard | Status | What it gives this project | Open source implementations found |
|---|---|---|---|
| LTI 1.3 and LTI Advantage (1EdTech) | Current. Core launch plus Assignment and Grade Services, Names and Role Provisioning, Deep Linking | Launch a vendor tool and receive scores | ltijs (Apache-2.0, tool side only, last push 2026-12-11); @lti-tool/core (tool side); NP.Lti13Platform (.NET, platform side) |
| OneRoster 1.2 (1EdTech) | Active. 1.0 deprecated July 2021. Ed-Fi OneRoster service certified for 1.2 Rostering Core on 2026-05-13; Ednition certified 2026-06-18 | Send roster and class lists to vendors that accept them | Ed-Fi ODS/API 7.3.2 includes a native OneRoster API (per Ed-Fi post). No Node library found |
| xAPI 2.0 | IEEE 9274.1.1-2023 | Activity statements from any source | Yet Analytics lrsql (Apache-2.0, v0.9.13, 2026-11-14); Ralph (openfun, v6.1.0, 2026-12-08); Learning Locker CE (GPL-3.0, last push 2024-05-30) |
| cmi5 | Not yet an IEEE standard; ADL working with IEEE LTSC. One source says the xAPI Profile standard (P9274.2.1) is still in progress and that ADL's Profile Server closed in November 2025 (secondary, partly unverified) | Launch and track packaged content in a defined way | No open source player found |
| Caliper (1EdTech) | Not researched beyond name | Similar role to xAPI, more K-12 | Not verified |
| Open Badges 3.0 and CLR 2.0 (1EdTech) | OB 3.0 Implementation Guide v2.0 dated April 2025; CLR 2.0 released March 2025; 1EdTech runs conformance testing | Portable, verifiable credentials for completed courses and certifications | phil/open-badges (PHP, JWT and Data Integrity proofs, self-reported); offset-smoker/edu-standards (PHP, self-reported pass of 1EdTech's validator on 2026-10-14). No TypeScript issuer or wallet found |
| CASE 1.1 | Finalized January 2025; JSON and REST | Exchange competency frameworks | Credential Engine's open source CaSS and Credential Registry tools |
| CTDL (Credential Engine) | Linked-data vocabulary for credentials, competencies, pathways | Describe SPOKES certifications as open data | Credential Engine tooling |

**F5. The portal would be the LTI platform, and no ready Node library exists for that.** LTI has two sides: the tool (the vendor) and the platform (the LMS that launches it). The portal would be the platform. Every JavaScript or TypeScript LTI library found implements only the tool. A platform needs a signing key set, an OIDC login initiation endpoint, a launch JWT builder, and grade service endpoints. The one platform-side library found was written for .NET. Building it on a general JOSE library is feasible but is new code, and each vendor still has to register the portal. This is my inference from search results; confirm by reading each library's README before deciding.

**F6. Learning record stores.** Compare only if the portal needs one.

| LRS | License | Latest release or activity | Notes |
|---|---|---|---|
| Yet Analytics lrsql | Apache-2.0 | v0.9.13, 2026-11-14 | Clojure, SQL backends including Postgres. Fits the existing database |
| Ralph (openfun) | Per its repo; license not verified | v6.1.0, 2026-12-08 | Chosen by the Open edX analytics project (Aspects) |
| Learning Locker CE | GPL-3.0 | Last push 2024-05-30 | Open edX decision record says it does not seem supported. Avoid |

No source directly tested xAPI 2.0 conformance for any of the three. Check the ADL conformant LRS registry before choosing. The portal has no source of xAPI statements today, since the 11 vendors were not found to emit them. An LRS adds a service for no data. Defer it.

**F7. Open Badges 3.0 is the standard worth adopting first.** The portal already tracks certifications with instructor verification. Issuing an Open Badges 3.0 credential when an instructor confirms a certification gives the student a portable record for résumés and employers. The public 1EdTech validator can test the output. The libraries found are PHP, so a TypeScript implementation would use the W3C Verifiable Credentials data model directly. Cost and hosting of the signing key are open questions (D2).

### Part 3. Open source learning platforms

**F8. Platform comparison.** Facts are from GitHub API pages fetched 2026-12-18 unless noted.

| Platform | License | Latest activity | Offline | Phone | Adult basic ed and workforce content | Verdict |
|---|---|---|---|---|---|---|
| Moodle | GPL-3.0 | v5.3.2 tag; 5.2 released 2026-04-20; last push 2026-12-15 | No | Official app (not checked in 2026) | Large community content, no program-ready ABE set found | Integrate only if a host school already runs it |
| Open edX | AGPL-3.0 | Last push 2026-12-18; Ulmo (Jan 2026) and Verawood (June 2026) both named; which is current is unverified | No | Mobile apps | Few ABE courses found | Leave alone: heavy to run |
| Canvas LMS | AGPL-3.0 | Last push 2026-11-10 | No | App is vendor-run | None found | Leave alone |
| Frappe LMS | AGPL-3.0 | v16.8.0, 2026-12-16 | No | Web | None found | Possible, but a second app stack to run |
| LearnHouse | AGPL-3.0 | Last push 2026-12-18; 2,554 stars | No | Web | None found | Young; watch |
| ClassroomIO | AGPL-3.0 | Last push 2026-12-18 | No | Web | Now describes itself as a "customer education platform" | Leave alone: scope has shifted away from learners |
| CourseLit | AGPL-3.0 | Last push 2026-12-18 | No | Web | Sells courses via branded site | Leave alone |
| ILIAS | GPL-3.0 | Last push 2026-12-18 | No | Web | Higher-ed focus | Leave alone |
| Chamilo | Not checked | Not checked | Unknown | Unknown | Unknown | Not evaluated |
| Kolibri | MIT | v0.19.5, 2026-07-13; last push 2026-12-17; 1,211 stars | Yes, built for it | Android app (Android 8+), browser clients | Mixed library; GED and ABE channels not found in search | Best fit if the program wants hosted content |
| Oppia | Apache-2.0 | Last push 2026-12-18; 7,060 stars | No | Web | Math and literacy for young learners | Leave alone |
| H5P | Core is MIT; Lumi's Node server library is GPL-3.0-or-later | Not dated | No | Web | Interactive exercises, authoring only | Consider for custom exercises; check licence first |

AGPL matters: running a modified AGPL service for others obliges publishing the changes, and embedding it deeply into the portal would pull the portal toward AGPL. The portal's own licence is not stated in the files I read.

**F9. Kolibri.** MIT-licensed. The server needs about 1 GB RAM on Linux (2 GB on Windows), roughly an Intel Core 3 class CPU, and storage sized to the channels imported. A Raspberry Pi is reported to work for under 30 computers. Internet is needed only to install and import. Learning Equality's FAQ says its library includes Khan Academy content in several languages. I could not confirm any LTI, xAPI, SSO or reporting API for Kolibri; a community search returned nothing. If the portal wants to read Kolibri progress, it would have to export reports or scrape its API, which is unverified. This is the top item for a hands-on trial (U2).

### Part 4. Open content an adult learner can be handed

**F10. Content table.** "Linked" means a plain web link with no integration. "Reusable" means the license permits hosting or embedding.

| Source | License or terms | Embed or reuse | Notes |
|---|---|---|---|
| Khan Academy | Support page points to CC BY-NC-SA for materials used outside its site, and says use inside a paid offering is not non-commercial. A third-party page claims the notice was removed. Conflict unresolved | Link; reuse needs a check of current terms | No public API found. Khan Academy's own page returned HTTP 403 to me, so the support text is from search snippets |
| GCFGlobal / GCFLearnFree | Copyright protected; use requires an application form with credit, link and no-charge conditions | Link; hosting needs permission | Digital literacy, office skills, job skills |
| Northstar Digital Literacy | Location agreement; test taker data licensed to the location | Link; no integration found | Free digital literacy assessments |
| USA Learns | Free site by Sacramento County Office of Education | Link | English courses; no math course found |
| LINCS Learner Center | Federal resource gateway, free, no login | Link | Seven goal areas: read, math, science, English, job skills, citizenship, health. Digital literacy and GED not named |
| SkillsCommons | Mostly CC BY, derivatives allowed unless marked no-derivatives | Reusable with attribution | Workforce focus from the DOL TAACCCT program. No API found |
| OER Commons | Many Creative Commons licenses, varies by item | Check per item | API not verified |
| CK-12 | Not verified | Not verified | Search returned nothing on its terms |
| Kolibri channels | Varies by channel | Hosted locally | See F9 |

### Part 5. AI tutoring

**F11. Open source tutoring systems.** OATutor (CAHLR, MIT, 292 stars, last push 2026-12-17) is an intelligent tutoring system using Bayesian Knowledge Tracing in React and Firebase. It is a content-authored system with hand-built problems, not an LLM tutor. It could supply scripted math practice with step hints. I did not review its content or Firebase dependency.

**F12. Published tutor-behavior guidance.** Google's LearnLM tech report (arXiv 2412.16429) frames tutoring as "pedagogical instruction following": the system prompt tells the model how to teach, such as asking guiding questions instead of giving answers. Its preference results (31 percent over GPT-4o, 11 percent over Claude 3.5 Sonnet) come from Google's own expert raters. I found no paper evaluating OpenAI's study mode.

**F13. Evidence that AI tutors help adults is thin.**
- A randomized trial of 194 Harvard physics undergraduates (Scientific Reports, 2025, Kestin et al.) found about twice the learning gain of in-class active learning. I read only secondary summaries.
- A working paper (October 2026, secondary source) with 2,379 university students found a course-integrated tutor without guardrails reduced final grades by 0.37 standard deviations.
- A 2026 field experiment with over 6,000 middle schoolers found a modest delayed edge when AI coaching was paired with mastery practice (secondary summary).
- GED Testing Service reported on 2026-12-01 that GED & Me app users who used its AI Tutor passed math retakes at 43 percent versus 29 percent for non-users. This is observational, from the vendor, and users chose to use it. It is the only adult-education result found.
- No independent randomized trial in adult basic education or with low-literacy learners was found.

**F14. What a 12B local model can and cannot do (inference from small-model studies, not tested here).** Studies of sub-2B models found weak Socratic tutoring and confident math errors. One course-assistant study of 7 to 17B models reported a 37 percent hallucination rate without retrieval and 0 percent with it, on a small evaluation. No study tested a 12B model on reading-level simplification. Safe uses: explain a concept from vetted content, generate practice questions from supplied text, nudge and plan. Unsafe without checking: unaided math answers and grading. A deterministic checker for math answers is cheaper than model trust.

### Part 6. Learning-science features

**F15. Features with evidence.**

| Feature | Evidence found | Implementation |
|---|---|---|
| Retrieval practice | Rowland 2014 meta-analysis g = 0.50; Yang 2021 classroom meta-analysis g = 0.50; a 2025 math meta-analysis found g = 0.18 with an interval crossing zero. Large heterogeneity | Short quizzes from vetted content. No adult-specific result found |
| Spaced repetition | Latimier 2021 reported g = 0.74 for spaced over massed (secondary citation) | ts-fsrs (MIT, FSRS-6, Node 20 or later, latest release 2026-11-25). Run client-side or in the app server |
| Implementation intentions | Gollwitzer and Sheeran 2006: d = 0.65 across 94 studies; effect depends on goal strength; mostly health samples | A "when and where will you do it" prompt on each goal. No library needed |
| Read-aloud and voice | Not researched for outcomes | Kokoro-82M (Apache-2.0) with kokoro-js runs in the browser via WebGPU or WASM. Piper license not verified. Browser speech APIs not researched |
| Reading-level adaptation | No evaluation of 12B models found | Measure with a formula; do not trust the model's claim |

## Recommended shape of the course hub

| Action | Item | Reason |
|---|---|---|
| Build | Launcher with per-platform cards, deep links, and a student "I finished this" step with proof upload | Works with all 11 now (F3) |
| Build | Instructor confirmation queue for proof | Matches existing verification pattern |
| Adopt | Open Badges 3.0 issuing for confirmed certifications | Standard, testable (F7) |
| Adopt | ts-fsrs for review scheduling | MIT, maintained (F15) |
| Integrate | Kolibri as optional local content server, after trial | MIT, offline (F9) |
| Integrate | GMetrix via LTI 1.3 only if the vendor will register a custom platform | Only vendor with confirmed LTI (F1) |
| Defer | LRS and xAPI | No data source yet (F6) |
| Skip | Embedding Moodle, Open edX, Canvas, ILIAS or other full LMSs | Heavy; AGPL or GPL; no ABE content (F8) |
| Skip | Building SAML or OneRoster feeds for vendors | Needs institutional roster (F2) |

## Ranked shortlists

| Category | 1 | 2 | 3 |
|---|---|---|---|
| Content host | Kolibri (MIT, active; LTI unknown) | H5P exercises (licence split) | OATutor (MIT; content authored by hand) |
| LRS | lrsql (Apache-2.0, active) | Ralph (active; licence unverified) | Learning Locker CE (GPL, stale) |
| Credentials | Open Badges 3.0 via a TypeScript build on VC data model | phil/open-badges (PHP) as reference | edu-standards (PHP) as reference |
| Scheduling | ts-fsrs (MIT) | none compared | none compared |
| LTI | Tool-side libraries do not fit; build platform side on a JOSE library | NP.Lti13Platform (.NET, as a design reference) | none |

## Risks

- R1. Vendors may refuse LTI or SSO registration to a non-district customer; this would leave only the manual launcher.
- R2. Proof uploads are easy to fake; instructor confirmation carries the trust.
- R3. Khan Academy and GCFGlobal reuse terms are unresolved or restrictive; hosting their content could breach terms.
- R4. AGPL components, if deeply integrated, can constrain how the portal is licensed.
- R5. A custom LTI platform is security-sensitive code (key handling, token validation).
- R6. Student credentials: storing vendor passwords is out of bounds; the "saved-login help" must hold usernames and reminders only.
- R7. The AI tutor evidence in adult education is vendor-reported and observational; overclaiming would mislead instructors and funders.

## Decisions for the owner

- D1. Accept a manual launcher with instructor-confirmed proof as the v1 hub, with SSO and LTI as later per-vendor upgrades?
- D2. Issue Open Badges 3.0 credentials from the portal, and who holds the signing key?
- D3. Install Kolibri on local hardware for pilot classes, or stay link-only?
- D4. Is the program willing to apply to GCFLearnFree and ask Khan Academy for written reuse terms?

## Three biggest unknowns

- U1. Vendor conversations: Aztec PLUS, Burlington English, Essential Education, CSM Learn, SkillPath and Certiport. Ask each: does it support LTI 1.3 with a custom platform, SAML or OIDC for a small non-district customer, a reporting API or scheduled export, and stable deep links to a course?
- U2. Hands-on Kolibri trial: what channels exist for GED, reading, math and digital literacy; can its reports be read by another system; what does a pilot classroom install cost in hardware and staff time?
- U3. Which standard a state adult education office or its LACES vendor will accept as proof of hours: Essential Education already imports into LACES by email and name match. If the state requires that path, the portal's proof ledger may need to export in the same shape.

## Not verified

- Vendor documentation for 9 of 11 platforms (Aztec, Burlington, USA Learns beyond its public pages, CSM Learn, SkillPath, Bring Your A Game, WV Tourism Works, Khan Academy LTI, Essential Education LTI).
- Kolibri LTI, xAPI and reporting API.
- Khan Academy current license (support page returned 403; text is from search summaries).
- Open edX current named release; Chamilo; CK-12 terms; OER Commons API; Piper license; Ralph license; Caliper.
- Primary papers for the AI tutoring trials, retrieval practice and spacing figures; all figures come from search summaries.
- GED & Me figures are from press releases carried by news sites.

## Sources

- https://help.imaginelearning.com/hc/en-us/articles/360059656853
- https://imaginelearning.com/support/technical-requirements/
- https://support.khanacademy.org/hc/en-us/articles/38441228895245
- https://support.khanacademy.org/hc/en-us/articles/48266529130253
- https://support.khanacademy.org/hc/en-us/articles/202262954-Can-I-use-Khan-Academy-s-videos-name-materials-links-
- https://blog.khanacademy.org/terms-of-service-update
- https://www.essentialed.com/educators/help/search/educ
- https://sites.google.com/a/literacypro.com/laces-imports/integrations/essential-education
- https://support.gmetrix.net/support/solutions/articles/67000755613-lti-advantage-lti-1-3-
- https://support.gmetrix.net/support/solutions/articles/67000509444-lti-1-1-integration
- https://azed.gov/node/28342
- https://www.digitalliteracyassessment.org/northstar-location-agreement
- https://usalearns.org/usa-learns-overview
- https://lincs.ed.gov/learner/faq
- https://edu.gcfglobal.org/en/info/terms-of-use/1
- https://support.skillscommons.org/?p=12120
- https://www.1edtech.org/standards/oneroster
- https://docs.ed-fi.org/reference/oneroster/conformance
- https://www.1edtech.org/standards/oneroster/conformance-testing
- https://github.com/kritikio/ltijs
- https://api.github.com/repos/Cvmcosta/ltijs
- https://www.npmjs.com/package/ltijs
- https://www.nuget.org/packages/np.lti13platform
- https://docs.moodle.org/en/Publish_as_LTI_tool
- https://moodledev.io/general/releases/5.2
- https://api.github.com/repos/moodle/moodle
- https://api.github.com/repos/moodle/moodle/tags?per_page=3
- https://docs.openedx.org/en/latest/community/release_notes/ulmo/ulmo_marketing_notes.html
- https://edly.io/blog/openedx-latest-release-verawood/
- https://api.github.com/repos/openedx/edx-platform
- https://api.github.com/repos/instructure/canvas-lms
- https://api.github.com/repos/frappe/lms
- https://api.github.com/repos/frappe/lms/releases/latest
- https://api.github.com/repos/learnhouse/learnhouse
- https://api.github.com/repos/classroomio/classroomio
- https://api.github.com/repos/codelitdev/courselit
- https://api.github.com/repos/ILIAS-eLearning/ILIAS
- https://api.github.com/repos/oppia/oppia
- https://api.github.com/repos/learningequality/kolibri
- https://api.github.com/repos/learningequality/kolibri/releases/latest
- https://kolibri.readthedocs.io/en/latest/install/system_requirements.html
- https://learningequality.org/community_faq/
- https://api.github.com/repos/yetanalytics/lrsql/releases/latest
- https://api.github.com/repos/openfun/ralph/releases/latest
- https://api.github.com/repos/LearningLocker/learninglocker
- https://docs.openedx.org/projects/openedx-aspects/en/open-release-quince.master/decisions/0005_ralph.html
- https://adlnet.gov/news/2023/11/22/xAPI-Officially-Becomes-a-Published-IEEE-Standard
- https://adlnet.gov/projects/cmi5-specification
- https://www.imsglobal.org/spec/ob/v3p0/impl
- https://www.imsglobal.org/spec/clr/v2p0/impl/
- https://packagist.org/packages/phil/open-badges
- https://packagist.org/packages/offset-smoker/edu-standards
- https://standards.1edtech.org/case/guides/standards/v1p1/impl
- https://credentialengine.org/resources/ctdl-linked-open-data-explainer/
- https://docs.lumi.education/
- https://www.npmjs.com/package/@lumieducation/h5p-server
- https://api.github.com/repos/CAHLR/OATutor
- https://arxiv.org/pdf/2412.16429
- https://arxiv.org/pdf/2510.02347
- https://impactaieducation.substack.com/p/a-harvard-randomized-controlled-trial
- https://www.higheredaiplaybook.com/p/6000-students-the-ai-tutor-helped
- https://www.unite.ai/ged-and-me-data-links-ai-tutor-use-to-higher-math-retake-pass-rates/
- https://pubmed.ncbi.nlm.nih.gov/25150680/
- https://link.springer.com/10.1007/s10648-021-09595-9
- https://cancercontrol.cancer.gov/brp/research/constructs/implementation-intentions
- https://api.github.com/repos/open-spaced-repetition/ts-fsrs/releases/latest
- https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.1/README.md
- https://npmjs.com/package/kokoro-js
