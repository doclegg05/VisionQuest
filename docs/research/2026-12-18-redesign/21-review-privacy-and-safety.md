# 21. Review of the redesign plan: privacy, security and student safety

2026-12-18. Plan checked against reports 02 to 19, `security.md` and `CLAUDE.md`.

## Verdict

The plan keeps the right safety core (crisis scan, RLS, local-only AI, human confirmation) and lowers risk overall. But it sets no gate for when real student data may enter, drops two of the three contradictions with owner decisions, and lets student words reach the public repository through cards, eval fixtures and the Stage 0 results file. Its user tests understate benefit and coercion risks. Before Stage 0, fix F2, F3, F4 and the missing decisions. Settle F7 before Stage 1, F5 and F6 before any Stage 2 merge, and F1 before any real student.

## Findings

**F1. Must fix. No gate before real student data.** Hits: Stages, Stage 5.
Evidence: MFA is opt-in, and a shared admin key can promote an instructor (09 F8). The model Mac has no written posture (09 F2). No retention duration is set (09 F7). MFA arrives only in Stage 5, and Round 2 may use a flagged build (18).
Change: add "Gate before real student data". `REAL_STUDENT_DATA` stays unset until: staff MFA or SSO is required and the admin key is retired; the Mac posture is written (FileVault, Ollama log retention, logins, physical access); F2 is resolved; retention is set; the notice is revised; a crisis protocol is published; and counsel has answered the FERPA, 9-9-20 and TANF/SNAP questions (11 F8 to F9a).

**F2. Must fix. Two contradictions with owner decisions dropped.** Hits: Owner decisions, Stage 2, Staff record.
Evidence: plan finding 14 names three, but only D4 (teacher transcripts) became a decision. Two are missing: coordinator intake-packet download, which breaks R10, and the summariser's "emotional state", which breaks D-J (09 F6). The combined extractor would carry mood forward. The staff AI summary and `SageInsightList` (03) are derived from transcripts.
Change: add D22 (packet download) and D23 (D-J) to "Decide before Stage 0". D4 should list every transcript-derived surface: archive, AI Review, insights, summaries, failed-extraction text and the planned AI summary. The extractor schema waits on D23. Bump the notice when D4 lands (09 §5).

**F3. Must fix. Student words can reach the public repository.** Hits: Principle 5, Knowledge, Stage 0, Stage 2.
Evidence: every card is public (16 R4) and carries "real student phrasings" collected "in pilot sessions" (16). Replay fixtures and a labelled extraction set are planned (15). The Stage 0 file holds Round 1.
Change: extend Principle 5: nothing derived from a real student is committed (chats, phrasings, notes, recorded replies, labels, eval failures). Staff write phrasings; fixtures stay synthetic, checked by a lint; the Stage 0 file holds aggregates, no quotes. Add report 16's D6 (private home for staff cards). Obsidian: dedicated vault, Restricted Mode, `.obsidian/` ignored (16 R5).

**F4. Must fix. User testing understates benefit and coercion risks.** Hits: Stage 0, D2.
Evidence: SNAP excludes only $30 of irregular income a quarter; card-type rules went unread and TANF treatment is unknown (18). The plan says "SNAP-safe", and puts SPOKES students in Round 0, which report 18 fills with outside adults. Missing: who recruits, a debrief for the planted wrong answer, and what happens when someone types a real disclosure to a scripted Sage with no crisis scan.
Change: rewrite D2. Sponsor permission first. A non-instructor holds recruitment and the sign-up list. Consent, in English and Spanish, says nothing changes in the program or benefits. The facilitator carries 988 and a disclosure step, and debriefs the planted error. No payment until DoHS confirms amount and card type.

**F5. Must fix. The model gate moves to after merge.** Hits: Sage evals, Stage 2.
Evidence: gating moves to a nightly Mac run; PR CI keeps parity and replay only, so prompt changes merge before red-team or crisis cases run. Report 15 says a GitHub gate needs a private mirror.
Change: a PR touching prompts, tool sets, the extractor schema or the provider carries a Mac eval result before merge. Keep the synthetic cloud gate until the Mac gate has several green nights. Never make the model Mac a runner for the public repo.

