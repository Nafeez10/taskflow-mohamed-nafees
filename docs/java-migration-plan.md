# Backend migration: Express/Prisma to Java/Spring Boot

Status, 2026-12-30: the Java backend is written and the Node backend has been removed from the repository
(tag `node-backend-final`) at the owner's request, earlier than phase 8 planned. Not deployed yet.
**To deploy, follow [the README](../README.md#moving-production-from-the-node-backend), which replaces phases 0, 1, 7 and 8 and the steps in section 8.**
The rest is kept as the record of decisions, contract details and accepted differences. Paths under `backend/` refer to that tag.

Revision 2 follows two independent AI reviews, one against the code and one against Spring, Flyway and Render. No human engineer has reviewed it yet. Items marked **[tested]** were observed by running code.

## 1. Summary

Rewrite the 45-endpoint Express backend as one Spring Boot service, against the **same database, JSON contract and tokens**. Run it beside Node, prove equivalence with a black-box suite, then switch by changing `VITE_API_URL`. The schema stays frozen until Node is retired, so rollback needs no data migration.

What decides success:

1. **Hosting.** In a local simulation of Render's free tier (0.1 CPU, 512 MB), Spring Boot took about 190–290 s to become healthy, against 133 s for Node **[tested; few, noisy runs]**. The owner has accepted slow cold starts and chosen to stay on the free tier, so the work is to make waking up *reliable*, not fast.
2. **Coverage.** Most endpoints have no HTTP-level test. Equivalence cannot be shown without a contract suite.

**Out of scope:** new features, schema changes, microservices, and frontend changes other than the API URL.

## 2. What exists today

| Area | Endpoints | Notes |
|---|---|---|
| health | 1 | queries the DB |
| auth | 11 | JWT access token, rotating refresh families, email verification, password reset |
| organizations | 11 | includes 2 nested project routes |
| projects | 14 | includes nested task and invitation routes |
| invitations | 5 | `verify` is public |
| tasks | 3 | |

15 tables, 5 Postgres enums, 4 Prisma migrations, 3 partial unique indexes, 1 CHECK constraint. No queues, cron jobs, websockets or file storage.

The frontend reads only the HTTP status and `message` from errors. Preserve `error` and the keys in `fields` too, but Zod's exact wording is not a requirement.

## 3. Decisions

| Topic | Choice | Why |
|---|---|---|
| Strategy | Parallel service, single cutover | Small API, one client. A per-endpoint proxy adds little. |
| Runtime | Java 25, Spring Boot 4.2.x | 4.2 has open-source support to 2027-12-31; 4.0 ends 2026-12-31. |
| Build | Maven wrapper | Conventional; no global install. |
| Web | Spring MVC | The workload is blocking JDBC. |
| Persistence | `JdbcClient` with explicit SQL | Decided 2026-12-29. See below. |
| Hosting | Render free tier, Docker | Decided 2026-12-29. Slow cold starts are accepted. |
| Migrations | Flyway | See section 5. |
| Auth | Spring Security chain, custom bearer filter, Nimbus JWT | The user is loaded per request, with specific error bodies. |
| Validation | Bean Validation on request records | Plus an explicit "field present" wrapper for PATCH. |
| Transactions | `TransactionTemplate` | See trap 1. |
| Email | `RestClient` to Mailjet v3.1 | One endpoint; no SDK. |
| Tests | JUnit Jupiter 6 and Testcontainers 2 (Boot-managed), external contract suite | |

Boot 4 differs from most online examples: Jackson 3 lives in `tools.jackson`, and you need `spring-boot-starter-webmvc`, `spring-boot-starter-flyway`, `flyway-database-postgresql` and per-technology test starters.

**Why not JPA?** Repositories return flat read models and use conditional updates. Hibernate flushes inserts before updates and deletes, which breaks "revoke the old token, insert the new one" against the partial unique indexes. Five tables have composite keys, and enum types have quoted mixed-case names.

**`JdbcClient` rules [tested].** The naive form of each fails at runtime:

- Enums: pass `name()` and write `:p::"TaskPriority"`. For arrays, use `= ANY(CAST(:p AS "TaskPriority"[]))` with a `String[]`.
- Timestamps: pass `OffsetDateTime`; `Instant` parameters are rejected.
- Never send an empty list to `IN (:ids)`. It is a syntax error that only appears for users with no data.
- Cast nullable parameters used in `:p IS NULL`.
- Check the row count of every single-row update and delete, and throw on 0. Prisma throws for a missing row; JDBC does not.

### Layout

```
backend-java/                  renamed to backend/ after Node is retired
  src/main/java/.../taskflow/
    config/                    typed, validated @ConfigurationProperties
    shared/                    errors, rbac, token hashing, time
    infrastructure/            security filters, CORS, rate limit, email
    auth/ users/ organizations/ projects/ invitations/ tasks/
        XController  XService  XRepository  XAccessPolicy  dto/
  src/main/resources/db/migration/V1..V4
contract-tests/                black-box suite, takes BASE_URL
```

Facades become `@Service` classes and `container.ts` disappears. Add an interface only for multiple implementations (`EmailSender`) or to break a cycle (`projects` needs task cleanup while `tasks` depends on `projects`).

## 4. Behaviours that must survive

### Traps

1. **Reuse detection can be rolled back.** `refresh()` revokes the family and then throws; a method-level `@Transactional` would undo the revocation. Use `TransactionTemplate` around exactly the writes that are atomic in Node: explicit transactions **plus nested Prisma creates**, such as login's family-and-token insert. This also keeps bcrypt and email calls from holding a DB connection.
2. **Write ordering.** Replacing active tokens and permission sets needs the update/delete to run before the insert. In refresh rotation, claim the old token before inserting the new one.
3. **Passwords over 72 bytes [tested].** Spring's `encode` throws; bcryptjs truncates. Truncating to a `String` can split a character and lock the user out permanently. For input over 72 bytes, hash with `BCrypt.hashpw(Arrays.copyOf(utf8, 72), BCrypt.gensalt("$2b", 12))`. Do not truncate in `matches`. Test with 71 × `a` + `é` + `zzz`.
4. **CORS.** Spring returns 403 for a foreign `Origin`; Express processes the request **[tested]**. Use a custom `CorsProcessor` that does not reject, ahead of auth. Every response carries the configured `Access-Control-Allow-Origin`, and `OPTIONS` on any path is 204.
5. **Timestamps.** Always three decimals and `Z`. Java prints 0, 3 or 6. Truncate to milliseconds on write and use a custom serializer.
6. **JWT expiry [tested].** Spring allows 60 s of skew by default. Use `JwtTimestampValidator(Duration.ZERO)`. Keep the secret, HS256, and claims `sub`, `email`, `iat`, `exp`.
7. **Client IP [tested].** Set `server.request.header.forwarded.strategy=web-server`. Never use `framework`: it trusts the leftmost, spoofable `X-Forwarded-For` entry. Node uses the rightmost entry. If Render has more than one hop, today's setting already puts users in shared buckets, so inspect the real header in Phase 1 before choosing the rule.
8. **JSON coercion [tested].** Disabling `ALLOW_COERCION_OF_SCALARS` is not enough; `5` still becomes `"5"`. Also set `LogicalType.Textual` coercion from Integer, Float and Boolean to `Fail`, disable `ACCEPT_FLOAT_AS_INT`, and enable `FAIL_ON_NUMBERS_FOR_ENUMS`.
9. **UUID parsing.** `UUID.fromString` accepts `1-1-1-1-1`. Validate with a pattern.
10. **Strings.** Lowercase with `Locale.ROOT`. JavaScript `trim()` removes non-breaking spaces and `strip()` does not. Trim before validating, but **never trim passwords**.
11. **Status codes.** A wrong method on a known path is 404, not 405. A wrong content type or missing body is 400 with `fields.root`, not 415.

### Refresh contract (as fixed in Node)

- Rotation is atomic: of any number of simultaneous uses, one succeeds.
- A token replayed within 10 s of its rotation, while the family is live, gets **409**. The cookie is not cleared, the family is not revoked, and a warning is logged.
- A later replay, or any use of a revoked family, revokes the family and returns 401.
- `refresh` and `logout` prefer the cookie over the body, and read the body leniently: a missing or malformed value means "no token".
- The cookie is cleared on any other error inside the refresh handler, on logout and on password reset. It is not cleared by a 429 or a CSRF rejection.

### Contract details

- **Naming is mixed:** `accessToken`, `isDefault`, but `email_verified`, `owner_id`. Annotate fields; set no global strategy.
- **Nulls** such as `description` and `due_date` are present, not omitted.
- **Columns:** `status` and `column_id` are slugs, not UUIDs. `column_id` beats `status`. Moving a task does not change its `position`.
- **PATCH:** absent differs from `null`. An empty PATCH is 400 for organizations and projects, 200 for tasks **[tested]**.
- **Empty values:** `description: ""` is stored as `""` for organizations and projects but `null` for tasks. `description: null` on create is 400. An empty query value such as `?status=` is 400.
- **`updated_at`** does not change on an empty or assignee-only task PATCH **[tested]**, but does on bulk writes such as moving tasks between columns.
- **`due_date`** with an offset becomes a UTC date: `2026-12-29T23:30:00-05:00` gives `2026-12-30` **[tested]**.
- **Permissions:** `permissions` beats `preset`, and `PROJECT_VIEW` is always added. Compare permission arrays and `contributor_ids` as sets.
- **Unknown routes:** 401 without a token, 403 when unverified, 404 when verified **[tested]**.
- **Registration:** a duplicate email or username is 400 from the pre-check, and 409 only in a race. A matching pending invitation auto-verifies the email.
- **Password reset** also verifies the email and revokes every session.
- **Email rules:** Zod rejects `a@b` and `user@localhost`. Default `@Email` is probably looser, so test it.
- **Rate limits:** all limited auth routes share 30 per 15 min per IP. `GET /invitations/verify` and `POST /invitations/accept` share 40; accept-by-ID is unlimited, as are `logout`, `me` and `verification-status`. Keep the `RateLimit` headers.
- **Filter order:** `refresh` is limited before the CSRF check; `resend-verification` authenticates before limiting.
- **DB errors:** unique violation 409, foreign key 400.

| List | Order |
|---|---|
| Organizations, projects, invitations | `created_at DESC` |
| Members, contributors | `joined_at ASC` |
| Columns | `position` |
| Project tasks | `position, created_at` |
| My tasks | `due_date ASC` (nulls last), `updated_at DESC` |
| Member search | unordered, limit 5 |

### Accepted differences

| Today | Java | Reason |
|---|---|---|
| Oversized body 500 | 413 | Client error; the frontend never sends one |
| Case-insensitive paths, trailing slash allowed **[tested]** | Exact match | The frontend uses neither |
| `due_date` accepts anything `Date.parse` does | ISO date or date-time | The frontend sends `yyyy-MM-dd` |
| Weak ETags | `Cache-Control: no-store` | Authenticated data |
| Permission PATCH with an uppercase user ID commits, then returns 404 | 200 | Java compares UUIDs by value |
| Every problem in a request is listed in `fields` | Only the first, when a value has the wrong JSON type or several IDs or query values are malformed | Still a 400 with the same `error` and `message`; the frontend reads only `message` |
| A repeated query parameter is 400 | Its values are joined with a comma | The frontend never repeats one |
| An empty body declared as JSON is treated as `{}` | Treated as missing, so `fields.root` | Still a 400, except on `PATCH /tasks/:id`, where Node returns 200 and changes nothing |
| Production starts without Mailjet keys and logs secret links | Startup fails | Prevents a silent leak |

## 5. Data

- Copy the four Prisma SQL files **unchanged** as Flyway `V1`–`V4`. They run cleanly on an empty database **[tested]**.
- **While Node exists, every database both services use is created by Prisma, then baselined.** Node cannot start on a Flyway-built database: `prisma migrate deploy` fails with P3005 **[tested]**. Building from Flyway alone is for Java-only tests.
- **Baseline production before the first Java deploy.** Otherwise Java refuses to start **[tested]**. Render's free tier has no shell, so run the Flyway CLI from an operator's machine: same version as Boot manages, direct (`db.prisma.io`) URL, `-baselineVersion=4`, credentials in environment variables. Then check the history row. Node still starts afterwards **[tested]**.
- Never enable `baselineOnMigrate`; it can skip real migrations.
- **Drift check** before baselining: `pg_dump -s -O -x -T _prisma_migrations -T flyway_schema_history` on both sides, with `\restrict` lines removed. The diff must be empty.
- Prisma Postgres is documented as version 17 while Compose uses 16. Confirm the production version and use it for tests and `pg_dump`.
- **No schema changes while both services exist.**
- `id` and `updated_at` have no DB defaults, so Java must set both.
- **`DATABASE_URL`:** JDBC does not accept `user:pass@host` **[tested]**. Split out both, percent-decode them (not with `URLDecoder`, which breaks `+`), keep `sslmode`, map `schema` to `currentSchema`, and drop Prisma-only parameters. Test passwords containing `+ / @ %`.
- Use the direct URL with a pool of at most 5 and `minimumIdle` 0–1.

## 6. Defects in the Node backend

### Fixed on this branch, not yet deployed

Each race was reproduced on the original code, except accept against decline, which the reviewer reproduced separately.

| Defect | Fix |
|---|---|
| One refresh token could be used several times at once, or a slightly late duplicate killed the winner's session | Atomic claim plus the 10 s window in section 4; the frontend retries on 409, then ends the session if still locked out |
| Invite tokens were written to request logs | Query strings are stripped from URLs, `Referer` and error logs |
| Malformed JSON was logged with its raw body, including any password | 400 without logging it |
| Deleting a column permanently deleted tasks being added to it | The column row is locked first; the late insert gets 400 |
| Accept, revoke and decline could all succeed on one invitation | Each only acts on a `PENDING` row |
| Two simultaneous permission changes for one member stored the union of both, leaving extra rights | The member row is locked first |
| Simultaneous forgot-password requests returned 409 for real accounts only | Uniform 200, one link |

Java must reproduce the **fixed** behaviour.

### Known and deferred until after cutover

| Defect | Impact |
|---|---|
| Forgot-password waits for Mailjet only for real accounts, and fails only for them; login is about 280 ms for known users and 4 ms for unknown | Reveals which accounts exist. Registration already does, so fix them together. |
| Registration returns 500 if the email fails, although the account exists | User retries and sees "already in use" |
| Creating and resending project invitations is unlimited | Can send bulk email |
| Resend does not re-check that the invitation is pending | Can email a dead link |
| Revoke or decline just after an accept returns 204 | UI says "revoked" although the person joined |
| Refresh shares the login rate limit, and the login page shows a 429 as wrong credentials | Users on a shared IP can be locked out with a misleading message |
| A task assigned while the member is being removed keeps the assignment | Stale assignee on the task; it grants no access |
| If logout fails, the cookie survives | The next page load signs the user back in |

A Mailjet timeout in Java must log and continue for registration. A bare timeout would make the second defect more frequent.

## 7. Phases

Do not start a phase until the previous gate passes, except that Phases 1 and 2 can overlap.

### Phase 0: Ship the Node fixes
Worth doing even if the migration stops here.
- Review and commit the fixes. Deploy the **frontend first**: an old frontend treats the new 409 as logged out until reload.
- **Gate:** deployed, with no rise in 401s on `/auth/refresh`.

### Phase 1: Free-tier spike
The host is decided. This phase checks that Java *works* there and tunes it; speed alone does not stop the project.
- Minimal Boot app with Security, JDBC, Flyway and one bcrypt login, in Docker, since Render has no native Java runtime.
- Start with Serial GC, `-Xmx256m`, a pool of at most 5, and few Tomcat threads. The simulation used about 200-230 MiB of the 512 MB.
- AOT cache: extract the jar, run training with Flyway disabled and dummy config, and use the same JRE, GC flag and directory at runtime. Without this the image build fails, because training starts the app with no database **[tested]**. In CI, check that the cache loads. It gave little gain in the simulation, so drop it if Render shows the same.
- Deploy to a throwaway service and database. Record the median of 5 cold starts, memory, and login latency for both stacks. Log the raw `X-Forwarded-For`, including a request with a forged header.
- Open the real frontend against the sleeping service. Check what the first request does (waits, or fails with an error), that the cold-start message appears, and that reloading while it wakes does not log the user out.
- **Gate:** no out-of-memory restarts, the service always wakes and passes Render's deploy health check, and the first visit after sleep recovers without a manual fix. If the first request fails while waking, add a frontend retry before cutover.

### Phase 2: Contract suite and CI
- Black-box TypeScript tests taking `BASE_URL`, seeding tokens directly in the DB.
- Cover all 45 endpoints: success, validation, 401, unverified 403, missing permission, not found. Add a role-by-permission matrix, the races in section 6, and every item in section 4.
- Run Node with `NODE_ENV=production`, because `test` disables the rate limiter and logging. Send a unique `X-Forwarded-For` per test so the 30-request limit does not break the suite, and keep one test for the limit itself.
- Add CI now: build, unit tests, contract suite. The repo has none.
- **Gate:** green against Node twice in a row, in CI.

### Phase 3: Foundation
- Skeleton, fail-fast config, Flyway, error handler, JSON config, CORS, security headers, rate limiter, logging without secrets, `/health`, a separate liveness path without DB access, graceful shutdown.
- Includes the bearer filter and user lookup, which the unknown-route tests need.
- **Gate:** health, error-shape, CORS and unknown-route tests pass on Java.

### Phase 4: Users and auth
- Highest risk, so before other modules. Includes both email senders and the single invitation lookup that registration needs.
- Cross-service tests: passwords, access tokens and refresh tokens created on Node work on Java, and the reverse. Use two **different hostnames**; `localhost` cookies are shared across ports and would hide problems.
- **Gate:** auth contract, race and cross-service tests pass.

### Phase 5: Domain modules
- Organizations, projects and columns, invitations, tasks. Port the existing unit tests with each.
- **Gate:** the full contract suite passes on Java.

### Phase 6: Hardening
- Run identical scenarios on both services and diff status, JSON and resulting rows.
- Use the real frontend against Java, including incognito, two tabs, invitation signup and password reset.
- Review query counts, scan dependencies, and have a **human** review the auth and permission code.
- **Gate:** no differences beyond the accepted list.

### Phase 7: Cutover
See section 8.

### Phase 8: Retirement
After 14 days without rollback, in this order:
1. Suspend, then delete, the Node Render service. If it still exists at step 2, it could auto-deploy the Java code.
2. With auto-deploy off, rename `backend-java/` to `backend/` and update the Java service's root directory, Compose, scripts and README.
3. Drop `_prisma_migrations` last, as Flyway `V5` with `DROP TABLE IF EXISTS`. Dropping it earlier stops Node from starting.
4. Work through the deferred defects.

## 8. Cutover and rollback

**Before the day**
- Serve `index.html` with `no-cache` from Firebase, so browsers pick up the new API URL.
- Name the person watching, and set up a log or error alert. Nothing measures errors today.
- Check quotas. Render's free hours (750 a month) are shared by the whole workspace, and exceeding them suspends **every** free service, including the rollback target. Two always-awake services need about 1,460. Prisma's free plan stops at 200,000 operations a month.
- Point Render's health check at the liveness path. `/health` queries the DB every few seconds.

**Cutover**
1. Back up with `pg_dump -Fc` over the direct URL, store it off-platform, and test a restore. Repeat during the 14 days.
2. Run the drift check, then baseline Flyway.
3. Deploy Java with the full environment: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`, `CORS_ORIGIN`, `FRONTEND_URL`, the Mailjet settings and the TTLs. Compare the JWT secret with Node's by hash.
4. Smoke-test with a test account.
5. Set `VITE_API_URL` to Java, then rebuild and deploy the frontend.
6. Watch 5xx, refresh 401s and 409s, reuse warnings, memory and DB connections.

**Rollback**
1. Point `VITE_API_URL` back at Node, then rebuild and deploy the frontend.
2. **Suspend the Java service.** Open tabs keep calling it until they are reloaded, so step 1 alone does not stop writes.

Hashes, tokens and schema work both ways, so no data migration is needed.

**Trigger:** any data corruption or authorization bypass, a failed login smoke test, or 3 or more 5xx in 10 minutes. A percentage means little at this traffic.

**Accepted cost: some users must log in again.**
- *At cutover:* `localStorage` carries sessions to the new host. Users whose browser blocks it must log in.
- *At rollback, or in a tab still using Node:* Node prefers its own cookie, which is now old, treats it as theft and ends the session.

Reversing cookie/body precedence would fix the rollback case but adds a new logout path when a page closes before the new token is stored. A one-time login is cheaper than changing auth just before a migration.

## 9. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| First visit after sleep takes minutes | High | Accepted | Cold-start message; Phase 1 checks that it recovers |
| Java runs out of memory in 512 MB | Low | High | Heap cap, small pool; Phase 1 gate |
| Authorization regression | Medium | High | Role matrix; policies ported before endpoints; human review |
| Quota exhaustion takes down both services | Medium | High | Liveness check without DB, small pool, no keep-alive pingers, weekly usage check |
| Untested behaviour differs | Medium | Medium | Differential run in Phase 6 |
| Node changes during the rewrite | Medium | Medium | Feature freeze on `backend/` from Phase 2; fixes land in both with a contract test |
| Users logged out | High on rollback | Low | Accepted; see section 8 |

## 10. Definition of done

- All 45 endpoints pass the contract suite on Java, with only the accepted differences.
- Tokens and passwords are proven interchangeable in both directions.
- Production wakes reliably from sleep, with no out-of-memory restarts.
- 14 days in production without rollback; Node removed; docs updated.

## 11. Decisions made

Both by the owner on 2026-12-29:

1. **Persistence:** `JdbcClient` with plain SQL.
2. **Hosting:** Render free tier, accepting slow cold starts.

A paid always-on instance remains the simplest fix if the wait becomes a problem. It needs no code change.
