# 19. External reporting and platform choices

Research date: 2026-12-18. Web reading and package-registry lookups only. Nothing was installed or built, and no repo content went to an outside service. This report goes deeper than report 14 on the items the redesign plan needs to settle. It does not repeat report 14's tool survey.

Grades. "Verified" means I read the primary source today and the URL is in the source list. "Unverified" means a search summary, a secondary page, or my own reading of a gap. Anything labelled "estimate" is my arithmetic from repo line counts, not a measurement. The claims ledger at the end grades each claim.

## Answer

The state side of this product runs on files, not APIs. LACES takes CSV imports for class hours, employment and assessments, and it matches rows by its own Student ID or a client External ID. TANF counts only actual hours that a case file documents, and most activities a SPOKES student does must be supervised at least once each day they are scheduled. So attendance has to be an instructor-confirmed record. A student tapping "I'm here" is not enough on its own. Build one attendance model shaped for those two consumers, and five fixed exports on top of it. On the platform side, keep row-level security as the only enforcement layer and drive it from one TypeScript policy table. The repo's December decision against outside permission services still holds, and the per-classroom appliance makes it hold harder. Trial Better Auth to replace the hand-built sessions, MFA and Google sign-in and to add Microsoft sign-in. Replace pg_cron-over-HTTP and the hand-built queue with pg-boss, which runs unchanged on any Postgres 13+ box. Keep React Hook Form and Zod. Do not adopt an AGPL signing or survey product. Keep policy in versioned Markdown that both screens and Sage read. Add a student self-export, a retention job and an append-only audit table. One catch comes before all of this. On 2026-12-01 Britt said attendance and hours are "not now", so the attendance half of this design waits on that decision (D1).

## Findings

### Attendance and hours

**F1. TANF counts actual, documented hours, never scheduled ones.** 45 CFR 261.60(a): "It is not sufficient to report the hours an individual is scheduled to participate in an activity." 261.61(e) lists the acceptable evidence for someone not employed: "time sheets, service provider attendance records, or school attendance records." Excused absences count only if the person "must have been scheduled to participate." The cap is 10 state-designated holidays plus 80 hours a year, and no more than 16 of those hours in a month (261.60(b)). Homework counts too: supervised homework, plus up to one unsupervised hour per class hour (261.60(e)). Verified.

**F2. TANF requires daily supervision.** 45 CFR 261.2 says vocational educational training, job skills training, education directly related to employment, and job search and readiness "must be supervised on an ongoing basis no less frequently than once each day in which the individual is scheduled to participate." Verified. That settles the check-in question. A QR code or a geofence can record arrival, but the countable record needs a supervising person's confirmation for that day.

**F3. The state's Work Verification Plan sets the documents, not the federal rule.** 261.62(b) makes each state describe, per activity, "the documentation it uses to monitor participation" and its internal controls. Verified. Report 11 found, from search summaries, that West Virginia uses a monthly participant timesheet, form DFA-TS-12. The summaries say it is signed by the site supervisor and the participant and due by the fifth working day of the next month. The 2021 plan PDF would not load for me, so those details stay unverified. An archived manual page also says SPOKES attendance counts toward the federal rate only for limited weeks. That page dates from about 2016 and is unverified as current.

**F4. NRS counts contact hours and needs 12 of them to make a participant.** The April 2025 NRS Technical Assistance Guide defines contact hours as "Hours of instruction or instructional activity that the participant receives from the program." It counts classroom instruction, assessment that informs instruction, tutoring and learning labs, but not "Time used simply to administer tests." Hours feed Tables 4, 4B and 4C. A participant has "at least 12 contact hours in a period of participation." Distance learners need the same 12 hours through contact "where participant and program staff can interact and through which participant identity is verifiable". After that, states may add proxy hours by one of three models: clock time, teacher verification or learner mastery. The guide adds that attendance "should be reported daily or weekly". Verified.

**F5. Exits come from hours.** The NRS exit date "cannot be determined until 90 days have elapsed since the person last received services." LACES says "Exit dates do not populate until 90 days after the student's last hours date." Verified, two sources. If hours are missing or late, the post-exit employment measures land in the wrong quarter.

**F6. LACES takes hours as CSV and publishes no column list outside the app.** The Class Attendance Hours Import page says the file "MUST be saved as a .CSV file". It offers a report-based import and a "Row Per Day" import that matches by Student and Class IDs or a Class Registration ID, including External IDs. "Multiple rows for a student may be added to import different hours types." The column headings live in a template downloaded inside LACES. Verified for the rules. The columns themselves are not public. LACES matching treats Student ID and External ID as definitive. A name match also needs a birthdate plus phone, address or email. Verified.

**F7. An event-per-session model is the accepted shape.** Ed-Fi, the K-12 data standard, models attendance as events: StudentSectionAttendanceEvent, StudentSchoolAttendanceEvent and StudentProgramAttendanceEvent ("whether a student is in attendance to receive or participate in program services"). A category descriptor holds values such as "Present, Unexcused absence, Excused absence, Tardy". Verified on the Ed-Fi reference page. I am borrowing the shape here, not proposing an Ed-Fi connector.

### Exports and formats

