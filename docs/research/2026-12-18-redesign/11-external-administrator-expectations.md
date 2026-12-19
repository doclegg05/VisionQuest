# External expectations of administrators, state offices and funders for a student-facing AI product in adult education and workforce programs

Research date: 2026-12-18. Method: web search and page fetches only. This is not legal advice; every legal point below needs counsel. Items marked "unverified" were not confirmed from a source fetched today. Several primary pages (Federal Register, some PDFs) could not be read by the fetch tool, so those facts rest on search summaries and are marked.

## Summary

1. West Virginia adult education appears to run its data in LACES by LiteracyPro, with TABE for ABE and SPOKES students and CASAS for ESOL (F1). Not confirmed on a current WVDE page; a 2022-era state technical assistance guide is the source.
2. LACES has no public API that I could find. It takes file imports (CASAS TOPSpro, DRC TABE, GED/HiSET, hours feeds) and has some outbound feeds. Plan for CSV and file exchange, and ask the state data coordinator before building anything (F2).
3. The federal measures are fixed in regulation: six indicators, including employment in quarters 2 and 4, median earnings, credential, and measurable skill gain (F3). A coach does not produce these outcomes; the program's data system does. The product's job is to capture clean inputs and feed LACES.
4. The ADA Title II web rule (WCAG 2.1 AA) was delayed one year by a DOJ interim final rule of 2026-04-20: April 26, 2027 for entities of 50,000 or more, April 26, 2028 for smaller ones. A plan written from 2024 material would have the wrong date (F10).
5. TANF accountability changed on 2026-12-10 (eight days ago): HHS finalized the caseload reduction credit base-year reset to FY 2015 and the small-check exclusion. Pressure on states to document work participation hours rises, which makes defensible hour records valuable (F7).
6. At least a dozen states enacted chatbot laws in 2025 and 2026 with AI disclosure and self-harm protocol duties, many effective 2027-01-01. Most target "companion" bots and minors, so reach to an adult coaching bot is unclear; building to the strictest common denominator is cheap (F13).
7. No AI-specific FERPA guidance from the Department of Education was found; the ordinary school-official test applies (F9). FERPA's application to adult education students and to West Virginia's student data statute is not confirmed (F8).
8. Recommendation: treat LACES-compatible exports, hour and attendance records that match WV Works verification, a published accessibility conformance report, a signed-ready privacy agreement package (SDPC NDPA terms plus HECVAT-style answers) and a visible AI disclosure with a crisis protocol as table stakes. Treat outcome evidence and credential-standard exports as differentiators.

## Findings

### 1. Federal adult education accountability and the data system

| ID | Finding | Source status |
|---|---|---|
| F1 | West Virginia's state technical assistance guide describes LACES (LiteracyPro) as the online system for NRS data. It names TABE for general adult education and SPOKES students and CASAS for ESOL, and says pre- and post-test data are entered in LACES. The NRS state snapshot lists TABE for ABE and CASAS, BEST Plus 2.0 and BEST Literacy for ESL. The same material also uses the older name AEMIS, so the vendor name is a search-summary reading. | Search summary of an undated or older guide. Unverified on a current WVDE page. The WVDE adult education page names the director and the hotline and says nothing about the system. |
| F2 | LiteracyPro publishes import documentation: CASAS TOPSpro pushes, DRC TABE files, GED/HiSET exchanges, Essential Education and Burlington English hours feeds. A March 2026 release added a DiplomaSender integration; a May 2026 release added an outbound feed to a Virginia workforce data trust. I found no REST API, authentication scheme or endpoints. | Search summary of vendor release notes. Unverified beyond that. |
| F3 | The primary indicators for the adult education program (34 CFR 463.155, mirrored in 20 CFR 677.155) are: employment in the second quarter after exit, employment in the fourth quarter, median earnings in the second quarter, credential attainment (postsecondary credential or secondary diploma or equivalent, within the program or one year after exit), measurable skill gains, and same-employer retention. | Read from the Cornell LII copy of 34 CFR 463.155. Check the eCFR for the current text. |
| F4 | A participant is someone with 12 or more hours of instruction or service. A period of participation starts at each enrollment. Distance learners also need 12 contact hours. Florida's business rules count 12 hours differently (10 instructional plus 2 other contact); states set their own business rules. | Search summaries of the 2021 NRS Implementation Guidelines and an April 2025 NRS technical assistance guide. The PDFs did not parse. Unverified at source. |
| F5 | Five measurable skill gain types: educational functioning level gain by pre/post test with an NRS-approved assessment; secondary diploma or equivalent; secondary or postsecondary transcript or report card; progress toward a training milestone; passing a technical or occupational exam. Types 3, 4 and 5 need documentation validated by the state. | Search summary of an NRS exhibit and Indiana's 2024 guide. Unverified at source. |
| F6 | NRS federal reporting runs under OMB 1830-0027 (annual statewide performance report and the measurable skill gain report). A "May 2026" NRS federal reporting tables document exists on a state site. From memory, the tables cover participants by entry level, program type, demographics, outcomes and primary indicators, employment and personnel; I could not fetch the list and mark the table numbers unverified. A February 2026 Senate letter says Education and Labor signed an interagency agreement in May 2025 for Labor to run day-to-day administration of adult education; the letter is advocacy, and I found no document saying NRS submission channels moved. | Mixed. Verify with the WV adult education data coordinator. |

Implications. The coach cannot raise the six indicators by itself, and a director will not accept claims about them without LACES data. What the product can do: give instructors a clean view of who is at 12 hours, who is due for a post-test, who has a diploma or credential event to record, and who exited and needs a follow-up contact for the quarter 2 and 4 employment match (which states usually do by wage record match, not by survey; unverified for West Virginia).

### 2. TANF, WV Works, SPOKES and SNAP

| ID | Finding | Source status |
|---|---|---|
| F7 | HHS final rule, "Work Participation Rate Calculation Changes: Recalibration of the Caseload Reduction Credit and Prohibition of Small Checks," Federal Register 2026-12-10 (document 2026-25055). It moves the credit's base year from FY 2005 to FY 2015 (statutory effective date 2025-10-01 under the Fiscal Responsibility Act of 2023) and removes from the rate calculation cases receiving under $35 a month that are funded with separate state program money. A July 2026 rule removed duplicate regulatory text on the 50 and 90 percent targets without changing them. The proposed rule was 2026-04-06. | Search summaries of the Federal Register entries. The Federal Register page and PDF did not load. Unverified at source. |
| F7a | Effect: states with smaller caseload drops since FY 2015 get smaller credit and a higher effective bar, so documented, verifiable participation hours matter more. | Inference from F7. |
| F7b | West Virginia: SPOKES participation hours are reported under an SP activity code in Work Programs. Required monthly hours are minimums. School attendance counts as participation; summer breaks do not. Written documentation of participation is required when possible, and a missing timesheet leads to sanction unless the case manager finds good cause (a 2025 hearing decision describes a third-level sanction after missed timesheets). The FY 2021 work verification plan has case managers verify employed hours from employer records and says the federal Office of Family Assistance in August 2024 reminded the state to keep "adequate documentation, verification, or internal control procedures." | Search summaries of archived and current DHHR manual pages. The manual pages are archived (2016 to 2017 era) in part. Current Chapter 24 and the current work verification plan were not read. Unverified. |
| F7c | SNAP Employment and Training: a November 2024 final rule requires state agencies to report E&T outcomes including employment in the second and fourth quarters after participation ends, adds race and ethnicity to participant characteristics, and moves the annual report due date from January 1 to April 15. Quarterly activity reports are due 45 days after each federal quarter (7 CFR 273.7(c)(9)). No 2026 change found. | Search summary of 2024 final rule. Unverified for 2026. |

### 3. Privacy law and contracts

