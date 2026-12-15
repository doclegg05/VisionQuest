# VisionQuest implementation plan from the Fall 2026 academy

December 15, 2026 · Proposed for review · VisionQuest local main at `67741cc8`

**First deliverable.** A learner can save one goal on a phone, leave, find it again and explain the next action. An instructor sees the same goal and whether review is pending. Start with a test of today's experience. Change only the steps that fail.

**Why this comes first.** The cohort closeout (`cohort.md`) found a teacher who removed unnecessary milestones and a planner that worked backward from a chosen date. Our original goal (`goal-statement.md`) still lacks an observed result. A longer plan is useful only if the learner can act on the first step.

This proposal belongs alongside the existing VisionQuest backlog. It does not authorize a build, student access, deployment, data import or external communication. The closeout, original goal, catalog and observation materials are in the local AI-Leadership-Academy repository. All other file paths refer to VisionQuest. The catalog (`cohort-catalog/cohort-catalog.html`) contains private discussion summaries and stays in the academy repository.

## Delivery order and accountability

| Phase | Work | Accountable role | Dependency and exit |
|---|---|---|---|
| 0 | First-day baseline and return visit | Product Sponsor | Verify the synthetic journey first. Keep real-learner evidence separate. |
| 1A | Weekly graduation and employment plan | Advising Owner | Use the reliable first-day path. Learner can adjust a date without losing progress. |
| 1B | Intervention outcomes | Advising Owner | Can follow phase 0 independently. Staff can distinguish contact from return. |
| 2A | Employment journey | Operations Owner | Reuse 1A for next actions. A verified placement reaches existing follow-up exactly once. |
| 2B | Workplace simulations | Curriculum Owner | Start with one approved rubric. Connect to 2A only after standalone practice works. |
| 3A | Intake reconciliation | Operations Owner | Independent of 2B. Start only with a repeatable source and measured duplicate work. |
| 3B | Student-owned stories | Product Sponsor | Start once private draft access is proven. Practice evidence is optional. |

Before starting each item, record one named person against its role, the manual baseline, intended improvement and conditions for stopping. Engineering owns implementation and test evidence. The accountable owner accepts the workflow. Britt decides scope and release. Recheck the active head, `docs/PRODUCT_DECISIONS.md`, `docs/PRODUCT_GUIDE.md` and current readiness work before opening a branch. The December 1 review plan reserves the student Home change (SH1/V2) for Britt. Check for a later decision before touching that layout. Keep Sage as the primary entry point.

## Phase 0 · Verify the first day

1. **Test first.** Reuse `e2e/first-day-journey.spec.ts` for access gates and `e2e/bench-journey-day1.spec.ts` for the 375 px journey. The benchmark goes directly to Goals. Add a separate test navigating from the actual student screen without a direct URL. Cover manual entry and a Sage proposal, including the case where Sage is unavailable.
2. **Trace one goal.** Compare `src/components/chat/GoalReceipt.tsx`, Goals, `src/lib/progression/student-next-step.ts` and the instructor review view. Save, double-tap, refresh, sign out and return. Assert one persisted goal, matching status everywhere, a usable link to it and one accurate next action. A pending review must never appear confirmed. Retry after a failed write must not display a false success.
3. **Fix only reproduced gaps.** Prefer the existing receipt, goal section links and next-step logic. If all checks pass, keep the current behavior and retain the regression test. Escalate any Home redesign to SH1.
4. **Observe separately after program approval.** Use the existing checklist (`day-one-observation-checklist.md`) and printable sheet (`day-one-observation-sheet.pdf`). Record the original baseline separately if available. With three new learners on their own phones, count independent saves before giving hints. Then ask each to reopen the goal and describe what comes next. Record assistance, hesitation and taps separately. Record only aggregate outcomes in the local academy records.

**Exit.** Synthetic tests can establish technical readiness for review. The original field target is 3 of 3 independent saves. Report reopening and accurate recall as separate counts out of three. If anyone needs help, revise the observed obstacle and retest. Until approved observation happens, label the learner result unknown. Do not substitute demo or automated results.

## Phase 1 · Plan a week and respond when progress stalls

### 1A · Work backward from a learner-chosen date

