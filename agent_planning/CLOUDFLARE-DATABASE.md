# Cloudflare database failure inventory

- An unscoped request must not access another object's database.
- Concurrent asynchronous request scopes must retain their own adapter.
- A failed nested cache rebuild must roll back all draws and caches in its outer transaction.
- SQLite DO storage rejects SQL transaction commands; use transactionSync, never simulated BEGIN.
- Asynchronous transaction callbacks must fail before mutations can commit.
- Migration failure must roll back SQL and its applied-version marker together.
- CAIXA outages, malformed draws, wrong contest numbers and invalid dates must fail without a success status.
- Network waits must occur outside writer transactions.
- Daily ingestion must be bounded, append-only, retryable and idempotent; backlog is explicit incomplete status.
- Concurrent refreshes must share one in-flight refresh per object.
- Public requests must not expose import/refresh RPC administration.
- Seed imports must validate all records, reject conflicts and commit caches atomically.

## Verified evidence

- Tests were introduced before their associated changes. Native Bun regression went red when its transaction factory was mistaken for an adapter hook; fixed with explicit `transactionSync`.
- Workerd initially rejected migration 001's 60-way UNION and eight analytics queries' six-way UNION. Recursive initialization and nested final UNION branches preserve Bun output under DO's five-term limit.
- `bun run tests/cloudflare/database-runtime.ts`: PASS, real workerd SQL, ten migrations, migration rollback, nested draw/cache rollback, eight analytics families, scoped object isolation, validated public seed bootstrap (3,064), duplicate imports, API health with persisted audit/log, bounded alarm retries, and retention during CAIXA outage controls.
- `bun x vitest tests/lib/cloudflare-database.test.ts tests/lib/analytics --run`: 41 passed, 12 skipped (real-SQL-only cases).
- `bun run test:sqlite`: 12 real Bun SQLite delay cases passed.
- `bun x vitest tests/lib/api/caixa-worker-budget.test.ts tests/lib/api/caixa-client.test.ts --run`: 16 passed. Worker uses at most three 10-second requests and two capped 10-second waits per fetch, at most six fetches per refresh (five minutes worst case, plus SQL).
- Focused ESLint and project typecheck passed. Root owns full repository gates and public deployment verification.
- Evidence: `.scratch/cloudflare-database/runtime-result.json` (ignored). Local failure control replaces outbound CAIXA calls; this proves failure handling, not official upstream availability.
- `bun run tests/cloudflare/database-persistence-runtime.ts` uses exclusive temporary storage, disposes the first Miniflare/workerd process and starts a second against the same directory. It verifies 3,065 fixture draws (one explicitly synthetic), audit/log rows and rate-limit remaining 99→98 survive. The first test failed when legacy Miniflare persistence options were ignored; explicit Miniflare 5 `resourcePersistencePath` fixed the fixture. Evidence: `.scratch/cloudflare-database/persistence-runtime-result.json`.