**F8. LACES has a separate employment import that VisionQuest cannot feed.** Its required columns are "SSN or Student ID", "Quarter" (calendar, not NRS) and "Quarterly Earnings", and only students with a period of participation and an exit date are eligible. Verified. Quarterly earnings come from wage records, which VisionQuest does not hold. Do not build this export.

**F9. NRS federal tables are aggregates the state builds.** The 2025 guide lists Tables 1 to 11, plus 14 and 99. Table 4 and 4C carry attendance, and Table 5 carries the exit-based primary indicators. Verified from the guide's table list. Local programs either produce the tables or "submit their individual student data to the State for aggregation." In West Virginia, LACES does that. VisionQuest should feed LACES and never compute NRS tables itself.

**F10. CASAS TOPSpro formats are not public.** LACES has a TOPSpro import, and a generic assessment import "instead of building a file with TOPSPro column headings" (search summary). I found no public TOPSpro Enterprise file spec. Unverified. SPOKES uses TABE, not CASAS, according to report 11 (unverified). An assessment export is out of scope until the state asks for one.

**F11. CSV and XLSX libraries.**

| Library | License | Latest on npm | Status |
|---|---|---|---|
| csv-stringify | MIT | 6.9.0, 2026-09-25 | Maintained. Streams. Verified |
| write-excel-file | MIT | 4.1.18, 2026-12-17 | Write-only XLSX, small. Verified version; feature fit unverified |
| SheetJS `xlsx` | Apache-2.0 on npm | 0.18.5, 2022-03-24 | SheetJS's docs say the npm registry "is out of date". Current is 0.20.3 from its own CDN. Verified. Advisories GHSA-4r6h-8v6p-xvw6 and CVE-2024-22363 affect the npm build (search summaries) |
| ExcelJS | MIT | 4.4.0, 2023-10-19 | No release in 26 months. Verified. One report of unpatched 2026 CVEs is single-source and unverified |

OWASP lists the leading characters to neutralise against formula injection: `=`, `+`, `-`, `@`, tab, carriage return, line feed, and their full-width forms. Verified. The repo's `src/lib/csv.ts` covers the first four, per report 02's predecessor audit. The full-width forms are worth checking.

**F12. No federal rule fixes a small-cell threshold.** The PTAC disclosure-avoidance FAQ, last updated October 2012, sets no mandatory number. A copy quoted in a search summary says 3 is a statistical floor and agencies pick 5 or 10. State education practice is mostly 10: North Carolina, Maryland and Arkansas, per their posted rules (search summaries). The CMS policy for health data suppresses 1 to 10 and shows zero. The HHS copy returned 403, so that rests on a summary. Unverified individually, but every source agrees that 10 is the common choice and that one suppressed cell can be recovered from totals unless a second cell is also suppressed. The repo's region forms rollup suppresses under 5 today (report 02).

### Authorization

**F13. Outside permission engines do not fit one app with RLS.**

| Option | License, release | Fit |
|---|---|---|
| Postgres RLS plus one typed policy table in code | n/a | Already the plan in `docs/plans/2026-12-01-review-findings-specs.md` (RH1, RH3, RH4): `can(actor, action, resource)` in code, RLS as the backstop, both tested from the same table |
| CASL (`@casl/ability`, `@casl/prisma`) | MIT, 7.1.4 and 2.2.1, 2026-12-01 | In-process. Its README says it defines rules "using Prisma `WhereInput`" and needs Prisma Client 4.16+. It could generate both the `can()` answer and Prisma filters. It does not write RLS policies |
| Cerbos | Apache-2.0; `@cerbos/orm-prisma` 7.0.0, 2026-12-07 | A separate policy decision service. Its adapter turns a query plan into a Prisma `where` (search summary of its docs). One more service on every appliance |
| OpenFGA | Apache-2.0; SDK 0.9.8, 2026-11-12 | Zanzibar-style relationship store, a separate service with its own copy of who-relates-to-what |
| Oso open-source library | Apache-2.0; npm 0.27.3, 2024-01-13 | Archived. The README says "It's no longer maintained" and points to the paid Oso Cloud. Verified |
| ZenStack | MIT; `@zenstackhq/orm` 3.10.5, 2026-12-08 | Access rules in the schema, enforced in the ORM. Version 3 ships as its own ORM package; whether it still wraps Prisma is unverified |
| Supabase pattern | Docs | A custom access token hook adds role claims, an `authorize()` SQL function reads them inside policies (search summary). Performance advice is verified: wrap `auth.uid()` in `select` so it runs once per statement, index every filter column, name the role with `to` |

The repo's 2026-12-01 decision was "No outside service", with CASL named as an option "if the hand-written module grows awkward". That still holds, for three reasons. Oso's library is gone. Cerbos and OpenFGA each add a service to every classroom box. And none of them enforces at the database, which is where student data has to be protected when Sage or a script reads it. Verified against the repo text.

### Authentication

**F14. Auth library status in December 2026.**

