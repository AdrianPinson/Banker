# API contract

Base URL: `http://127.0.0.1:8080/api`. JSON input and output. All successful operations return HTTP 200, including replayed commands. Reads require no request body.

Every POST requires an `Idempotency-Key` header containing a UUID. Generate a **new UUID for each intended action**, retain it while the action is pending, and reuse it on network retries. Reusing a key for a different operation or normalized payload returns 409 `KEY_REUSED`. Successful receipts persist without expiry in this demo. Failed commands roll back and leave no receipt, so retrying after a conflict is resolved can succeed. A replay returns its original snapshot, which may be older than current state; GET the resource to refresh it.

| Method | Path | Body / behavior |
|---|---|---|
| GET | `/accounts` | All demo accounts, including closed accounts |
| GET | `/accounts/{id}` | Account and current balance |
| GET | `/accounts/{id}/transactions` | Ledger in ascending entry order |
| GET | `/queue` | Waiting and serving tickets, ascending ticket ID |
| GET | `/tickets/{id}` | Ticket, including completed tickets |
| GET | `/branch` | `{"open":true}` |
| POST | `/queue/check-in` | `{"accountId":"DEMO-1001","firstName":"Alex","lastName":"River"}` |
| POST | `/queue/claim-next` | `{"teller":"teller-1"}`; claims oldest waiting ticket |
| POST | `/tickets/{id}/deposits` | `{"amount":"25.00"}`; requires serving ticket |
| POST | `/tickets/{id}/withdrawals` | `{"amount":"10.00"}`; requires serving ticket |
| POST | `/tickets/{id}/complete` | No body; requires serving ticket |
| POST | `/tickets/{id}/close-account` | No body; requires serving ticket with zero balance, records closure and completes ticket |
| POST | `/branch/close` | No body; requires no active tickets |
| POST | `/branch/open` | No body |

Money is accepted as a decimal JSON string or number; clients should use strings when submitting values to preserve decimal intent. Responses contain decimal JSON numbers. Display with two places and avoid floating point for arithmetic. Dates are ISO 8601 timestamps with offsets. IDs are positive database-generated ticket/ledger numbers; gaps after rolled-back inserts are normal and do not affect FIFO.

Account IDs are trimmed/uppercased at check-in; names are trimmed and matched case-insensitively. Teller names are trimmed/lowercased. Other account lookup paths use the exact account ID returned by the API. Amounts `10` and `10.00` normalize to the same command; more than two fractional digits are rejected. Unknown body fields, missing fields, malformed JSON, invalid UUIDs, and invalid amounts return 400.

Example check-in:

```sh
curl -X POST http://127.0.0.1:8080/api/queue/check-in \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 96c09510-45cd-44e1-bdf2-44b69bd5a743' \
  -d '{"accountId":"DEMO-1001","firstName":"Alex","lastName":"River"}'
```

Business errors use `application/problem+json`, with `status`, `detail`, and stable `code` fields. Common codes: 404 `ACCOUNT_NOT_FOUND`/`TICKET_NOT_FOUND`; 409 `ALREADY_CHECKED_IN`, `TELLER_BUSY`, `QUEUE_EMPTY`, `TICKET_NOT_SERVING`, `INSUFFICIENT_FUNDS`, `BALANCE_LIMIT`, `BALANCE_NOT_ZERO`, `ACCOUNT_CLOSED`, `ACTIVE_TICKETS`, `BRANCH_CLOSED`, and `KEY_REUSED`. Identity mismatch is 400 `IDENTITY_MISMATCH`. Framework-level syntax/header errors need not have a `code`; use HTTP status and detail. Database errors return 503 `DATABASE_UNAVAILABLE`; retry with the original key because a lost connection can leave commit outcome uncertain.

The forthcoming UI should keep the idempotency key until it has a definite result, disable duplicate submissions while pending, show structured errors, and refresh account/queue/history after mutations. Teller names are session labels, not authenticated users.

## Staff sessions

The default configuration protects all `/api/**` routes except `GET /api/auth` and
`POST /api/login`. Fetch `/api/auth` with a cookie jar, send its `csrfToken` as
`X-CSRF-TOKEN` with URL-encoded `username` and `password` to `/api/login`, then fetch
`/api/auth` again for the new session token. Send this header on every subsequent POST,
including `/api/logout`. Login/logout return 204 on success; invalid login returns 401.
CSRF failures return 403. Sign-in status is not cached.

Teller claims must use the authenticated username; ticket mutations require that same owner.
Branch state changes and account closure also require MANAGER. Account closure still
requires an owned serving ticket with a zero balance. Receipts are scoped to the employee,
and successful commands record `commands.actor`. Cross-user key reuse returns 409.

### Account transfer

`POST /api/tickets/{id}/transfers` accepts `destinationAccountId` and decimal `amount`
with the usual CSRF token and `Idempotency-Key`. The source is the owned serving ticket's
account. Returns `{id, debit, credit}`; each ledger entry uses the initiating ticket ID.
Histories add nullable `transferId` and `counterpartyAccountId`, retaining DEPOSIT/WITHDRAWAL
kinds for backward compatibility. Retrying the original key returns the same transfer,
even after completing the source ticket. Changing the destination or amount with that
key returns 409. Self-transfers, closed/missing recipients, overdrafts and overflow are rejected.

### Live events

`GET /api/events` is an authenticated `text/event-stream` endpoint using the normal session
cookie. `revision` events carry `{revision}` and an event ID. The first event always gives
the current revision; reconnecting clients reload the current snapshot, so missing intermediate
events do not lose state. Events are notifications rather than a transaction log.

## Revision-bound dashboard reads

* GET /api/snapshot returns revision, open, accounts and queue inside one serializable read.
  Account summaries cover the entire fixed demo directory so that queue owners and transfer
  choices always resolve. Transaction history is excluded.
* GET /api/ledger?revision=42&limit=25 returns revision, entries (newest first) and nextBefore.
  Supply nextBefore as the exclusive before cursor. A null cursor ends the list. Optional
  account and search filters apply before pagination. Search is a literal substring over
  account, name and transaction type. Limit is 1–100. Use the same filters for each page.
* On HTTP 409 STALE_REVISION, discard that cursor and refresh the snapshot. A new command
  advances the global revision even when it affects an unrelated account. This conservative
  policy favors consistency over retaining the scroll position. Both reads require the
  existing staff session in normal mode. Older account history routes remain available.
