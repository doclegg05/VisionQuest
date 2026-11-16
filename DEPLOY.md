# Deployment Runbook for VisionQuest

This runbook covers the supported production path: Render for app hosting plus Supabase for PostgreSQL and file storage.

## Prerequisites

- GitHub repo: `https://github.com/doclegg05/VisionQuest.git`
- Supabase project
- Render account
- A Mac or other host that runs the local Sage model through the relay. See the [Mac Sage connection runbook](docs/runbooks/mac-sage-connection.md)
- Optional Google AI Studio account for Gemini, only if Sage uses the cloud model
- Optional Google Cloud project for OAuth
- Optional SMTP provider for password reset mail
- Optional Sentry project

## Production Topology

[`render.yaml`](./render.yaml) declares one Starter web service. Scheduled work runs in Supabase `pg_cron`/`pg_net`; use the [cron runbook](./docs/plans/pg-cron-setup-runbook.md) to verify registrations and HTTP outcomes. The scripts in `scripts/run-*-*.mjs` are diagnostic helpers, not separate Render cron services.

The existing service was inspected on September 10, 2026:

| Setting | Render dashboard | Tracked blueprint |
| --- | --- | --- |
| Branch | `main` | Repository selected at creation |
| Build | `npm install; npm run build` | `npm ci && npx prisma generate && npm run build` |
| Start | `npm run prisma:migrate:deploy && npm start` | `npm run prisma:migrate:deploy && node .next/standalone/server.js` |
| Health check | Unset | `/api/health` |
| Retrieval abstention | Environment override absent; code defaults to 1 | `SAGE_RAG_ABSTAIN_DISTANCE=0.40` |
| Agent mode | Both mode/legacy overrides absent; current code resolves to `full` | `readonly` |

These are observed differences, not instructions to change agent permissions. A repository YAML value is not proof that the existing service uses it. Record actual values during release verification and update this snapshot after applying reviewed configuration changes. `npm start` uses `scripts/start-production.mjs`, which selects the standalone server when present.

## 1. Provision Supabase

### Database

1. Create a Supabase project.
2. In Supabase, open `Project Settings -> Database`.
3. Copy the Session pooler connection string and use it for `DATABASE_URL`.
4. If Render cannot reach the direct database host, also use the Session pooler string for `DIRECT_URL`.
5. In SQL Editor, ensure the app schema exists:

```sql
CREATE SCHEMA IF NOT EXISTS visionquest;
```

### Storage

1. Open `Storage`.
2. Use the existing private bucket named `Uploads` (case-sensitive). For a new project, create that bucket and set `STORAGE_BUCKET` to its exact name.
3. Open the S3 connection settings.
4. Record:

   - `STORAGE_ENDPOINT`
   - `STORAGE_BUCKET`
   - `STORAGE_ACCESS_KEY`
   - `STORAGE_SECRET_KEY`

5. Use `us-east-1` for `STORAGE_REGION` unless your storage configuration requires otherwise.

## 2. Create Secrets

Run locally:

```bash
openssl rand -hex 32
openssl rand -base64 32 | tr -d '\n'
openssl rand -base64 32 | tr -d '\n'
```

Use the outputs for:

- `JWT_SECRET`
- `TEACHER_KEY`
- `API_KEY_ENCRYPTION_KEY`

## 3. Get Third-Party Credentials

### Gemini (optional)

Production runs Sage on a local model through the Mac relay, so it needs no Gemini key. `GEMINI_API_KEY` is optional in `src/lib/env.ts`, and no boot probe checks it. While `AI_LOCAL_ONLY=true` (or one of the older switches `VQ_MAC_RELAY_ENABLED=true`, `COHORT_DEMO_MODE=true` or `COHORT_DEMO_LOCAL_ONLY=true`), `src/lib/ai/demo-local-only.ts` refuses cloud inference for the whole service, so a Gemini key would go unused.

To run Sage on Gemini instead:

1. Go to `https://aistudio.google.com/app/apikey`
2. Create an API key
3. Store it as `GEMINI_API_KEY`

### Optional OAuth

If you want Google sign-in:

1. Create a Google OAuth web client
2. Add the callback URL:

```text
https://your-app.onrender.com/api/auth/google/callback
```

3. Save:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`

### Optional email

If students need self-serve password reset by email, collect:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`

### Optional Sentry

If you want error reporting:

- `SENTRY_DSN`
- `NEXT_PUBLIC_SENTRY_DSN`

## 4. Deploy To Render

### Option A: Blueprint

This is the preferred path.

1. In Render, create a new Blueprint.
2. Connect the GitHub repository.
3. Let Render read [`render.yaml`](./render.yaml).
4. Provide the required environment variables.
5. Confirm that the web service is created and its effective settings match the intended blueprint. Verify Supabase schedules separately using the cron runbook.