| Option | License, release | Status |
|---|---|---|
| Better Auth | MIT, 1.7.30, 2026-12-07 | Active. The team joined Vercel on 2026-07-07; the post promises to keep auth "open source, framework and platform agnostic" and says nothing on license or governance. Verified |
| Auth.js / NextAuth | ISC, next-auth 4.24.15 and @auth/core 0.41.3, both 2026-07-20 | Maintained by the Better Auth team since 2025-09-22 for "security patches and urgent fixes". Verified from the npm dates and a search summary of the announcement |
| Lucia | MIT, 3.2.2, 2024-10-20 | npm marks it deprecated: "Please see https://lucia-auth.com/lucia-v3/migrate". Verified |
| Supabase Auth (GoTrue) | MIT; auth-js 2.120.1, 2026-12-15 | TOTP and phone MFA, enforced through an `aal2` claim in restrictive RLS policies (verified). Passkeys are beta and "experimental" since 2026-05-28 (search summary). Running it on an appliance means one more container |

**F15. What Better Auth covers.** The Microsoft provider keys accounts on the Entra `oid` claim, and its docs say email "must not be used for authorization decisions". Verified. Microsoft's own claims reference agrees: store users by `oid` or `sub`, with `tid` for the tenant, and use the issuer's tenant GUID "to restrict the set of tenants that can sign in". Verified. For Google, Google's docs say to check the `hd` claim in the ID token and not rely on the `hd` request parameter, and to key on `sub`. Verified. The two-factor plugin has TOTP, email or SMS codes, single-use backup codes, a shared lockout counter and 30-day trusted devices. It enforces 2FA only on credential sign-in endpoints by default. OAuth and passkey sign-ins need custom hooks. Verified. The passkey plugin is built on SimpleWebAuthn (MIT, 14.2.1, 2026-12-15) and adds a `passkey` table. Verified. The Prisma adapter runs on Prisma 6, but not on Prisma 8, which is at release candidate. Verified.

**F16. Passkeys on a shared phone unlock for whoever can unlock the phone.** Microsoft's guidance says "all users who are able to unlock the current device will be able to access the account" (search summary). Unverified at source, but it follows from how platform passkeys work. NIST SP 800-63B-4 says verifiers "SHALL offer at least one phishing-resistant authentication option at AAL2". It restricts SMS and bans email for out-of-band codes. It allows syncable passkeys at AAL2 and not AAL3. Verified.

### Background jobs

**F17. Only an in-database library runs unchanged on a plain Postgres box.**

| Option | License, release | Needs | Failure reporting |
|---|---|---|---|
| pg_cron + pg_net (today) | PostgreSQL license; pg_net Apache-2.0 | `shared_preload_libraries` entry, one database per cluster, pg_net for HTTP | `cron.job_run_details`, which "are not cleaned automatically" (verified). pg_net is asynchronous, so a 500 from the app reads as success. The repo already records this gap in its Known Issues |
| pg-boss | MIT, 12.43.0, 2026-12-17 | Node 22.12+, PostgreSQL 13+ | Retries with backoff, dead letter queues "with redrive", an MIT dashboard (`@pg-boss/dashboard` 2.1.1), an `error` event. Verified |
| Graphile Worker | MIT, 0.18.1, 2026-12-02 | Node 22.18+, PostgreSQL 12+ | 25 attempts over about 3 days by default, crontab with backfill, runs embedded in a Node process. Verified |
| Render cron | Render pricing | A separate Render service | Run history and logs per run. At most one run active. UTC only. $1 monthly minimum per job. No failure alert named in the docs. Verified. It does not exist on an appliance |

Whether the stock `postgres` Docker image ships pg_cron and pg_net is unverified. I believe it does not, which would make the appliance build its own image.

### Forms and signatures

**F18. Licenses decide most of this.**

| Option | License, release | Verdict |
|---|---|---|
| React Hook Form + Zod | MIT; 7.93.0, 2026-12-05; zod 4.6.7 | Already dependencies. Keep |
| RJSF | Apache-2.0, 6.11.1, 2026-11-05 | Renders a form from JSON Schema. Fits forms defined in handbook files |
| JSON Forms | MIT, 3.9.0, 2026-12-07 | Same job, with a separate layout schema |
| SurveyJS | Form Library MIT (`survey-core` 3.4.0, 2026-12-18); Creator under a commercial license | The renderer is free. The visual builder is paid. Verified from the LICENSE file |
| Formbricks | AGPLv3, except named MIT packages and an `ee` folder | Avoid. Verified |
| Documenso, DocuSeal | AGPLv3 | Avoid embedding. Verified |
| pdf-lib | MIT, 1.17.1, 2021-11-06 | No release in five years, and the repo uses it for stamped intake packets. Verified. `@pdfme/pdf-lib` is an MIT fork released 2026-10-21 |
| @react-pdf/renderer | MIT, 4.9.2, 2026-11-26 | Builds new PDFs from React components. Fits timesheets |

**F19. Signing in-app is legal without a vendor.** West Virginia's Uniform Electronic Transactions Act says "If a law requires a signature, an electronic signature satisfies the law" (W. Va. Code 39A-1-7(d)). Verified. Where a law requires written notice to a consumer, E-SIGN (15 U.S.C. 7001(c)) requires affirmative consent after disclosures. Records must be kept "capable of being retained and accurately reproduced" (7001(e)). Verified. The repo already has a signature pad and a stamped-PDF path. What the record needs is a consent step, the signer, the time, and a hash of the exact document signed.