| ID | Finding | Source status |
|---|---|---|
| F8 | West Virginia Code 18-2-5h, the Student Data Accessibility, Transparency and Accountability Act. Contracts for databases, assessments or instructional supports that include student or redacted data and go to private vendors must "include express provisions that safeguard privacy and security and include penalties for noncompliance" (subsection (c)(6)). The state department may not transfer confidential student information except in listed cases. A data governance manager owns privacy policy and runs a privacy incident response program. The text speaks of children and parents; it does not name adult education, so coverage of adult learners is not confirmed. A 2026 bill (HB 5495) would create a separate article for software vendors in public schools; its text did not load and its status is unknown. | Read from the legislature's code page for 18-2-5H. Adult coverage and HB 5495 unverified. |
| F9 | FERPA: a contractor can receive education records under the school official exception, 34 CFR 99.31(a)(1)(i)(B), if it performs an institutional service the school would otherwise staff, is under the school's direct control for use of the records, and follows the redisclosure limits of 99.33(a); the school's annual notice must also name the criterion. I found no Department of Education guidance specific to AI. Whether a given adult education program is an institution subject to FERPA depends on its funding and sponsor (it typically is if run by a school district or the state education department, which receive Department of Education funds). That point needs counsel. | Search summaries of the regulation and vendor commentary. No primary Department page read. |
| F9a | TANF and SNAP confidentiality: 45 CFR 205.50 requires a state plan to safeguard applicant and recipient information and limit use to purposes directly connected to administration, with sanctions for misuse. 7 CFR 272.1(c) limits SNAP household information to administration and enforcement of the program, and a 2011 rule said it does not allow disclosure for uses outside the program. Whether SPOKES staff disclosing a student's participation to a vendor fits "directly connected to administration" is a legal question; the safe design is that the vendor receives only what the student gives the product, plus what the agency sends under a written agreement. | Search summaries of eCFR text. Current text not read. |
| F9b | SDPC National Data Privacy Agreement: version 2 is the current series. A third-party page lists v2.2 (2025-11-19) and says the standard form has no AI model-training clause, so districts add AI limits through supplemental exhibits. The SDPC page itself was not read. | Secondary. Unverified. |
| F9c | What a state office usually asks a vendor to sign: a data privacy agreement (the SDPC NDPA with a state variant, or the state's own form), a list of subprocessors, breach notice terms, deletion or return on termination, a bar on selling data and on secondary use or model training, and a security questionnaire. This is general practice, not drawn from a West Virginia source. | General knowledge. Unverified for West Virginia. |

### 4. Accessibility

| ID | Finding | Source status |
|---|---|---|
| F10 | The 2024 DOJ Title II rule adopts WCAG 2.1 Level AA for web content and mobile apps of state and local governments, and covers contractors providing public services for a government and content provided through vendors. An interim final rule published 2026-04-20 (91 FR 20902, per a search summary) pushed both dates back one year: April 26, 2027 for entities with populations of 50,000 or more, April 26, 2028 for smaller entities and special districts. The technical standard and scope did not change. Exceptions: archived content, preexisting documents (not ones people use to apply or access services), third-party public posts, password-protected individualized documents, preexisting social media. DOJ said it may revisit the technical standards in further rulemaking. A separate HHS extension for funding recipients is reported (91 FR 25496, May 2026; unverified). | ADA.gov page read for dates, standard, coverage and exceptions. Federal Register text unavailable; the citation numbers are from search summaries. |
| F10a | Section 508 and VPAT: the VPAT 2.5 family has four editions (508, WCAG, EU, INT). The 508 edition keys to WCAG 2.0 AA; the INT edition covers 2.0, 2.1 and 2.2; some agencies, such as CMS, ask for 2.1 AA. A buyer will usually ask for an Accessibility Conformance Report that rates each success criterion as supports, partially supports or does not support, with remarks. Section508.gov's page still named 2.4 as current, so confirm the current template on the ITI site. | Search summaries. Version point unverified. |
| F10b | Plain language: no statute was verified. The product's own rule (6th-grade reading level) already exceeds what the sources ask for. West Virginia's accountability documents and Medicaid-style plain-language mandates were not checked. | Unverified. |

### 5. AI governance as of late 2026

| ID | Finding | Source status |
|---|---|---|
| F11 | Department of Education: a 2025-07-22 Dear Colleague letter says formula and discretionary grant funds may support AI uses that comply with statute and regulation, including AI tutoring and college and career navigation; the letter says AI must comply with FERPA and other privacy laws. A supplemental grant priority on AI was proposed the same day; one source says it was finalized 2026-04-13 effective 2026-05-13 (single source, unverified). | Search summaries of law-firm and trade pages. The letter text itself was not read. |
| F11a | Department of Labor: TEN 07-25 (2026-02-13) is a voluntary AI Literacy Framework for workforce programs, and TEGL 03-25 (August 2025) says WIOA Title I funds may support AI literacy. These concern teaching AI skills, not vetting AI products. | Search summaries. Primary PDFs not read. |
| F11b | OCTAE and LINCS: no official AI guidance document found. COABE ran an AI Leadership Academy for administrators and an AI Summit on 2026-10-06 with sessions on directors' use of AI and teaching learners when to use AI. Directors are therefore learning the vocabulary now and have no federal template for vetting. | Search summary. Absence not proven. |
| F11c | West Virginia Department of Education: "Guidance, Considerations, and Intentions for the Use of Artificial Intelligence in West Virginia Schools," version 1.2, March 2025, written for PK-12. A 2026 bill (HB 5205) would add AI to computer science standards; status unknown. Nothing found for adult education. | Search summary. |
| F11d | NIST: AI RMF 1.0 and the Generative AI Profile (AI 600-1, July 2024) are voluntary. NIST's AI RMF page says the framework is being revised under the White House AI Action Plan. The profile was written under Executive Order 14110, which was revoked in January 2025, but the profile was not withdrawn. No revision found as of today. | Search summaries of secondary sites. |
| F11e | 1EdTech: the Generative AI Data Rubric is a supplier self-assessment (five privacy-focused questions on how AI is used, opt-in and opt-out, and third parties), shared with members through the TrustEd Apps directory. A broader AI data self-assessment is planned. EDSAFE AI Alliance: the SAFE framework (safety, accountability, fairness, efficacy; one source adds transparency); a July 2026 paper with Arizona State University proposes evaluating generative AI tools in 15 domains. No finished certification found. | Search summaries. |
| F13 | State chatbot laws. California SB 243 (companion chatbots; effective 2026-01-01; annual reporting to the Office of Suicide Prevention from 2027-07-01; private right of action). New York General Business Law Article 47 (effective 2025-11-05; crisis referral duty). New Hampshire and Wyoming narrower laws. Enacted in 2026 with mostly 2027-01-01 dates: Oregon SB 1546, Washington HB 2225 (disclosure at start and every three hours), Rhode Island, Colorado HB26-1263, Connecticut SB 5, Georgia SB 540, Hawaii. Most define "companion chatbot" around sustained relationship or emotional features and add minor protections; a coaching bot for adults may fall outside or inside depending on each definition, and exclusions for customer service or business use may not fit a coaching tool. Bill numbers and dates come from trackers that disagree in places. | Search summaries of law-firm and tracker pages. Statute text not read. Needs counsel. |

### 6. Evidence of effectiveness

| ID | Finding | Source status |
|---|---|---|
| F14 | ESSA defines four tiers: strong (well-designed randomized study), moderate (quasi-experimental), promising (correlational with controls for selection bias), and demonstrates a rationale (logic model and a plan to study). School improvement funds under section 1003 need tiers 1 to 3; other Title I to IV programs can use all four. The Department's 2016 guidance is non-binding. These tiers govern ESEA K-12 funds; adult education under WIOA Title II has no equivalent mandatory tiers that I could confirm. Directors still borrow the vocabulary. | Search summaries of state education agency pages. WIOA evidence language not verified. |
| F14a | A new product is realistically at tier 4. The credible move is a logic model, pre-registered measures, and a plan to study (matched comparison from LACES data), not claims of tier 1 to 3. The EDSAFE paper and 1EdTech rubric both lean on efficacy evidence, so directors will ask. | Inference. |

### 7. Procurement and IT review

| ID | Finding | Source status |
|---|---|---|
| F15 | HECVAT: version 4 launched early 2025, with the Full, Lite and On-Premise versions merged into one file, new AI and privacy questions, and institution-set non-negotiable items. EDUCAUSE's page lists 4.1.6 as current. Colleges use it at no cost. State agencies often use their own questionnaires or the NIST-based ones. | EDUCAUSE page via search summary. A fetched copy of the page was not read. |
| F15a | Typical review items (general practice, not sourced to West Virginia): SOC 2 Type II or equivalent, accessibility report, data location, single sign-on (Microsoft Entra ID or Google), role-based access, audit logging, data export on exit, uptime and support terms, breach notice window, subprocessor list, vulnerability handling. Reviewers of open-source or on-premises software generally shift duties to the host: they ask who patches, who holds the keys, who signs the agreement, and who answers a breach. A vendor with no SOC 2 report is often asked for a security whitepaper and a penetration test summary instead. | General knowledge. Unverified. |

### 8. Data and credential standards

| ID | Finding | Source status |
|---|---|---|
| F16 | 1EdTech: Open Badges 3.0 (released May 2024) is a signed Verifiable Credential; CLR 2.0 groups achievements into a learner record; CASE defines competencies; LER-RS links to hiring systems. CTDL is built into Open Badges 3.0, and a 2025 Badge Count survey calls adoption mainstream (qualitative). No adoption figures found for employers. | Search summary of 1EdTech and Credential Engine pages. |
| F16a | CEDS (federal data dictionary), Ed-Fi (K-12 data standard), PESC (postsecondary transcripts) and the Credential Registry: no 2026 source fetched. Adult education administrators in practice work in NRS and LACES vocabulary. Exporting in those terms and issuing Open Badges for credentials is enough; building Ed-Fi or CEDS connectors is not supported by any expectation I found. | Unverified. |

## (a) Checklist

| Expectation | Who asks | Source | Table stakes or differentiator | What the product must do |
|---|---|---|---|---|
| LACES-compatible data (12-hour status, assessments, MSG evidence, exits) | State adult education office, program director | F1 to F5 | Table stakes | Export CSV matching LACES import fields; never replace LACES; flag students near 12 hours, due for post-test, or with a credential event |
| Participation hours and attendance that match WV Works verification | Bureau for Family Assistance, SPOKES staff | F7b | Table stakes | Per-student, per-activity hour log, signed or instructor-confirmed, exportable by month, with good-cause notes |
| Documented, auditable participation records | HHS Office of Family Assistance via state | F7, F7b | Table stakes | Immutable edit history; who confirmed which hours |
| WCAG 2.1 AA, a current ACR | State and college procurement; DOJ rule dates April 2027 and April 2028 | F10, F10a | Table stakes | Publish an ACR in the INT edition; automated and manual audits; plain-language checks |
| Signed-ready privacy agreement | State office, county board | F8, F9b, F9c | Table stakes | Ship an NDPA-style package: data inventory, subprocessors, deletion, no training on student data, breach notice |
| School official terms and no redisclosure | FERPA-covered program | F9 | Table stakes | Single processing purpose; agency controls records; written deletion on request |
| Confidentiality of TANF and SNAP information | State agency | F9a | Table stakes | Do not request or store case numbers beyond need; no use outside program purpose |
| AI disclosure and crisis protocol | State chatbot laws; directors | F13 | Table stakes (cheap) | Persistent notice that the coach is an AI; 988 referral and a published protocol; event log for staff review |
| Human oversight of AI decisions | EDSAFE, NIST, directors | F11d, F11e | Table stakes | Coach proposes, staff or student confirms; no hidden scoring of students |
| Plain statement of what the AI does with data | 1EdTech rubric | F11e | Table stakes | Fill the five-question rubric; publish a one-page data sheet |
| HECVAT-style security answers, SOC 2 or substitute | College and state IT | F15, F15a | Table stakes for colleges, differentiator for small programs | Complete HECVAT 4 self-answers; offer a pen-test summary |
| Single sign-on (Entra ID, Google) | IT | F15a | Differentiator | Support OIDC with role mapping; keep local login for students without a district account |
| Data export and exit plan | IT, procurement | F15a | Table stakes | Full export in open formats within a stated window |
| Evidence plan | Directors, funders | F14, F14a | Differentiator | Logic model; pre-registered measures; matched comparison plan |
| Staff time saved and cost per student | Directors | Inference | Differentiator | Time-on-task capture for instructors; per-student cost report |
| Open Badges 3.0 for credentials | Credential-minded funders | F16 | Differentiator | Issue badges when a student completes a credential |
| AI literacy content | DOL, COABE-aligned directors | F11a, F11b | Differentiator | Short lessons mapped to the DOL framework |

## (b) Top 10 reporting outputs and their data fields

Field names are generic; align exact names with LACES and the DHHR forms before building.

| # | Output | Who reads it | Data fields |
|---|---|---|---|
| 1 | Monthly participation hours by student and activity | SPOKES staff, DHHR case manager | Student ID, month, activity code, hours, source (instructor-confirmed or self-reported), confirmer, good-cause note |
| 2 | Attendance roster | Instructor, state office | Student, class, session date, present hours |
| 3 | 12-hour participant status and enrollment dates | State office | First contact date, enrollment date, cumulative hours, period of participation start and end |
| 4 | Pre-test and post-test schedule | Instructor | Assessment name, form, date, score, level, next test due |
| 5 | Measurable skill gain evidence, by type | State data coordinator | MSG type, date, source document, validator |
| 6 | Credential and diploma log | Director, funder | Credential name, issuer, date, evidence file, student consent |
| 7 | Exit and follow-up list for employment measures | State office | Exit date, exit reason, contact consent, quarter 2 and 4 follow-up dates, reported employer if given |
| 8 | Job-search and placement activity | DHHR, employer partners | Applications, interviews, offers, hire date, wage, hours (self-reported, flagged as such) |
| 9 | Student risk and stall queue | Instructor | Days since last activity, missed sessions, open crisis flag status, goal staleness |
| 10 | Program summary for funders | Director, regional and state coordinators | Enrollment counts, hours, gains, credentials, exits, with small-count suppression |

## (c) What changed in 2026 that older knowledge would get wrong

| Item | Old belief | Current state |
|---|---|---|
| ADA Title II web rule | Large entities must comply by April 24, 2026 | Moved one year by the 2026-04-20 interim final rule: April 26, 2027 and April 26, 2028 (F10) |
| TANF work participation | Caseload reduction credit measured from FY 2005 | Final rule 2026-12-10 resets to FY 2015 and drops small state-funded checks (F7); unverified at source |
| State chatbot laws | California only | At least a dozen states, many effective 2027-01-01 (F13) |
| Federal AI in education | Executive Order 14110 context | Revoked January 2025; July 2025 Dear Colleague letter and a priority finalized in 2026 (single source) (F11, F11d) |
| DOL on AI | None | TEN 07-25 AI Literacy Framework, 2026-02-13 (F11a) |
| Adult education administration | Education Department only | A May 2025 interagency agreement reportedly gives Labor day-to-day administration; advocacy source, unverified (F6) |
| HECVAT | Full, Lite, On-Premise files | Merged HECVAT 4, current 4.1.6 (F15) |
| NIST AI RMF | Final | Under revision; GenAI profile still in use (F11d) |

## Risks

- R1: LACES has no public API. A promise of live sync would fail. Mitigation: file exports first, then ask LiteracyPro through the state office.
- R2: The product could be read as a system of record for TANF hours. DHHR case managers hold that role. Mitigation: label records "supporting documentation" and keep them exportable.
- R3: FERPA and the West Virginia student data statute may or may not reach adult learners; either answer changes the contract. Needs counsel.
- R4: Chatbot laws may reach a coaching bot with emotional features. Cheap compliance beats a legal reading.
- R5: Several facts here rest on search summaries because the Federal Register and some PDFs did not load. The ADA dates were confirmed on ADA.gov; the TANF final rule was not.

## Decisions for the owner

- D1: Ask the WV adult education data coordinator to confirm the system, the import fields, and whether a third-party export is allowed. This gates the reporting design.
- D2: Decide whether to claim any FERPA school official role, and obtain counsel's view on adult learners and on the West Virginia statute, before signing agreements.
- D3: Decide which compliance artifacts to ship first: ACR, NDPA-style package, HECVAT answers, 1EdTech rubric.
- D4: Decide the scope of the AI disclosure and crisis protocol: adopt the strictest state law pattern for all users or a minimal one.
- D5: Decide whether to invest in Open Badges 3.0 issuance now or wait for a funder request.

## Not verified

The current WVDE statement of the data system; the full Federal Register texts of the ADA extension and the TANF final rule; the NRS Implementation Guidelines and the NRS table list from the fetched documents; the current Chapter 24 of the DHHR manual and current work verification plan; SDPC's own page for NDPA v2.2; statute text of the state chatbot laws; WIOA evidence language; CEDS, Ed-Fi and PESC status.

## Sources

- https://wvde.us/academics/adult-education
- https://nrsweb.org/policy-data/state-snapshots/west-virginia
- https://files.eric.ed.gov/fulltext/ED616282.pdf
- https://nrs.ed.gov/sites/default/files/2025-05/NRS-TA-Guide-April-2025-508.pdf
- https://www.air.org/sites/default/files/2021-06/ImplementationGuidelines_0.pdf
- https://www.dllr.state.md.us/lwis/litworks/NRSImplementationGuidelines.pdf
- https://www.in.gov/dwd/files/NRS-TAG-2024.pdf?language_id=1
- https://www.oregon.gov/highered/about/community-colleges-workforce-development/Documents/adult-basic-skills/NRS-Federal-Reporting-Tables-May-2026-508.pdf
- https://www.law.cornell.edu/cfr/text/34/463.155
- https://www.ecfr.gov/current/title-20/chapter-V/part-677/subpart-A/section-677.155
- https://sites.google.com/literacypro.com/release-notes-laces/2026-5-0
- https://sites.google.com/a/literacypro.com/laces-imports/integrations/casas-topspro
- https://sites.google.com/a/literacypro.com/laces-imports/integrations/drc-tabe
- https://www.murray.senate.gov/wp-content/uploads/2026/02/warren_sanders_murray_baldwin_letter_to_government_accountability_office_on_investigation_of_education_department_and_labor_department_interagency_agreements.pdf
- https://www.federalregister.gov/documents/2026/12/10/2026-25055/work-participation-rate-calculation-changes-recalibration-of-the-caseload-reduction-credit-and
- https://public-inspection.federalregister.gov/2026-25055.pdf
- https://regulations.justia.com/regulations/fedreg/2026/04/06/2026-06632.html
- https://dhhr.wv.gov/bfa/policyplans/Documents/TANF%20Work%20Verification%20Plan_2021_Black.pdf
- https://dhhr.wv.gov:443/bcf/Services/familyassistance/PolicyManual/Documents/Chapter%2024/ch24_toc.pdf
- https://www.federalregister.gov/documents/2024/11/18/2024-26809/supplemental-nutrition-assistance-program-snap-employment-and-training-program-monitoring-oversight
- https://www.ecfr.gov/current/title-45/subtitle-B/chapter-II/part-205/section-205.50
- https://sog.unc.edu/cssi/citation/118016
- https://code.wvlegislature.gov/18-2-5H
- https://www.wvlegislature.gov/Bill_Text_HTML/2026_SESSIONS/RS/bills/hb5495%20intr.pdf
- https://www.privacylawnetwork.com/news/ferpa-school-official-exception.html
- https://files.a4l.org/privacy/NDPA/NDPAv2_Usage_Guide_and_Development_Process.pdf
- https://edlaw.eduverse.com/docs/jurisdiction/org/sdpc/ndpa/CLAUSE-MAP.md
- https://www.ada.gov/resources/2024-03-08-web-rule/
- https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web
- https://www.section508.gov/sell/how-to-create-acr-with-vpat/
- https://www.section508.gov/sell/acr-vpat-faq/
- https://www.aalrr.com/newsroom-alerts-4159
- https://www.dol.gov/sites/dolgov/files/ETA/advisories/TEN/2025/TEN%2007-25/TEN%2007-25%20(complete%20document).pdf
- https://www.congress.gov/crs-product/IN12715
- https://adultedresource.coabe.org/resources/
- https://wvde.us/ai
- https://wvde.us/media/1608/wvde-ai-guidance-12-march-2025pdf
- https://www.1edtech.org/standards/ai-rubric
- https://www.1edtech.org/program/trustedapps
- https://knowledgeworks.org/resources/artificial-intelligence-k-12-education-policy-literacy-safe-framework/
- https://www.gettingsmart.com/2022/01/17/edsafe-ai-alliance/
- https://www.orrick.com/en/Insights/2026/04/2026-State-Chatbot-Laws-Key-Provisions-and-Regulatory-Trends
- https://www.transparencycoalition.ai/news/watershed-year-for-chatbot-safety-measures-14-new-state-laws-enacted-so-far-in-2026
- https://fpf.org/blog/understanding-the-new-wave-of-chatbot-legislation-california-sb-243-and-beyond/
- https://skadden.com/insights/publications/2025/10/new-california-companion-chatbot-law
- https://www.educause.edu/higher-education-community-vendor-assessment-toolkit
- https://er.educause.edu/articles/2025/2/hecvat-4-better-than-ever
- https://campustechnology.com/Articles/2025/02/11/Educause-HECVAT-Vendor-Assessment-Tool-Gets-an-Upgrade.aspx
- https://www.1edtech.org/standards/open-badges
- https://credentialengine.org/2024/06/18/enhanced-integration-of-ctdl-in-new-open-badges-standard-boosts-credential-clarity/
- https://content.1edtech.org/badge-count-2025/introduction
- https://www.cde.ca.gov/re/es/evidence.asp
- https://www.ed.sc.gov/policy/federal-education-programs/title-i/essa-and-usde-non-regulatory-guidance/using-evidence-to-strengthen-education-investment
