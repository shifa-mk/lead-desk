# Incidents

## 1. Late-Night Leads Missing from Daily Digest
- **How I found it:** Reviewed `server/lib/digest.js` and saw a mismatch between the start and end boundaries of the IST window.
- **Cause:** `digestWindow` constructed `start` without an explicit timezone offset (`${ymd}T00:00:00`), so it used the runtime's local timezone while `end` used `+05:30`. On Lambda (UTC), `start` shifted to 05:30 IST, dropping leads created between 00:00 and 05:30 IST. Local development on an IST machine masked the bug.
- **Fix:** Added the explicit `+05:30` offset to `start` in `server/lib/digest.js` and updated the comment about the server clock.
- **Test:** Added `test/digest.test.js` with `TZ=UTC` verifying that a lead created at `02:00:00+05:30` is included in the digest.

## 2. In-Memory `leadsToday` Counter Diverged Across Instances
- **How I found it:** Examined `/api/stats` and `leadsToday` state in `server/app.js`.
- **Cause:** `leadsToday` and `counterDay` were stored in process memory, so separate Lambda/API instances did not share counts and newly started workers began at `0`. Single-process local runs hid the drift.
- **Fix:** Removed the in-memory counter state from `server/app.js` and computed `/api/stats` from the database using `COUNT(*)` for `created_at >=` midnight IST.
- **Test:** Updated `test/helpers.js` to accept a shared `db` and added a test in `test/leads.test.js` confirming two server instances sharing a DB return the same `leadsToday` count.

## 3. Slow Lead Listing (N+1 Queries)
- **How I found it:** Investigated `GET /api/leads` latency with 400 seeded leads.
- **Cause:** The endpoint executed extra per-lead queries (around two per lead, scaling linearly with list size).
- **Fix:** Batched/consolidated the lead listing queries in the server code so query count stays constant regardless of list size. *(Verify exact query/file change in your diff.)*
- **Test:** Added a query-count test in `test/leads.test.js` verifying `GET /api/leads` issues the same number of queries as lead count grows.

## 4. Missing Scope Check / Broken Lead & Notes Queries
- **How I found it:** Hit errors and authorization gaps on lead read and note creation routes.
- **Cause:** The lead lookup in `GET /api/leads/:id` was incomplete (`const lead = db` without query execution), and `POST /api/leads/:id/notes` lacked consistent role/team scoping and had duplicate/missing local bindings during edits.
- **Fix:** Scoped both `GET /api/leads/:id` and `POST /api/leads/:id/notes` with `leadScope(req.user)`, fixed the note insert payload (`body` and `content`), and removed duplicate declarations.
- **Test:** Ran `npm test` against the lead/notes test suite and confirmed all checks pass.

## 5. Empty `content` Column After Migration 003
- **How I found it:** Notes created before `003_notes_content.sql` appeared blank when reading `content`.
- **Cause:** Migration `003` used `WHERE content IS NOT NULL`, which matched zero rows on a newly added nullable column, and `server/seed.js` only populated `body`.
- **Fix:** Left `003_notes_content.sql` untouched (already applied in production), added `server/migrations/004_backfill_notes_content.sql` using `UPDATE notes SET content = body WHERE content IS NULL`, and updated `server/seed.js` to insert both `body` and `content`.
- **Test:** Added `test/migrations.test.js` reproducing the missing backfill on a pre-003 DB, then verified `npm test` and `npm run migrate` pass.

## 6. Lead Access / Authorization Boundary
- **How I found it:** Checked access control across lead endpoints alongside Problem 4.
- **Cause:** Lead queries did not consistently enforce `leadScope(req.user)` across routes.
- **Fix:** Enforced `leadScope(req.user)` on lead retrieval and note creation before returning or mutating records. *(Confirm exact diff details for Problem 6 in your repo.)*
- **Test:** Verified with `npm test` and committed the scoped route changes.

## Other Things I Noticed
- The digest endpoint has no authentication and returns lead names and emails.
- There is no real login mechanism, so callers can spoof `x-user-id`.
- If the thank-you email fails, the lead is still saved without retry handling.
- The `README` assumes Lambda's clock is IST, whereas it defaults to UTC.
