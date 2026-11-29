# Spec Delta: core-platform

## MODIFIED Requirements

### Requirement: Low-Memory Production Host & Container Resource Boundaries
The platform SHALL provide a dedicated `docker-compose.1gb.yml` profile for 1.0 GB RAM hosts while preserving `docker-compose.prod.yml` for high-memory hosts. The 1 GB profile SHALL cap aggregate container memory below 750 MB, restrict database shared buffers to 128 MB, enforce .NET workstation garbage collection under a 192 MB (`201326592` byte) heap ceiling, and provide host swap (`zram` compressed RAM swap preferred, backed by a 2 GB host swap file) documented in `docs/deployment-1gb-vps.md`. The local development script (`run-dev.sh`) SHALL allocate 4096 MB heap to prevent worker out of memory errors.

#### Scenario: Database container launches under 1gb profile constraints
- **WHEN** `docker compose -f docker-compose.1gb.yml up -d` initializes the PostgreSQL container
- **THEN** PostgreSQL initializes with `shared_buffers = 128MB`, `work_mem = 4MB`, `maintenance_work_mem = 64MB`, and `effective_cache_size = 512MB`
- **AND** the database container does not encounter shared memory allocation errors or exceed its `220M` cgroup limit.

#### Scenario: Backend container initializes under workstation GC and heap ceiling in 1gb profile
- **WHEN** the backend API container starts in the 1 GB profile environment
- **THEN** .NET 10 initializes with `DOTNET_gcServer = 0` and `DOTNET_GCHeapHardLimit = 201326592`
- **AND** the backend process triggers garbage collection deterministically within its 300 MB container limit without being terminated by the host OOM killer.

#### Scenario: Production stack memory usage remains within 1 GB host headroom
- **WHEN** all production containers in `docker-compose.1gb.yml` are active under standard traffic
- **THEN** individual container limits enforce `db: 220M`, `backend: 300M`, `frontend: 150M`, `nginx: 30M`
- **AND** the sum of container memory usage remains below `750MB`
- **AND** the host operating system maintains at least 200 MB of available physical RAM.

#### Scenario: Development server launches with extended heap capacity
- **WHEN** developer or agent executes `./run-dev.sh`
- **THEN** the script exports `NODE_OPTIONS="--max-old-space-size=4096"` prior to starting the Nuxt dev server
- **AND** the Vite/Nitro worker threads compile and reload modules without triggering `ERR_WORKER_OUT_OF_MEMORY`.

## ADDED Requirements

### Requirement: Nginx Upstream Latency Observability and Keepalive Pooling
The production Nginx reverse proxy (`nginx/nginx.conf`) SHALL record request and upstream response latency (`$request_time` and `$upstream_response_time`) in structured access logs, and SHALL maintain HTTP/1.1 keepalive connection pools to `frontend_upstream` and `backend_upstream`.

#### Scenario: Nginx logs total and upstream latency for proxied requests
- **WHEN** Nginx serves an API or SSR request through `backend_upstream` or `frontend_upstream`
- **THEN** the access log entry includes both `$request_time` and `$upstream_response_time` alongside status code and request URI.

#### Scenario: Nginx reuses upstream keepalive connections
- **WHEN** Nginx proxies HTTP requests to `backend_upstream` or `frontend_upstream`
- **THEN** the upstream blocks define `keepalive` connection pools and HTTP proxy locations clear the `Connection` header (`proxy_set_header Connection ""`) for non-WebSocket HTTP/1.1 requests.
