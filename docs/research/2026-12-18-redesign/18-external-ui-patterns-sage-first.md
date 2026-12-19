# 18. External UI patterns: how much should Sage carry?

Research for the 2026-12-18 redesign. Read only; nothing was built. Written 2026-12-18 from the worktree at `94e2bb75`, after reading reports 01, 02, 03, 07 and 10 in this folder, `.impeccable.md` and `.claude/rules/ui-patterns.md`. Web searches used generic terms only. No repo content, project name or personal detail went to an outside service.

Tags used below:
- **[V]** verified: I read the source on 2026-12-18, URL in Sources.
- **[V-mirror]** verified from a local copy of the page, not the live page.
- **[P]** partly verified: the source exists, but I read only a summary, an abstract or a secondary account.
- **[U]** unverified.
- **[E]** my estimate or inference.

## Answer

The student home should be neither the chat nor today's dashboard. It should be a short "Today" screen with one next action that the app computes without the model, at most three time-bound items (a task due, the next appointment, an urgent message), one small progress picture, and a Sage box with three or four specific suggestion chips tied to the student's own data. Sage should carry explanations, "why" questions, drafting, and the long tail of "show me my..." requests. It should not carry the primary next action, navigation to the five core jobs, or any number stated in model prose. Numbers should appear as database-rendered cards that a chip can open directly, without waiting on the model. Staff get the same split. Their home is one triage queue where each row shows one recommended action. The student record is one page. An AI summary sits on that page as a labeled, dated, collapsible note with its sources one tap away, and it is never the record of truth. Three findings drive this answer. Users find things faster through visible options than by asking (F1, F2). A local 12B model answers in seconds and can be wrong (F5, F6). And the published evidence on chat for low-literacy adults is mixed: they report liking chat, but graphical interfaces complete more tasks (F3). Test this before building it (section 5), because this product has flipped its home screen twice without user evidence (report 07).

## Findings

**F1. People use chat for context-specific questions. To browse and find things, they use navigation and search, and they will not go looking for what a chatbot can do. [V]** NN/g tested 8 site chatbots with 9 users of mixed digital and AI skill (published 2026-03-20). Users preferred search, filters and navigation for browsing and finding things. Chat helped with questions about the page in front of them, or questions that would otherwise take several pages to answer. Many participants never noticed the chat feature. Vague welcome messages left them unsure what the bot could do. The article's line is "Users will not experiment to discover a chatbot's value." The same team's follow-up (2026-04-17) found that users want "quick answers, not a conversation", that "a longer answer was not a better answer", and that dense streamed text felt overwhelming. NN/g's 2024 piece "AI Chat Is Not (Always) the Answer" says AI "does not have to be anthropomorphized, conversational, or even visible" to add value. [E] For VisionQuest this means a Sage-first home that hides the five core jobs behind a chat box would fail the students who never type the right question.

**F2. Recognition beats recall, and two levels of disclosure is the limit. [V]** NN/g (Budiu, 2024-01-15): "Recognition is easier than recall because it involves more cues", and menus are "the most classic example of a recognition-based user interface". Open chat is a recall interface: the student has to know what to ask. On progressive disclosure, NN/g (Nielsen, 2006): "designs that go beyond 2 disclosure levels typically have low usability." [E] "Ask Sage" should therefore be the second level, and nothing a student needs today should sit at a third level behind it.

**F3. The research on low-literacy adults splits on chat. They report liking it, but graphical interfaces complete more tasks, and voice plus pictures is the safest mix. [V] [P]**