### Policy files

**F20. Git-backed editors give non-technical staff a review step.** In Decap CMS (MIT, 3.20.0, 2026-12-16), editorial workflow saving a draft "Creates a new branch... and opens a pull request". Publishing merges it. Entries show Draft, In review or Ready. Verified. TinaCMS (Apache-2.0, 3.15.4) is a second git-backed editor; I did not read its workflow docs. Payload (MIT, 3.97.0) has drafts and versions, publish limited by an access rule, and scheduled publish that needs a job runner. Verified. Payload keeps content in the database rather than in files, so Sage would read it through an API. Docusaurus (3.10.2) and Nextra (4.6.1) publish Markdown sites. Neither is an editor, and Nextra's last release was 2025-12-04.

### Data rights, retention and audit

**F21. FERPA, if it applies, sets the clock and the log.** 34 CFR 99.10(b) gives 45 days to provide access to records. 99.10(e) bars destroying records while a request is open. 99.32 requires a record of "each request for access to and each disclosure", naming the parties and "the legitimate interests", kept "as long as the records are maintained". Verified. Whether FERPA reaches this adult program is a counsel question (report 11).

**F22. Postgres audit tools.** pgaudit (PostgreSQL license) logs statements, not rows. Supabase's page warns `log_rows` "can expose sensitive values" and that global logging "can generate many logs". Logs go to Supabase's log store, not a table. Verified. supa_audit (Apache-2.0) writes old and new row JSON to `audit.record_version` through triggers, and its README advises against tables above "3k ops/second". Verified. pg_partman (PostgreSQL license) drops old partitions, which suits time-based purges. Verified license only.

## Adopt, trial, avoid

| Bucket | Item | License | Latest release | Why |
|---|---|---|---|---|
| Adopt | Postgres RLS + one typed policy table | n/a | n/a | F13; already planned as RH1 |
| Adopt | csv-stringify | MIT | 2026-09-25 | F11; LACES takes CSV |
| Adopt | React Hook Form + Zod (keep) | MIT | 2026-12-05 / 2026-10-12 | F18 |
| Adopt | @react-pdf/renderer for timesheets | MIT | 2026-11-26 | F18 |
| Adopt | Append-only audit table (own SQL) | n/a | n/a | F21, F22 |
| Trial | Better Auth with Microsoft, Google, 2FA, passkey plugins | MIT | 2026-12-07 | F14, F15; spike against the RLS identity path first |
| Trial | pg-boss | MIT | 2026-12-17 | F17; runs on the appliance unchanged |
| Trial | RJSF or JSON Forms for handbook-defined forms | Apache-2.0 / MIT | 2026-11-05 / 2026-12-07 | F18 |
| Trial | Decap CMS editorial workflow for the handbook | MIT | 2026-12-16 | F20 |
| Trial | write-excel-file for the one XLSX export | MIT | 2026-12-17 | F11 |
| Trial | supa_audit on a few tables | Apache-2.0 | n/a | F22 |
| Trial | `@pdfme/pdf-lib` in place of pdf-lib | MIT | 2026-10-21 | F18 |
| Watch | CASL | MIT | 2026-12-01 | Only if the hand-written `can()` gets awkward |
| Watch | Graphile Worker | MIT | 2026-12-02 | Equal alternative to pg-boss |
| Watch | Payload drafts for in-app policy editing | MIT | 2026-12-16 | Only if git editing fails with staff |
| Watch | Supabase Auth passkeys | MIT | 2026-12-15 | Beta; ties auth to Supabase |
| Avoid | Cerbos, OpenFGA | Apache-2.0 | 2026-11 | A service per appliance, no database enforcement |
| Avoid | Oso library | Apache-2.0 | 2024-01-13 | Archived |
| Avoid | Lucia | MIT | 2024-10-20 | Deprecated |
| Avoid | Auth.js for new work | ISC | 2026-07-20 | Maintenance only |
| Avoid | SheetJS from npm, ExcelJS | Apache-2.0 / MIT | 2022 / 2023 | Stale; npm SheetJS carries advisories |
| Avoid | Documenso, DocuSeal, Formbricks core | AGPLv3 | n/a | Network copyleft in an app shipped to classrooms |
| Avoid | SurveyJS Creator | Commercial | 2026-12-18 | Paid builder |
| Avoid | pgaudit `log_rows` | PostgreSQL | n/a | Puts student values in logs |

## Recommended platform design

### Attendance model, if D1 says yes

Five tables, all estimates of shape, not a schema review.

| Table | Holds | Why |
|---|---|---|
| `Session` | class, start, end, kind (class, lab, tutoring, assessment, online), planned minutes, supervising staff id | The day-level unit that 261.2 supervision and NRS contact hours both need |
| `AttendanceEntry` | session or activity, student, activity code, minutes, status (present, tardy, excused, absent), source (roster, check-in, platform import, proxy model), confirmed by, confirmed at, good-cause note, `supersedes_id` | Append-only. A correction is a new row pointing at the old one, so the timesheet history survives |
| `ActivityCode` | internal code mapped to a LACES hours type, NRS contact or proxy, and a TANF activity | One mapping, kept in a handbook file and loaded at start-up |
| `Timesheet` | student, month, totals, student signed at, supervisor signed at, PDF file id, document hash | Locked once both sign. A later correction issues an amended sheet |
| `CalendarDay` | site holidays, closures | The 10-holiday and excused-hour caps need a declared calendar |

