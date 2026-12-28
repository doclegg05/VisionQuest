# 09. Privacy and security posture digest

Date: 2026-12-18. Branch `t3/visionquest-product-redesign-planning` (base `94e2bb75`). Static reading only: no database, no network, no build, no test run. Line numbers are at this commit.

## Summary

1. The production AI path is now local-only by declaration and refuses to boot otherwise: `AI_LOCAL_ONLY=true` in `render.yaml:98-99`, and `cloudAiChoiceProbe` stops a production start that names neither local-only nor `AI_CLOUD_INFERENCE=allowed` (`src/lib/boot-probes.ts:114-160`). The Cloudflare edge that the 2026-09-06 review called an uncontracted processor (C3) is gone from the relay design: the Mac dials out over WSS to Render (`docs/runbooks/mac-sage-connection.md:1-12`).
2. The code default is still the opposite: `ai_cloud_policy` defaults to `permissive` (`src/lib/ai/lanes.ts:81`) and an unset `ai_provider` means cloud (`src/lib/ai/provider.ts:29-32`). Safety rests on one environment variable plus a boot probe, not on the routing code.
3. The model host is one personal Mac. Every prompt is plaintext there and on Render. No written host posture (disk encryption, Ollama log retention, physical access) exists in the runbook; it is unknown.
4. Five controls are CI-tested or boot-probed (RLS 308+ DB tests, staff-read audit per single-student GET, de-identification, offboarding completeness, boot probes). Retention purge, student self-export, MFA for staff, and consent for AI use are absent or partial.
5. The code contradicts three owner decisions: instructors can read whole transcripts through the archive and AI Review (2026-07-20 "no teacher transcript access"); coordinators can download full intake packets (R10); the summariser still asks for "emotional state" (D-J open).
6. Students see a grade-3.8 notice (measured), a read-only memory page, two consent toggles and a delete button for chats and files. They cannot export their data, turn memory off, delete a memory, or see a data map.
7. For the redesign, shape (b) (hosted app, identity vault, pseudonymous keys) settles the most open decisions per unit of new duty; shape (a) (all local) settles the AI questions but adds backups, patching and theft risk at every site.

## Method

Read the audit set named in the brief, the two permissions pages, the retention policy and config, the two runbooks, `docs/PRODUCT_DECISIONS.md` (2026-07-20, 2026-10-19, 2026-11-06 entries), and the code files listed. Where a doc claim mattered, I checked the code. Docs dated before December are treated as point-in-time; I say when a finding from them has been closed or is still open in code.

## 1. Data inventory

Access columns come from `docs/permissions/who-can-do-what.md:18-56`, which states it is generated from code rules and checked by a test (`:3-5`). I did not re-derive every cell. "Model host" means the AI process that receives the prompt.

