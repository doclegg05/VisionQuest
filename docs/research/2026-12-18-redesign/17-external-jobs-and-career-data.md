# External job sources, career data and placement evidence

Research date: 2026-12-18. Scope: where VisionQuest can get job postings, which career data can run on the box with no API calls, which open-source parts help, what the evidence says works for adults on TANF (cash assistance) and SNAP (food assistance), and what student data each choice would send off the box. Nothing was built or run against a live API.

This updates `docs/plans/2026-09-04-nlx-macc-job-search-research.md` (the "September memo"). It does not repeat it. Where a fact here contradicts that memo, the finding says so.

Grades used below: **verified** means I read the source page on the date above and two sources agree, or the source is the owner of the fact (an official terms page, the code itself). **Likely** means one good source and nothing against it. **Unverified** means I could not confirm it. **Estimate** marks my own judgment. The claims ledger at the end has one row per claim.

## The answer in one paragraph

The jobs that relate to a SPOKES student are mostly not in any API VisionQuest can get today. They sit with local employers, WorkForce West Virginia's business services staff and the program's own job coach. So the best way to give each student relevant jobs is a small pipeline that people feed, with good local matching on top. The instructor or job developer enters leads from employers they know. VisionQuest adds a thin layer of public postings: USAJOBS now, CareerOneStop's National Labor Exchange (NLx) feed if access ever arrives, and the public job boards of the few West Virginia employers that publish one. Every posting goes into one table. Matching runs locally on free federal data. That means O*NET occupations and job zones, the 60-item Interest Profiler in place of the AI-guessed interest code, BLS wage estimates for West Virginia's 12 wage areas, and a hand-built table that maps SPOKES certifications to occupations. Distance comes from a self-hosted road router, because statewide bus data does not exist. Sage explains a match only by restating reasons the code computed. No good source needs more than keywords and a place. Talroo wants each user's IP address, so drop it. The evidence says software alone moves employment little or not at all. A person brokering the job, and subsidized placements, do better. That is what the dark Match & Connect code was built for, so keep its brokering core and cut the parts built on guesses.

## Findings

**F1. CareerOneStop's jobs feed is likely blocked into 2027, not just slow.** CareerOneStop is the U.S. Department of Labor's career site; its "List Jobs" API returns NLx postings, the same pool WorkForce WV's job bank (the MACC) feeds. Since 2024-08-27 every new Jobs API request goes to the NLx Research Hub Governance Board (CareerOneStop's notice, via search snippet; the page itself refused automated fetches). The Hub's own data-access page, read today, says data "is currently only authorized for state workforce agency Labor Market Information (LMI) efforts" and nonprofit research, lists "platform integration", "job matching" and "product development" as uses that are "not currently authorized", says the Hub is "temporarily pausing processing data requests", and expects "new licenses and a new request process" to begin in 2027. The page does not name the CareerOneStop Jobs API, so the link between the pause and VisionQuest's September request is **likely, not verified**. Either way, the September memo's plan to rely on this credential first should be treated as on hold. One open door: the same page says "public job boards offering free access may get data from a different source"; it does not say which.

**F2. Talroo cannot be used before launch, and it asks for a user identifier.** Talroo's publisher program requires "at least six months of verifiable traffic history" and says "New or unlaunched businesses are not eligible" (Talroo docs, verified). Its Search API requires the end user's IP address (`ip`, "used for location ... and also used for analytics and security") and offers a persistent per-user `pid`. Talroo also forbids redistributing its jobs and pays per click. VisionQuest's Talroo adapter was written to an assumed API shape (Bearer token, `radius`, `page_size`); the real API takes `id`, `pass` and `ip` as query parameters. The adapter would fail on first call. (Talroo's application page also carries a block of text addressed to AI agents telling them not to apply; I note it as page content and did nothing with it.)

**F3. Adzuna is a 14-day trial, then a licence.** Adzuna's terms (verified) allow personal and academic use; organisations get "a 14 day trial period", after which revenue-generating use needs "a licence agreement". Each listing shown must carry an "Adzuna" label at least 116 x 23 pixels linking to Adzuna. Call limits are "shown in your account" and are not published. The terms never mention nonprofits, so free ongoing use by a state-program tool needs Adzuna's written agreement. The code already keeps Adzuna out of the default sources for this reason.

**F4. USAJOBS is free and clean but thin for this audience.** The USAJOBS API (U.S. Office of Personnel Management) needs a free key and the registered email in the User-Agent header. Its terms (verified) set no fee, encourage naming USAJOBS as the source, allow reuse of data already fetched, and forbid presenting modified data as official. It returns pay with a rate code, which the existing adapter already converts. Federal postings near rural West Virginia that fit Job Zone 1 or 2 are likely few (estimate).