Check-in can be partly automatic and still honest. A student taps a code shown in the room, which proposes a `present` entry with `source = check-in`. The instructor confirms the class list at the end of the session, which writes `confirmed_by`. Only confirmed entries reach a timesheet or a LACES file. Platform minutes from learning sites enter as `source = platform import` under a state-approved proxy model and never count toward the first 12 hours. Self-reported homework is stored but stays out of totals until the education program's homework expectation is on file (261.61(e)). Chat activity, the current "present" signal on the Today roster, should not count as attendance at all.

### The five exports

| # | Export | Format | Reader | Notes |
|---|---|---|---|---|
| 1 | LACES class hours | CSV, one row per student per class per day per hours type, keyed by External ID | State adult education office | Columns copied from the LACES template once the state data coordinator sends it (D9). Daily or weekly, per F4 |
| 2 | Monthly participation timesheet | PDF per student per month, signed by both, plus a CSV summary for case managers | WV Works case manager | Fields copied from the current DFA-TS-12 once confirmed (D9). Label it supporting documentation, not the system of record |
| 3 | State outcome file | CSV, one row per student per period | DoHS, state office | Replaces the grant KPI CSV and the DoHS CSV, with one placement and one retention definition (report 02, D1 and D2). No wages or SSNs |
| 4 | Program summary for funders and regions | XLSX with a cover sheet giving definitions and period, plus a PDF | Funders, coordinators | Aggregates only. Suppress counts of 1 to 9, show 0, and suppress a second cell whenever a total would reveal the first (D2) |
| 5 | Student record | ZIP holding JSON for each record type, CSVs of the same, signed PDFs, and a plain-language README | The student, records requests, offboarding | Reuses `src/lib/student-archive.ts`. The student downloads their own. Staff downloads write a 99.32-style disclosure row |

This list differs from report 02's. Report 02 kept the cohort intake packet ZIP and the form responses CSV and had no LACES or timesheet file. My view is that the cohort packet is a batch of export 5's signed PDFs, and the form responses CSV is an admin tool rather than a state file. If D1 says no attendance, exports 1 and 2 drop out and report 02's list stands. Every export writes an audit row with the recipient and the reason, and every one goes through one CSV writer that neutralises the OWASP characters.

### One authorization layer

Build RH1's typed table and `can()` as planned. Generate from it the route checks, the menu, Sage's tool list, and a test matrix that runs every role against every record type at both `can()` and RLS. Then delete the route registry, the `Role`, `Permission` and `RolePermission` tables, `rbac.ts`, and the per-route inline checks. Move `src/lib/permissions/` out of `src/` or let the table become its source. The demo instructor's write ban becomes a role row instead of a proxy policy. Make coordinator reads RLS-scoped by region so the `prismaAdmin` bypasses go away. Apply Supabase's performance rules to the policies: wrap session lookups in `select`, index filter columns, and name the role in each policy.

### Authentication

Run a two-week Better Auth spike (estimate). Its one hard test is that the RLS headers still come only from a verified session. Staff sign in with Microsoft Entra ID or Google: key on `oid` plus `tid`, or on Google `sub`, check `tid` or `hd` against an allowlist, and never use email for identity. Staff with a local password must enrol TOTP, enforced in an auth hook because the plugin only gates password sign-in by default. Offer staff passkeys as the phishing-resistant option NIST expects at AAL2. Students keep a username and password with short sessions and an explicit "this is a shared phone" sign-out. Passkeys are offered only to students who say the phone is theirs. No SMS codes as a second factor, because many of these students share or change phone numbers.

### Jobs

Run pg-boss in a worker process next to the web app, on Render as a background worker and on the appliance as a second container. Move the 12 pg_cron schedules and the 8 queue handlers into pg-boss schedules and queues, then drop pg_net and the internal cron routes. Failures land in pg-boss's failed state and dead letter queue. One daily job counts failed and overdue jobs and sends the count to Sentry and to an admin status line. That closes the gap where an HTTP failure looked like success.

### Forms and signatures

Define program forms as JSON Schema files in the handbook folder, render them with RJSF or JSON Forms, and validate on the server with the same schema. Hand-built screens such as intake keep React Hook Form and Zod. Signing stays in-app with four parts: an E-SIGN consent screen the first time, the signature, a stored SHA-256 of the exact PDF bytes, and the signer, time and IP. Swap pdf-lib for its maintained fork and pick one PDF library instead of today's two (pdf-lib and jspdf).

### Policy files

One `handbook/` folder of Markdown files, each with front matter: id, version, effective date, audience (student or staff), owner and approver. Forms, certifications, platforms, orientation steps and activity codes live there as data files. The app validates the folder at build time and refuses to start on a bad file. Sage reads the same files, so staff and Sage can never quote different versions. Admins edit through Decap's editorial workflow, where a draft is a branch and approval is a merged pull request. Git history replaces the per-row audit trail. Each appliance gets the handbook with its app release. Whether a site may override a file is D5.