| Study | What was compared | Result for low-literacy users | Status |
|---|---|---|---|
| Medhi et al., ACM ToCHI 2011 (India, Kenya, Philippines, South Africa; 70+ in the quantitative arm) | Text, spoken dialog and graphical UI on phones | "textual interfaces are unusable by first-time low-literacy users"; "task completion is highest with a graphical interface"; users who understood speech were faster. The authors recommend voice and graphical cues together | [V] abstract; the 0/72/100% split comes from a search summary, [P] |
| Bickmore et al., JMIR 2016, n=89 (low health literacy n≈23) | Conversational agent against keyword and facet search | Task 2 success 5/14 with the agent against 0/8 with search (P=.05); satisfaction 5.7 against 2.9 | [V] |
| HarborBot, AMIA 2019, n=30 | Chatbot against a web survey for social-needs screening | Low-literacy users preferred the chatbot and high-literacy users preferred the survey. Data matched in 87% of answers. Some found the chat "too slow" and wanted their own pace | [P] abstract and press; press counts (17 of 20) do not match the paper's n |

[E] Taken together: conversation lowers the fear of a blank form and helps with finding things, but it costs time, and pictures plus buttons finish tasks. That argues for a hybrid, with buttons for the known jobs, conversation for questions, and read-aloud on both.

**F4. Single-path homes reduce "am I doing this right?" anxiety. Progress shows as a position, not as a dashboard. [V]** Duolingo replaced its skill tree with one path (announced 2022-05-06, shipped 2022-11-01) because "learners ... [are] not sure whether they're using Duolingo the 'correct' or 'best' way." Progress became the learner's position on the path, and tips moved into a per-unit guidebook. Khan Academy's learner home puts one "Up next" control beside level and streak. Its newer experience tracks progress per unit and dropped course-wide mastery percentages for classroom users. [P] I read Khan's help center through search summaries only. GCFGlobal now appears to serve from a site branded LearnFree, with topics as text links grouped by subject, not as a dashboard [P]. [E] The common pattern is one next thing, one picture of progress, and detail one tap away. VisionQuest's home today shows about 30 items and 5 progress pictures (report 01, F4 and F6), which is the opposite.

**F5. Waiting rules: users stay with a task up to about 10 seconds, and past that they need specific status and a way to cancel. [V]** Nielsen's limits (1993, updated 2014): 0.1 s feels instant, 1 s keeps the flow of thought, 10 s keeps attention. Past 10 s a design needs a completion estimate and "a clearly signposted way for the user to interrupt the operation". Apple's HIG on generative AI (revised 2026-06-08) [V-mirror] says to "design a loading experience or generate in the background while a person uses another part of the app", and to give specific status ("Summarizing key themes from your notes") instead of "Processing…". Sage runs locally on gemma4:12b, and repo memory records single calls of about 20 to 21 s on one host (MEMORY.md Known Issues, `sage-load-test.mjs` entry) [U: not re-measured]. [E] So any Sage answer can cross the 10-second line. The home screen and its main action cannot depend on a model call.

**F6. Models answer less accurately for the very users VisionQuest serves. [V]** An MIT study (MIT News, 2026-02-19, AAAI) gave GPT-4, Claude 3 Opus and Llama 3 short user biographies. Accuracy dropped significantly for users described as less educated or as non-native English speakers, and it dropped most for users who were both. One model refused about 11% of questions for that group against 3.6% for the control, and it answered condescendingly 43.7% of the time. These were older cloud models, not gemma4:12b. [E] The mechanism matters anyway: Sage's prompt carries student context (report 03), so this is a reason to keep facts and numbers out of model prose and in deterministic cards, and to add a "lower education, ESL" persona to the eval set.

**F7. The design guides agree on control: show where AI is used, let people dismiss, undo and correct, and confirm before acting. [V] [V-mirror] [P]**