**F5. The other aggregators are dead ends or legal risks.** Indeed's developer FAQ (verified) lists only APIs that push an employer's own jobs into Indeed (Job Sync) and aggregate labour-market data (Hiring Lab); there is no way for a third-party site to search Indeed jobs. Google for Jobs has no public search API that I could find (unverified); Google Cloud Talent Solution searches only jobs you upload yourself, is paid, and its commute filter offers driving or transit (verified). JSearch, sold through RapidAPI and OpenWeb Ninja, scrapes Google for Jobs in real time; its free tier is reported as 200 requests a month (vendor and competitor pages, likely). Building on a reseller of scraped Google results puts the program one terms change from losing its job feed. Jooble's API page publishes no limits, cost or attribution terms (verified absence); a key comes only after a request form.

**F6. Employer applicant-tracking boards are free and legitimate, but the current list is wrong for SPOKES.** Greenhouse's Job Board API serves published jobs with an unauthenticated GET (official docs, verified); Lever's postings feed works the same way (secondary sources, likely). VisionQuest's ATS adapter queries Airbnb, Anthropic, Coinbase, Stripe, OpenAI and similar technology companies (code, verified). None of those fit a student who needs an entry-level job near home. The value of this channel is in naming the West Virginia hospitals, chains and manufacturers that use these systems. The two employer adapters that do fit, WVU Medicine (a Workday career site) and Domino's and Pilot (SmartRecruiters), read the employers' public pages; the WVU Medicine code itself says it reads "the employer's website service, not a versioned partner API" (code, verified), so its terms have not been checked.

**F7. WorkForce WV publishes no feed.** I found no data feed or API for the MACC (unverified absence, from WorkForce WV pages). Its postings reach NLx under the label "West Virginia Employer" (September memo). Without CareerOneStop access, the only route to MACC postings is a link out to the MACC's own search.

**F8. O*NET can run entirely on the box.** O*NET is the Labor Department's occupation database. Release 31.1 is current; the program updates "on a quarterly basis" with the main update in the third quarter (verified). It is licensed CC BY 4.0, with a set credit line (verified). It ships, as CSV or JSON: Job Zones (1 to 5, by preparation needed), Related Occupations, alternate "lay" Job Titles linked to occupations, Interests (the six RIASEC types), Education, and Technology Skills (verified). The 60-item Interest Profiler Short Form is free under CC BY-ND 4.0 for verbatim use or the O*NET Tools Developer License for modified versions, with optional registration (verified). O*NET Web Services, the hosted API, is free but rate-limited, and O*NET itself suggests the downloadable database for high volume (verified). VisionQuest needs none of the API: a local copy answers every question below.

**F9. West Virginia wages are public domain and split into 12 areas.** BLS states "everything that we publish ... is in the public domain" (verified). Its May 2025 wage estimates (Occupational Employment and Wage Statistics, OEWS) map West Virginia's 55 counties to 12 areas: the Northern nonmetropolitan area (23 counties), the Southern nonmetropolitan area (12), and ten metro areas including Charleston (3), Huntington-Ashland (3) and Beckley (2) (verified). So 35 of 55 counties take their wage figure from one of two rural averages. Charleston's mean hourly wage was $27.97 in May 2025 against $33.54 nationally (BLS release, likely).

**F10. Skills taxonomies are optional and partly encumbered.** Lightcast Open Skills is free with attribution, but Lightcast's API page says "for for-profit or production use cases, a commercial license is required", and the free API allows 50 skill-extraction calls a month (Lightcast pages, likely; the pages disagree with each other on scope). ESCO, the European Commission's classification, may be reused "for any purpose ... free of charge" (likely) but describes European occupations. Nesta's MIT-licensed Skills Extractor runs locally and maps job-ad text to ESCO or Lightcast (verified). For a program whose students hold about 20 known certifications, a skills taxonomy adds little that O*NET Technology Skills and a certification table do not (estimate).

**F11. Statewide transit routing is not possible; road routing is.** The Mobility Database lists a GTFS schedule for Kanawha Valley Regional Transportation Authority (Charleston) whose latest download is December 2024, with 3 validation errors; Transitland flags Mountain Line (Morgantown) as fetched 847 days ago; WVU's campus PRT has a 2026 feed (verified). Self-hostable routers are open: OSRM (BSD-2-Clause), Valhalla (MIT, with isochrones), openrouteservice (GPL-3.0 and LGPL-3.0, with isochrones), and OpenTripPlanner (GTFS plus OpenStreetMap; LGPL inferred from its repo files) (verified except OTP's licence). VisionQuest already stores `homeZip` and `maxCommuteMinutes` on the dark `StudentWorkProfile`, with no input for the latter (code, verified).