### Data rights

Students download export 5 from Settings. Deleting an account removes access at once and purges after a hold period set in the retention file. A daily pg-boss job runs the purge and writes counts, never names, to the audit log. Audit rows go to an append-only table: the app role gets INSERT and SELECT only, and a trigger rejects UPDATE and DELETE. Staff exports and record views write disclosure rows with the legitimate interest. Students see their own access receipts. supa_audit tracks row history on the handful of tables where a changed value matters, such as attendance, timesheets and outcomes. pgaudit is off, or limited to DDL and role changes.

## What it would delete, estimates

All figures come from report 02, report 05 and `wc -l` in this checkout. They are estimates, before tests.

| Area | Lines today | Likely removed | Replaced by |
|---|---|---|---|
| Registry, RBAC, permissions docs, inline checks | 7,869 (report 05) | 6,500 to 7,500 | Policy table and `can()`, about 800 to 1,200 new |
| Hand-built auth: sessions, MFA, Google sign-in, reset | 4,969 (report 05) | 2,500 to 3,500 | Better Auth config and hooks, about 600 to 1,000 new |
| Queue, job registry, internal cron routes | 1,306 (`jobs.ts` 438, `jobs-registry.ts` 101, `api/internal` 767) | 900 to 1,200, plus cron migrations retired | pg-boss setup, about 200 to 300 new |
| Report panels and their libraries | 3,201 (report 02) | 2,500 to 3,200 | The five exports, about 1,500 to 2,500 new |
| Program Setup editors and hard-coded form, cert and platform lists | 5,350 + 556 (`spokes/forms.ts`) | 4,500 to 5,500 | Handbook folder, validator and renderer, about 800 to 1,500 new |
| Retention script | 144 | 144 | Purge job |
| Attendance | 0 | 0 | 1,500 to 2,500 new, only if D1 says yes |

Net, about 17,000 to 21,000 lines out and 5,000 to 9,000 in. That is an estimate with wide error bars.

## Risks

- **R1.** The LACES and DFA-TS-12 column lists are not public. Building exports 1 and 2 before the state sends them means rework.
- **R2.** Staff may treat VisionQuest hours as the system of record. The case file and the state's plan are the record (261.61, 261.62). Every timesheet should say "supporting documentation".
- **R3.** Self check-in without instructor confirmation fails the daily supervision rule (261.2). A design that counts unconfirmed taps would produce hours a state audit rejects.
- **R4.** Replacing auth touches the code that derives RLS context. One mistake there exposes students across classes. The spike must run the 13 database suites from report 06 unchanged.
- **R5.** Vendor concentration. Better Auth now sits inside Vercel and also maintains Auth.js. Pin versions and keep the auth tables in this database so leaving stays possible.
- **R6.** Copyleft on the appliance. Shipping a box to classrooms may count as distribution. AGPL and GPL components, and source-available licenses such as Directus's from report 14, would carry obligations there. Keep the dependency list to MIT, Apache-2.0, ISC, BSD and PostgreSQL licenses.
- **R7.** A threshold of 5 with no second suppressed cell can reveal a TANF recipient in a small rural class. Recipient status is itself protected (report 09).
- **R8.** Moving policy to git means approvers need a Git host account. If staff will not use one, edits fall back to developers.
- **R9.** pg-boss and Graphile Worker need Node 22.12+ and 22.18+. The repo runs Node 24, which is fine, but the appliance image must match.
- **R10.** Better Auth's Prisma adapter does not support Prisma 8, and Prisma 8 is at release candidate. Do not upgrade Prisma in the same change.
- **R11.** A passkey on a shared phone lets anyone who can unlock the phone into the student's account.

## Owner decisions

- **D1.** Are attendance, hours and timesheets in scope? Britt said "not now" on 2026-12-01 (`docs/plans/2026-12-01-review-findings-build-plan.md`). This report's exports 1 and 2 and the attendance model depend on the answer.
- **D2.** Small-cell threshold for funder and region files: 10, the common state education choice, or keep 5. Either way, also suppress a second cell.
- **D3.** Approve a Better Auth spike, or keep the custom auth and add Microsoft sign-in by hand.
- **D4.** Require MFA or single sign-on for every staff role. Choose the student sign-in method for shared phones.
- **D5.** Handbook edits through git and Decap, or in-app through Payload. And may an appliance site override a handbook file?
- **D6.** Retention durations, and the hold period before a deleted account is purged.
- **D7.** Which five exports: this report's list or report 02's.
- **D8.** Ask the WV adult education data coordinator for the LACES hours and student import templates, and the Bureau for Family Assistance for the current DFA-TS-12 and Work Verification Plan.
- **D9.** Whether VisionQuest claims FERPA school-official status, which decides whether the 45-day access rule and the 99.32 disclosure log are legal duties or good practice.

## What I could not verify