### Option B: Manual Web Service

If you do not use the blueprint:

1. Create a new Render web service.
2. Set:

   - Build command: `npm ci && npx prisma generate && npm run build`
   - Start command: `npm run prisma:migrate:deploy && node .next/standalone/server.js`
   - Health check path: `/api/health`

3. Configure Supabase schedules through the [cron runbook](./docs/plans/pg-cron-setup-runbook.md), including its URL/secret prerequisites and outcome checks. Do not add duplicate Render cron services.
4. Set the intended non-secret runtime flags explicitly, including `SAGE_RAG_ABSTAIN_DISTANCE=0.40`. Preserve the authorized agent mode; changing retrieval configuration does not authorize additional tools.

## 5. Set Environment Variables

### Required

| Variable | Notes |
|----------|-------|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Supabase Session pooler string |
| `DIRECT_URL` | Session pooler on Render unless direct host is reachable |
| `JWT_SECRET` | Hex secret, at least 32 characters (the boot probe refuses shorter) |
| `ADMIN_DATABASE_URL` | Connection string for the RLS-bypassing `postgres` role, used by `prismaAdmin` (crisis notifications, nudges, SMS webhook). **Required since 2026-09-07: a production boot without it is refused by `src/lib/boot-probes.ts`**, so a deploy fails to start rather than running with the admin client silently demoted to `vq_app`. |
| `RLS_CONTEXT_INJECTION` | Must be the exact string `true`. **Required since 2026-09-07 (same boot probe)**: anything else runs every query with no session context, and the staff-scoping policies enforce nothing. |
| `AI_LOCAL_ONLY` | `true` blocks every cloud AI call for the whole service. **Required since readiness task H4: a production boot is refused by `src/lib/boot-probes.ts` unless this is `true` (or an older switch is on: `COHORT_DEMO_MODE`, `COHORT_DEMO_LOCAL_ONLY`, `VQ_MAC_RELAY_ENABLED`), or `AI_CLOUD_INFERENCE` is exactly `allowed`.** Both together, or a misspelled value, also refuse the boot. See [Cloud AI block](#cloud-ai-block-check-before-deploying) |
| `AI_LOCAL_APPROVED_ORIGIN` | The one local AI origin Sage may call while the block is on: `http://127.0.0.1:11437`, the relay's adapter inside the service. Without it every local call is refused too. The older name `COHORT_DEMO_LOCAL_AI_ORIGIN` still works; if both are set they must name the same origin |
| `TEACHER_KEY` | Gate for `/teacher-register` |
| `API_KEY_ENCRYPTION_KEY` | Base64-encoded 32-byte key |
| `APP_BASE_URL` | Public Render URL |
| `CRON_SECRET` | Shared secret for internal scheduled routes |
| `STORAGE_ENDPOINT` | Supabase S3 endpoint |
| `STORAGE_REGION` | Usually `us-east-1` |
| `STORAGE_BUCKET` | `Uploads` (existing private bucket; case-sensitive) |
| `STORAGE_ACCESS_KEY` | Supabase storage access key |
| `STORAGE_SECRET_KEY` | Supabase storage secret key |

### Optional

| Variable | Purpose |
|----------|---------|
| `GOOGLE_CLIENT_ID` | Google OAuth |
| `GOOGLE_CLIENT_SECRET` | Google OAuth |
| `GOOGLE_REDIRECT_URI` | Google OAuth callback URL |
| `GEMINI_API_KEY` | Gemini credential. Needed only when Sage runs on the cloud model |
| `GEMINI_MODEL` | Override default Gemini model |
| `VQ_MAC_RELAY_ENABLED` | `true` turns on the Mac relay for local Sage and blocks cloud inference. Its other variables are in the [Mac Sage connection runbook](docs/runbooks/mac-sage-connection.md) |
| `ADMIN_KEY` | Registration key for the first admin account. See [Create the first admin](#8-create-the-first-admin) |
| `SAGE_AGENT_ENABLED` | Enable Sage tool calls and server-driven slash commands |
| `CF_ACCESS_CLIENT_ID` | Cloudflare Access service-token client id for the local Sage AI endpoint |
| `CF_ACCESS_CLIENT_SECRET` | Cloudflare Access service-token client secret for the local Sage AI endpoint |
| `AI_PROVIDER_CLOUDFLARE_ACCESS_CLIENT_ID` | Explicit alias for `CF_ACCESS_CLIENT_ID` |
| `AI_PROVIDER_CLOUDFLARE_ACCESS_CLIENT_SECRET` | Explicit alias for `CF_ACCESS_CLIENT_SECRET` |
| `SMTP_HOST` | Password reset mail |
| `SMTP_PORT` | Password reset mail |
| `SMTP_USER` | Password reset mail |
| `SMTP_PASS` | Password reset mail |
| `SMTP_FROM` | Password reset mail sender |
| `TWILIO_ACCOUNT_SID` | SMS notifications |
| `TWILIO_AUTH_TOKEN` | SMS notifications |
| `TWILIO_FROM_NUMBER` | SMS notifications |
| `SENTRY_DSN` | Server error tracking |
| `NEXT_PUBLIC_SENTRY_DSN` | Client error tracking |
| `LOG_LEVEL` | Logging verbosity |
| `COHORT_DEMO_MODE` | `true` opens the sign-in page to demo students and a shared demo instructor. See [Cohort demo mode](#cohort-demo-mode) |
| `REAL_STUDENT_DATA` | Set to exactly `true` once real students are in the database, and only after the demo closeout has finished. From then on a production start is refused while `COHORT_DEMO_MODE` is on. See [Turn it off after Dec 18, 2026](#turn-it-off-after-dec-18-2026) |

Render dashboard note:

- Paste raw values without extra quotes.
- Use normal environment variables rather than Render Secret Files.

Local AI note:

- Student and staff Sage chat can be forced to the local Ollama provider for protected data.
- If the local endpoint is protected by Cloudflare Access, set the service-token values in Render env vars or in Program Setup. Env vars are preferred for production because they survive database secret-encryption-key drift.
- The local host must run Ollama, `scripts/ollama-relay.mjs`, and `cloudflared` as auto-starting services. Use `scripts/install-local-ai-services.ps1` from an elevated PowerShell on the local AI host.
- The installer sets `OLLAMA_CONTEXT_LENGTH=8192` on the Ollama service. Sage's chat calls use Ollama's `/v1` endpoint, which ignores the app's `num_ctx`, so without it a host with less than 24 GiB of VRAM loads models at 4,096 tokens and silently cuts the front off Sage's 7,000 to 7,500-token prompt, guardrails included. After one chat turn, `ollama ps` on the host must show `8192` in the CONTEXT column. A host set up before 2026-10-15 needs the installer re-run. Keep the value equal to `OllamaProvider.DEFAULT_NUM_CTX`, or to `ai_provider_num_ctx` if Program Setup overrides it (`-ContextLength <n>`). Details are in `docs/plans/2026-07-02-local-ai-operator-runbook.md`.

## 6. First-Run Data Setup

After the app is live, seed baseline data if your environment is empty:

```bash
DATABASE_URL="..." node scripts/seed-data.mjs
DATABASE_URL="..." node scripts/seed-documents.mjs
```

## 7. Create The First Teacher

Preferred path:

1. Set `TEACHER_KEY`.
2. Share it only with authorized staff.
3. Have the teacher register at `/teacher-register`.

Fallback path:

```bash
DATABASE_URL="..." node scripts/promote-teacher.mjs <email-or-student-id>
```

## 8. Create The First Admin

Admin accounts come from the same `/teacher-register` page as teachers, with a different key.

Preferred path:

1. Generate a key locally: `openssl rand -base64 32 | tr -d '\n'`
2. In the Render dashboard, open the web service, then **Environment**. Add `ADMIN_KEY` with that value and no quotes. Save, and let Render deploy. Without `ADMIN_KEY`, the page answers "Admin registration is not configured."
3. Open `/teacher-register`, choose **Administrator**, and enter the key, your name, your email and a password.
4. The page creates the admin account and signs you in.

If an active teacher account already uses that email, the page promotes it to admin instead. It keeps the password and MFA, signs out every open session, and issues no new session. Sign in again with the current password.

The route allows 5 attempts per key and 20 attempts across all callers in 15 minutes. After that it answers "Too many attempts" until the window ends.

Fallback path, for an account that already exists. Use the `ADMIN_DATABASE_URL` connection string, because `Student` has row-level security and `DATABASE_URL` connects as `vq_app`:

```bash
DATABASE_URL="..." npm run users:promote-admin -- <email-or-student-id>
```

The script sets the role to `admin`, signs out the account's open sessions, and writes an audit row.

## 9. Verification Checklist

### Service health

- `GET /api/health` returns 200
- Web service boots without migration failure
- Every pg_cron job shows a recent successful run. Run `npm run cron:health`. It checks the jobs listed in `EXPECTED_CRON_JOBS` in `scripts/lib/cron-health.mjs`, which are the 12 that the migrations register. To recount: `grep -rh -A1 "PERFORM cron.schedule(" prisma/migrations | grep -oE "'[a-z0-9-]+'" | sort -u | wc -l`

### Student flow

- An instructor can create a student account, and the student can sign in. Students cannot register themselves: `/signup` redirects to the sign-in page
- Student can open Sage and receive a streamed response
- Admin `Program Setup -> AI Provider -> Test Connection` succeeds if Sage is using local AI
- Goal extraction runs after chat
- Orientation loads
- File upload succeeds
- Portfolio creation succeeds
- Certifications page loads

### Teacher flow

- Teacher can sign in
- Teacher dashboard loads
- Intervention queue loads
- Student detail page loads
- Teacher can review student goals or certifications

### Optional integrations

- Password reset mail sends if SMTP is configured
- Google OAuth callback works if enabled
- Sentry receives test errors if configured

## 10. Monitoring And Recovery

### Health check

```bash
curl https://your-app.onrender.com/api/health
```

### Logs

- Use the Render dashboard for web service logs
- Use Supabase `cron.job_run_details` and `net._http_response` for scheduled jobs. The [cron runbook](./docs/plans/pg-cron-setup-runbook.md) has the queries
- Use Supabase logs for database and storage issues
- Use Sentry for client and server exception tracking if enabled

### Backups

Supabase handles managed backups. To make an export yourself, follow these steps in order. The export holds every student record and this repository is public, so the file must never be inside this checkout.

`pg_dump` needs the session pooler or the direct connection. It does not work through the transaction pooler on port 6543. The value stored in the Render dashboard, service `visionquest`, **Environment** tab, key `ADMIN_DATABASE_URL` is the right kind.

1. Open a new terminal window. In the Render dashboard, service `visionquest`, **Environment** tab, copy the value of the key `ADMIN_DATABASE_URL`. Run the first line below, paste the value, and press Return. Nothing shows as you paste, and the value is not saved in your shell history. The second line clears the clipboard.

   ```sh
   read -rs ADMIN_DATABASE_URL && export ADMIN_DATABASE_URL
   pbcopy < /dev/null
   ```

   Never type or paste the value into a command itself. Every command below reads it from the variable.
2. Make the export in a folder outside the checkout that only you can open.

   ```sh
   mkdir -p -m 700 "$HOME/VisionQuest-backups"
   pg_dump "$ADMIN_DATABASE_URL" --schema=visionquest --file="$HOME/VisionQuest-backups/visionquest-$(date +%Y-%m-%d-%H%M).sql"
   chmod 600 "$HOME/VisionQuest-backups/"*.sql
   ls -lh "$HOME/VisionQuest-backups"
   ```

   Success looks like a file named for today with a size above zero. If `pg_dump` prints an error, stop, keep the output, and ask a developer.
3. Close the terminal window when you are done. That removes the value from memory.

Never copy the export into this checkout. As a second lock, `.gitignore` leaves out `/*.sql`, `/*.dump` and `/backups/` at the top of the checkout.

Restore:

```sh
psql "$ADMIN_DATABASE_URL" --set ON_ERROR_STOP=1 --single-transaction --file="$HOME/VisionQuest-backups/NAME_OF_THE_EXPORT.sql"
```

Replace `NAME_OF_THE_EXPORT.sql` with the file name that `ls` showed. This puts an export into a database whose `visionquest` schema is empty, such as a new Supabase project. It stops at the first error and then changes nothing. Putting an export back over the live database removes every change made after the export was taken. Do not do that alone: ask a developer, and read `docs/runbooks/backup-restore.md` first.

### Rollback

1. Roll back the service in Render to the last healthy deploy.
2. Verify whether the prior application is compatible with the current schema. Additive retrieval changes normally need only an application/configuration rollback. Investigate migration failures before selecting a database recovery procedure; a wholesale restore can discard unrelated live writes.

## Cohort demo mode

For the AI Leadership Academy cohort (Oct 15 to Dec 18, 2026). With the switch on, the sign-in page keeps its username and password form and adds two buttons, "Explore as a student" and "Explore as an instructor". The student button makes a new mock student and opens the first-day welcome steps. The instructor button signs the visitor in to one shared demo instructor, who sees only the "Cohort Demo Class" and its students. Nothing is emailed or texted for a demo account.

This opens the site to anyone with the link, so turn it on only while every record in the live database is mock data. That was true on 2026-10-19.

### Turn it on

1. Open the Render dashboard and select the VisionQuest web service.
2. Open **Environment** and choose **Add Environment Variable**.
3. Set the key to `COHORT_DEMO_MODE` and the value to `true`. Paste the value without quotes.
4. Save, and let Render deploy.
5. Open https://visionquest.onrender.com and check that both demo buttons show. Click each one. The student button opens the welcome steps with a privacy note, and the instructor button shows that new student in the demo class.

The switch is read when each request arrives, so it needs a restart and no rebuild. The value `true` turns it on, and capital letters or spaces around it do not matter. Any other value, or no variable, leaves it off.

While it is on, Google sign-in and the "Staff? Register here" link are hidden. Staff sign in with their own username and password.

### Limits

The defaults need no setup. Raise or lower them by adding any of these in the same **Environment** page. Each value is a whole number of 1 or more. A value that is not a valid number is ignored, the default applies, and one warning is logged with the variable name.

| Variable | Default | What it limits |
|----------|---------|----------------|
| `COHORT_DEMO_STUDENTS_PER_HOUR` | 40 | New demo students started on the whole site in one hour |
| `COHORT_DEMO_STUDENTS_PER_DAY` | 200 | New demo students started on the whole site in one UTC day |
| `COHORT_DEMO_SAGE_PER_DAY` | 2000 | Sage messages sent by all demo accounts together in one UTC day |

Two limits are fixed in code. One network can start 10 new demo students an hour, which only slows repeat clicks because the address comes from a header the caller controls. The shared demo instructor can send 300 Sage messages an hour and 1,000 a day. A visitor past any limit sees a plain message asking them to try again later.

### Turn it off after Dec 18, 2026

Closing the demo removes the demo accounts from the live database before real students use it. There are 13 steps. Do them in order and do not skip one. Steps 2, 5 and 11 are done in a web browser, and step 4 starts in one. The rest are typed into a terminal.

Three rules for the whole procedure:

* Each step has a **Success** line and an **If not** line. If a step does not end the way its **Success** line says, do what its **If not** line says. When that line says stop, do not go on to the next step. For any refusal you cannot fix yourself: stop, keep the output, ask a developer.
* Never type or paste the database connection string into a command. The value is stored in the Render dashboard, service `visionquest`, **Environment** tab, key `ADMIN_DATABASE_URL`. Step 4 puts it where the commands can read it.
* The tool has no option that skips a refusal. A refusal means something is not what the tool expects, and the fix is never to force it. Do not change the database by hand.

What the tool deletes: every account marked as demo, which means the demo students and the shared demo instructor. It deletes the "Cohort Demo Class". It deletes every row attached to them: chats, goals, upload records, forms, alerts, appointments, case notes, Sage memories, queued jobs that name them, and audit log entries about them. All of it happens in one transaction, and the tool then writes one audit log entry that holds counts only.

What the tool does not delete. It only counts these, and the preview shows the counts:

* **Accounts that are not marked as demo.** An account made before demo mode, or made by hand, has no demo mark. The tool cannot tell a mock account from a real one, so it never deletes one. The preview counts them under `unmarked`. A number above 0 means mock accounts may still be in the database, where they look like real students. Decide about each one yourself before real students start.
* **Public credential pages of those accounts.** The preview counts them as `publicCredentialPages`, and counts the ones anyone can open at `/credentials/...` as `publicCredentialPagesSwitchedOn`. An older page address is the same as the student's login name.
* **Uploaded files in storage.** The tool deletes the database row of each demo upload. The files themselves stay in the bucket named by `STORAGE_BUCKET`. Demo visitors could upload their own files, so these files may hold real visitors' documents. The tool does not remove them. Removing them is a separate step that is not built yet. The preview gives the numbers as `uploadedFilesLeftInStorage` and `storageFoldersLeftInStorage`. Ask a developer about these files before real students start.
* **Rows that still mention the demo.** A program setting that holds the demo class id, such as a pilot class list. A notification to a real staff member that has a demo student's name in it. An opportunity listing copied from a job lead of the demo class. The preview counts each under `leftBehind`.
* **Shared program content** that a demo account only pointed at: employers, events, form templates, program documents, regions, and job listings of other classes.

1. **Bring the main checkout up to date.** Open a new terminal window and use it only for this procedure. Go to the main checkout of VisionQuest, not a worktree copy, and run these four lines one at a time:

   ```sh
   git switch main
   git pull
   npm ci
   npx prisma generate
   ```

   **Success:** no line ends in an error, and `git status` says the branch is up to date with `origin/main`.

   **If not:** stop, keep the output, ask a developer. The tool refuses to run from a checkout that does not match the database.
2. **Turn demo mode off.** In the Render dashboard, service `visionquest`, **Environment** tab, delete the key `COHORT_DEMO_MODE`. Delete `COHORT_DEMO_STUDENTS_PER_HOUR`, `COHORT_DEMO_STUDENTS_PER_DAY` and `COHORT_DEMO_SAGE_PER_DAY` too if they are there. Do not delete `AI_LOCAL_ONLY`: it must stay set to `true`, because it is the switch that blocks cloud AI for every account. Do not add `REAL_STUDENT_DATA` yet. Save.

   **Success:** the new deploy shows as Live. The page where people sign in has no demo buttons. The **Environment** tab still shows `AI_LOCAL_ONLY` with the value `true`.

   **If not:** stop. Do not go on while a demo button still shows.
3. **Wait 15 minutes.** Count from the moment the deploy showed Live. An older copy of the server can keep answering for a short while, and an open demo session stops working only on its next request. The tool cannot see the server. It refuses when a demo account was created or used in the last 30 minutes, so a longer wait does no harm.

   **Success:** 15 minutes have passed and the page where people sign in still has no demo buttons.

   **If not:** go back to step 2.
4. **Give the terminal the connection string.** In the Render dashboard, service `visionquest`, **Environment** tab, copy the value of the key `ADMIN_DATABASE_URL`. In the terminal, run the first line below, paste the value, and press Return. Then run the second line, which clears the clipboard.

   ```sh
   read -rs ADMIN_DATABASE_URL && export ADMIN_DATABASE_URL
   pbcopy < /dev/null
   ```

   Nothing shows as you paste, and the value is not saved in your shell history. The tool reads no file for the value and never prints it.

   **Success:** the terminal shows an empty prompt after each line, and nothing you pasted is on the screen.

   **If not:** if the value shows on the screen, close this terminal window, open a new one, go to the main checkout and do this step again.
5. **Confirm that a backup exists.** In the Supabase dashboard open the project, then Database, then Backups. Look for a backup from today, or for point in time recovery being on. If you find neither, make an export now, in this same terminal, with the commands in step 2 of [Backups](#backups).

   **Success:** you can say which backup you would restore: its date and its time.

   **If not:** stop. Without a backup the closeout cannot be undone.
6. **Run the preview.** It only reads and deletes nothing.

   ```sh
   node --import tsx scripts/demo-closeout.ts
   ```

   It prints a line that starts with `Target:`, then the counts, then plain sentences about the counts.

   **Success:** one of the last lines starts with `To apply, use --expect-accounts=`.

   **If not:** a line that starts with `Refused:` or `An apply would be refused:` gives the reason in one sentence. If it says demo mode may still be on, go back to step 2 and wait again. If it says the checkout and the database are not at the same migration, go back to step 1. For any other reason: stop, keep the output, ask a developer.
7. **Read the preview.** Check these four things and write the numbers down.

   * The `Target:` line names the database the tool read. For this project the database is named `postgres`, and the host in brackets is the host inside the connection string. This line cannot tell two Supabase projects apart by name, so the counts below are the real check.
   * `marked` is what will be deleted: the demo students, the demo instructor and the demo class. The numbers should look like the demo you ran.
   * `unmarked.students` is the student accounts the tool will not delete. It should be the number of real students you expect, and that is 0 if no real student has an account yet. A number above 0 means mock accounts may still be in the database.
   * `rowsPointingAtNothing.total` is rows that point at an account or a class that does not exist. It should be 0.

   **Success:** the target is the production database, `marked` looks like your demo, and `rowsPointingAtNothing.total` is 0.

   **If not:** if the target is not the production database, close the terminal window and start again from step 1. If `rowsPointingAtNothing.total` is above 0, stop, keep the output, ask a developer: those rows are older than the closeout. If `unmarked.students` is higher than you expect, you may go on, because the tool does not touch those accounts. The database is not clean until you have decided about each of them.
8. **Confirm the backup again, right before the apply.** Restoring a backup puts the whole database back to the moment the backup was taken. Every change made after that moment is lost, for every person who uses the site. So the backup should be recent, and nobody should be working in the site while you do steps 8 to 10.

   **Success:** the backup from step 5 is still listed and is from today.

   **If not:** stop.
9. **Run the apply.** Use the number from the preview's line `To apply, use --expect-accounts=` in place of `N`.

   ```sh
   node --import tsx scripts/demo-closeout.ts --apply --confirm-demo-disabled --expect-accounts=N
   ```

   `--confirm-demo-disabled` is your word that steps 2 and 3 are done. `--expect-accounts` makes the tool refuse when the number of demo accounts has changed since the preview.

   **Success:** the output has a line that starts with `Deleted:` and the line `Checked again after the closeout was saved: 0 accounts are marked as demo.`

   **If not:** find the line that matches what you see.

   * A line that starts with `Refused:` means nothing was deleted. If it says the number given is not the number of marked demo accounts, go back to step 6. For any other reason: stop, keep the output, ask a developer.
   * `The tool stopped.` means the tool does not know whether the closeout was saved. Run the preview from step 6 again. If `marked` is 0, the closeout finished: go on to step 10. If `marked` is the same as before, nothing was deleted: wait a minute and do step 9 again. If this keeps happening, stop and ask a developer.
   * `The database cancelled the closeout` means nothing was deleted. Wait one minute and run the same command again.
   * `Not finished:` or `Not checked:` means the closeout was saved but demo accounts may remain. Go back to step 2.
10. **Run the preview again and check the result.**

    ```sh
    node --import tsx scripts/demo-closeout.ts
    ```

    **Success:** `marked` is 0 students, 0 instructors and 0 demo classes, AND `unmarked.students` is the number you expect and the number you wrote down in step 7, AND `rowsPointingAtNothing.total` is 0. All three must hold. `marked` being 0 on its own does not mean the database is clean.

    **If not:** stop, keep the output, ask a developer. Do not do step 11. If `marked` is above 0, demo mode is still on somewhere.
11. **Declare that real students are in the database.** Do this only after step 10 succeeded, and before the first real student gets an account. In the Render dashboard, service `visionquest`, **Environment** tab, add the key `REAL_STUDENT_DATA` with the value `true`. Check that `AI_LOCAL_ONLY` is still `true`. Save and let it deploy. From then on production refuses to start if `COHORT_DEMO_MODE` is ever turned on again.

    **Success:** the deploy shows as Live. The Render log of that start has no line named `boot_probe_demo_closeout_unfinished` and none named `boot_probe_demo_rows_beside_real_data`. Signed in as a teacher, the class list has no "Cohort Demo Class". Sage answers one message.

    **If not:** stop, keep the log, ask a developer.
12. **Close the terminal window.** Close the terminal window you used. That removes the connection string from the computer's memory.

    **Success:** the window is closed.

    **If not:** run `unset ADMIN_DATABASE_URL` in it, then close it.
13. **Check once more the next day.** Open a new terminal window, go to the main checkout, and do step 4 and step 6 again. Then close that window as in step 12.

    **Success:** `marked` is still 0, and `rowsPointingAtNothing.total` is still 0.

    **If not:** stop, keep the output, ask a developer. A demo account that appears a day later means a server still has demo mode on. A row that points at nothing means something wrote about a demo account after it was deleted.

Why the tool refuses. It deletes nothing in any of these cases: `COHORT_DEMO_MODE` is on in its terminal; a demo account was created or used in the last 30 minutes, or one is being created at that moment; the number given with `--expect-accounts` is not the number of demo accounts in the database; its connection is limited by row level security; the checkout and the database are not at the same migration; an account with no demo mark is enrolled in the demo class or teaches it; a marked account teaches or coordinates a class or region that has unmarked students; a marked account is named on a row that belongs to someone else or to the program; a marked account is on an audit, Sage or message record about a real person or a real class; a row that is kept points at a row that would be deleted; a class has the demo class code but the demo instructor does not own it. The tool also checks its own work before it saves. If any row would be left pointing at a deleted account, or any table would lose a row the preview did not count, it undoes everything and reports a refusal.

For a developer: exit code 0 means done, 2 means refused, 1 means the tool stopped and the result is not known until the next preview, and 3 means the closeout was saved but demo accounts remain or could not be counted.

### Reset the fictional roster (owner operation)

The reset tool defaults to a preview and never deletes student records. It archives and disables marked demo students in the owned demo class, invalidates their sessions and the shared instructor session, and frees the four starter login slots. On the next server start and demo entry, bootstrap creates fresh starter students. Historical chats, goals, files and audit records remain attached to the archived rows. Instructor settings and shared program content are unchanged. Daily usage counters are not cleared.

1. Turn demo mode off in Render and wait for the deployment to finish on every instance.
2. Run from this checkout with `ADMIN_DATABASE_URL` supplied securely in the environment (the script never loads `.env.local`):
   ```sh
   node --import tsx scripts/reset-demo-roster.ts
   node --import tsx scripts/reset-demo-roster.ts --apply --confirm-demo-disabled
   ```
3. Re-enable demo mode in Render and wait for the restart/deployment. The restart clears the bootstrap cache. Enter as the instructor and check the four fresh starter students.

The tool refuses a class not owned by the marked demo instructor, unmarked students in the demo roster, and selected students enrolled in another class. Preview reports counts only. Apply is transactional; any error rolls back all changes. Keep the switch off until the reset finishes. There is no reset endpoint available to public demo visitors. This is a roster reset, not deletion of demo history or instructor settings. To delete the demo data for good, follow [Turn it off after Dec 18, 2026](#turn-it-off-after-dec-18-2026).

## Chat-First Rebuild (June 2026): operational notes

- **Kill switches** (env vars, all default ON): `SAGE_AGENT_ENABLED=false` (agent tools),
  `SAGE_MEMORY_ENABLED=false` (memory extraction/retrieval), `SAGE_RAG_MODE=keyword`
  (revert to legacy retrieval). Retrieval tuning: `SAGE_RAG_DISTANCE_MARGIN` (0.02),
  `SAGE_RAG_MAX_DISTANCE` (0.55), `SAGE_RAG_MIN_SCORE_RATIO` (0.85),
  `SAGE_RAG_ABSTAIN_DISTANCE` (release setting 0.40; code default 1 leaves the filter effectively off), and `SAGE_MEMORY_DUP_DISTANCE` (0.08).
- **One-time after first deploy**: trigger the embedding backfill with one curl
  (idempotent; until then Sage uses keyword fallback):
  `curl -X POST https://visionquest.onrender.com/api/internal/rag/backfill -H "Authorization: Bearer $CRON_SECRET"`
  Pass `-H "Content-Type: application/json" -d '{"force":true}'` to re-embed everything.
  (Local equivalent: `npm run sage:rag:backfill`.)
- **Optional**: set `COS_USER_ID` + `COS_API_TOKEN` (CareerOneStop) to activate the WV
  state-jobs adapter for local job feeds.
- All migrations are additive and apply automatically via `prisma migrate deploy`.
- E2E locally: `BASE_URL=http://localhost:3100 PORT=3100 npx playwright test` if port 3000
  is occupied (config honors BASE_URL/PORT).


### Demo Sage: local inference only

Public demo mode overrides the saved provider setting for the entire service,
including instructor, system, and background work. Generative requests use the
configured local endpoint and the pinned `gemma4:12b` model. Direct Gemini and
OpenRouter inference is refused before network access; `preferCloud` cannot
bypass the restriction. A local outage never falls back to a cloud model.

Keep `AI_LOCAL_ONLY=true` set when closing demo entry. It does not depend on
any demo variable, so removing `COHORT_DEMO_MODE` and `COHORT_DEMO_LOCAL_ONLY`
later leaves the block on. This safeguard applies to every account on this
service. It does not alter the saved provider settings.

Cloud AI is allowed only by a written owner decision, and then by removing
every local only switch and setting `AI_CLOUD_INFERENCE` to exactly `allowed`.
That variable only lets production start; which prompts may then reach a cloud
model is still decided by `AI_CLOUD_POLICY`, which reads as `permissive` when
unset. Set `AI_CLOUD_POLICY=local_only` or `lanes` in the same change.

### Cloud AI block: check before deploying

Production refuses to start unless it says whether cloud AI is blocked or
allowed. In the Render dashboard, service `visionquest`, Environment tab,
confirm each of these before the first deploy that carries the check, and again
after any change to these variables:

1. `AI_CLOUD_INFERENCE` is not set.
2. `AI_LOCAL_ONLY` is not set, or is exactly `true`. A value such as `yes` stops the start.
3. `COHORT_DEMO_LOCAL_AI_ORIGIN`, if set, is exactly `http://127.0.0.1:11437`. Any other value makes every Sage call fail.
4. `VQ_MAC_RELAY_ENABLED` is exactly `true`, and `VQ_MAC_RELAY_AGENT_TOKEN` and `VQ_MAC_RELAY_APP_TOKEN` are still present.
5. `COHORT_DEMO_MODE` and `REAL_STUDENT_DATA` are not both on.

After the deploy, check that the service is live on the new commit and that
Sage answers one message. If the deploy did not go live, the Render log has a
`Boot probe failure` line that names the variable.

Cloud embeddings are blocked without selecting another embedding model or
reindexing stored vectors. Document retrieval falls back to keyword search;
embedding-dependent memory work can remain pending or fail. Switching to local
embeddings requires a separately approved index migration.

The Render server must reach an authenticated, owner-approved endpoint for the
Mac's local model. Set `COHORT_DEMO_LOCAL_AI_ORIGIN` to that verified origin
(scheme, host, and optional port only), matching the configured provider URL.
Until it is explicitly pinned, demo inference fails before network access; the
saved legacy URL is not implicitly trusted. The origin pin is an operator trust
decision, not proof that an arbitrary remote server is local. A model listening on the Mac's loopback address alone is not
reachable from Render. Do not enable a new tunnel or change DNS as part of this
switch. Verify the existing transport separately; if it is unavailable, Sage
reports an outage while the portal remains usable. Hosted Ollama `:cloud` tags,
known cloud API endpoints, and HTTP redirects are refused in demo mode.

The VisionQuest-specific outbound Mac connection uses the existing Render address
and keeps model ports private. See [Mac Sage connection](docs/runbooks/mac-sage-connection.md)
for installation, credentials, single-instance limits, verification, and rollback.