**F12. Resume tools: the browser-only one is AGPL.** OpenResume builds and parses resumes in the browser ("no data ever leaves your browser") under AGPL-3.0; Reactive Resume is MIT (verified). The sibling report (13) recommends an Apache-2.0 core because state agencies adopt permissive code more easily, so OpenResume code should not be copied in without that decision.

**F13. The evidence base is weaker for software than the September memo implied.** In order of relevance:

- **Job search assistance, TANF.** OPRE's Job Search Assistance Strategies Evaluation (Abt and Mathematica, report 2020-113, September 2020; three sites) "did not detect impacts on employment rates ..., earnings, or cash assistance receipt" from the enhanced approaches it tested (likely; summary text, full report not opened).
- **Subsidized jobs, TANF.** In the Los Angeles County test (MDRC, OPRE 2019-71, July 2019), both models raised employment and earnings in year one. At 30 months on-the-job training had no lasting effect, and paid work experience showed a small employment gain in the last year (about 4 percentage points), concentrated among people with little recent work, and too small to cut TANF receipt or raise income (likely). The September memo's "+4 points" is right but omits those limits. Across seven programs followed for eight years (OPRE 2023-204, July 2023), three raised earnings more than three years after enrollment, two of them persistently (verified on MDRC's page; programs not named there).
- **Sector training.** Katz, Roth, Hendra and Schaberg (Journal of Labor Economics, 2022) find "substantial and persistent earnings gains (12 to 34 percent)" across four randomized evaluations, mostly from higher wages rather than more employment (verified). In WorkAdvance at year seven, Per Scholas (an IT training site) was the only site with significant earnings gains (MDRC 2022, likely). But the first round of Health Profession Opportunity Grants, which recruited TANF recipients into health-care training, "did not detectably increase quarterly earnings" six years out (Abt, February 2022, likely). Sector training works for screened, ready adults; it is not a sure bet for this population.
- **Text reminders.** The People Lab's Los Angeles trial (brief dated April 2024; 5,537 WorkSource clients; 14 weeks from November 2019) found 9.4% employed in the text groups against 7.8% in the control, from city administrative data (verified). That is the "20% more likely" in the September memo, which said "report employment"; it was measured, not self-reported, and it is 1.6 points in absolute terms, in a general job-seeker population, not TANF. A New Jersey trial of motivational texts to 3,162 unemployment-insurance claimants (Rutgers Heldrich Center, December 2025) found no significant effect on any outcome, possibly because the state had just started sending plain appointment reminders (verified).
- **Brokered placement by a job developer** has no randomized study I found that isolates it (unverified). Its case rests on the subsidized-employment and sector results, which all used staff who knew employers.

**F14. The wage subsidies the September memo named are not current-verified.** I found a 2016 WV Works policy-manual page describing the Employment Subsidy Program (up to 6 months, 100% of wage), the Jobs & Hope WV Workforce Employment Program (up to 1,040 hours, capped at $20,000 per employee, for Jobs & Hope participants), and a statute paying private employers half the starting wage for eligible unemployed workers (W. Va. Code 21A-2A-5) (likely, each one source). I found no current page for an "Employment Incentive Program" at 50% for 200 to 600 hours. VisionQuest's subsidy lines already require a `verifiedAt` date before display (code, verified); that rule should hold.

**F15. Today's job adapters send no student data.** Every adapter implements `fetchJobs(region, radiusMiles)` with the class's configured place and the fixed SPOKES title list (code, verified). Sage's job tools read `JobListing` rows from the database; they do not call sources live (code, verified). Two places would change that: Talroo's required `ip` (F2), and CareerOneStop's Skills Matcher client, which submits a student's answers to CareerOneStop with no identifier attached (code, verified).

## Job sources