| Guidance | What applies here |
|---|---|
| Apple HIG, Generative AI (2026-06-08) [V-mirror] | "Keep people in control." Offer Edit, Undo and Retry "near generated content". Ask for confirmation "before performing a significant action on someone's behalf". Thumbs up and down for feedback. "When possible, consider offering a non-AI fallback." |
| Microsoft HAX, 18 guidelines (Amershi et al., CHI 2019) [P] | Grouped by initial use, during use, when wrong, over time. G11 "Make clear why the system did what it did" and G15 "Encourage granular feedback" confirmed. The rest (make clear what the system can do and how well; support efficient invocation, dismissal and correction; scope services when in doubt; global controls) are from memory of the paper, not re-read [U] |
| Google PAIR, Errors + Graceful Failure [V] | Say what the system cannot do and offer an alternative; return control "with enough context to continue". |
| Shape of AI (Campbell, CC BY-NC-SA) [V] | A pattern library: Suggestions (wayfinders), Citations and References, Controls (stop mid-stream), Disclosure and Caveat, Memory and Data ownership. |
| NN/g, genUI buttons and checkboxes (2026-03-06) [V] | The most useful generative UI so far is plain: the assistant renders checkboxes, buttons and short forms instead of asking typed questions, under "tightly controlled guard rails", for example a cap of four questions. |
| NN/g, Prompt Suggestions (2025-04-25) [V] | Follow-up suggestions shown under the answer are the most useful kind. Users ignore generic ones. |

Report 03 (P4) found that `panel-spec.ts` and `SagePanels.tsx` already define five Zod-checked card types. This is the "inline cards rendered by the assistant" pattern, and it is half built.

**F8. Public-benefits guidance: keep chat narrow, always offer a person, and start without generative AI. [V]** Code for America (2025-07-31) recommends narrow, well-defined chatbot scope, telling users "what the chatbot can and cannot do", always offering a route to a live person, and starting "small experiments, which don't need generative AI at first, such as templated answers and clickable options." GetCalFresh's published principles are one question per page, mobile first and plain language [P, secondary account]. Report 01 (F8) records that VisionQuest has no student-to-instructor messaging. [E] Under this guidance that is a gap in the Sage design itself, not only a missing feature, because Sage has no human to hand off to.

**F9. Plain language: one main message at the top, and test with readers instead of trusting a formula. [V] [P]** The CDC Clear Communication Index has 20 items, and 90 out of 100 passes. Its first items ask for one main message, placed at the top [P: user guide via search; scoresheet not opened]. digital.gov's plain-language guide lists writing for the audience, active voice, organizing information, lists and tables [V]. GSA redirected plainlanguage.gov to digital.gov in September 2025, and the full Federal Plain Language Guidelines now live in a GitHub archive and on the Center for Plain Language's site [P]. Redish (ACM J. Computer Documentation, 2000) argues readability formulas were built for children's school books, ignore layout, and should give way to testing with real readers [P: abstract]. [E] The repo's grade-8 gate (report 01, F15) is useful as a floor, but grade scores on two-word button labels mean little. Comprehension checks with students count more. US context: 28% of adults scored at PIAAC literacy Level 1 or below in 2023, up from 19% in 2017 (NCES, December 2024) [V via the NCES release summary].

**F10. Icons need visible labels, and targets need 44 px. [V]** NN/g "Icon Usability": labels "should be visible at all times", and hover labels fail on touch. WCAG 2.2 sets 24×24 CSS px at AA (2.5.8) and 44×44 at AAA (2.5.5). The repo's 44 px rule is the AAA level, which is right for this audience.

**F11. Read-aloud and Spanish are cheap to add but limited by the platform. [P] [V]** The Web Speech API works in the major browsers, but voices vary by device. iOS forces every browser onto Safari's engine and does not expose the best Siri voices, and Chrome has been reported to cut long utterances after about 15 s [P: secondary sources]. VisionQuest already ships `ReadAloudButton.tsx` on `speechSynthesis` (5 importers). [E] Read-aloud should chunk text into sentences and must be tested on a real low-end Android phone and an iPhone. For Spanish, next-intl supports the App Router and Server Components. It can take the locale from a cookie with no `/es` URL prefix [V], and it is MIT-licensed (table below). Report 10 (F7) names a multilingual UI as one of three expectations VisionQuest lacks.