| Category | Where it lives | Student | Instructor | Coordinator | Admin | Model host | Other vendors |
|---|---|---|---|---|---|---|---|
| Identity (name, email, login id, Google sub) | `Student` (`prisma/schema.prisma:12-21`) | own | my classes | own only (sees names with counts) | all | name and login id are in prompts unless the cloud de-identifier runs (local path: sent as is) | Render, Supabase; SMTP for email |
| Benefit status, case number, DOB, address, race, ethnicity, household, emergency contact, signature, signing IP | intake packet (form answers), `SpokesRecord` (`schema.prisma:374-420`) | own, read only | my classes, read only | download: region (regional), state (program) | all | no prompt reads these (2026-09-06 review §2.3; not re-verified for new prompts) | Render, Supabase; Microsoft Power Automate if the intake webhook is fed from Forms (`src/app/api/intake/webhook/route.ts` header) |
| Goals, progress, certifications, portfolio | `Goal` (`:250`), certification models | own | my classes, confirm | counts only | all | yes, in coaching context | Credly (username only, student-entered) |
| Chat transcripts | `Conversation` (`:154`), `Message` (`:174`) | own; can delete a conversation | previews of last message; whole chat through archive download and AI Review (up to 8,000 characters) | refused by the database (R5) | all | yes, every turn | Render, Supabase |
| Sage memories | `SageMemory` (`:1715`) | own, read only | my classes, edit and delete | none | all | replayed into prompts | Supabase |
| Career profile (interests, needs such as rides or child care) | `CareerDiscovery` (`:2004`) | partial | my classes | none | all | yes | Supabase |
| Mood | `MoodEntry` (`:2076`) | own | my classes, read only | none | all, read only | mood extraction runs on the model | Supabase |
| Crisis flags | `StudentAlert` (`:890`), category card only | not shown (F3 of 2026-09-01 fixed per memory notes; not re-verified) | my classes | alert text refused (R10) | all | crisis detection is regex, no model (`src/app/api/chat/send/route.ts:103-130`) | email queue if set |
| Documents and uploads | `FileUpload` (`:688`), Supabase Storage | own; can delete | my classes, download | none | all | gist path only with `cloud_file_processing` consent, and refused under local-only | Supabase Storage |
| Signatures, signed forms | `FormSubmission` (`:1517`, `signatureFileId` `:1522`), `FormResponse` (`:1583`) | own | my classes | packet download (see above) | all | no | Supabase Storage |
| Employment, wages, employer | `SpokesRecord.employerName/hourlyWage`, `Application` (`:1135`) | own applications | my classes | counts | all | job tools read profile, not wage | DoHS CSV export |
| Résumé | `ResumeData` (`:586`) | own | my classes | none | all | résumé assist and extract (batch lane) | employer packet via SMTP (contact block stripped) |
| Consent | `ConsentRecord` (`:1786`), `NotificationPreference.smsConsentAt` (`:124-145`) | own | my classes | none | all | no | none |
| Phone numbers | `NotificationPreference.destination` (`:128`) | own | download only | none | download | substituted by de-identifier on cloud path only | Twilio |
| AI audit and usage | `AuditLog` (`:1501`), `LlmCallLog` (`:2368`, metering only per `docs/DATA_RETENTION_POLICY.md:70`) | none | none | none | all | n/a | none |

Application-layer encryption covers only API keys, MFA secrets and `SystemConfig` secrets (`src/lib/crypto.ts:27-47`, imported by four files: `system-config.ts`, `chat/api-key.ts`, two settings routes). Every other column relies on RLS and Supabase disk encryption.

## 2. Outside parties that can see student data today

| Party | What it sees | Basis in code | Status |
|---|---|---|---|
| Render (hosting) | everything in transit: TLS terminates there; prompts pass the relay adapter on loopback `127.0.0.1:11437` (`render.yaml:104-105`) | `render.yaml` | contract and DPA unknown |
| Supabase (Postgres, Storage) | every row and file | `render.yaml:166-175` storage vars | region and backup tier unknown; review C-items (`ferpa-pii-review.md:351`) still owner checks |
| The Mac model host | every prompt and reply, plaintext, in Ollama's memory and any Ollama log | `docs/runbooks/mac-sage-connection.md:5-12,62-69` | personal machine; relay logs carry connection state only (`:64-65`); Ollama's own logging unaddressed |
| Google (Gemini) | nothing in production while `AI_LOCAL_ONLY=true`; every cloud call refused by `assertCloudInferenceAllowed` (`src/lib/ai/demo-local-only.ts:28-32`) | | dormant path; code default would send if the switch went |
| Google (Fonts) | student's IP and the font name when a résumé preview loads fonts from Google (`src/lib/resume.ts:275-277`); app fonts are self-hosted via `next/font` (`src/app/layout.tsx:3`) | | minor; inference that it fires only on résumé render |
| Sentry | error type and location; messages withheld, no `user`, no request, no breadcrumbs (allowlist scrub, `src/lib/sentry-scrub.ts:226-356`) | | W11 and F14 of earlier audits closed |
| Twilio | phone number, message text (employer, interview time) | `src/lib/sms.ts:63`; consent and handset-verified opt-in (`schema.prisma:130-145`) | whether production has Twilio keys is unknown |
| SMTP provider | email address, message body, employer packets | `src/lib/email.ts`, `render.yaml:182-191` | provider not named in repo |
| Microsoft (Power Automate / Forms) | full intake answers, if that is the feeder | intake webhook header comment | unknown which vendor is wired |
| Employers | first name and last initial, résumé body, certifications, endorsement, per-connection approved card | 2026-09-06 review §2.2 | consent scope `employer_referral` plus per-packet tap (`src/lib/consent.ts:19-29`) |
| WV DoHS | row per student: login id, class, dates, employer, wage, retention | `docs/DATA_RETENTION_POLICY.md:76` | program-administration disclosure, audited |
| Public internet | credential page: name and chosen credentials; `noindex` set (`src/app/credentials/[slug]/page.tsx:14`) | | login id removed (F12/W7 closed) |
| Job and badge APIs (CareerOneStop, Talroo, JSearch, USAJOBS, Credly) | class-level search terms; Credly gets the student-entered username | 2026-09-06 review §2.2 says no student data to job APIs; not re-verified line by line | low |
| OpenRouter | synthetic eval data only; lint and boot lock keep it out of `src/` paths (`.claude/rules/sage-ai.md`) | | not a student-data party by design |
| Cloudflare | none in relay mode | runbook `:1-12` | was C3; closed for the relay design |