| Source | Terms and access (verified unless marked) | Cost | Rural WV entry-level coverage | Fields | Data VisionQuest would send |
|---|---|---|---|---|---|
| CareerOneStop / NLx Jobs API | New requests reviewed by NLx board since 2024-08-27; NLx Hub paused requests, new process 2027 (likely applies) | Free | Best available: includes MACC "West Virginia Employer" postings (September memo) | Title, company, location, date, URL, description; no pay field in adapter | Place, radius, keywords |
| WorkForce WV MACC | No feed or API found | n/a | The state job bank itself | Behind login | None (link out only) |
| USAJOBS API | Free key; email in User-Agent; attribution encouraged | Free | Few entry-level federal jobs (estimate) | Pay range and rate code, schedule, location, dates | Keywords, place, registered program email |
| Employer ATS boards (Greenhouse, Lever, SmartRecruiters, Workday sites) | Greenhouse and Lever read endpoints public; Workday is a website service, terms unchecked | Free | Only for named WV employers that use them | Title, location, description; pay and schedule vary | None beyond the request |
| Talroo | Needs 6 months' traffic history; no redistribution; pays per click | Free (revenue share) | Hourly jobs, unknown WV density | Pay, work type, coordinates, benefits | End-user IP (required), optional user hash |
| Adzuna | 14-day trial then licence; 116x23 px label | Licence | Unknown | Title, salary (often estimated), location | Keywords, place |
| JSearch (RapidAPI / OpenWeb Ninja) | Reseller of scraped Google for Jobs (likely) | 200 req/mo free (likely) | Broad, includes Indeed and LinkedIn copies | Pay where present | Keywords, place |
| Jooble | No published limits or terms on API page | Unknown | Unknown | Unknown | Keywords, place |
| Indeed | No third-party search API | n/a | n/a | n/a | n/a |
| Google for Jobs / Cloud Talent Solution | No public search API found (unverified); CTS searches your own uploads only, paid | Paid | n/a | n/a | n/a |
| Remote boards (Remotive, Remote OK, We Work Remotely, Arbeitnow) | Public feeds | Free | Remote tech and global jobs; poor fit (estimate) | Varies | None |

## Local matching data

| Dataset | Licence | Update cadence | What it gives the matcher |
|---|---|---|---|
| O*NET 31.1 database | CC BY 4.0, credit line required | Quarterly | Title-to-occupation (Job Titles file), Job Zone, Related Occupations, RIASEC interest profile, education, technology skills |
| O*NET Interest Profiler Short Form (60 items) | CC BY-ND 4.0 verbatim, or Tools Developer License if modified | Stable instrument | A measured RIASEC code, scored on the box, replacing the LLM-inferred one |
| BLS OEWS May 2025, 12 WV areas | Public domain, cite BLS | Annual | Typical pay by occupation and area when a posting gives none |
| Certification-to-occupation table | VisionQuest-made; seed from CareerOneStop's certification download (licence unchecked) | When SPOKES certs change | Which occupations each SPOKES credential qualifies for |
| Lightcast Open Skills | Free with attribution; commercial licence for production (likely) | Periodic | Not needed (estimate) |
| ESCO | Free reuse for any purpose (likely) | Periodic | Not needed; European occupations |

## Open-source building blocks

| Need | Candidate | Licence | Fit |
|---|---|---|---|
| Resume build and parse in the browser | OpenResume | AGPL-3.0 | Good privacy; licence conflicts with a permissive core |
| Resume builder | Reactive Resume | MIT | Usable; VisionQuest already has a resume builder |
| Skill extraction from postings | Nesta Skills Extractor | MIT | Local Python; optional |
| Road and walking time | OSRM | BSD-2-Clause | Fast; car profile documented |
| Road time plus isochrones | Valhalla | MIT | Best licence fit for "within N minutes" |
| Isochrones | openrouteservice | GPL-3.0 / LGPL-3.0 | Works; copyleft |
| Transit plus walking | OpenTripPlanner | LGPL (inferred) | Only where GTFS exists: Charleston (stale), Morgantown campus |

## Recommended design

**Sources, in order.**

1. Instructor and job-developer leads, entered in VisionQuest (the dark `JobLead` model already has the fields). These are the "verified local" jobs and rank first.
2. USAJOBS: turn on now; it is free and clean.
3. Named West Virginia employer boards. Replace the technology-company default lists with employers SPOKES students actually apply to. Check each employer's site terms before adding it; start with WVU Medicine, which is already live.
4. CareerOneStop/NLx, kept dark, switched on the day credentials arrive. Ask CareerOneStop directly whether the NLx pause covers Jobs API requests, and ask the NLx Hub what "a different source" for free public job boards means (D1).
5. A plain link out to the MACC search for everything else, with the September memo's "this counts as a work search activity" hint.

Drop Talroo, JSearch, Jooble and the remote boards from the options list. Keep Adzuna out unless Adzuna agrees in writing.

**One job table.** Merge `Opportunity`, `JobLead`, `JobListing` and `JobBrowseListing` into one `Posting` table: `source`, `sourceId`, `url`, `title`, `employer`, `locationText`, `lat`/`lon` (nullable, from a place or ZIP centroid), `payMin`/`payMax`/`payUnit` (nullable), `schedule` and `shift` (nullable), `employmentType`, `remote`, `postedAt`, `expiresAt`, and derived `onetSoc`, `jobZone` and `trust` (`local_verified` for staff leads and MACC postings). Staff-only lead details (contact, requirements, subsidy notes) go in a one-to-one side table. Saved, hidden and applied rows point at `postingId`, which also closes the two-tracker gap (VQ-R-017).

**Local matching inputs.** On ingest, map each posting title to an O*NET occupation through the Job Titles file, then attach its Job Zone and RIASEC profile. Keep postings at Job Zone 1 or 2 by default, plus 3 when the student holds a matching certificate. Score each student against a posting with the existing `fit()` rules in `src/lib/connect/matching-shared.ts`: hard blocks only on stated facts (shift does not overlap, pay under the student's floor, no way to get there), soft scores for interest match, certification match, distance and source trust. Missing data never blocks. Replace the AI-inferred RIASEC code with the 60-item Interest Profiler, scored on the box. Fill missing pay with the OEWS median for that occupation and wage area, always labelled as typical pay, not this employer's offer. Compute drive or walk minutes from the student's home ZIP to the posting with a self-hosted Valhalla or OSRM instance; ask the student how they get to work and cap by their minutes.

**How Sage explains a match.** The code produces a short list of reasons and checks ("matches your food handler card", "day shift, fits your hours", "about 18 minutes by car; you said you get rides"). Sage restates that list at a 6th-grade reading level in a fixed form: why it fits, what to check, one next step. Sage may not add a reason the list does not hold, and the source and posting date always show. A test should compare Sage's text against the reason list.

**Where the instructor or job developer fits.** They own the brokered path: enter a lead in five fields or a pasted link, see which students fit it (the existing reverse match), approve the packet the student agreed to send, refer the student to the WV Works case manager when a subsidy may apply, and record the outcome. The student's job list is the self-serve layer; the staff view is the layer the evidence supports.

**Dark Match & Connect: keep, park, cut.**

| Part | Verdict | Why |
|---|---|---|
| `Employer`, `EmployerContact`, `JobLead` (into `Posting` + side table) | Keep | The only path for local, staff-known jobs |
| `Connection`, `ConnectionEvent`, `packet.ts`, `employer-link.ts` | Keep | The brokering loop. The student approves a frozen packet and the employer replies through a tokenized link |
| `matching-shared.ts` `fit()` | Keep | Fact-only hard blocks; reuse for every posting |
| `StudentWorkProfile` | Keep, add the commute input | Shift, ZIP and commute are the matching facts that matter |
| `workforce-batch.ts` (CSV to the WorkForce WV rep) | Keep | Minimal fields by design |
| SMS nudges (`src/lib/nudges`, about 3,900 lines) | Park, dark | Evidence is one small positive trial and one null; reconsider with a Twilio cost and consent decision |
| `endorsement.ts` (AI-drafted endorsement) | Park | Student-record text; local-only; not core |
| `subsidies*.ts` employer-facing lines | Park until a rule is verified | No current page confirms the program terms (F14) |
| `dohs-export*.ts` | Cut or rewrite later | Its columns are a guess until DoHS names its fields |
| `Opportunity`, `JobBrowseListing` | Cut (merge) | Duplicate tables |
| Technology-company ATS defaults, remote boards, Talroo, JSearch adapters | Cut | Wrong audience or wrong terms |

**Privacy rules for the design.** Outbound job requests carry only a place, a radius and keywords, set per class, never per student. Interest Profiler answers, resumes and work profiles never leave the box. The one deliberate exception is the Connect packet, which a student approves item by item before it goes to a named employer. Do not use O*NET Web Services' hosted Interest Profiler or CareerOneStop's Skills Matcher, both of which send answers out; score locally instead.

## Risks

- **R1.** CareerOneStop access may not come before 2027 or at all (F1). The design must work without it.
- **R2.** Posting density in rural counties is unknown. If public sources return almost nothing outside Charleston, the student list will look empty, and staff-entered leads become the whole supply.
- **R3.** Reading employer Workday or SmartRecruiters pages that are not offered as partner APIs may breach a site's terms, and the page shape can change without notice.
- **R4.** Wrong subsidy figures shown to an employer would mislead them on public money. Keep the `verifiedAt` gate.
- **R5.** Title-to-occupation mapping will misfile some postings ("associate", "team member"). Show the reasons so a wrong match is visible, and let staff correct the occupation.
- **R6.** If Sage paraphrases reasons loosely, it may promise fit the code never found. The comparison test in the design guards this.
- **R7.** The brokered model needs staff hours. If no one enters leads, the pipeline is empty, and no code change fixes that.
- **R8.** Copyleft code (OpenResume AGPL, openrouteservice GPL) pulled in without a licence decision would constrain how the program can distribute VisionQuest.

## Owner decisions

- **D1.** Ask CareerOneStop whether the NLx pause covers the Jobs API request, and ask the NLx Hub what "a different source" means for free public job boards. Until the answer arrives, plan without NLx.
- **D2.** Accept that staff-entered leads are the primary job source, and name who enters them (instructor, a job coach, or a WorkForce WV business services rep).
- **D3.** Approve the one-table merge of the four posting tables.
- **D4.** Replace the AI-inferred interest code with the 60-item Interest Profiler, taken in-app and scored locally.
- **D5.** List the West Virginia employers whose public job boards VisionQuest should read, and approve a terms check for each.
- **D6.** Keep SMS nudges dark, or fund a small Twilio pilot for the "did you hear back?" message only.
- **D7.** Confirm with DoHS through WVDE which wage-subsidy programs are open to WV Works participants today and at what rates, before any subsidy line is shown.

## What I could not verify

- The text of CareerOneStop's Jobs API notice and developer terms: the site returned HTTP 403 to every fetch; I relied on search snippets.
- Whether the NLx Hub pause covers CareerOneStop Jobs API requests.
- Google for Jobs having no public search API (absence only).
- Adzuna's free-tier call numbers (third-party figures of 250 calls a day were not on Adzuna's page).
- JSearch pricing from the vendor's own page; Jooble's terms.
- Lever's official API page; OpenTripPlanner's licence text.
- Whether CareerOneStop's certification download may be reused in a product, and whether its certification API filters by occupation code.
- The JSA cross-site report's site-level numbers, the J-PAL sectoral evidence review (its PDF did not extract), and WorkAdvance's year-seven numbers.
- A current West Virginia "Employment Incentive Program" (50% wage, 200 to 600 hours).
- Rural West Virginia posting density in any source.