**F12. Staff triage: one inbox with a few verbs, and AI suggestions that show their reasons and can be dismissed. [V] [P]** Linear's triage has four verbs: accept, decline, mark duplicate, snooze. Each has a key, and who handled an item stays in its history. Linear's AI suggestions appear inline. Hovering shows why. Each can be accepted or dismissed, and auto-apply is opt-in per property type [V]. Zendesk's agent workspace offers an on-demand "Summarize" of the ticket, plus intent, language and sentiment labels shown "to give agents additional context" [P: help-center snippet; the pinned-banner layout comes from a third-party guide]. The Ada Lovelace Institute's report on AI notes in social work (2026-02-11) found real time savings but uneven checking: some workers spent an hour verifying, others skimmed under time pressure, and inaccurate notes risked "professional or legal repercussions" [P: summary and press]. [E] VisionQuest's queue already has resolve, snooze, dismiss and undo (report 02, section 2). What it lacks is the Linear discipline of one list with one recommended action per row, since five lists exist today (report 02, F5). The Ada Lovelace finding argues for an AI summary that cannot be pasted into a case note without its source and date.

## Component and i18n libraries

Versions, dates and licenses come from the npm registry, read 2026-12-18 [V]. The verdicts are my recommendation [E].

| Library | Latest (date) | License | React 19 / Tailwind 4 fit | Accessibility notes | Verdict |
|---|---|---|---|---|---|
| React Aria Components | 1.23.0 (2026-12-02) | Apache-2.0 | Peer React ^19; unstyled, class names or render props take Tailwind | Tested with VoiceOver (macOS, iOS), JAWS, NVDA and TalkBack; normalizes press, hover and focus across touch and mouse; localized strings for 30+ languages, RTL [V] | **Adopt** as the primitive layer, ideally through shadcn's `--base aria` |
| shadcn/ui (CLI `shadcn`) | 4.24.1 (2026-12-04) | MIT | Copy-in components, Tailwind 4 and React 19 since 2025-03 [V]. Base UI default since 2026-07, Radix still supported, React Aria added as a third base 2026-07 [V] | Inherits its base's accessibility | **Adopt** as the copy-in pattern only: we own the code, and SPOKES tokens replace its theme |
| Radix Primitives (`radix-ui`) | 1.9.1 (2026-12-17) | MIT | Peer React ^19. Already used: `react-dialog`, `react-toast` in 4 files | Good; I found no published test matrix comparable to React Aria's | **Hold**: keep what exists, add nothing new on it |
| Base UI (`@base-ui/react`) | 1.10.0 (2026-12-18) | MIT | Peer React ^19 | Not assessed | **Trial** only if React Aria's API proves heavy in the prototype |
| Ark UI (`@ark-ui/react`) | 5.40.3 (2026-12-10) | MIT | React ≥18 | Not assessed | **Avoid**: a fourth primitive family adds nothing here |
| Headless UI | 2.2.10 (2026-04-07) | MIT | React ^19 | Small component set | **Avoid** |
| USWDS (`@uswds/uswds`) | 3.14.0 (2026-08-18) | Public domain (CC0) for GSA code; fonts OFL, icons Apache-2.0 [V] | Sass and vanilla JS, not React; would fight Tailwind and SPOKES tokens | Strong patterns and content guidance | **Adopt as reference** (form, step-indicator and content patterns), **avoid as code** |
| next-intl | 4.17.4 (2026-12-17) | MIT | Peer Next ^16; Server Components; cookie locale without URL prefix [V] | n/a | **Adopt** if Spanish is in scope |
| Lingui (`@lingui/core`) | 6.13.0 (2026-12-11) | MIT | Needs a Babel or SWC macro | n/a | **Trial** only as a fallback to next-intl |
| react-i18next | 18.0.3 (2026-11-19) | MIT | Client-centric | n/a | **Avoid** for an App Router app |
| react-intl (FormatJS) | 12.2.3 (2026-12-01) | BSD-3-Clause | Works, but no App Router conveniences | n/a | **Avoid** |

