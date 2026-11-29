# Tasks

## 1. Infrastructure (Backend Refresh Token Persistence)

- [x] 1.1 Refactor `RefreshTokenService.RotateTokenAsync` in `backend/src/DeepPace.Infrastructure/Services/RefreshTokenService.cs` to create the successor `RefreshToken` entity, mark the predecessor token (`UsedAt`, `ReplacedByTokenId`), and commit both changes in a single atomic `SaveChangesAsync()` / transaction while preserving concurrency-safe conditional rotation and 60-second grace-window handling; verify `dotnet test backend/DeepPace.sln --filter RefreshTokenServiceTests` passes.
- [x] 1.2 Add a unit/integration test in `backend/tests/DeepPace.Tests/Infrastructure/RefreshTokenServiceTests.cs` verifying that `RotateTokenAsync` commits predecessor rotation and successor creation atomically without leaving orphaned successor tokens on failure or race conditions, and confirm `dotnet test backend/DeepPace.sln` passes.

## 2. Frontend (Dashboard Loading & Request Deduplication)

- [x] 2.1 Update `frontend/app/pages/index.vue` so the loading state renders whenever `!focusStore.data && (focusStore.isLoading || !focusStore.error)`, add a localized error retry state when `!focusStore.data && focusStore.error`, and prefetch dashboard telemetry (`reviewStore.fetchDeckCards`, `graphStore.fetchGraph`, `notesStore.fetchHighlights`) in parallel on mount without mounting and unmounting `HomeBentoDashboard`; verify `npx vitest run tests/pages/index.spec.ts` passes.
- [x] 2.2 Add single-flight in-flight promise deduplication (generation-scoped and reset on session/account transitions) to `fetchGraph()` in `frontend/app/stores/useKnowledgeGraphStore.ts` and parameter-keyed deduplication to `fetchTodayFocus()` in `frontend/app/stores/useDailyFocusStore.ts`; verify with new unit tests in `frontend/tests/stores/useKnowledgeGraphStore.spec.ts` and `frontend/tests/stores/focus.spec.ts`.
- [x] 2.3 Run full frontend validation (`npm run lint`, `npm test`) in `frontend/` and verify 100% pass rate with zero lint errors or warnings.

## 3. Reverse Proxy & 1 GB Host Operations

- [x] 3.1 Update `nginx/nginx.conf` to define a `timed_combined` `log_format` capturing `$request_time`, `$upstream_connect_time`, `$upstream_header_time`, and `$upstream_response_time`, enable `keepalive 16;` on `frontend_upstream` and `backend_upstream`, and set `proxy_http_version 1.1` with `proxy_set_header Connection ""` on HTTP proxy locations; verify syntax via `docker run --rm -v "$(pwd)/nginx/nginx.conf:/etc/nginx/nginx.conf:ro" nginx:alpine nginx -t` (or equivalent `nginx -t` check).
- [x] 3.2 Author `docs/deployment-1gb-vps.md` (referenced by `docker-compose.1gb.yml`) documenting 1 GB `e2-micro` setup: configuring `zram` compressed RAM swap ahead of disk swap, tuning `vm.swappiness`, isolating/monitoring non-DeepPace containers (`auto_agent_prod`), and inspecting `rt=` / `urt=` latency in Nginx logs; verify all referenced files and commands match `docker-compose.1gb.yml` and `nginx/nginx.conf`.

## 4. End-to-End Integration & Visual Verification

- [x] 4.1 Verify backend and frontend test suites (`dotnet test backend/DeepPace.sln`, `npm run lint`, `npm test`) pass cleanly after all changes and verify headless Chromium visual screenshots on Desktop (`1440x900`) and Mobile (`390x844`) for `/` showing zero loading flicker or layout regressions.