- LACES import column names, which live only in in-app templates.
- The current WV Work Verification Plan and DFA-TS-12 fields. The PDF returned HTML to my fetcher.
- Whether SPOKES hours count toward the federal rate only for limited weeks today.
- CASAS TOPSpro Enterprise file formats.
- The PTAC FAQ body and the CMS policy text. I relied on search summaries for both.
- ExcelJS's 2026 CVEs.
- Whether stock Postgres Docker images include pg_cron or pg_net.
- Cerbos deployment modes.
- ZenStack 3's relation to Prisma.
- Better Auth's Google provider and whether it checks `hd` for you.
- Passkey shared-device guidance from FIDO or passkeys.dev directly.
- Every line-count estimate above.

## Claims ledger

| # | Claim | Grade | Source |
|---|---|---|---|
| 1 | TANF reports actual, not scheduled, hours; holiday and excused caps | verified | eCFR 45 CFR 261.60 |
| 2 | Hours need case-file documentation such as attendance records | verified | 45 CFR 261.61 |
| 3 | States set documentation in a Work Verification Plan | verified | 45 CFR 261.62 |
| 4 | Daily supervision for education and training activities | verified | 45 CFR 261.2 |
| 5 | WV uses DFA-TS-12, signed by supervisor and participant, due 5th working day | unverified | Search summary; report 11 |
| 6 | NRS contact hour definition, 12-hour participant, proxy models | verified | NRS TA Guide, April 2025 |
| 7 | Exit is set 90 days after last service | verified | NRS TA Guide; LACES employment import page |
| 8 | LACES hours import is CSV, matches on IDs incl. External ID | verified | LACES imports site |
| 9 | LACES hours column names are not public | verified (absence on the page) | LACES imports site |
| 10 | LACES matching rules | verified | LACES matching page |
| 11 | LACES employment import needs SSN or Student ID, calendar quarter, earnings | verified | LACES employment import page |
| 12 | Ed-Fi models attendance as events, incl. program attendance | verified | Ed-Fi reference page |
| 13 | NRS table list | verified | NRS TA Guide |
| 14 | No public TOPSpro spec | unverified | Search |
| 15 | SheetJS npm is 0.18.5 and out of date; current 0.20.3 on CDN | verified | SheetJS docs; npm registry |
| 16 | ExcelJS last release 2023-10-19 | verified | npm registry |
| 17 | OWASP formula-injection characters | verified | OWASP page |
| 18 | No federal minimum cell size; 10 common | unverified | PTAC page header, search summaries |
| 19 | Oso library archived | verified | Oso README |
| 20 | CASL Prisma uses WhereInput, Prisma 4.16+ | verified | CASL Prisma README |
| 21 | Cerbos Prisma adapter outputs a where clause | unverified | Search summary of Cerbos docs |
| 22 | Supabase RLS performance rules | verified | Supabase RLS docs |
| 23 | Repo rejected outside authorization services on 2026-12-01 | verified | Repo plan and spec docs |
| 24 | Better Auth joined Vercel 2026-07-07 | verified | Better Auth blog |
| 25 | Auth.js under Better Auth since 2025-09-22 | unverified | Search summary; npm dates |
| 26 | Lucia deprecated | verified | npm registry |
| 27 | Better Auth Microsoft provider keys on `oid` | verified | Better Auth docs |
| 28 | Entra: use `oid`/`sub` and `tid`, never email | verified | Microsoft Learn, updated 2026-12-05 |
| 29 | Google: check `hd` claim, key on `sub` | verified | Google OIDC docs |
| 30 | Better Auth 2FA gates only credential sign-in by default | verified | Better Auth docs |
| 31 | Better Auth passkey plugin uses SimpleWebAuthn | verified | Better Auth docs |
| 32 | Better Auth Prisma adapter lacks Prisma 8 support | verified | Better Auth docs |
| 33 | Supabase MFA via `aal2`; passkeys beta | verified / unverified | Supabase MFA docs / search summary |
| 34 | Shared-device passkeys open to anyone who unlocks the device | unverified | Search summary of Microsoft guidance |
| 35 | NIST AAL2 must offer a phishing-resistant option | verified | SP 800-63B-4 |
| 36 | pg_cron run history is never cleaned automatically | verified | pg_cron README |
| 37 | pg-boss requirements and features | verified | pgboss.io |
| 38 | Graphile Worker requirements and defaults | verified | Graphile Worker docs |
| 39 | Render cron limits and pricing | verified | Render docs |
| 40 | Licenses for Formbricks, Documenso, DocuSeal, SurveyJS Creator | verified | LICENSE files |
| 41 | pdf-lib last release 2021-11-06 | verified | npm registry |
| 42 | WV UETA electronic signature rule | verified | W. Va. Code 39A-1-7 |
| 43 | E-SIGN consent and retention rules | verified | 15 U.S.C. 7001 |
| 44 | Decap editorial workflow uses branches and pull requests | verified | Decap docs |
| 45 | Payload drafts, publish access, scheduled publish needs jobs | verified | Payload docs |
| 46 | FERPA 45-day access, disclosure record | verified | 34 CFR 99.10, 99.32 |
| 47 | pgaudit warnings on Supabase | verified | Supabase pgaudit docs |
| 48 | supa_audit design and 3k ops/s advice | verified | supa_audit README |
| 49 | Package versions and dates in the tables | verified | registry.npmjs.org, read 2026-12-18 |
| 50 | Every line-count reduction | estimate | Reports 02, 05; `wc -l` |