How much hand-built UI this replaces: `src/components/ui` holds 55 files and 5,147 lines, tests included. Thirteen non-test files in `src/` hand-roll ARIA widget roles (`role="dialog|tablist|menu|combobox|listbox"` or `aria-modal`), and 4 files use Radix [V: counted with grep in this worktree]. I did not count the lines inside those 13 files. [E] Primitives would replace the focus-trap, keyboard and dismissal code in those widgets, not the brand components (MountainProgress, SignaturePad, NavBar layout), so the saving is in bugs avoided more than in lines. Since the redesign rebuilds screens anyway, adopt the primitives as screens are rebuilt, not in a separate migration.

## Recommended information architecture

### Rules for what Sage carries [E]

1. **The next action never waits on the model.** The rule-based engine (`student-next-step.ts`) owns the home's one next action. The model may phrase an optional "why" under it, generated in the background and cached.
2. **A chip is a tool call, not a prompt.** Chips such as "My certificates", "When is my next meeting?" and "What's due this week?" call the read tool directly (`show_my_data`, report 03 P4) and render a card in under a second. The model runs only when the student types free text or taps "Explain this".
3. **Numbers appear only in cards.** Model prose may refer to a card ("Here are your goals") but never restates counts, dates or scores.
4. **Every write goes through a confirm card, and every write can be undone.** The confirm cards exist (HMAC, report 03). The redesign adds visible Undo after the write.
5. **Every model answer carries:** the existing "Sage can be wrong" line, thumbs up or down, an "Ask my instructor" handoff (needs messaging, D6), and, for program rules, a link to the source document.
6. **Waiting:** a specific status line within 1 s ("Looking at your goals…"). Short, answer-first replies. A Stop button always. Past 10 s, offer "Keep working, I'll put the answer here", and let the student leave the screen.

### Student screens

| Screen | Shown by default | On request (Sage card or one tap) |
|---|---|---|
| **Today** (home) | Greeting with first name; one next-action card with one button; up to 3 time-bound items (task due in 7 days with a checkbox, next appointment, urgent message); one progress picture (D3); Sage box with 3 to 4 data-specific chips; mood check-in at most once a day | Readiness detail, outcome tiles, task charts, activity history, "why this step?" |
| **Sage** | Conversation that opens on today's suggestion; chips under each answer; attach; confirm cards | Any "show my…" card; explanations; drafting (resume line, message to instructor) |
| **Goals** | Big Vision and this month's goal with an Add field at the top; this week's steps | Mountain view, past goals, pathway plan |
| **Learn** | My courses as one-tap tiles (vendor and teacher links, report 01 F10); certificates in progress; Add proof | Requirement detail, Credly badges, "explain this topic" if D1 in report 01 allows tutoring |
| **Career** | Jobs matched to me, paged; my applications; next event | Career DNA profile, skill gaps, hidden jobs |
| **My stuff** (profile icon) | Documents (To do, Mine), Portfolio and resume, Booking, Messages, What Sage remembers (with delete), Settings, Help, Language, Read-aloud | Nothing extra |

Phone bar: Today, Goals, Sage (centre), Learn, Career. This matches report 01's five destinations. The one change is the home, which becomes a short Today screen, not a dashboard and not the chat.

### Staff screens

| Screen | Shown by default | On request |
|---|---|---|
| **Queue** (home) | One ranked list. Each row: name, the top reason in plain words, one recommended action button, then Snooze, Resolve, Undo. Keyboard keys as in Linear. The Today roster folds into the header | "Why is this student here?" (the scoring reasons, already computed); Ask Sage about this student |
| **Student record** (one page) | Header: status, top alerts, next appointment. Then goals and evidence, forms and signatures, SPOKES record and follow-ups, notes and tasks | AI summary: collapsed, labeled "Sage summary, [date], from [sources]", each claim linked to its row, with a Copy button that carries the label. Memory, Sage activity, work availability |
| **Class setup** | Roster, requirements, invites | Nothing extra |
| **Reports** | Five fixed exports with written definitions (report 02, section 8) | Sage report tools for on-screen questions, labeled "not for submission" (report 02, R1) |

## User-test plan before building

**Goal.** Decide D1 (home model) and D3 (progress picture) with evidence, and catch the worst comprehension problems before any code.

**Rounds.** NN/g recommends 5 users per qualitative round, and 3 to 4 per group when testing two groups [V].

| Round | What is tested | Who | Prototype |
|---|---|---|---|
| 0, hallway (1 day) | 3-second test: show Today for 3 s, then ask "what would you do next?" Ask what each icon and label means | 5 adults outside the program who match the profile (library or adult-ed center), plus 2 instructors | Static phone-sized HTML or paper |
| 1, comparison (1 week) | Within-subject, order counterbalanced: A = chat-first home, B = Today screen. Tasks J1 to J6 from report 01 (next step, save a goal, open a course, find a job, add proof, reach an instructor) | 5 SPOKES students, 3 to 4 instructors on the queue and record | Clickable HTML prototype. Sage is a scripted "Wizard of Oz" with real delays of 8 to 15 s, and one answer that is wrong on purpose, to see whether anyone notices |
| 2, revised design (1 week) | Same tasks on the winner. Add read-aloud and, if D5 says yes, Spanish | 5 students (1 to 2 Spanish-preferring if D5), 3 staff | Prototype or a flagged build on synthetic data |

**Measures.** Task success, taps, time on task, the 3-second answer, "teach-back" (the student explains the screen in their own words), whether they noticed the wrong answer, and one question at the end: "Which one would you use on your phone?"

**Cost [E].** Round 0 costs a day. Rounds 1 and 2 need about 10 student sessions of 30 to 45 min plus 6 to 8 staff sessions, and the prototypes are a few days' work each, since no real data is involved.

**Ethics for TANF and SNAP adults.**
- Get program permission first. VisionQuest has no users, so participants must come through SPOKES (D7).
- Someone other than the student's own instructor runs the session, and the consent says plainly that taking part, or saying no, changes nothing in their program or benefits.
- Read the consent aloud at grade 6. Take verbal consent and record it on a form without the student's name. 18F's practice is signed or verbal consent, with a Spanish template [P].
- No screen, face or voice recording. Prototypes use fake accounts and fake data, so no real record is ever shown. The note-taker writes a participant number, never a name.
- For compensation, SNAP rules in 7 CFR 273.9(c)(2) exclude irregular income up to $30 a quarter [V]. FNS guidance treats establishment-specific gift cards differently from Visa-type cards [P: the FNS page returned 403, so I read only a summary]. Each state sets its own TANF treatment. Confirm with West Virginia DoHS before choosing the amount and the card type, and offer bus fare or childcare on top if needed.
- Prefer sessions on the program's devices, at times that suit the students.

## Risks

- **R1.** A Sage-first home makes the core path depend on a slow local model. If the relay or host is down, the home is down (report 03, R1). The recommended Today screen removes that dependency.
- **R2.** Hiding data "behind Sage" can make it unfindable. Users do not explore chatbots (F1). Every "on request" item therefore needs a visible chip or link, not just the chance that a student types the right words.
- **R3.** Model accuracy and tone may drop for this population (F6). It is untested on gemma4:12b with the compact prompt that production uses.
- **R4.** This would be the 16th redesign in 2026, and like the others it has no user evidence yet (report 07). Skipping section 5 repeats that pattern.
- **R5.** An AI summary on the staff record could become the de facto case note under time pressure (F12). Labels, source links and a copy-with-label rule reduce this but do not remove it.
- **R6.** Swapping primitive libraries during a redesign adds churn. Adopt them screen by screen.
- **R7.** Spanish doubles copy review. The readability gate scores English only, and model replies in Spanish are not covered by any eval.
- **R8.** Read-aloud quality varies by device, and iOS limits voices (F11). It may sound poor on exactly the phones students carry.

## Owner decisions