**F6. Must fix. The crisis path through the Sage changes is under-specified.** Hits: Sage, Stage 2, Reuse table.
Evidence: the safety layer is the pre-model scan, the 988 net on replies and errors, and instructor cards (03 §8); the plan names only the scan. After the reorder, per-turn context sits in the last user message (15); if that message is scanned or saved, card or memory text raises false alerts and enters history. Gemma 12B takes audio natively (15 F13), bypassing a text scan. Chrome's default speech recognition sends audio off the device (15) and is not on the Avoid list. `crisis-es` is at watch tier (09).
Change: make all layers invariants; scan and save only the student's raw text. Stage 2 adds tests: crisis fixtures at 100%, the 988 block on timeout, cold-start and error paths, compact guardrails present. Voice is transcribed on the box, then scanned; messaging (D9) too. Spanish waits for `crisis-es` at gate. Guard-model flags get a named reader and response time.

**F7. Should fix. Stage 1 deletes more than the evidence supports.** Hits: Stage 1.
Evidence: report 05 marks 15 routes safe now (C4); the plan's 24 include `admin/students/[id]/offboard`, the only export path (05 D9). Report 05 moves the permissions code (C6), which builds the RLS comparison. Cloud paths go in Stage 1 but local-only-by-default waits for Stage 2, leaving no de-identifier under a permissive default (09 R1).
Change: limit Stage 1 to C1 to C9 and keep the offboard route. Move local-only-by-default ahead of any cloud cut. Stage 1's finish line adds: RLS tests at 308 or more, permission agreement at 295 or more, and the offboarding gate.

**F8. Should fix. Exports and attendance.** Hits: Reporting, Stage 4, D12.
Evidence: a threshold of 5 without a second suppressed cell can reveal a TANF recipient (19 R7). Exports need audit rows and OWASP neutralisation (19); the plan names neither. Attendance should be append-only (19). Staff Sage could retype small counts.
Change: D12 adds second-cell suppression, applied in the report library. Staff Sage returns the rendered report, never retyped numbers. Exports write disclosure rows. Attendance is append-only from its first migration, with no location check-in. The purge keeps timesheets until the state sets their retention.

**F9. Should fix. The staff rebuild has no staff-read audit.** Hits: Staff, Stage 4.
Evidence: `security.md` requires `recordStudentView` on every new staff read of student data; list surfaces write nothing today (09 F5).
Change: the queue, record, reports and Staff Sage lookups write tested audit rows.

**F10. Should fix. The auth spike lacks hard criteria.** Hits: Stage 5, D19.
Evidence: Better Auth's 2FA covers only password sign-in by default, and `tid` or `hd` needs an allowlist (19 F15).
Change: the go/no-go adds: MFA on every staff path, OAuth included; tenant allowlists; no account from SSO without an invite; admin-key promotion retired; working revocation.

**F11. Should fix. The appliance lacks controls.** Hits: Stage 7, D6.
Evidence: report 13 (F8, F23) lists the controls: disk encryption with an escrowed key, per-box secrets, encrypted backups, a theft procedure and a named patcher.
Change: Stage 7 adds those controls, plus install-time secrets (never in the image), LAN TLS and RLS roles. D6 names who patches. Per-classroom Macs get the same posture.

**F12. Should fix. Data rights are too narrow.** Hits: D15.
Evidence: deleting a chat leaves the memories and mood derived from it (09 F10). There is no AI consent and no path without AI (09 §7). AI disclosure and a crisis protocol are table stakes (11 F13).
Change: deleting a chat deletes what was derived from it. Add a decision on consent, a path without AI and how often to disclose.

**F13. Should fix. Job requests.** Hits: Stage 6.
Evidence: report 17 allows place, radius and keywords per class, never per student; the Skills Matcher sends answers out (17 F15).
Change: put that rule in the finish line; remove the Skills Matcher send.

**F14. Consider.** No student id argument on `show_my_data`; a test that no staff card reaches the student index; unconfirmed goals (D10) kept out of exports.

## Decisions missing from the list

R10 packet download; D-J; counsel on FERPA, 9-9-20 and TANF/SNAP confidentiality; AI consent, a path without AI and how often to disclose; who owns the Mac's security; public or private staff cards; the guard-model trial and voice (15 D5, D6); who patches appliances; retiring the admin key; the real-data gate.

## Citation spot-check

Matched: cold replies of 70.6 and 79.7 s against a 45 s limit (08); 53% tool text and the 16,384-token relay context (03); 9 ms and 61 ms on 300 passages (16); 15 redesigns, one measured (07); 29 surfaces, 6 files, GED always 0 (02); the three contradictions (09).
Overstated: "24 uncalled routes" is a count, not a safe-now list (05); "SNAP-safe" (18); 62.2% "was run on a smaller Gemma 4", which report 15 says only "probably".
