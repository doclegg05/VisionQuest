# Why each role needs its access

FERPA lets school staff see a student's records only when they have a legitimate educational interest in them.
This page gives the reason for each kind of access in [Who can do what in VisionQuest](./who-can-do-what.md).
Each reason comes from the product guide or the product decisions record, the two documents that set what VisionQuest is for.
Where neither gives a reason, the page says "No reason found". Those are the rows to decide on.
A program generates the access column from the same rules as the other page, and a test fails if they differ.
Rows where a person reaches only their own account's records are left out.

## Student

| Records | Access | Reason |
| --- | --- | --- |
| Open appointment times | All, read only | No reason found |
| Classes and who is in them | Classes they are in, read only | A student sees the class requirements that match their goals, the third student job in the product guide. |
| A class's job board settings and listings | Classes they are in, read only | A student sees which courses, certifications and class requirements match their goals, the third student job in the product guide. |
| Program documents for everyone, links to the learning platforms, Help | All, read only | A student sees which courses, certifications and class requirements match their goals, the third student job in the product guide. |
| Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads | All in use, read only | A student sees which courses, certifications and class requirements match their goals, the third student job in the product guide. |
| Orientation steps, SPOKES checklists and certificate templates | All, read only | A student sees which courses, certifications and class requirements match their goals, the third student job in the product guide. |

## Instructor