- **D1.** The home model: the Today screen (recommended), chat-first, or decided by round 1 of the test plan. I recommend the last.
- **D2.** Do chips call tools directly without the model? Recommended yes. It makes "show my data" instant and keeps numbers out of prose.
- **D3.** One progress picture for students: path position (8 steps), readiness percentage, or outcome tiles. Same as report 01's D5.
- **D4.** Component base: React Aria through shadcn's copy-in pattern (recommended), or stay on Radix.
- **D5.** Is Spanish in the first release, and does Sage answer in Spanish too?
- **D6.** Student-to-instructor messaging, so that Sage has a human handoff (F8).
- **D7.** May the redesign be tested with SPOKES students before launch? If yes: who runs the sessions, what compensation, and with whose sign-off?
- **D8.** Should the staff AI summary be on by default or off until asked?

## Could not verify

- The full list of Microsoft's 18 HAX guideline titles: only G11 and G15 were confirmed in text.
- Apple's HIG page is rendered by JavaScript, so I quoted a local mirror that states Apple's 2026-06-08 revision.
- Google PAIR's guidebook index page returned no text. I read only the Errors chapter.
- The HarborBot preference counts (press and paper disagree), the Medhi percentages, and Khan Academy's current home layout.
- FNS gift-card guidance (403) and West Virginia's TANF treatment of incentives.
- GCFGlobal's rebrand to LearnFree: inferred from a redirect.
- No banking-app source was read. I dropped that part of question 2 rather than cite from memory.
- Sage's real latency on the production host: the 20 to 21 s figure is from repo memory, not measured today.
- None of the external findings comes from TANF/SNAP adults in a workforce program specifically. The closest are the low-literacy studies in F3.

## Sources

All read 2026-12-18 unless marked.