[Graduation planner](https://academy.communitylearningpartners.com/projects/fw8pnq) · [Teacher-tested tracker](https://academy.communitylearningpartners.com/projects/fw89vu)

- **Build.** Extend Goals with an optional target type, target date and weekly availability. Keep program completion and employment dates distinct. Start with one confirmed goal. Use `src/lib/goal-plan.ts` for linked work and the existing progression rules for what is available now. Show one action today and up to three items for the week, with a reason and destination for each.
- **Data and rules.** Store preferences against the learner and goal. Derive suggestions from incomplete prerequisites, verified work and existing tasks. Use a stable goal and source reference when a learner accepts a suggestion. Reuse `StudentTask` where creation permissions allow. Leave staff deadlines intact. If effort or availability is unknown, offer an undated sequence. If time is insufficient, explain the conflict and offer a revised target for confirmation. Sage may explain a plan. Only people confirm commitments.
- **Prove.** Change the date, finish a prerequisite and miss a week. Completed work stays complete, accepted tasks never duplicate, and a waiting learner sees who acts next. Compare the number who can explain their next action with phase 0. Record corrections requested by instructors. Hide suggested dates if recommendations cause missed requirements.

### 1B · Follow an intervention through its outcome

[Waitlist outreach](https://academy.communitylearningpartners.com/projects/mmm4br) · [Student progress tracker](https://academy.communitylearningpartners.com/projects/fw89vu)

- **Build.** Pilot one existing stale-goal signal in `src/lib/teacher/intervention-queue.ts`. Let an assigned instructor claim it, record the agreed action, set a review date and record the outcome from the same queue. Begin with manual contact. Do not send automated messages.
- **Data and rules.** Keep a durable intervention episode linked to the learner, originating alert, assigned staff member, due date and dated events. Reuse restricted case notes for sensitive details. Prevent two open episodes for the same trigger. Keep alert dismissal, outreach, response and resumed participation distinct. Alert reconciliation must not erase the episode. Require a dated activity source or staff confirmation for return. An unanswered contact remains unknown.
- **Prove.** Test simultaneous claims, reassignment, an expired alert, a reply without return, a confirmed return and a later recurrence. Count episodes due for review, overdue cases and verified returns among due episodes. Show unknowns separately. Compare staff handling time with the manual baseline. If ownership or visibility fails, disable new episode writes and preserve the existing queue.

## Phase 2 · Connect employment and practice

### 2A · Carry one opportunity through to retention

[Career Matcher](https://academy.communitylearningpartners.com/projects/jameg8) · [Application tracker](https://academy.communitylearningpartners.com/projects/dhanjn) · [Employment follow-up](https://academy.communitylearningpartners.com/projects/67sytn)

- **Trace before building.** Walk one synthetic opportunity from career interests to saved job, missing qualification, portfolio evidence, résumé version, application, interview, verified acceptance and staff-recorded employment. Record every point where the learner must re-enter information or cannot continue. Fix the first broken handoff in a separate change.
- **Reuse.** Inspect `StudentSavedJob`, `Application`, `src/app/api/applications/route.ts`, `src/lib/placement-bridge.ts` and `src/lib/spokes.ts`. Start with an existing eligible opportunity. Do not assume an external listing ID is an opportunity ID. Preserve source and application dates, link the selected résumé and offer one next action. Keep student claims separate from staff verification. Verified acceptance prompts staff review. Employment starts only when staff record it.
- **Prove.** A saved job never counts as an application. Repeated saves, a listing expiring, a rejected application and a corrected employment date preserve history. One verified placement produces the existing 1-, 3- and 6-month checks without duplication. Report verified starts and, for each due checkpoint, retained, no longer employed and unknown. Disable new links if attribution fails. Keep the underlying application and follow-up tools available.

### 2B · Practice a workplace conversation

[Mock interviews](https://academy.communitylearningpartners.com/projects/un99qz) · [Learner-tested interview practice](https://academy.communitylearningpartners.com/projects/zt8tzj)

- **Build.** Begin in Learning with one fictional scenario about calling a supervisor when transportation falls through. The curriculum owner maps it to a SPOKES competency and approves three observable behaviors. Did the learner explain the issue, propose a workable next step and confirm the arrangement? Offer one specific suggestion, a retry and an optional submission to the instructor.
- **Data and rules.** Version the scenario and rubric. Use a scripted path first, then evaluate local Sage against instructor-scored examples. Keep practice private by default. Save only learner-selected evidence for review. A practice attempt never awards a credential or changes job eligibility. Keep a scripted fallback if the model fails.
- **Prove.** Test partial answers, conflicting feedback, retry, opt-out and instructor access. Compare first and second attempts against the rubric and record instructor disagreements. Keep automated feedback off if it invents facts or contradicts the rubric. Add a job-specific interview from 2A only after the instructor accepts the first scenario.

## Phase 3 · Reduce duplicate entry and preserve learner ownership

### 3A · Reconcile one intake file safely

[Intake reuse](https://academy.communitylearningpartners.com/projects/6e9c2v) · [Report reconciliation](https://academy.communitylearningpartners.com/projects/fw8pnq)

- **Start read-only.** Identify one recurring export, its trusted identifier, permitted fields and source of truth for each field. Compare with `src/app/api/intake/submit/route.ts` and `src/app/api/intake/webhook/route.ts`. Use a synthetic CSV first. Show unchanged, proposed, conflicting, unmatched and invalid rows. Never match on name alone. Without a reliable identifier, stop at review.
- **Then allow reviewed changes.** Require authorized staff to approve each change. Use a batch fingerprint, row key and record version to prevent duplicate or stale writes. Apply approved changes transactionally through shared validation. Preserve restricted change history for reversal. Expire temporary files under the approved retention policy. Keep raw rows out of logs and model requests.
- **Prove.** Include duplicate IDs, blanks, wrong-class records, conflicting values, concurrent edits and a malformed row. Preview writes nothing to learner records. A repeated batch changes nothing. Reversal preserves later staff edits. Compare minutes and corrections per batch against manual entry. Any incorrect match stops writes and returns the tool to preview only.

### 3B · Turn selected evidence into a private story

[Student Story App](https://academy.communitylearningpartners.com/projects/27jmr4) · [Effective Storytelling](https://academy.communitylearningpartners.com/projects/cpatrg)

- **Build.** From Portfolio, let the learner choose one accomplishment and answer three short prompts about the challenge, action and result. Offer an editable reflection, résumé bullet or interview answer. Allow writing without Sage. Never pull in case notes, barriers or unrelated chat.
- **Data and rules.** Check who can read `PortfolioItem` before using it. If staff can read items by default, keep drafts separate until explicit submission. Store selected evidence references and revision history. Require learner approval of the exact text and destination. Existing `ConsentRecord` scopes must not imply publicity permission. Exclude external publishing from this release.
- **Prove.** A private draft is inaccessible to instructors, other students and public links. Declining a draft leaves the original evidence unchanged. Editing requires fresh approval before reuse. Test withdrawal of future access and explain that exported copies cannot be recalled. Track voluntary reuse and factual corrections. Suspend drafting assistance if it adds unsupported claims.

## Verification and release checklist

For each change, attach evidence to the VisionQuest work item and leave learner records out of this repository.

- [ ] Record the named owner, baseline, branch revision, change boundary, expected result and rollback. Use a small, independently reversible change. Prefer additive migrations and preserve previous readers.
- [ ] Run focused domain tests, `npm run typecheck`, `npm test` and affected Playwright journeys in the approved isolated test environment. Include refresh, second session, retries, inaccessible records, keyboard use, screen-reader labels, 375 px and desktop. Keep instructions plain and touch targets large.
- [ ] Enforce learner ownership, staff assignment and organization scope on reads and writes. Exercise denial across learners and classes. Follow VisionQuest audit rules including `recordStudentView` on new teacher-facing student reads. Keep identifiers and content out of diagnostic logs.
- [ ] Keep sensitive AI work local, confirm human decisions and test model unavailability. An unavailable model must never lose a saved record or silently send data elsewhere.
- [ ] Record local, hosted and approved field evidence separately. If a change weakens access controls, loses work or produces a false outcome, disable the affected path, preserve records and recheck the prior workflow. Deployment and any real-learner pilot require separate authorization.

**Next owner.** Britt as Product Sponsor reviews phase 0 and names the responsible instructor. Once authorized, engineering takes the first test-only change. Its handoff should show the initial journey, return visit, instructor status and any reproduced gap. Review those results before committing to the remaining phases.