## Sources

All read 2026-12-18.

- eCFR API, 45 CFR 261.2, 261.60, 261.61, 261.62: https://www.ecfr.gov/api/versioner/v1/full/2026-12-01/title-45.xml?part=261
- eCFR API, 34 CFR 99.10, 99.31, 99.32: https://www.ecfr.gov/api/versioner/v1/full/2026-12-01/title-34.xml?part=99
- NRS Technical Assistance Guide, April 2025: https://nrs.ed.gov/sites/default/files/2025-05/NRS-TA-Guide-April-2025-508.pdf
- LACES imports: https://sites.google.com/a/literacypro.com/laces-imports ; class hours: https://sites.google.com/a/literacypro.com/laces-imports/attendance-imports/class-attendance-hours-import ; matching: https://sites.google.com/a/literacypro.com/laces-imports/general/matching ; employment: https://sites.google.com/a/literacypro.com/laces-imports/employment-import
- Ed-Fi attendance domain: https://docs.ed-fi.org/reference/data-exchange/data-standard/model-reference/student-attendance-domain/entities-references-and-descriptors
- WV DFA-TS-12 and work verification plan (search summaries only): https://dhhr.wv.gov/bfa/policyplans/Documents/TANF%20Work%20Verification%20Plan_2021_Black.pdf , https://dhhr.wv.gov:443/bcf/Services/familyassistance/Documents/728/728%20DFA_TS_12.pdf
- SheetJS install docs: https://docs.sheetjs.com/docs/getting-started/installation/nodejs
- OWASP CSV injection: https://community.owasp.org/attacks/CSV_Injection
- PTAC disclosure avoidance FAQ: https://studentprivacy.ed.gov/resources/frequently-asked-questions-disclosure-avoidance
- CMS cell suppression policy (403 to my fetcher): https://www.hhs.gov/guidance/document/cms-cell-suppression-policy
- State suppression rules (search summaries): https://www.marylandpublicschools.org/about/Documents/DAAIT/Accountability/Data-Suppression-Requirements-2023_a.pdf , https://myschoolinfo.arkansas.gov/Content/Suppression%20Rules.pdf , https://dataqualitycampaign.org/wp-content/uploads/2017/06/DQC-N-size-paper-FINAL.pdf
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security ; RBAC: https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac ; MFA: https://supabase.com/docs/guides/auth/auth-mfa ; passkeys changelog: https://supabase.com/changelog/46458-passkeys-for-supabase-auth-beta ; pgaudit: https://supabase.com/docs/guides/database/extensions/pgaudit
- CASL Prisma README: https://raw.githubusercontent.com/stalniy/casl/master/packages/casl-prisma/README.md
- Cerbos Prisma adapter: https://docs.cerbos.dev/cerbos/latest/recipes/query-plan-adapters/prisma
- Oso README: https://raw.githubusercontent.com/osohq/oso/main/README.md
- License files: https://raw.githubusercontent.com/{citusdata/pg_cron, supabase/pg_net, pgaudit/pgaudit, supabase/supa_audit, cerbos/cerbos, openfga/openfga, docusealco/docuseal, documenso/documenso, formbricks/formbricks, pgpartman/pg_partman, zenstackhq/zenstack, surveyjs/survey-creator, supabase/auth}
- supa_audit README: https://raw.githubusercontent.com/supabase/supa_audit/main/README.md
- Better Auth: https://better-auth.com/blog/better-auth-joins-vercel ; https://www.better-auth.com/docs/plugins/passkey ; https://www.better-auth.com/docs/plugins/2fa ; https://www.better-auth.com/docs/authentication/microsoft ; https://www.better-auth.com/docs/adapters/prisma ; https://better-auth.com/blog/authjs-joins-better-auth (search summary)
- Microsoft ID token claims: https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference
- Google OpenID Connect: https://developers.google.com/identity/openid-connect/openid-connect
- NIST SP 800-63B-4: https://pages.nist.gov/800-63-4/sp800-63b.html
- Passkeys on shared devices (search summary): https://learn.microsoft.com/en-us/WINDOWS/APPS/develop/security/use-cases
- pg_cron: https://github.com/citusdata/pg_cron ; pg-boss: https://pgboss.io/ ; Graphile Worker: https://worker.graphile.org/docs , https://worker.graphile.org/docs/requirements ; Render cron: https://render.com/docs/cronjobs
- Decap editorial workflow: https://decapcms.org/docs/editorial-workflows/ ; Payload drafts: https://payloadcms.com/docs/versions/drafts
- W. Va. Code 39A-1-7: https://code.wvlegislature.gov/39A-1-7/ ; 15 U.S.C. 7001: https://www.law.cornell.edu/uscode/text/15/7001
- npm registry entries for every package version in the tables: https://registry.npmjs.org/{package}
- Repo: `docs/plans/2026-12-01-review-findings-build-plan.md`, `docs/plans/2026-12-01-review-findings-specs.md`, `package.json`, and reports 02, 05, 06, 09, 11 and 14 in this folder.