- NN/g, Rosala, Kenderova and Kohler, "What Is Your Site's AI Chatbot for? Users Can't Tell", 2026-03-20. https://www.nngroup.com/articles/site-ai-chatbot/
- NN/g, same authors, "Less Chat, More Answer", 2026-04-17. https://www.nngroup.com/articles/less-chat-more-answer/
- NN/g, Gibbons and Moran, "AI Chat Is Not (Always) the Answer", 2024-03-01. https://www.nngroup.com/articles/ai-chat-not-the-answer/
- NN/g, Moran, "The Most Exciting Development in GenUI: Buttons and Checkboxes", 2026-03-06. https://www.nngroup.com/articles/genui-buttons-and-checkboxes/
- NN/g, Moran and Neusesser, "Prompt Suggestions", 2025-04-25. https://www.nngroup.com/articles/prompt-suggestions/
- NN/g, Budiu, "Memory Recognition and Recall in User Interfaces", 2024-01-15. https://www.nngroup.com/articles/recognition-and-recall/
- NN/g, Nielsen, "Progressive Disclosure", 2006-12-03. https://www.nngroup.com/articles/progressive-disclosure/
- NN/g, Nielsen, "Response Times: The 3 Important Limits", 1993, updated 2014. https://www.nngroup.com/articles/response-times-3-important-limits/
- NN/g, Nielsen, "How Many Test Users in a Usability Study?", 2012-06-03. https://www.nngroup.com/articles/how-many-test-users/
- NN/g, "Icon Usability" (via search snippet, [P]). https://www.nngroup.com/articles/icon-usability/
- Nielsen, "The Articulation Barrier" (essay, opinion; not used for claims). https://jakobnielsenphd.substack.com/p/prompt-driven-ai-ux-hurts-usability
- Medhi Thies et al., "Designing Mobile Interfaces for Novice and Low-Literacy Users", ACM ToCHI 2011. https://www.microsoft.com/en-us/research/publication/designing-mobile-interfaces-for-novice-and-low-literacy-users/
- Bickmore et al., "Improving Access to Online Health Information With Conversational Agents", JMIR 2016. https://pmc.ncbi.nlm.nih.gov/articles/PMC4717285/
- Kocielnik et al., HarborBot, AMIA 2019 ([P]). https://pmc.ncbi.nlm.nih.gov/articles/PMC7153089 ; https://washington.edu/news/2021/11/17/chatbot-help-doctors-understand-incoming-emergency-department-patients-social-needs
- MIT News, "Study: AI chatbots provide less-accurate information to vulnerable users", 2026-02-19. https://news.mit.edu/2026/study-ai-chatbots-provide-less-accurate-information-vulnerable-users-0219
- Apple HIG, Generative AI, revision 2026-06-08 (local mirror). https://developer.apple.com/design/human-interface-guidelines/generative-ai
- Amershi et al., "Guidelines for Human-AI Interaction", CHI 2019. https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/ ; https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/
- Google PAIR, "Errors + Graceful Failure". https://pair.withgoogle.com/chapter/errors-failing/
- Campbell, The Shape of AI. https://www.shapeof.ai/
- Code for America, "Designing Chatbots That Improve the Experience of Accessing Benefits", 2025-07-31. https://codeforamerica.org/news/designing-chatbots-that-improve-the-experience-of-accessing-benefits/
- Code for America, GetCalFresh program page ([P]). https://codeforamerica.org/programs/getcalfresh
- Duolingo, "New Duolingo home screen design", 2022-05-06. https://blog.duolingo.com/new-duolingo-home-screen-design/
- Khan Academy Help Center, Learner Home and course mastery ([P]). https://support.khanacademy.org/hc/en-us/articles/47216131257997
- LearnFree (formerly GCFGlobal?) home. https://www.learnfree.org/en/
- USWDS design principles ([P]). https://designsystem.digital.gov/design-principles/ ; license https://raw.githubusercontent.com/uswds/uswds/develop/LICENSE.md
- digital.gov, Plain language principles. https://digital.gov/guides/plain-language/principles
- Center for Plain Language, "The Federal Plain Language Guidelines are missing" ([P]). https://centerforplainlanguage.org/the-federal-plain-language-guidelines-are-missing/
- CDC Clear Communication Index user guide ([P]). https://www.cdc.gov/ccindex/pdf/clear-communication-user-guide.pdf
- Redish, "Readability formulas have even more limitations than Klare discusses", ACM JCD 24(3), 2000 ([P]). https://doi.org/10.1145/344599.344637
- NCES, Highlights of the 2023 U.S. PIAAC Results, December 2024 ([V] via release summary). https://ies.ed.gov/use-work/resource-library/report/first-look-ed-tab/highlights-2023-u-s-piaac-results
- W3C, Understanding SC 2.5.8 Target Size (Minimum). https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum
- MDN, Using the Web Speech API ([P]). https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API
- Linear docs, Triage and Triage Intelligence. https://linear.app/docs/triage ; https://linear.app/docs/triage-intelligence
- Zendesk, AI overview ([P]). https://support.zendesk.com/hc/en-us/articles/5608652527386
- Ada Lovelace Institute, "Scribe and prejudice?", 2026-02-11 ([P]). https://www.adalovelaceinstitute.org/?p=30361
- shadcn/ui: Tailwind v4 page; changelog 2026-07 Base UI default; 2026-07 React Aria. https://ui.shadcn.com/docs/tailwind-v4 ; https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default ; https://ui.shadcn.com/docs/changelog/2026-07-react-aria
- React Aria, Quality. https://react-aria.adobe.com/quality
- next-intl, App Router guide. https://next-intl.dev/docs/getting-started/app-router
- npm registry entries for every package in the library table. https://registry.npmjs.org/
- 7 CFR 273.9(c)(2). https://www.law.cornell.edu/cfr/text/7/273.9
- USDA FNS, gift card treatment (403 on fetch; [P]). https://www.fns.usda.gov/snap/eligibility/deduction-gift-card-revised-treatment
- 18F UX guide, research legal and compensation ([P]). https://ux-guide.18f.gov/research/legal ; https://guides.18f.gov/methods/fundamentals/compensation