## 3. Controls and how each is verified

| Control | Where | Verification | Gaps |
|---|---|---|---|
| Row-level security | 99 distinct tables get `ENABLE ROW LEVEL SECURITY` across migrations (grep count) against 97 models; `src/proxy.ts:245-248` strips client `x-vq-*` headers; context via `src/lib/rls-context.ts:17-45` | CI: hermetic Postgres, `check-db-suite.mjs --min 308` (`.github/workflows/ci.yml:240-245`), permission-table agreement `--min 295` (`:372`); boot probe for `RLS_CONTEXT_INJECTION` and `ADMIN_DATABASE_URL` (`src/lib/boot-probes.ts:39-57`) | 119 of 210 permission pairs rest on a test; 91 on reading alone; 18 tables not probed (`who-can-do-what.md:133-141`). The admin client bypasses RLS in about 95 files by design (`:92-104`). |
| Staff-read audit | `recordStudentView`, sampled one row per actor, student, surface, day; archive download unsampled and fail-closed (`src/lib/audit.ts:97-176`) | Unit tests with real permission code (`src/app/api/teacher/staff-read-views.test.ts`) | Wired in 36 files. List surfaces that show many students (intervention queue, form responses, grant-KPI student list, failed extractions list) write no per-student row: 4 of 8 teacher GET routes I sampled (`forms/responses`, `failed-extractions`, `reports/grant-kpi/students`, `intervention-queue`) contain no audit call at all. Inference: by design for lists, but an auditor reading "who saw this student" will miss them. |
| De-identification | `TokenVault` and decorator applied in the resolver's cloud branch only (`src/lib/ai/provider.ts:322-364`); memory content pseudonymised at write on every path (`src/lib/sage/memory/store.ts:131-152`) | Unit and property tests per runbook (`docs/runbooks/ai-deidentification.md`) | Inert in production for prompts, because nothing goes to the cloud. Third-party names, document bytes and small-cohort re-identification remain, as the runbook says. |
| Local-only routing | `isDemoLocalOnlyRequired` (`demo-local-only.ts:22-26`), approved-origin check and hosted-domain refusal (`:50-66`), boot probe (`boot-probes.ts:114-160`) | Boot-probed; unit tested (`boot-probes.test.ts`) | Code defaults remain cloud-permissive (`lanes.ts:81`, `provider.ts:29-32`). The `emotional` lane has no tasks mapped (`lanes.ts:23-28`). |
| Retention and purge | `config/retention-policy.json`; `scripts/retention-purge.mjs` | A test keeps doc and config in step (`DATA_RETENTION_POLICY.md:30`) | Every duration is "PROPOSED" (`:3`). Purge covers only rate-limit rows and failed extractions (`retention-policy.json` `purgeable`). No student data is ever purged; no cron. |
| Offboarding export | `src/lib/student-archive.ts:209`; admin route `src/app/api/admin/students/[id]/offboard` | `offboarding-completeness` benchmark at gate tier, 42 models (`DATA_RETENTION_POLICY.md:66`) | Admin-only; no hard delete exists (`:99`). |
| Consent | `ConsentRecord` with scopes `cloud_file_processing`, `employer_referral` (`src/lib/consent.ts:18-30`) plus `sage_notice:<version>` acknowledgements (`src/lib/about-sage/notice.ts:28-32`) | Unit tests | No consent scope covers AI coaching itself; the notice is an acknowledgement, not consent. SMS consent is separate and well built (handset code). |
| MFA | TOTP with replay counter (`src/lib/mfa.ts`); challenged only when `mfaEnabled` (`src/app/api/auth/login/route.ts:332`; Google path `src/app/api/auth/google/callback/route.ts:280`) | Unit tests | Opt-in for every role. I found no code that requires MFA for admins or staff. Staff Microsoft sign-in (2026-11-06 decision) not found in `src/app/api/auth/`. |
| CSRF and headers | Origin check (`src/proxy.ts:159-186`), matcher closes the file-suffix bypass (`:276-309`) | Unit tests; API auth audit (218 routes, 0 warnings, per `2026-09-23-security-performance-release.md:84`) | none found |
| Log PII | `studentLogKey` (`src/lib/log-keys.ts:20-28`), ESLint rule (security rules) | CI lint | none found |
| Crisis detection | regex before provider resolution (`route.ts:103-130`) | `crisis-en` gate benchmark | `crisis-es` still watch tier pending native review |
| Demo isolation | `demoAgainstRealDataProbe` (`boot-probes.ts:72-80`) | boot-probed | `REAL_STUDENT_DATA` is unset today (mock data only) |

