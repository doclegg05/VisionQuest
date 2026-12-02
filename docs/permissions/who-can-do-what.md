# Who can do what in VisionQuest

This page shows who can see and change each kind of record in VisionQuest today.
It describes the app as it works now. It is not a plan.
A program generates this page from the rules in the code, and a test fails if the two ever differ.

## How to read the table

- **Own**: only records that belong to the person's own account.
- **My classes**: records of students in the classes the person teaches.
- **My region**: records in the classes of the regions the person coordinates.
- **All**: every record in the program.
- **None**: no access.
- **read only**: the person can look but not change anything.
- **changes**: how far the person's changes reach, when that differs from what they can see.

Every staff account is also a person with their own small set of records, such as their own chats with Sage.
That is why some staff cells say Own.

## The table

| Records | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| A student's goals, progress, files and portfolio | Own | My classes | Own | Own | All | Own |
| A student's account: name, sign-in, active or not, password reset | Own | My classes | Own | Own | All | Own |
| A list of a student's chats with Sage, with the first 150 letters of the newest message | Own | My classes; changes: Own | Own | Own | All; changes: Own | None |
| A student's whole chat with Sage (may an instructor read it?) | Own | Own | Own | Own | Own | None |
| A student's mood check-ins | Own | My classes, read only | None | None | All, read only | None |
| What Sage remembers about a student | Own, read only | My classes | None | None | All | None |
| Instructor notes about a student | None | My classes | None | None | All | None |
| The follow-up list of students who need attention | Own, read only | My classes | None | None | All | None |
| Classes and who is in them, with each student's progress counts | Own, read only | My classes | My region, read only | All, read only | All | None |
| Region reports: numbers by class and instructor, monthly reports | None | None | My region, read only | All, read only | All, read only | None |
| Grant targets for a region | None | None | None | None | All | None |
| Guides written for staff | None | All, read only | None | None | All, read only | None |
| Program documents for everyone, links to the learning platforms, Help | All, read only | All | All, read only | All, read only | All | All, read only |
| Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads | All, read only | All | All, read only | All, read only | All | All, read only |
| Orientation steps and the SPOKES checklists | All, read only | All, read only | All, read only | All, read only | All | All, read only |
| Sage's AI settings and keys | None | None | None | None | All | None |
| The audit log of who looked at or changed what | None | None | None | None | All, read only | None |
| Invitations for new staff accounts | None | None | Own; changes: My region | All | All | None |

## Things the code does today that you may not expect

- An instructor cannot read a student's whole chat with Sage. They do see the chat titles and the first 150 letters of the latest message in each chat, for students in their classes.
- Regional coordinators cannot see or set grant targets. The screen exists, but the database refuses them, so only an administrator can use it.
- Program Setup shows instructors the orientation steps and the SPOKES checklists as if they could edit them, but only an administrator's changes save.
- Any instructor can change program-wide settings that every class sees: career events, career pathways, job openings, form templates and which documents Sage reads.
- Regional and program coordinators cannot open a student's record. They see class lists with names and progress counts for their region, and region reports.
- Coordinators cannot open the staff guides. Instructors and coordinators cannot open documents marked for students only, so they cannot see exactly what a student sees.
- Only an administrator can download form answers as a spreadsheet.
- Only an administrator can move a student from one class to another.
- The Career Development Consultant role exists but can do almost nothing yet: no student records and no Sage.
- An instructor can only change or delete case notes they wrote themselves.

## Full detail

Each table below splits one row of the table above into actions.
Confirm means approving something, such as a certificate or a goal Sage suggested.
Download means a spreadsheet, a report or a packet of files.

### A student's goals, progress, files and portfolio

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | Own | Own | All | Own |
| Add | Own | My classes | Own | Own | All | Own |
| Change | Own | My classes | Own | Own | All | Own |
| Remove | Own | My classes | Own | Own | All | Own |
| Confirm | None | My classes | None | None | All | None |
| Download | None | My classes | None | None | All | None |

### A student's account: name, sign-in, active or not, password reset

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | Own | Own | All | Own |
| Add | None | My classes | None | None | All | None |
| Change | Own | My classes | Own | Own | All | Own |
| Remove | None | My classes | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | All | None |

### A list of a student's chats with Sage, with the first 150 letters of the newest message

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | Own | Own | All | None |
| Add | Own | Own | Own | Own | Own | None |
| Change | None | None | None | None | None | None |
| Remove | Own | Own | Own | Own | Own | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### A student's whole chat with Sage (may an instructor read it?)

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | Own | Own | Own | Own | None |
| Add | Own | Own | Own | Own | Own | None |
| Change | None | None | None | None | None | None |
| Remove | Own | Own | Own | Own | Own | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### A student's mood check-ins

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | Own | None | None | None | None | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### What Sage remembers about a student

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | My classes | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Instructor notes about a student

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | None | My classes | None | None | All | None |
| Add | None | My classes | None | None | All | None |
| Change | None | Own | None | None | All | None |
| Remove | None | Own | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### The follow-up list of students who need attention

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | None | None | All | None |
| Add | None | None | None | None | None | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Classes and who is in them, with each student's progress counts

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | Own | My classes | My region | All | All | None |
| Add | None | Own | None | None | All | None |
| Change | None | My classes | None | None | All | None |
| Remove | None | None | None | None | None | None |
| Confirm | None | None | None | None | None | None |
| Download | None | My classes | None | None | All | None |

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
| Change | None | Own | None | None | All | None |
| Remove | None | Own | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Program-wide settings: career events, career pathways, job openings, form templates, which documents Sage reads

| Action | Student | Instructor | Regional coordinator | Program coordinator | Admin | Career Development Consultant |
| --- | --- | --- | --- | --- | --- | --- |
| See | All | All | All | All | All | All |
| Add | None | All | None | None | All | None |
| Change | None | All | None | None | All | None |
| Remove | None | All | None | None | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |

### Orientation steps and the SPOKES checklists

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
| See | None | None | Own | All | All | None |
| Add | None | None | My region | All | All | None |
| Change | None | None | None | None | None | None |
| Remove | None | None | My region | All | All | None |
| Confirm | None | None | None | None | None | None |
| Download | None | None | None | None | None | None |