## Sources

1. NLx Research Hub, Data Access page. https://nlxresearchhub.org/data-access (read 2026-12-18)
2. CareerOneStop, "Jobs API Update Notice" (search snippet; page blocks fetches). https://www.careeronestop.org/Developers/WebAPI/jobs-api-updates.aspx
3. Talroo, Search API reference. https://docs.talroo.com/api/search ; publisher "How to apply". https://docs.talroo.com/docs/guides/publisher-program/how-to-apply
4. Adzuna, API terms of service. https://developer.adzuna.com/docs/terms_of_service
5. USAJOBS, API terms of service. https://developer.usajobs.gov/guides/terms-of-service
6. Indeed developer FAQ. https://docs.indeed.com/support/faq
7. Google Cloud Talent Solution, commute search. https://docs.cloud.google.com/talent-solution/job-search/docs/search-commute
8. OpenWeb Ninja, "Best job data APIs 2026" (vendor) and jobspipe.dev comparison (competitor). https://www.openwebninja.com/blog/best-job-data-apis-2026
9. Jooble REST API page. https://jooble.org/api/about
10. Greenhouse Job Board API. https://developers.greenhouse.io/job-board.html
11. O*NET database page and licence. https://www.onetcenter.org/database.html ; https://www.onetcenter.org/license_db.html
12. O*NET Career Exploration Tools licence. https://onetcenter.org/license_tools.html ; Interest Profiler Short Form. https://www.onetcenter.org/IPSF.html
13. O*NET Web Services About and Terms. https://services.onetcenter.org/about ; https://services.onetcenter.org/terms
14. BLS, May 2025 OEWS West Virginia counties to areas. https://www.bls.gov/oes/2025/may/wv_counties.htm ; BLS copyright. https://www.bls.gov/opub/copyright-information.htm ; Charleston release. https://www.bls.gov/regions/mid-atlantic/news-release/2026/occupationalemploymentandwages_charleston_20260710.htm
15. Lightcast Open Skills access and FAQ. https://lightcast.io/open-skills/access ; https://docs.lightcast.io/lightcast-api/docs/api-access
16. ESCO download and FAQ. https://esco.ec.europa.eu/en/use-esco/download
17. Nesta Skills Extractor. https://github.com/nestauk/ojd_daps_skills
18. Mobility Database, Kanawha Valley RTA feed. https://mobilitydatabase.org/feeds/gtfs/tld-7068 ; Transitland, Mountain Line. https://www.transit.land/onestop-id/o-dpp-mountainlinetransitauthority
19. OSRM https://github.com/Project-OSRM/osrm-backend ; Valhalla https://github.com/valhalla/valhalla ; openrouteservice https://github.com/GIScience/openrouteservice ; OpenTripPlanner https://github.com/opentripplanner/OpenTripPlanner
20. OpenResume https://github.com/xitanggg/open-resume ; Reactive Resume licence https://docs.rxresu.me/legal/license
21. OPRE, Job Search Assistance Strategies Evaluation (report 2020-113). https://acf.gov/opre/project/job-search-assistance-jsa-strategies-evaluation-2013-2020
22. MDRC, Los Angeles County Transitional Subsidized Employment final report (OPRE 2019-71). https://www.mdrc.org/work/publications/testing-two-subsidized-employment-models-tanf-recipients
23. MDRC, STED earnings after eight years (OPRE 2023-204, July 2023). https://mdrc.org/node/100231
24. Katz, Roth, Hendra, Schaberg, "Why Do Sectoral Employment Programs Work?", JOLE 40(S1), 2022. https://www.nber.org/papers/w28248
25. MDRC, WorkAdvance after seven years (2022). https://mdrc.org/work/publications/employment-and-earnings-effects-workadvance-demonstration-after-seven-years/file-full
26. Abt, HPOG 1.0 six-year impacts (February 2022). https://www.abtglobal.com/files/insights/reports/2022/hpog-impact-study-six-year-impacts-report-feb-2022.pdf
27. The People Lab, "Increasing Engagement & Employment Outcomes in Workforce Development Programs", April 2024. https://peoplelab.hks.harvard.edu/wp-content/uploads/2024/04/Increasing-Engagement-Employment-Outcomes-Policy-Brief.pdf
28. Rutgers Heldrich Center, motivational text messages in New Jersey RESEA, December 2025. https://heldrich.rutgers.edu/wp-content/uploads/2026/01/An-Impact-Evaluation-of-Motivational-Text-Messages-within-New-Jerseys-Reemployment-Services-and-Eligibility-Assessment-Program.pdf
29. WV DoHS policy manual ch. 24.6 (Employment Subsidy Program, 5/16 version). https://dhhr.wv.gov/bcf/Services/familyassistance/PolicyManual/Documents/Chapter%2024/ch24_6.pdf ; Jobs & Hope WV incentives. https://jobsandhope.wv.gov/incentives/ ; W. Va. Code 21A-2A-5. https://code.wvlegislature.gov/21A-2A-5/
30. Repository code at `94e2bb75`: `src/lib/job-board/adapters/*.ts`, `src/lib/job-board/source-options.ts`, `src/lib/job-board/types.ts`, `src/lib/connect/*.ts`, `src/lib/career/careeronestop-counseling.ts`, `src/lib/sage/agent/job-search-tools.ts`.

