# Proposal

## Why

Opening `https://deeppace.duckdns.org` after an idle window stalls on the session verification screen (`SessionAdmissionBoundary.vue`) for ~10–15 seconds before the dashboard becomes interactive. Production telemetry on the 1 GB `e2-micro` (`us-central1-c`) host and code inspection revealed four compounding bottlenecks:
1. Container pages (`backend`: 41.6 MB, `frontend`: 40.5 MB, `postgres`: 22.1 MB) are swapped out to a low-IOPS PD-Standard disk, causing 30x–90x cold latency spikes on first wakeup.
2. `RefreshTokenService.RotateTokenAsync` performs two separate `SaveChangesAsync()` calls (`IssueTokenAsync` followed by marking the predecessor token `UsedAt`), causing two synchronous WAL disk flushes per token refresh.
3. `frontend/app/pages/index.vue` renders `HomeBentoDashboard` initially while `focusStore.isLoading` is still `false`, then unmounts it when `fetchTodayFocus` sets `isLoading = true`, and remounts it once data arrives—triggering duplicate `GET /api/v1/graph` requests because `useKnowledgeGraphStore.fetchGraph()` has no in-flight deduplication.
4. `nginx/nginx.conf` lacks `$request_time` / `$upstream_response_time` logging and upstream `keepalive` pools, making upstream vs. network/client delays opaque and adding unnecessary TCP/socket overhead between Nginx and upstreams.

## What Changes

- **Single-transaction refresh token rotation**: Refactor `RefreshTokenService.RotateTokenAsync` to persist the successor token and mark the predecessor token (`UsedAt`, `ReplacedByTokenId`) in a single atomic `SaveChangesAsync()` / conditional update, halving synchronous WAL disk flushes on `POST /api/v1/auth/refresh` without altering rotation, 60-second grace-window, or reuse-revocation semantics.
- **Deterministic dashboard initial loading & request deduplication**: Update `frontend/app/pages/index.vue` so the initial unresolved state (`!focusStore.data && !focusStore.error`) renders the loading indicator instead of prematurely mounting and unmounting `HomeBentoDashboard`, and add in-flight request deduplication to `useKnowledgeGraphStore.fetchGraph()` and `useDailyFocusStore.fetchTodayFocus()`.
- **Nginx latency observability & upstream keepalive**: Update `nginx/nginx.conf` with a structured `access_log` format capturing `$request_time` and `$upstream_response_time`, and add `keepalive` connection pooling for `frontend_upstream` and `backend_upstream`.
- **1 GB VPS swap & runtime alignment**: Align the `core-platform` 1 GB profile specification with current `docker-compose.1gb.yml` runtime bounds (`DOTNET_GCHeapHardLimit`, `NODE_OPTIONS`) and document host-level `zram` / `vm.swappiness` and auxiliary container isolation guidelines in `docs/deployment-1gb-vps.md`.

## Capabilities

### New Capabilities
<!-- None: all behavioral and operational improvements extend existing capabilities. -->

### Modified Capabilities
- `refresh-tokens`: Require single-commit atomic persistence when rotating an unused refresh token so rotation incurs at most one database commit/WAL flush while preserving conditional concurrency safety and grace-window behavior.
- `today`: Require deterministic initial loading state on the Home Dashboard (`pages/index.vue`) without premature mount/unmount cycling of `HomeBentoDashboard`, and single-flight deduplication for concurrent dashboard telemetry fetches (`fetchTodayFocus`, `fetchGraph`).
- `core-platform`: Require Nginx reverse-proxy upstream timing observability (`$request_time`, `$upstream_response_time`), upstream keepalive pooling, and aligned 1 GB host memory/swap guidance (`docker-compose.1gb.yml` and `docs/deployment-1gb-vps.md`).

## Impact

- **Backend**: `backend/src/DeepPace.Infrastructure/Services/RefreshTokenService.cs`, `backend/tests/DeepPace.Tests/Infrastructure/RefreshTokenServiceTests.cs`
- **Frontend**: `frontend/app/pages/index.vue`, `frontend/app/stores/useKnowledgeGraphStore.ts`, `frontend/app/stores/useDailyFocusStore.ts`, `frontend/tests/pages/index.spec.ts`, `frontend/tests/stores/useKnowledgeGraphStore.spec.ts`, `frontend/tests/stores/focus.spec.ts`
- **Infrastructure & Ops**: `nginx/nginx.conf`, `docker-compose.1gb.yml`, `docs/deployment-1gb-vps.md`
