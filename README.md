# Banker

A Java bank teller simulation built around a **check-in → FIFO queue → teller session** workflow. The backend persists accounts, queue tickets, exact decimal balances, transaction history, and retry receipts. It evolves the original linked-list coursework into a Spring Boot application; the original source remains in [`legacy/`](legacy/README.md).

**Version 1.0.0:** a React/TypeScript teller workspace backed by Spring Boot, with H2/PostgreSQL persistence, durable retry recovery, and real browser workflow tests.

![Banker teller dashboard](docs/images/dashboard.png)

The **Midnight Fintech** design uses a horizontal command bar, dark navy ledger surfaces, electric-blue transaction controls, and a bold balance card. The responsive dashboard includes a live queue, independent teller sessions, deposits/withdrawals, a searchable client directory, account history, and confirmed account/branch closure. It uses the real API and fictional seed accounts. Fonts ship locally; no CDN or API key is required.

## Quick demo and portfolio guide

See the [three-minute interview demo and resume bullets](docs/demo-guide.md), [release build/verification guide](docs/release.md), and [1.0.0 release notes](docs/release-notes.md).

The portable release ZIP contains the complete UI/API JAR and launch scripts. Extract it, run `start-banker.cmd` on Windows or `sh start-banker.sh` on macOS/Linux, wait for startup, then open http://127.0.0.1:8080. **Java 17+ is required**; Java is not bundled. The launchers keep demo data beside the app, even when launched from another directory. CI prepares a draft release after a validated main-branch merge; it does not publish automatically.

## Build and run locally

Requires **Java 17+, Maven 3.9+, and Node.js 24 LTS** to build the complete application. Python 3 is optional for the API demo script. Once built, the JAR requires only Java; Node is not needed to run it.

```sh
mvn -Pweb clean verify
java -jar target/banker-1.0.0.jar
```

Open **http://127.0.0.1:8080/** for the dashboard; the API is at `/api`. The Maven `web` profile runs `npm ci`, type-checks/builds the frontend, and bundles the static assets into the same JAR. H2 writes to `./data/banker` relative to your working directory; use the same directory when restarting. The default file-backed H2 URL uses `WRITE_DELAY=0`; the release test verifies acknowledged changes after forced process termination. Preserve that setting if using a custom H2 URL. Flyway applies versioned migrations automatically. There is no separate database installation for this default mode.

To explore: check in **Alex River / DEMO-1001**, select **Serve next**, and try a deposit. Complete the session to free the teller. Use the directory to view current balances and account history. The help button explains the flow. Account closure requires $0.00; branch closure requires an empty queue and no active teller sessions.

If a command's result is uncertain, all new actions pause and a saved-action banner appears. Keep the tab open, or reload it, and choose **Retry saved action**. The original key and payload are kept in that tab's session storage, so a lost response after a successful deposit cannot make a retry deposit again. Do not clear session storage or close an unresolved tab; a new tab is a separate browser session. Browser session storage must be available for mutations.

In another terminal, optionally run the API-only demo:

```sh
curl http://127.0.0.1:8080/api/accounts
python3 scripts/demo.py
```

The script checks in Alex, claims the next ticket, deposits $25, retries that exact deposit, withdraws $10, and completes the session. It changes Alex's balance by $15 and expects an open branch with an empty queue. Repeated runs work after completion.

| Fictional account | Name | Starting balance |
|---|---|---:|
| DEMO-1001 | Alex River | $1,000.00 |
| DEMO-1002 | Jordan Vale | $250.00 |
| DEMO-1003 | Casey Brook | $0.00 |

These are explicitly fictional seeds. The legacy CSV files are never imported. To reset **only a disposable H2 demo**, stop the application and remove `data/`; the next startup recreates it.

## PostgreSQL mode

Start the local database using Docker Compose:

```sh
docker compose up -d --wait
```

Then run the backend with environment variables (Bash example):

```sh
export BANKER_DB_URL=jdbc:postgresql://localhost:5432/banker
export BANKER_DB_USER=banker
export BANKER_DB_PASSWORD=banker-local-demo
java -jar target/banker-1.0.0.jar
```

PowerShell equivalents:

```powershell
$env:BANKER_DB_URL = 'jdbc:postgresql://localhost:5432/banker'
$env:BANKER_DB_USER = 'banker'
$env:BANKER_DB_PASSWORD = 'banker-local-demo'
java -jar target/banker-1.0.0.jar
```

Compose's default password is for local demonstration. If changed in `.env`, set the same value for the application. The PostgreSQL named volume survives `docker compose down`; `docker compose down -v` deletes that disposable database.

## What the core handles

- Account/name verification before check-in; one active ticket per account.
- FIFO claims by ticket sequence, one active session per normalized teller name.
- Deposits, withdrawals, balance/history lookup, session completion, and account closure with zero balance.
- `BigDecimal` and `NUMERIC(15,2)` money; positive amounts, at most two decimal places, no overdrafts or balance overflow.
- Database transactions that commit balance, ledger entry, and idempotency receipt together.
- Durable queue and retry receipts across restarts. An identical UUID-keyed command returns the original response; conflicting reuse returns 409.
- Branch closure blocked while any ticket is waiting or serving; closed branches reject new work until reopened.
- Problem Details responses for invalid input and business conflicts.

## Test

```sh
mvn clean verify
```

For frontend development, run the backend normally and use Vite's API proxy in another terminal:

```sh
mvn spring-boot:run
# separate terminal
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Browser requests to `/api` are proxied to localhost:8080 during development; the packaged app uses one origin. The backend-only build remains `mvn clean verify` and does not require Node. Use **clean** when changing build profiles so stale static assets do not survive a previous frontend build.

Frontend/recovery tests and browser workflows:

```sh
npm --prefix frontend ci
npm --prefix frontend test
mvn -Pweb clean verify
cd frontend
npx playwright install chromium
npm run test:e2e
```

Playwright starts the packaged JAR on port 8091 against a fresh in-memory database. Do not start another app on that port. Four sequential browser tests exercise actual HTTP/database behavior, including a dropped response after commit, reload/retry without duplicate deposit, zero-balance closure, mobile layout, native-dialog focus, offline reads, and automated axe checks for desktop/mobile WCAG A/AA rules. Automated checks do not establish complete accessibility conformance.

The same backend suite can exercise a **disposable PostgreSQL test database**:

```sh
export BANKER_TEST_DB_URL=jdbc:postgresql://localhost:5432/banker_test
export BANKER_TEST_DB_USER=banker
export BANKER_TEST_DB_PASSWORD=your-local-test-password
mvn clean verify
```

Tests reset demo rows; never point them at data you want to keep. CI runs separate H2 and PostgreSQL 17 jobs. The H2 job also builds the frontend, runs its tests, exercises the packaged app in Chromium, and uploads the complete JAR plus browser results. Release checks verify the extracted portable ZIP on Linux, Windows, and macOS, including paths with spaces and persisted transaction retries across a server restart. Tests cover concurrent withdrawals/retries/check-ins/claims, FIFO, identity validation, rollback on injected ledger/receipt failures, HTTP errors, exact money arithmetic, and a complete application-context restart against persistent storage.

## Design and scope

`BankController` handles HTTP input, `BankService` owns workflow and transaction boundaries, `BankRepository` owns SQL, and `MoneyRules` holds decimal invariants. Flyway is the only schema initializer. See [API contract](docs/api.md) and [architecture decisions](docs/architecture.md).

This is a **local, fictional bank simulation** with staff sign-in and server-enforced permissions. Customer name matching demonstrates check-in; it is not customer identity security. The backend binds to localhost by default and has no CORS allowance. Public hosting and real banking integration remain outside its scope.

## Staff sign-in and permissions

Sign in with `teller-1` or `teller-2` / `teller-demo-only`, or `manager` / `manager-demo-only`.
These published passwords are for the local fictional demo. Set `BANKER_TELLER_PASSWORD` and
`BANKER_MANAGER_PASSWORD` (at least 12 characters) before running with non-demo credentials.
Passwords are BCrypt-hashed at startup; credentials are not stored in browser storage.
Accounts are configured at startup rather than managed through a registration flow.

Every staff account can check in customers, read the directory/history, and claim its own next
FIFO ticket. Only its owner can deposit, withdraw, or complete that ticket. Managers can also
open/close the branch and close their own zero-balance customer accounts. Each successful
command stores the staff username in `commands.actor` in the same transaction as the result.
Receipt fingerprints include the actor, preventing another staff account from replaying a receipt.

Sessions use an HttpOnly, SameSite=Strict cookie, expire after 30 minutes of inactivity, and
require a CSRF token for login/logout and every mutation. `/api/auth` returns session status
and a token; protected APIs return 401 when signed out. Sign-out invalidates the server session.
Saved uncertain commands retain their original key through expiry and require the original
staff user to retry. Sign-out is blocked while that user's action is unresolved.

`BANKER_SECURITY_ENABLED=false` is an explicit local legacy/test mode; the default is `true`.
Existing service regression tests use legacy mode; dedicated HTTP security and browser tests
run with authentication enabled. Finish unresolved commands before upgrading from a version
without staff identity, because old anonymous receipts cannot be attributed to an employee.
The Python demo signs in as manager, or uses `BANKER_DEMO_USER` / `BANKER_DEMO_PASSWORD`.
See [API contract](docs/api.md) for the authenticated request sequence.

## Project history

The coursework version used CSV storage and intrusive linked-list nodes. It had compilation errors, a list insertion bug, and shared account/queue pointers. The current backend replaces those structures with independent persisted accounts and queue tickets while retaining the original teller workflow. The archived source and CSVs are preserved for reference and excluded from the Maven build.

## Account transfers

An owned serving ticket can transfer money to a different open demo account. Use
**Transfer to another account**, choose the recipient and amount, then confirm.
The source debit, recipient credit, linked ledger entries, transfer record, actor, and
retry receipt commit together under the existing database workflow lock. Invalid recipients,
overdrawn sources, recipient overflow, and injected database failures leave neither side changed.
Both account histories display the same transfer reference and the other account ID.
The initiating ticket belongs to the source customer; the recipient need not be checked in.

## Live queue updates

Signed-in dashboards subscribe to `/api/events` using Server-Sent Events. A committed
command advances a database revision atomically; every app process checks that revision
once per second and sends revision-only notifications to its connected clients. Dashboards
refresh their real API state on change. Retries and rolled-back commands do not advance it.
Streams reconnect at least every 25 seconds to recheck authentication; the server caps live
connections at 64. A visible live/periodic indicator shows connection status. The existing
10-second polling and focus/manual refresh remain available during reconnects or outages.
No customer data is sent in the notification payload.

## Engineering case study — teller refresh and contention

The former refresh requested three resources and one history per account. A 100-account
mock required 103 requests. The snapshot client now sends one request for all three fixture
sizes (1, 10, 100). This measures request count only, excluding sign-in and the event stream.
The fixed demo account directory still scales linearly in response bytes. A production
directory would need server-side lookup and bounded account search. History loads only
when opening a profile or activity, with revision checks and cursor paging.
See [read contracts](docs/api.md#revision-bound-dashboard-reads).

Run `npm --prefix frontend test` for request counts and `mvn -Dtest=ContentionBenchmark test`
for an isolated in-memory H2 experiment. After 30 warmup deposits, each group makes 200
single-unit deposits into one active ticket and verifies the final balance. This stresses
one shared record using concurrent clients with the test identity. It excludes HTTP latency.

| Concurrent clients | Deposits/s | p95 ms | Mean branch lock call ms |
|---:|---:|---:|---:|
| 1 | 591.4 | 3.096 | 0.132 |
| 5 | 748.1 | 18.642 | 4.346 |
| 20 | 1152.2 | 52.321 | 10.764 |

Single Linux OpenJDK 21 run, in ascending order with possible JVM warmup effects.
Lock duration includes JDBC execution. Keep the global lock for FIFO, retries and branch
closure until independent-account PostgreSQL measurements justify changing it.
For local monitoring start with `--spring.jmx.enabled=true` and inspect the
`banker:type=Workflow` MBean. Counters include lock acquisitions, total lock call nanoseconds,
receipt hits and transaction errors (including declined operations). They reset on restart.