| Records | Access | Reason |
| --- | --- | --- |
| A student's account: name, email, active or not | My classes and their own; add: My classes; change: My classes and their own; download: My classes | Instructors invite each new student straight into a classroom (2026-11-06 decision). |
| Sign-in secrets: password, sign-in codes, security answers | None to see; changes: My classes and their own | No reason found |
| A student's goals, progress, certificates, portfolio, tasks and career plans | My classes and their own; add, change and remove: My classes and their own; confirm: My classes; download: My classes | An instructor sees goal progress and class requirements in one place and assigns the next action, the instructor jobs in the product guide. Students cannot confirm goals Sage proposes; instructors confirm them (2026-07-20 decision). |
| Each student's progress counts by name: goals set, goals met, orientation done, and how many open alerts | My classes, read only | An instructor sees goal progress in one place, the second instructor job in the product guide. |
| A student's uploaded files | My classes and their own; changes: Their own only; download: My classes | Instructors complete orientation and file work without hunting, the first instructor job in the product guide. |
| A student's forms, signatures and consents | My classes | Instructors complete orientation and file work without hunting, the first instructor job in the product guide. |
| A student's signed intake packet: name, date of birth, home address, phone, email, emergency contact, gender, race, ethnicity, household, language, education, TANF case number, signature and the internet address it was signed from | My classes, read only | Instructors complete orientation and file work without hunting, the first instructor job in the product guide. |
| A student's SPOKES record: referral, background, checklists, job follow-up | My classes | No reason found |
| A student's resume, cover letters, job applications and saved jobs | My classes and their own; changes: Their own only; download: My classes | No reason found |
| A student's introductions to employers | My classes | No reason found |
| Employers and job leads | All | No reason found |
| Phone number, text and email settings, and in-app notices | Their own only; download: My classes | No reason found |
| A student's appointments | My classes | No reason found |
| Open appointment times | All; changes: Their own only | No reason found |
| A list of chats with Sage: titles and the first 150 letters of the newest message | My classes and their own; changes: Their own only; download: My classes | No reason found. The 2026-07-20 decision says instructors get no access to chat transcripts; it does not mention these previews. |
| The whole of a chat with Sage (may an instructor read a student's?) | My classes and their own; changes: Their own only; download: My classes | No reason found. The 2026-07-20 decision reads "no teacher transcript access". See the first item under "Things the code does today" on the other page. |
| A student's mood check-ins | My classes, read only | The crisis card an instructor receives includes recent mood (2026-07-20 decision). No reason found for the full mood history. |
| What Sage remembers about a student | My classes | No reason found |
| Sage's notes about a student, its daily panel, its action log and usage | My classes | No reason found |
| AI Review items: things Sage could not file, with the chat text they came from | My classes | No reason found for the chat text. The 2026-07-20 decision reads "no teacher transcript access". |
| Instructor notes about a student | My classes; add: My classes; change and remove: Notes they wrote, in my classes | No reason found |
| The follow-up list of students who need attention | My classes | An instructor intervenes from a prioritized queue, the fourth instructor job in the product guide. |
| Classes and who is in them | My classes; add: Ones they made; change: My classes | Instructors build their own classrooms and see only their own classes (2026-11-06 decision). |
| A class's job board settings and listings | My classes | No reason found |
| Guides written for staff | All, read only | No reason found |
| Program documents for everyone, links to the learning platforms, Help | All; add: All; change and remove: Ones they made | No reason found |
| Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads | All | No reason found for every instructor. The product guide gives curriculum and operations to a lead instructor. |
| Orientation steps, SPOKES checklists and certificate templates | All, read only | No reason found |

## Regional coordinator

| Records | Access | Reason |
| --- | --- | --- |
| Each student's progress counts by name: goals set, goals met, orientation done, and how many open alerts | My region, read only | Coordinators need a dashboard of student results for their region; drilling down to individual students is optional (2026-11-06 decision). |
| A student's signed intake packet: name, date of birth, home address, phone, email, emergency contact, gender, race, ethnicity, household, language, education, TANF case number, signature and the internet address it was signed from | None to see; download: My region | No reason found. It goes against decision R10, which keeps coordinators away from alert text and upload summaries because they can carry sensitive content (finding P23 on the other page). |
| Open appointment times | All, read only | No reason found |
| Classes and who is in them | My region, read only | Regional coordinators see their region (2026-11-06 decision). |
| Which coordinators and instructors belong to which region | None to see; changes: My region | Instructors belong to regional coordinators, in an organization tree (2026-11-06 decision). |
| Region reports: numbers by class and instructor, monthly reports | My region, read only | Coordinators need a dashboard of measurable student results for their region (2026-11-06 decision). |
| Program documents for everyone, links to the learning platforms, Help | All, read only | No reason found |
| Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads | All in use, read only | No reason found |
| Orientation steps, SPOKES checklists and certificate templates | All, read only | No reason found |
| Invitations for new staff accounts | Ones they made; changes: Instructors, in my region | Regional coordinators invite instructors to their region (2026-11-06 decision). |

## Program coordinator

| Records | Access | Reason |
| --- | --- | --- |
| Each student's progress counts by name: goals set, goals met, orientation done, and how many open alerts | All, read only | Program coordinators see the whole state (2026-11-06 decision). |
| A student's signed intake packet: name, date of birth, home address, phone, email, emergency contact, gender, race, ethnicity, household, language, education, TANF case number, signature and the internet address it was signed from | None to see; download: All | No reason found. It goes against decision R10, which keeps coordinators away from alert text and upload summaries because they can carry sensitive content. |
| Open appointment times | All, read only | No reason found |
| Classes and who is in them | All, read only | Program coordinators see the whole state (2026-11-06 decision). |
| Which coordinators and instructors belong to which region | All | Program coordinators get every coordinator permission except editing grant goals (decision R3). |
| Region reports: numbers by class and instructor, monthly reports | All, read only | Program coordinators see the whole state (2026-11-06 decision). |
| Program documents for everyone, links to the learning platforms, Help | All, read only | No reason found |
| Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads | All in use, read only | No reason found |
| Orientation steps, SPOKES checklists and certificate templates | All, read only | No reason found |
| Invitations for new staff accounts | All; changes: Regional coordinators and instructors, anywhere | Program coordinators get every coordinator permission except editing grant goals (decision R3). |

## Admin

| Records | Access | Reason |
| --- | --- | --- |
| A student's account: name, email, active or not | All; add: All; change: All; download: All | No reason found |
| Sign-in secrets: password, sign-in codes, security answers | None to see; changes: All | No reason found |
| A student's goals, progress, certificates, portfolio, tasks and career plans | All; add, change and remove: All; confirm: All; download: All | No reason found |
| Each student's progress counts by name: goals set, goals met, orientation done, and how many open alerts | All, read only | No reason found |
| A student's uploaded files | All; changes: Their own only; download: All | No reason found |
| A student's forms, signatures and consents | All | No reason found |
| A student's signed intake packet: name, date of birth, home address, phone, email, emergency contact, gender, race, ethnicity, household, language, education, TANF case number, signature and the internet address it was signed from | All, read only | No reason found |
| A student's SPOKES record: referral, background, checklists, job follow-up | All | Only administrators create referrals that are not yet linked to a student (decision R16). |
| A student's resume, cover letters, job applications and saved jobs | All; changes: Their own only; download: All | No reason found |
| A student's introductions to employers | All | No reason found |
| Employers and job leads | All | No reason found |
| Phone number, text and email settings, and in-app notices | Their own only; download: All | No reason found |
| A student's appointments | All | No reason found |
| Open appointment times | All; changes: Their own only | No reason found |
| A list of chats with Sage: titles and the first 150 letters of the newest message | All; changes: Their own only; download: All | No reason found |
| The whole of a chat with Sage (may an instructor read a student's?) | All; changes: Their own only; download: All | No reason found |
| A student's mood check-ins | All, read only | No reason found |
| What Sage remembers about a student | All | No reason found |
| Sage's notes about a student, its daily panel, its action log and usage | All | No reason found |
| AI Review items: things Sage could not file, with the chat text they came from | All | No reason found |
| Instructor notes about a student | All | No reason found |
| The follow-up list of students who need attention | All | No reason found |
| Classes and who is in them | All | Administrators place applicants in a classroom (decision R17). |
| A class's job board settings and listings | All | No reason found |
| Which coordinators and instructors belong to which region | All | No reason found |
| Region reports: numbers by class and instructor, monthly reports | All, read only | No reason found |
| Grant targets for a region | All | No reason found |
| Guides written for staff | All, read only | No reason found |
| Program documents for everyone, links to the learning platforms, Help | All | No reason found |
| Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads | All | No reason found |
| Orientation steps, SPOKES checklists and certificate templates | All | No reason found |
| Sage's AI settings and keys | All | No reason found |
| The audit log of who looked at or changed what | All, read only | Staff reads of student records are logged so the program can check who looked (2026-07-20 decision). Someone must be able to read that log. |
| Invitations for new staff accounts | All; changes: Program coordinators, regional coordinators and instructors, anywhere | Only an administrator can make a link-only invite (decisions R18 and R21). |

## Career Development Consultant

| Records | Access | Reason |
| --- | --- | --- |
| Open appointment times | All, read only | No reason found |
| Program documents for everyone, links to the learning platforms, Help | All, read only | No reason found |
| Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads | All in use, read only | No reason found |
| Orientation steps, SPOKES checklists and certificate templates | All, read only | No reason found |
