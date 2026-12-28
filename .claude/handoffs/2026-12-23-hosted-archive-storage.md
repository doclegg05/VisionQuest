# Hosted student archives (2026-12-23)

Render served `1853d3e8` after #359 merged. See the [archive implementation handoff](2026-12-23-student-archive-gap.md) for the code changes.

The demo student's PNG upload succeeded, but Supabase rejected both archive writes with `InvalidMimeType`. The deactivation warning appeared and the old student session returned HTTP 401. With approval, we added only `application/zip` in the Supabase dashboard. The [bucket settings](../../DEPLOY.md#storage) still enforce private access and a 10 MB object limit.

On retest, the instructor downloaded a manual archive and deactivation created a second ZIP. Both ZIPs opened and passed integrity checks. Each contained one class enrollment and one byte-for-byte copy of the demo student's chat attachment. Both manifests showed zero missing files and zero truncated sections. The demo student was left inactive.

Only small archives were tested. [Large exports](../../docs/open-items.md) remain open. Hosted admin offboarding was not exercised.