## 4. Open decisions and unresolved findings

Findings from earlier audits, current state checked in code where marked.

| ID (source) | Finding | State on 2026-12-18 |
|---|---|---|
| C1 (FERPA review) | Document bytes bypassed routing | Closed: `file-gist.ts:76` resolves through `resolveAiProvider`; consent is an added gate |
| C2 | Personal Gemini key first | Closed for record data: allowlist `=== "public_program"` (`provider.ts:48-56`); the key setting still exists (`src/app/api/settings/api-key/route.ts`) |
| C3 | Cloudflare in local path | Closed for relay mode; cost document wording not re-checked |
| C4 | Gemini billing tier | Moot while local-only; reopens with any cloud lane |
| W5, W6 | Embeddings untagged, silent call sites | Embeddings now take a sensitivity and audit (`embedding-provider.ts:105-192`); under local-only they are refused, so retrieval is keyword-only |
| W8 | Third-party names in memory | Open by design; pinned by test (`store.ts:120-124`) |
| W12 | `SpokesRecord` sensitive columns unencrypted | Open |
| D-A to D-K (FERPA review Part 8) | Cloud policy, vendor, lanes, notice, counsel questions, identity vault | D-C effectively done; D-F moot; D-G partly done (notice exists, no consent scope); D-A, D-B, D-D, D-E, D-H, D-I, D-K open; D-J open: summariser still asks for "emotional state" (`src/lib/chat/conversation.ts:285,339-340`) |
| F11 (2026-09-01) | Shared admin key promotes an instructor | Open, described in `who-can-do-what.md:73` and `:83` |
| F16 | Staff-read audit coverage | Single-student GETs covered and tested; list surfaces not |
| Permissions page | Instructors can read whole chats (archive, AI Review) against the 2026-07-20 decision | Open (`who-can-do-what.md:60`) |
| Permissions page | Coordinators can download full intake packets, against R10 | Open (`who-can-do-what.md:61`) |
| Permissions page | Staff-email intake files a staff member as a student | Open (`who-can-do-what.md:74`) |
| `why-each-role-needs-access.md` | 11 instructor access rows say "No reason found" | Open; FERPA's legitimate-interest test needs a reason per row |
| Owner ruling (`PRODUCT_DECISIONS.md:501`) | "FERPA does not apply to coordinators and admins" | Recorded; not reconciled with the review's position that FERPA follows the record (`ferpa-pii-review.md:42`) |
| Retention | All durations proposed, none confirmed | Open |
| Ops | Supabase region, backup tier, restore drill; production Twilio/SMTP/Sentry settings | Unknown from the repo |

## 5. What a student can see and control today

