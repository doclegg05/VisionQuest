# 22. Review of the redesign plan: the users' experience

Review of `docs/plans/2026-12-18-visionquest-redesign-plan.md`, 2026-12-18, from the seat of learners on phones and their staff.

## Verdict

The plan beats today's 30-item dashboard, and most of its evidence holds. It fails its users in five places:
- It reads "rely more on Sage" as "make Sage the main navigation", rejects that, and never says which data Sage will carry.
- It leaves "help students learn" undesigned.
- The course and instructor-handoff promises are weaker than the plan's wording.
- It sets no absolute limit on a student's wait for Sage before Stage 7.
- Its user test has no decision rule, and one of the two homes it tests is one nobody proposed.

Fix these before approval.

## Findings

**F1. Must fix: the plan answers "rely more on Sage" by rejecting a different idea.** Section: summary, Principle 2, Target shape. Evidence:
- Britt asked Sage to present the less important data. The plan rejects Sage "as the main way to navigate", which nobody asked for.
- Its reason, "chat is poor for finding things", goes beyond report 18. In 18 F3, low-literacy users succeeded 5 of 14 times with a conversational agent and 0 of 8 times with search.

Change: say Sage presents the secondary data, and the next step and the core jobs stay as buttons. Add a "moves behind Sage" table: readiness detail, outcome tiles, charts, Career DNA, the mountain, memory, and the staff panels in report 02 §8. Each row names the chip or link that reaches it (18 R2).

**F2. Must fix: the Today screen has no 375 px budget.** Section: Today; Five destinations. Evidence:
- I estimate about 780 px of header, next step, three items, progress picture, Sage box, mood check-in and tab bar against a 667 px screen. The chips, the only route to secondary data, fall below the fold, among about 20 tap targets.
- "My stuff" sits behind an unlabelled icon. It holds assigned forms, which have no other way in (01 F2), Messages, Booking and the memory controls. That makes them a third level (18 F2), against `.impeccable.md`'s rule that icons carry labels.

Change: set a budget for Stage 3. At 375×667 the next step and the Sage box are both visible without scrolling. The screen has 12 tap targets at most and 3 fixed chips in grade-6 words. The mood check-in moves into Sage's opening. Forms due and unread messages appear as Today items. "My stuff" gets a text label.

**F3. Must fix: nothing helps a student learn.** Section: Learn; D8. Evidence:
- D8 (tutoring) is decided "before the stage that needs it", yet Stage 3 builds Learn without it. If the answer is yes, no stage, eval or prompt change follows.
- Report 12 F14 names safe uses for a 12B model: explain from vetted content, and write practice questions from supplied text.
- Report 12 F15 lists implementation intentions (d = 0.65) and retrieval practice (g = 0.50).

Change: decide D8 before Stage 0. Offer Britt a narrow default: "explain this card" and "quiz me on this card", with no graded answers and no unaided math. Add a "when and where" field to weekly goals, which needs no model. Add tutoring and "less educated, ESL" persona cases (18 F6) to the Stage 2 evals.

**F4. Must fix: the plan understates the wait for Sage.** Section: summary; Stage 2 finish line. Evidence:
- The plan says "4 to 20 seconds". Report 08 measured 70.6 s and 79.7 s cold, against a 45 s limit.
- The Mac runs one inference at a time, and cache gains erode when 5 students share it (08; 15 R2).
- Stage 2's finish line is only relative. The one absolute 10 s target is in Stage 7, which may never run. Report 18's waiting rules are absent.

Change: set Stage 2's finish line on the production Mac after a class-start warm-up. With five simulated students, the 90th-percentile first word arrives in under 10 s, and no turn reaches 45 s. Stage 3 adds a status line within 1 s, a Stop button, and "I'll put the answer here" after 10 s.

**F5. Should fix: the course promise is overstated.** Section: Learn. Evidence:
- The plan promises "deep links" that work "with all 11 vendors now". Aztec and Bring Your A Game have no URL, and the catalog calls Aztec the program's own LMS (01 F10a). No deep links exist (01 §5; 12 F1).
- Links that teachers curate reach no student, and report 01 F10 calls fixing that the cheapest gain.
- There is no login help (12 F3).

