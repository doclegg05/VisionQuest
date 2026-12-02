# Who can do what in VisionQuest

This page shows who can see and change each kind of record in VisionQuest today.
It describes the app as it works now. It is not a plan.
A program generates this page from the rules in the code, and a test fails if the two ever differ.

## How to read the table

- **Own**: a student's own records.
- **Their own only**: a staff member's own records, such as their own chats with Sage. It never means a student's records.
- **My classes**: records of students in the classes the person teaches.
- **My region**: records in the classes of the regions the person coordinates.
- **All**: every record in the program. **All in use** leaves out archived or switched-off items.
- **None**: no access.
- **read only**: the person can look but not change anything.
- **changes** and **download**: how far the person's changes and downloads reach, when that differs from what they can see. A download includes a student's archive, a zip of nearly the whole record.

## The table

| Records | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| A student's account: name, email, active or not | Own | My classes and their own; add: My classes; change: My classes and their own; download: My classes | Their own only | Their own only | All; add: All; change: All; download: All | Their own only |
| Sign-in secrets: password, sign-in codes, security answers | None to see; changes: Own | None to see; changes: My classes and their own | None to see; changes: Their own only | None to see; changes: Their own only | None to see; changes: All | None to see; changes: Their own only |
| A student's goals, progress, certificates, portfolio, tasks and career plans | Own | My classes and their own; add, change and remove: My classes and their own; confirm: My classes; download: My classes | Their own only | Their own only | All; add, change and remove: All; confirm: All; download: All | Their own only |
| Each student's progress counts by name: goals set, goals met, orientation done, and how many open alerts | Own, read only | My classes, read only | My region, read only | All, read only | All, read only | None |
| A student's uploaded files | Own | My classes and their own; changes: Their own only; download: My classes | Their own only | Their own only | All; changes: Their own only; download: All | Their own only |
| A student's forms, signatures and consents | Own | My classes | None | None | All | None |
| A student's signed intake packet: name, date of birth, home address, phone, email, emergency contact, gender, race, ethnicity, household, language, education, TANF case number, signature and the internet address it was signed from | Own, read only | My classes, read only | None to see; download: My region | None to see; download: All | All, read only | None |
| A student's SPOKES record: referral, background, checklists, job follow-up | None | My classes | None | None | All | None |
| A student's resume, cover letters, job applications and saved jobs | Own | My classes and their own; changes: Their own only; download: My classes | Their own only | Their own only | All; changes: Their own only; download: All | Their own only |
| A student's introductions to employers | Own | My classes | None | None | All | None |
| Employers and job leads | None | All | None | None | All | None |
| Phone number, text and email settings, and in-app notices | Own | Their own only; download: My classes | Their own only | Their own only | Their own only; download: All | Their own only |
| A student's appointments | Own | My classes | None | None | All | None |
| Open appointment times | All, read only | All; changes: Their own only | All, read only | All, read only | All; changes: Their own only | All, read only |
| A list of chats with Sage: titles and the first 150 letters of the newest message | Own | My classes and their own; changes: Their own only; download: My classes | Their own only | Their own only | All; changes: Their own only; download: All | None |
| The whole of a chat with Sage (may an instructor read a student's?) | Own | My classes and their own; changes: Their own only; download: My classes | Their own only | Their own only | All; changes: Their own only; download: All | None |
| A student's mood check-ins | Own | My classes, read only | None | None | All, read only | None |
| What Sage remembers about a student | Own, read only | My classes | None | None | All | None |
| Sage's notes about a student, its daily panel, its action log and usage | Own | My classes | None | None | All | None |
| AI Review items: things Sage could not file, with the chat text they came from | None | My classes | None | None | All | None |
| Instructor notes about a student | None | My classes; add: My classes; change and remove: Notes they wrote, in my classes | None | None | All | None |
| The follow-up list of students who need attention | Own, read only | My classes | None | None | All | None |
| Classes and who is in them | Classes they are in, read only | My classes; add: Ones they made; change: My classes | My region, read only | All, read only | All | None |
| A class's job board settings and listings | Classes they are in, read only | My classes | None | None | All | None |
| Which coordinators and instructors belong to which region | None | None | None to see; changes: My region | All | All | None |
| Region reports: numbers by class and instructor, monthly reports | None | None | My region, read only | All, read only | All, read only | None |
| Grant targets for a region | None | None | None | None | All | None |
| Guides written for staff | None | All, read only | None | None | All, read only | None |
| Program documents for everyone, links to the learning platforms, Help | All, read only | All; add: All; change and remove: Ones they made | All, read only | All, read only | All | All, read only |
| Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads | All in use, read only | All | All in use, read only | All in use, read only | All | All in use, read only |
| Orientation steps, SPOKES checklists and certificate templates | All, read only | All, read only | All, read only | All, read only | All | All, read only |
| Sage's AI settings and keys | None | None | None | None | All | None |
| The audit log of who looked at or changed what | None | None | None | None | All, read only | None |
| Invitations for new staff accounts | None | None | Ones they made; changes: Instructors, in my region | All; changes: Regional coordinators and instructors, anywhere | All; changes: Program coordinators, regional coordinators and instructors, anywhere | None |
| Emails and texts waiting to be sent: address or phone, subject and message | None | None | None | None | None | None |

## Things the code does today that you may not expect

- An instructor can get the whole of a student's chats with Sage today. Downloading the student's archive gives every chat in full, and the AI Review page shows up to 8,000 letters of a chat. Your 2026-07-20 decision says instructors get no access to chats. Each download is logged.
- Regional coordinators can download the signed intake packets of every active student in their region, and program coordinators of every active student in the state, including applicants not yet in a class. A packet shows the student's full legal name and preferred name, date of birth, home address, county and ZIP code, phone and email, emergency contact and phone, gender, race, ethnicity, household, primary language, highest education, TANF or other assistance status with the case number, the drawn signature, and the time and internet address it was signed from. The download also lists, by name and login ID, every student with no packet on file. This sits against your decision R10, and your 2026-10-26 acceptance of this download covered its size, not who gets it.
- Regional coordinators cannot see or set grant targets. The screen exists, but the database refuses them, so only an administrator can use it. This goes against your decision that regional coordinators edit grant targets.
- Program Setup shows instructors the orientation steps and the SPOKES checklists as if they could edit them, but only an administrator's changes save.
- Any instructor can change program-wide settings that every class sees: career events, career pathways, job openings, form templates, employers and which documents Sage reads.
- Regional and program coordinators cannot open a student's record in the app. They see each student's name with goal, orientation and alert counts, regional coordinators for their region and program coordinators for the whole state, and they can download the intake packets described above.
- Coordinators cannot open the staff guides. Instructors and coordinators cannot open documents marked for students only, so they cannot see exactly what a student sees.
- Only an administrator can download form answers as a spreadsheet.
- Only an administrator can move a student from one class to another.
- The Career Development Consultant role exists but can do almost nothing yet: no student records and no Sage.
- An instructor can only change or delete case notes they wrote themselves, about students still in their classes.
- Any instructor can send the reminder emails for every appointment in the program, not only their own students'.
- Program coordinators cannot see referrals waiting for a class, though your decision R16 says they should.
- Coordinators can ask Sage which students in their region need attention most. Sage answers with names and counts of open alerts, never what the alerts say.
- Anyone who holds the administrator key can turn any active instructor into an administrator by typing that instructor's email. The instructor's password is not needed, the instructor is signed out everywhere and is not told, and the record of who did it shows only an internet address.
- If an intake form sent in by the outside form service carries a staff member's email, VisionQuest files it under that staff account and enrolls the staff member in a class as if they were a student. No screen shows this, but the database would then let that class's instructors, the region's coordinator and every program coordinator reach the staff member's records the way they reach a student's.

## Access that does not depend on a role

| What | What it shows | What protects it |
| --- | --- | --- |
| A student's public credential page | The credentials the student chose to share, with their name. | A link the student creates and can switch off. Anyone with the link can see it while it is on. |
| An employer's page about a shared student | The student's packet and resume, without contact details, and buttons to reply. | A secret link sent to that employer, which stops working when it expires or once the employer has answered. |
| Checking that a document is real | Whether a document VisionQuest issued is genuine. It shows nothing about the person. | A token in the QR code printed on the document. |
| Accepting a staff invite | The invited role and region. | A single-use link valid for 14 days, plus a 6-digit emailed code unless an administrator made a link-only invite. |
| Making a staff account with the shared staff key | Anyone who holds the instructor key can create an instructor account, and anyone who holds the administrator key an administrator account. The email is never checked, and the new account is signed in at once, before it has a second sign-in step. The record of the sign-up names the new account itself, so the only trace of who held the key is an internet address. With the administrator key and the exact email of an active instructor, it instead makes that instructor an administrator: the instructor's password is not needed, the instructor is signed out everywhere and is not told, and the record of it is written afterwards and may be missing. | Two secret keys, and three limits per 15 minutes: 5 tries from one internet address; 20 tries in total from everyone, right or wrong; and 5 uses of any one key, correct uses included. Because the 20 is shared, anyone with no account can close staff sign-up for everyone for 15 minutes. |
| The public intake form | Creates an applicant's records from what they type. It hands back no account and no session. | A limit on how often one internet address can send it. |
| Signing in and getting back into an account | Password sign-in, the forgotten-password and security-question resets, and Google sign-in. | The password, the security answers or the Google account, with limits on repeated tries. |
| The health check | Whether the app, the database and Sage are up. It shows nothing about any person. | Nothing: anyone can ask. |
| Scheduled jobs (coaching messages, alerts, reminders, memory clean-up, job board updates) | Whatever each job reads to do its work, across the program. | A secret token only the server's scheduler holds. |
| The intake form webhook and incoming text messages | New applicant details, and text replies from students. | A secret token for the intake form, and the text provider's signature on each text. |

Some code reads the database with a special account that skips the database's own checks. The code limits each use itself:

- **Signing in, password reset, sign-in codes and session checks** (16 files). Each reads only the account signing in, found by its own login.
- **Staff accounts, invites, region placement and promotion** (10 files). The code checks who may invite or place whom, and in which region, first. The database does not check it again.
- **An instructor resetting a student's password** (1 file). Only after checking the student is in one of the instructor's classes.
- **Coordinator views: the follow-up list, signed form packets, form rollups** (4 files). Each lookup is limited to a regional coordinator's own regions; a program coordinator's reaches the whole state.
- **Offboarding a student** (1 file). Administrators only.
- **Crisis alerts, alert recipients and notifications to staff** (8 files). Finds the student's assigned instructors; sends a category, never chat text.
- **Scheduled and background work: coaching, daily briefing, memory, alert sweeps, nudges, wagers, job boards** (27 files). Runs without a person signed in. Each job works on one student at a time or on program-wide data.
- **Employer sharing and public pages** (8 files). Found by the secret link or the connection, never by a search.
- **Intake of new applicants** (2 files). Creates the applicant's own records from the intake form.
- **AI settings, the AI safety report and the name hiding for cloud AI** (3 files). Settings and reports are administrators only; name hiding reads one student's names for one request.
- **System plumbing: audit writes, permission tables, Sage confirm cards, webhooks, demo accounts, start-up checks** (15 files). No person's records are read for a person.

## Not in this table yet

These rules are real, but the table above does not show them:

- A student sees only some kinds of follow-up alerts about themselves, not all of them.
- Every "my classes" rule also requires the record to belong to a student account. Staff accounts in a class are not reached that way.
- "My classes" counts a student's current, finished and withdrawn enrollments, but not archived ones. A class that is itself archived still counts.
- The shared demo instructor account is refused a few extra things: changing sign-in settings, sharing a public page, and sending messages.
- An instructor can create a class only as one of its instructors, and only in a region they are allowed to use.
- A new staff invite must name an active region when the role needs one. Only an administrator can make an invite link that works without an emailed code.
- A regional coordinator can place only instructors who have no region yet or are already in one of their regions.
- A job lead tied to one class can be changed only by that class's instructors. The database enforces this, not the routes.
- The form-answers spreadsheet is administrators only, even though instructors can download signed form packets for their classes.
- Downloading a student's archive needs a fresh log entry first. If the log entry cannot be written, the download is refused.
- The intake-packet download includes only students whose accounts are active.

These system tables are left out of the table on purpose:

- Counters that slow down repeated sign-in attempts. They hold internet addresses and account ids, and only the server reads them.
- Single-use markers for Sage's confirm buttons. Only the server reads them.
- Settings for sending program events to another system: an address and a signing secret. Administrators only, and nothing uses them today.
- Role names for the database's permission lists. They hold no person's data.
- Permission names for the database's permission lists. They hold no person's data.
- Which role holds which permission. It holds no person's data.
- Region names and codes. They hold no person's data, and everyone signed in can read them.
- Public job postings fetched from job boards. They hold no student's data.

## Not checked by a test

The table has 210 pairs of a kind of record and an action. Each rests on one or more of three proofs:

- Agreement tests run the same checks those routes call, with a fake database, and compare each answer with the table for every role. They run the real archive and packet downloads with storage, logging and the packet lookup faked, the real case-note change and removal, and the real staff-invite code. They cover 67 of 210 (32%) pairs.
- The database test checks the database's own rules against a written model of them kept in the code, table by table. It runs only in CI, on a test database. A separate test compares that model with this table and names a reason for every place they differ. It covers 90 of 210 (43%) pairs. 18 of the database tables behind this table are not probed by it.
- Every other cell was set by reading the routes. That leaves 91 of 210 (43%) pairs resting on reading alone.

Together, 119 of 210 (57%) pairs rest on at least one test, 38 of them on both.

## Full detail

Each table below splits one row of the table above into actions.
Confirm means approving something, such as a certificate or a goal Sage suggested.
Download means a spreadsheet, a report, a packet of files or a student's archive.

### A student's account: name, email, active or not

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Add | None | My classes | None | None | All | None |
| Change | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### Sign-in secrets: password, sign-in codes, security answers

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | None | None | None | None | None |
| Add | Own | None | Their own only | Their own only | None | Their own only |
| Change | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### A student's goals, progress, certificates, portfolio, tasks and career plans

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Add | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Change | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Remove | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Confirm | None | My classes | None | None | All | None |
| Download | None | My classes | None | None | All | None |

### Each student's progress counts by name: goals set, goals met, orientation done, and how many open alerts

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | My region | All | All | None |
| Add | None | None | None | None | None | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### A student's uploaded files

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Add | Own | Their own only | Their own only | Their own only | Their own only | Their own only |
| Change | None | None | None | None | None | None |
| Remove | Own | Their own only | Their own only | Their own only | Their own only | Their own only |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### A student's forms, signatures and consents

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | Own | My classes | None | None | All | None |
| Change | Own | My classes | None | None | All | None |
| Remove | None | My classes | None | None | All | None |
| Confirm | None | My classes | None | None | All | None |
| Download | None | My classes | None | None | All | None |

### A student's signed intake packet: name, date of birth, home address, phone, email, emergency contact, gender, race, ethnicity, household, language, education, TANF case number, signature and the internet address it was signed from

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | My region | All | All | None |

### A student's SPOKES record: referral, background, checklists, job follow-up

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | My classes | None | None | All | None |
| Add | None | My classes | None | None | All | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | My classes | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### A student's resume, cover letters, job applications and saved jobs

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes and their own | Their own only | Their own only | All | Their own only |
| Add | Own | Their own only | Their own only | Their own only | Their own only | Their own only |
| Change | Own | Their own only | Their own only | Their own only | Their own only | Their own only |
| Remove | Own | Their own only | Their own only | Their own only | Their own only | Their own only |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### A student's introductions to employers

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | Own | My classes | None | None | All | None |
| Change | Own | My classes | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### Employers and job leads

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | All | None | None | All | None |
| Add | None | All | None | None | All | None |
| Change | None | All | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Phone number, text and email settings, and in-app notices

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | Their own only | Their own only | Their own only | Their own only | Their own only |
| Add | Own | Their own only | Their own only | Their own only | Their own only | Their own only |
| Change | Own | Their own only | Their own only | Their own only | Their own only | Their own only |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### A student's appointments

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | Own | My classes | None | None | All | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### Open appointment times

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | All | All | All | All | All | All |
| Add | None | Their own only | None | None | Their own only | None |
| Change | None | None | None | None | None | None |
| Remove | None | Their own only | None | None | Their own only | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### A list of chats with Sage: titles and the first 150 letters of the newest message

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes and their own | Their own only | Their own only | All | None |
| Add | Own | Their own only | Their own only | Their own only | Their own only | None |
| Change | None | None | None | None | None | None |
| Remove | Own | Their own only | Their own only | Their own only | Their own only | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### The whole of a chat with Sage (may an instructor read a student's?)

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes and their own | Their own only | Their own only | All | None |
| Add | Own | Their own only | Their own only | Their own only | Their own only | None |
| Change | None | None | None | None | None | None |
| Remove | Own | Their own only | Their own only | Their own only | Their own only | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### A student's mood check-ins

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | Own | None | None | None | None | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### What Sage remembers about a student

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | My classes | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Sage's notes about a student, its daily panel, its action log and usage

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | None | My classes | None | None | All | None |
| Change | Own | My classes | None | None | All | None |
| Remove | None | My classes | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### AI Review items: things Sage could not file, with the chat text they came from

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | My classes | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### Instructor notes about a student

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | My classes | None | None | All | None |
| Add | None | My classes | None | None | All | None |
| Change | None | Notes they wrote, in my classes | None | None | All | None |
| Remove | None | Notes they wrote, in my classes | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### The follow-up list of students who need attention

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

### Classes and who is in them

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Classes they are in | My classes | My region | All | All | None |
| Add | None | Ones they made | None | None | All | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | My region | All | All | None |

### A class's job board settings and listings

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Classes they are in | My classes | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Which coordinators and instructors belong to which region

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | None | None | All | All | None |
| Add | None | None | My region | All | All | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | My region | All | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Region reports: numbers by class and instructor, monthly reports

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | None | My region | All | All | None |
| Add | None | None | None | None | None | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | My region | All | All | None |

### Grant targets for a region

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | None | None | None | All | None |
| Add | None | None | None | None | All | None |
| Change | None | None | None | None | All | None |
| Remove | None | None | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Guides written for staff

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | All | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Program documents for everyone, links to the learning platforms, Help

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | All | All | All | All | All | All |
| Add | None | All | None | None | All | None |
| Change | None | Ones they made | None | None | All | None |
| Remove | None | Ones they made | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | All in use | All | All in use | All in use | All | All in use |
| Add | None | All | None | None | All | None |
| Change | None | All | None | None | All | None |
| Remove | None | All | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Orientation steps, SPOKES checklists and certificate templates

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | All | All | All | All | All | All |
| Add | None | None | None | None | All | None |
| Change | None | None | None | None | All | None |
| Remove | None | None | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Sage's AI settings and keys

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | None | None | None | All | None |
| Add | None | None | None | None | All | None |
| Change | None | None | None | None | All | None |
| Remove | None | None | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### The audit log of who looked at or changed what

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | None | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Invitations for new staff accounts

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | None | Ones they made | All | All | None |
| Add | None | None | Instructors, in my region | Regional coordinators and instructors, anywhere | Program coordinators, regional coordinators and instructors, anywhere | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | Instructors, in my region | Regional coordinators and instructors, anywhere | Program coordinators, regional coordinators and instructors, anywhere | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Emails and texts waiting to be sent: address or phone, subject and message

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | None | None | None | None | None |
| Add | None | None | None | None | None | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |
