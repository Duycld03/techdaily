# Design

## Context

See `proposal.md` — Why for production measurements on the 1 GB `e2-micro` host and observed client/server waterfall behavior.
Current constraints:
- `openspec/specs/refresh-tokens/spec.md` requires conditional concurrency-safe token rotation, a 60-second multi-tab grace window, and family-wide revocation on reuse outside the grace window.
- `openspec/specs/client-storage/spec.md` requires `SessionAdmissionBoundary` to guard protected UI rendering whenever SSR sees a `refreshToken` cookie without a valid access token cookie.
- `docker-compose.1gb.yml` constrains containers to ~700 MB aggregate on a 964 MiB host with low-IOPS PD-Standard disk.

## Goals / Non-Goals

**Goals:**
- Halve synchronous PostgreSQL WAL disk commits during `POST /api/v1/auth/refresh` by combining successor insertion and predecessor rotation into a single atomic commit.
- Eliminate the premature mount/unmount/remount cycle in `frontend/app/pages/index.vue` and prevent duplicate `GET /api/v1/graph` (and redundant `fetchTodayFocus`) calls on dashboard entry.
- Expose `$request_time` vs. `$upstream_response_time` in `nginx/nginx.conf` and reuse upstream TCP connections via `keepalive`.
- Provide actionable 1 GB VPS swap/zram and auxiliary-workload isolation documentation in `docs/deployment-1gb-vps.md`.

**Non-Goals:**
- Changing `SessionAdmissionBoundary` security invariants (SSR still yields to client verification when `refreshToken` is present without a valid `deeppace_token`).
- Modifying `Jwt:ExpiryMinutes` (`60` minutes) or relaxing token rotation / family reuse detection.
- Automatically mutating live VPS kernel sysctl or systemd units from application code or CI pipelines.

## Decisions

### 1. Single-Commit Rotation in `RefreshTokenService.RotateTokenAsync`
- **Decision**: Refactor `RotateTokenAsync` so that when an unused, unexpired token is rotated, the new `RefreshToken` entity is added to `_dbContext.RefreshTokens` and the predecessor token's `UsedAt` / `ReplacedByTokenId` are updated in the **same** unit of work (`SaveChangesAsync` once), guarded by a concurrency/conditional check (`UsedAt == null && RevokedAt == null`) or atomic `ExecuteUpdateAsync` inside an explicit transaction.
- **Rationale**: Currently `RotateTokenAsync` calls `IssueTokenAsync` (which calls `SaveChangesAsync`), then updates `token.UsedAt` and `token.ReplacedByTokenId` and calls `SaveChangesAsync` a second time. On PD-Standard disk (~45 write IOPS), two sequential fsyncs add avoidable tail latency and risk leaving an uncommitted predecessor state if the second save fails.
- **Alternative considered**: Keeping two saves and setting `synchronous_commit = off` in PostgreSQL. Rejected because `synchronous_commit = off` risks losing committed refresh token rotations on host crash, which could trigger false `AUTH_TOKEN_REUSE_DETECTED` logouts.
- **Concurrency safety note**: Existing unit tests use SQLite in-memory (`RefreshTokenServiceTests`). Using an explicit `BeginTransactionAsync` (only when `_dbContext.Database.IsRelational()` or directly via `SaveChangesAsync` with a single `Add` + `Update` and concurrency token / conditional `ExecuteUpdateAsync`) must work identically under both PostgreSQL (Npgsql) and SQLite in-memory test harnesses. Specifically:
  - Prepare `newToken` in memory (no intermediate `SaveChangesAsync`), set `token.UsedAt = now` and `token.ReplacedByTokenId = newToken.Id`, or execute `Add(newToken)` + single `SaveChangesAsync()` inside a transaction where `ExecuteUpdateAsync` claims `UsedAt IS NULL AND RevokedAt IS NULL AND ExpiresAt > now` first (if 0 rows affected, roll back and branch to grace-window / reuse detection). Checking SQLite compatibility with `ExecuteUpdateAsync` + `BeginTransactionAsync` keeps both CI Postgres and unit tests green.

### 2. Deterministic Initial Loading State & In-Flight Deduplication on Frontend
- **Decision**:
  1. In `frontend/app/pages/index.vue`, change the loading condition from `v-if="focusStore.isLoading && !focusStore.data"` to `v-if="focusStore.isLoading || (!focusStore.data && !focusStore.error)"` (matching the pattern already established in `today.vue` and `specs/today/spec.md`), and add an explicit error fallback state if `!focusStore.data && focusStore.error`.
  2. In `frontend/app/stores/useKnowledgeGraphStore.ts`, track an `inFlightPromise` scoped to `generation` so concurrent non-forced `fetchGraph()` calls await the same promise instead of firing duplicate `GET /api/v1/graph` requests. Reset `inFlightPromise = null` inside the auth/session watcher so account changes never reuse a stale promise.
  3. In `frontend/app/stores/useDailyFocusStore.ts`, deduplicate identical concurrent `fetchTodayFocus` calls (keyed by serialized query params) while still allowing different `{ bookId, chunkOrder, date, locale }` requests to proceed.
- **Rationale**: In `index.vue`, `focusStore.isLoading` starts `false`, causing `HomeBentoDashboard` to mount on frame 1, fire 3 store requests, immediately unmount when `onMounted` sets `isLoading = true`, and remount when `daily/today` resolves—firing `GET /api/v1/graph` a second time. Aligning `index.vue` with `today.vue` keeps `HomeBentoDashboard` mounted once after `focusStore.data` arrives (or if `HomeBentoDashboard` is expected to load alongside `daily/today`, wait—let's check `frontend/tests/pages/index.spec.ts`!).
- **Test contract check**: `frontend/tests/pages/index.spec.ts` currently asserts:
  - `renders HomeBentoDashboard component when data exists`
  - `renders loading spinner when loading and data is null`
  - `triggers background revalidation on mount when data is already cached without showing spinner`
  It does NOT assert rendering `HomeBentoDashboard` when `data === null && isLoading === false`. Updating `v-if` to `focusStore.isLoading || (!focusStore.data && !focusStore.error)` is fully compatible with existing contracts and eliminates the mount-unmount-remount bug.

### 3. Nginx Structured Latency Logging & Upstream Keepalive
- **Decision**:
  - Define `log_format timed_combined '$remote_addr - $remote_user [$time_local] "$request" $status $body_bytes_sent "$http_referer" "$http_user_agent" rt=$request_time uct=$upstream_connect_time uht=$upstream_header_time urt=$upstream_response_time';` in `nginx/nginx.conf` and use it for `access_log /var/log/nginx/access.log timed_combined;`.
  - Add `keepalive 16;` to `frontend_upstream` and `backend_upstream`, and on HTTP proxy locations (`/api/`, `/health`, `/uploads/`, `/_nuxt/`, `/sitemap.xml`, `/robots.txt`) set `proxy_http_version 1.1;` and `proxy_set_header Connection "";` (preserving `Upgrade`/`Connection "upgrade"` only where WebSocket upgrade is actually used).
- **Rationale**: Separates upstream processing time (`urt`) from client/network transfer time (`rt - urt`) directly in `docker compose logs nginx`, and eliminates repeated TCP handshakes between Nginx and Kestrel/Nitro.

### 4. 1 GB Host Operational Guidance (`docs/deployment-1gb-vps.md`)
- **Decision**: Create `docs/deployment-1gb-vps.md` (referenced in `docker-compose.1gb.yml` header comment but currently missing from `docs/`) documenting:
  - Configuring `zram` (`zram-tools` or `systemd-zram-generator`, ~512 MB compressed RAM swap with `vm.swappiness=60` or keeping disk swap as secondary low-priority fallback) to absorb idle memory pressure without PD-Standard disk swap-in stalls.
  - Auditing non-DeepPace containers (`auto_agent_prod`, etc.) on the 1 GB `e2-micro` host so total resident workload stays within physical RAM headroom.
  - Verifying latency via `rt=` / `urt=` in Nginx logs after deployment.

## Risks / Trade-offs

- **[Risk] SQLite test provider differences with `ExecuteUpdateAsync` + transactions in `RefreshTokenServiceTests`** → Mitigation: Test `RefreshTokenServiceTests` with both existing SQLite in-memory tests and PostgreSQL integration tests; if `ExecuteUpdateAsync` interaction with tracked EF entities differs, detach or reload cleanly and verify with `dotnet test`.
- **[Risk] Delaying `HomeBentoDashboard` mount until `focusStore.data` resolves makes `review/cards`, `graph`, and `notes/highlights` start after `daily/today` instead of concurrently** → Mitigation: Trigger prefetch of `reviewStore.fetchDeckCards({ pageSize: 1, countOnly: true })`, `graphStore.fetchGraph()`, and `notesStore.fetchHighlights({ pageSize: 1 })` in `pages/index.vue` `onMounted` concurrently alongside `focusStore.fetchTodayFocus(...)` while keeping `HomeBentoDashboard` rendered once `focusStore.data` settles. Because `HomeBentoDashboard` checks `if (!reviewStore.deckStatistics?.totalCards)` / `if (!graphStore.rawData)` and the stores deduplicate in-flight requests, all 4 dashboard APIs run in parallel in 1 wave with zero duplicate calls!
- **[Risk] Nginx `keepalive` with Docker DNS if containers are recreated** → Mitigation: The CI workflow already runs `docker compose -f docker-compose.1gb.yml restart nginx` after container recreation, and Nginx `nginx -t` validates syntax before deploy.