Change: promise "one list, still one sign-in per vendor". Stage 3 fixes both links, shows teacher links, adds a login reminder per course (never a password; 12 R6) and routes proof to the staff queue. Stage 0 adds the vendor questions (12 U1).

**F6. Should fix: the goals target is unnamed.** Section: Goals. Evidence: "fewer levels" sets no number. Today there are 5 levels and 7 statuses, "task" means two things, and the first-goal form sits at line 1333 (01 F12 to F14). Change: use three levels (Big Vision, month, week) and four statuses (active, waiting for your instructor, done, stopped). Put the Add field at the top. Write the message a student sees when an instructor changes a goal they have already started.

**F7. Must fix: the handoff to a person is optional.** Section: "Reach a person"; D9. Evidence:
- Messaging is "if approved", and Sage's answers carry no "Ask my instructor" link (18 rule 5, F8).
- A new message path carries text that no crisis detector reads.

Change: make the handoff mandatory; D9 picks only messaging or booking. Each message is a queue row that crisis detection scans, with a reply time shown. The student chooses whether to attach the Sage exchange (fits D4). It works when Sage is down.

**F8. Must fix: nobody tested the queue against an instructor's day.** Section: Staff; Stage 4 finish line. Evidence:
- The plan adds proof, attendance, Sage-goal, message and guard-model confirmations, all on one queue.
- That queue already sums ten scoring terms (02 §2).
- PRODUCT_GUIDE's "under 5 minutes" queue outcome was never timed.

Change: count each new confirmation per week for a class of 15, add batch confirmation such as an end-of-session class list (19), and put a timed instructor session in the Stage 4 finish line.

**F9. Must fix: the user test cannot decide the home design.** Section: Stage 0 Round 1; D3. Evidence:
- There is no decision rule, and the chat-first arm is not what the owner asked for.
- With 5 people, "which would you use?" invites agreeable answers. A scripted Sage fails off-script or beats gemma4:12b, and 8 to 15 s delays understate F4.
- J1 to J6 never test secondary data through Sage, learning or forms. Recruiting through instructors favours engaged students.
- "Next step in under 10 s" is met by any card at the top.

Change: test Today-lean (chips only) against Today-plus (visible links). Write the rule first: most unaided successes wins, then teach-back, then preference. Add J7 ("when is my meeting?" through Sage) and J8 ("explain my course topic"). Use the delays measured in Stage 0, and script an "ask your instructor" fallback. Recruit two struggling readers and two low-end Android users. Round 2 covers every task.

**F10. Should fix: Spanish and voice are left out.** Section: Students; D17. Evidence:
- Read-aloud is absent, though `ReadAloudButton` ships (18 F11, 15).
- Chrome's default dictation sends voice to a third party (15 F13).
- Spanish has no Sage eval. The reading gate scores English only (18 R7), Spanish cards need their own index (16 D5), and the Spanish crisis slang is unreviewed.

Change: Stage 3 adds read-aloud on every card and reply, local voices only, tested on a low-end Android and an iPhone. Ban browser dictation. Decide D17 before Stage 0. If yes, add Spanish evals, Spanish cards and a native crisis review.

**F11. Should fix: the plan skips what peer administrators valued.** Section: Staff; decisions. Evidence:
- Report 10 ranks testing status 5th and LACES import and duplicate checks 3rd and 4th. The plan only requests templates.
- Peers measured whether a student returned after outreach (A8), named a maintainer (A10) and asked for an IT approval packet (10 D8). About 60 of 120 members reported IT limits on AI.

Change: add post-test due dates if D5 is yes, a "returned" field on outreach, Sheets-ready exports, and decisions on the IT packet and a maintainer.

**F12. Consider: 7 of 11 spot-checked citations hold.** Wrong or overstated: "4 to 20 s" (08 measured 70 to 80 s cold); "deep links … all 11" (F5); "15 redesigns" (07 says at least nine; 15 is its row count); "dead links" (01: absent, not broken). These hold: findings 5, 9, 11 and 14, D2's $30 limit, D17 and the Round 1 design.