| Feature | Exists | Evidence |
|---|---|---|
| AI notice, acknowledged once per version, gate before student pages | Yes | `src/app/sage-notice/page.tsx:27-63`; full text public at `/about-sage` |
| Notice reading level | Grade 3.8 overall, every section 2.9 to 4.5, key points 3.1 (measured with `assessReadability` from `src/lib/sage/readability.ts`); a test holds it at grade 6 or below (`src/lib/about-sage/notice.test.ts:68-80`) | |
| Notice honesty | States staff can download all chats and see message previews (`notice.ts:84-86`) and that retention is unset (`:76`) | matches the permissions page |
| AI disclaimer under the chat box | Yes | `notice.ts:150-153` |
| See what Sage remembers | Yes, read only | `src/app/(student)/memory/page.tsx`; GET only at `src/app/api/student/memories/route.ts:33` |
| Edit or delete a memory | No; "tell your teacher" (`memory/page.tsx:22-25`); staff can PATCH and DELETE (`src/app/api/teacher/students/[id]/memories/route.ts:62,114`) | |
| Turn memory off | No | no setting found |
| See what was shared with employers | Yes | `SharedWithEmployersPanel` on the memory page |
| Consent toggles | `cloud_file_processing`, `employer_referral`, SMS opt-in with handset code | `src/components/settings/ConsentSection.tsx:46-65` |
| Delete a chat | Yes, hard delete, audited (`src/app/api/chat/conversations/[id]/route.ts:19-48`) | Inference: memories and mood entries derived from that chat stay, since `SageMemory.sourceId` and `MoodEntry.conversationId` are plain strings with no foreign key (`schema.prisma:1715-1735,2076-2085`) |
| Delete a file | Yes (`src/app/api/files/route.ts:63`) | |
| Export own data | No; admin offboarding only (`DATA_RETENTION_POLICY.md:98`) | |
| Delete account | No; no hard delete exists (`:99`) | |
| Coaching staff cannot read | No | see section 4 |

## 6. Leverage from architecture

| | (a) Everything local to one site | (b) Hosted, identity vault, pseudonymous app DB | (c) Today |
|---|---|---|---|
| Who sees plaintext | site staff and the site machine only | host and DB vendor see pseudonymous behaviour data; vault reachable only through one audited service | Render, Supabase, one personal Mac |
| Controls that become unnecessary | cloud policy switch, lanes, de-identification decorator, boot cloud probe, Sentry scrub (if no Sentry), Twilio/SMTP vendor review if not used, multi-site RLS (one site per install) | de-identification of structured identifiers (no name can reach a prompt builder that cannot read the vault); most per-prompt "no DOB in prompt" tests | none |
| New duties | per-site backups and restore drills; OS and model patching; disk encryption; device theft and disposal; uptime with no on-call; a staff member who owns the box; updates shipped to many installs; cross-site reporting needs an export path | a second schema and role; one identity service replacing about 115 `displayName` and 48 `email` reads (`ferpa-pii-review.md:298`); lint against vault columns in prompts; vault backups held to a higher bar | the current list, plus the open items in section 4 |
| Open decisions it settles | D-A, D-B, D-E, D-F, C4 (no cloud processor); most of D-H(2) because no subprocessor sees DoHS data; Render and Supabase DPAs | D-K by construction; makes D-A safer to answer yes, because a cloud lane would receive no structured identifier; a breach of the app DB stops being a breach of identities | none |
| Decisions it leaves | D-J (emotional content), retention, staff transcript access, coordinator packet access, MFA | same, plus the vault's location and who may resolve aliases | all |
| Fit with the owner's purposes | strongest P6 story ("your words never leave this building"); weakest S3 and S4, because state reports need cross-site data | P6 and S3 together: reports run on pseudonyms and resolve names only at export | P6 claim is true for AI today but rests on one env var and one Mac |

Inference: (b) is the shape that keeps one product for all sites while making the privacy claim structural. (a) is worth offering as a deployment mode for a site that demands it, if the redesign keeps the app small enough to install. The owner's stated plan of one Sage install per classroom (recorded outside the repo, 2026-12-09; the repo still calls per-classroom models shelved) leans toward (a) for the model only. That is a fourth shape worth naming: hosted app plus vault, with the model local to each classroom. It keeps one database for reports and moves the model's plaintext into the classroom.

## 7. The bar for best in class