## Appendix: claims ledger

| # | Claim | Grade | Source | Supporting passage or check |
|---|---|---|---|---|
| 1 | NLx Hub data authorized only for state LMI and nonprofit research | verified | 1 | "Data is currently only authorized for state workforce agency Labor Market Information (LMI) efforts" |
| 2 | NLx Hub paused requests; new process 2027 | verified | 1 | "temporarily pausing processing data requests"; new licenses and process expected 2027 |
| 3 | Platform integration and job matching not currently authorized | verified | 1 | Listed under uses "not currently authorized" |
| 4 | New Jobs API requests reviewed by NLx board since 2024-08-27 | likely | 2, September memo | Search snippet of notice; memo agrees |
| 5 | The NLx pause blocks VisionQuest's request | likely | 1, 2 | Inference from 2 and 4; page 1 does not name the Jobs API |
| 6 | Talroo needs 6 months' traffic; unlaunched not eligible | verified | 3 | "New or unlaunched businesses are not eligible." |
| 7 | Talroo Search API requires end-user IP | verified | 3 | `ip` required, "used for location ... analytics and security" |
| 8 | VisionQuest Talroo adapter uses a different, assumed request shape | verified | 30 | `talroo.ts` header "ASSUMED SHAPE, UNVERIFIED"; Bearer, `radius`, `page_size` |
| 9 | Adzuna: 14-day trial, then licence; 116x23 label | verified | 4 | "subject to a 14 day trial period"; "a licence agreement is required" |
| 10 | Adzuna terms do not mention nonprofits | verified | 4 | Absence on terms page |
| 11 | USAJOBS free key, email in User-Agent, attribution encouraged | verified | 5 + search | Terms page; authentication guide snippet |
| 12 | Indeed has no third-party job search API | verified | 6 + September memo | FAQ lists Job Sync, Hiring Lab only |
| 13 | Google for Jobs has no public search API | unverified | none | Absence only |
| 14 | Cloud Talent Solution searches uploaded jobs, paid, driving/transit | verified | 7 | "address data that you uploaded"; DRIVING or TRANSIT |
| 15 | JSearch free tier 200 req/month, scrapes Google for Jobs | likely | 8 | Vendor and competitor agree |
| 16 | Jooble publishes no limits or terms on API page | verified | 9 | Page fetched; absence |
| 17 | Greenhouse read endpoints need no auth | verified | 10 + secondary | Only POST application needs Basic Auth |
| 18 | ATS adapter defaults are tech companies | verified | 30 | `ats.ts` DEFAULT_GREENHOUSE list |
| 19 | WVU Medicine adapter reads a website service | verified | 30 | Comment in `wvu-medicine.ts` |
| 20 | No MACC feed or API found | unverified | WorkForce WV pages | Absence only |
| 21 | O*NET 31.1 current, quarterly updates | verified | 11 | "updates ... on a quarterly basis" |
| 22 | O*NET database CC BY 4.0 | verified | 11 | Licence page |
| 23 | Interest Profiler SF 60 items; CC BY-ND or Tools Developer License | verified | 12 + search | License page; IPSF page |
| 24 | O*NET Web Services free, rate limited, suggests local DB | verified | 13 | About page and terms snippets |
| 25 | BLS data public domain | verified | 14 | "everything that we publish ... is in the public domain" |
| 26 | WV counties map to 12 OEWS areas; 35 counties nonmetro | verified | 14 | Counted 23+12 nonmetro; 55 total |
| 27 | Charleston mean wage $27.97 vs $33.54 | likely | 14 | BLS release snippet |
| 28 | Lightcast production use needs commercial licence; 50 free calls | likely | 15 | Lightcast pages, which disagree on scope |
| 29 | ESCO free reuse for any purpose | likely | 16 | Commission Decision 2011/833/EU per search |
| 30 | Nesta extractor MIT, maps to ESCO/Lightcast | verified | 17 | Repo page |
| 31 | KVRTA GTFS latest Dec 2024 with errors; Mountain Line stale | verified | 18 | Mobility Database; Transitland "847 days ago" |
| 32 | OSRM BSD-2; Valhalla MIT; ORS GPL/LGPL | verified | 19 | Repo pages |
| 33 | OpenTripPlanner LGPL | unverified | 19 | Inferred from `lgpl-3.0.txt` file name |
| 34 | OpenResume AGPL-3.0, browser-local | verified | 20 | Repo page |
| 35 | Reactive Resume MIT | verified | 20 | Docs and repo |
| 36 | JSA evaluation found no detected impacts | likely | 21 | Summary text; full report not opened |
| 37 | LA PWE ~4 pp in last year, subgroup, no TANF or income effect; OJT none | likely | 22 | MDRC summary via search |
| 38 | STED 8-year: 3 of 7 programs raised earnings past year 3 | verified | 23 | MDRC page |
| 39 | Sector programs 12 to 34% earnings gains, via wages | verified | 24 | Published abstract; author page |
| 40 | Per Scholas only WorkAdvance site with year-7 gains | likely | 25 | MDRC report summary via search |
| 41 | HPOG 1.0 no detectable earnings effect at 6 years | likely | 26 | Abt report summary via search |
| 42 | LA texts: 9.4% vs 7.8% employed, N=5,537, admin data | verified | 27 | Brief p. 3 |
| 43 | NJ motivational texts: no significant effects, N=2,811 analysed | verified | 28 | Executive summary and Table 6 |
| 44 | No RCT isolates job-developer brokering | unverified | none | Absence in searches |
| 45 | ESP: up to 6 months, 100% wage (2016 manual) | likely | 29 | Manual snippet |
| 46 | Jobs & Hope WEP: 1,040 hours, $20,000 cap | likely | 29 | Flyer snippet |
| 47 | No current page for EIP at 50% for 200 to 600 hours | unverified | 29 | Absence only |
| 48 | Subsidy lines need `verifiedAt` before display | verified | 30 | `subsidies.ts` header |
| 49 | Adapters send only region, radius, fixed titles | verified | 30 | `types.ts` `fetchJobs(region, radiusMiles)`; adapters |
| 50 | Sage job tools read DB, not live sources | verified | 30 | `job-search-tools.ts` Prisma reads |
| 51 | Skills Matcher client sends answers to CareerOneStop | verified | 30 | `submitSkillsMatcher` in `careeronestop-counseling.ts` |
| 52 | `maxCommuteMinutes` has no input | verified | 30 | Comment in `WorkAvailabilityPanel.tsx` |
| 53 | Federal entry-level jobs near rural WV are few | estimate | none | Judgment |
| 54 | Skills taxonomy adds little over O*NET + cert table here | estimate | none | Judgment |