| Feature | Why it matters for adults on public benefits | Today |
|---|---|---|
| Plain-language data map: each kind of data, who sees it, how long, where it goes | Recipient status is itself protected (W. Va. Code 9-9-20, `ferpa-pii-review.md:58`); trust is the adoption risk (Cal State example, `:214`) | Partial: the notice covers chats, notes, moods and staff access at grade 3.8; no per-field map, no vendor list, retention says "not set" |
| Student controls over memory: view, correct, delete, pause | Memory replays into every prompt | View only |
| Coaching staff cannot read by default, with a logged break-glass | Students disclose more when they know who reads | No: archive and AI Review expose transcripts |
| Minimal collection at intake | Intake holds race, household, case number, emergency contact; reports need some of it | No minimisation layer; identity and behaviour share tables |
| Take-it-with-you export in a readable format | Students leave programs and need their résumé, certificates and record | No self-serve export; the archive exists and could be reused |
| Local AI, stated and enforced | Strongest promise available | Yes in production config; not in code defaults |
| Consent for AI coaching with a working no-AI path | Makes the notice a choice | Acknowledge-or-sign-out only (`sage-notice/page.tsx:59-60`) |
| Retention that runs | A promise nobody enforces is a liability | No |
| Access receipts: "these staff opened your record this month" | The audit rows already exist | Not shown to students |
| MFA required for staff and admins | Staff accounts reach every record in a class or the state | Opt-in |
| Crisis handling without a model | Safety cannot depend on uptime | Yes |

## Findings

- F1. Production is local-only by environment and boot probe (`render.yaml:98-99`, `boot-probes.ts:114-160`); the code defaults are cloud-permissive (`lanes.ts:81`, `provider.ts:29-32`).
- F2. Cloudflare is out of the relay design; the new single point of plaintext and availability is one personal Mac with no written security posture.
- F3. Under local-only, embeddings are refused, so RAG and memory retrieval run on keywords only (`embedding-provider.ts:65,183,212`). Privacy and retrieval quality are coupled today.
- F4. RLS is enabled on 99 table names and tested in CI with at least 308 database tests; 91 of 210 permission pairs still rest on reading alone.
- F5. Staff-read auditing covers single-student views and is tested; multi-student list surfaces leave no per-student trace.
- F6. Three owner decisions are contradicted by code: teacher transcript access, coordinator intake-packet access (R10), and the "emotional state" summariser (D-J).
- F7. No student data is ever purged, no student can export or delete their account, and all retention durations are proposals.
- F8. MFA is opt-in for every role, and the shared admin key can still promote an instructor without their password.
- F9. The student notice reads at grade 3.8 and is tested at grade 6 or below; it is honest about staff access. It is an acknowledgement, not consent, and offers no AI-free path.
- F10. Deleting a chat leaves memories and mood entries derived from it (inference from schema: no foreign keys).

## Risks

- R1. Removing or misspelling one Render variable reopens the cloud path; the probe stops the boot, but a deliberate `AI_CLOUD_INFERENCE=allowed` sends `student_record` prompts to Gemini under `permissive` with no contract in place.
- R2. Theft, compromise or a shared login on the model Mac exposes every prompt; Ollama's own logs are unmanaged.
- R3. A breach of the app database is a breach of identities, benefit status and transcripts together, because they share tables and the `vq_app` role.
- R4. The redesign's "replace RAG with local files or an Obsidian vault" idea would put grounding documents on disk; if student-derived notes go there too, every control in section 3 must be rebuilt for files (no RLS, no audit).
- R5. Launch with the current retention posture means data accumulates with no end date.

## Decisions for the owner

- D1. Make local-only the code default (`ai_cloud_policy` default `local_only`, unset `ai_provider` meaning local), so safety stops depending on one variable.
- D2. Choose the architecture: (a), (b), (c), or hosted app plus vault with a classroom-local model.
- D3. Confirm or replace the 2026-07-20 "no teacher transcript access" decision, then make the archive and AI Review match it.
- D4. Reconcile R10 with the coordinator intake-packet download.
- D5. Confirm retention durations and approve a purge job for student data.
- D6. Require MFA for staff and admins; retire the shared admin key path.
- D7. Give students memory controls (delete, pause) and a self-serve export.
- D8. Revisit the ruling that FERPA does not apply to coordinators and admins against the legitimate-interest test, and fill the 11 "No reason found" rows.
- D9. Settle D-J: drop "emotional state" from the summariser or map mood and summary tasks to the `emotional` lane.
- D10. Write and keep the model host's security posture (disk encryption, log retention, who has physical access).

## Could not verify

Production environment values beyond `render.yaml`; whether Twilio, SMTP or Sentry are configured in production; Supabase region, backup tier and restore history; the Mac's disk encryption and Ollama log settings; contracts or DPAs with Render, Supabase, Twilio or the SMTP provider; which external form service feeds the intake webhook; whether the 2026-09-01 F3 fix (crisis card hidden from students) still holds; job-API payloads line by line.
