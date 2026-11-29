# DeepPace 1 GB VPS Deployment & Latency Tuning Guide

This guide documents host configuration and operational checks for running DeepPace via [`docker-compose.1gb.yml`](../docker-compose.1gb.yml) on memory- and IOPS-constrained hosts such as Google Cloud Always Free `e2-micro` (1 GB RAM, 30 GB PD-Standard disk).

## 1. Container Resource Profile

`docker-compose.1gb.yml` caps aggregate container limits below 750 MB:

| Service | Container | Memory Limit | Runtime Tuning |
|---|---|---|---|
| PostgreSQL 17 | `deeppace_postgres_prod` | `220M` | `shared_buffers=128MB`, `work_mem=4MB`, `maintenance_work_mem=64MB`, `effective_cache_size=512MB` |
| .NET 10 API | `deeppace_backend_prod` | `300M` | `DOTNET_gcServer=0`, `DOTNET_GCHeapHardLimit=201326592` (192 MiB) |
| Nuxt 4 SSR | `deeppace_frontend_prod` | `150M` | `NODE_OPTIONS="--max-old-space-size=112"` |
| Nginx Proxy | `deeppace_nginx_prod` | `30M` | `keepalive 16;` upstreams + `timed_combined` latency access logs |

Deploy with:

```bash
docker compose -f docker-compose.1gb.yml up -d --no-build --force-recreate --remove-orphans
docker compose -f docker-compose.1gb.yml restart nginx
```

## 2. Host Swap Strategy (`zram` + 2 GB Swap File Fallback)

On a 30 GB PD-Standard disk (~22.5 read IOPS / ~45 write IOPS), swapping idle container pages out to `/swapfile` causes multi-second page-in stalls when requests resume.

1. **Create the 2 GB disk swap file fallback** (required prerequisite):

   ```bash
   sudo fallocate -l 2G /swapfile
   sudo chmod 600 /swapfile
   sudo mkswap /swapfile
   sudo swapon /swapfile
   echo '/swapfile none swap sw,pri=10 0 0' | sudo tee -a /etc/fstab
   ```

2. **Enable `zram` compressed RAM swap at higher priority** so inactive container pages compress in memory instead of hitting disk:

   ```bash
   sudo apt-get update && sudo apt-get install -y systemd-zram-generator
   sudo tee /etc/systemd/zram-generator.conf > /dev/null <<'EOF'
   [zram0]
   zram-size = ram / 2
   compression-algorithm = zstd
   swap-priority = 100
   EOF
   sudo systemctl daemon-reload
   sudo systemctl start systemd-zram-setup@zram0.service
   ```

3. **Keep swappiness conservative** (`vm.swappiness=15` when using disk swap only, or `60` when `zram0` is active at `pri=100`):

   ```bash
   sudo sysctl -w vm.swappiness=15
   ```

Verify active swap priority order with `cat /proc/swaps` (`zram0` priority `100` ahead of `/swapfile`).

## 3. Auxiliary Container Isolation

Avoid scheduling unrelated periodic polling containers (for example `auto_agent_prod`) on the same 1 GB host if physical RAM pressure pushes DeepPace containers into disk swap. Monitor per-container memory and swap usage:

```bash
docker stats --no-stream
cat /proc/pressure/memory /proc/pressure/io
```

## 4. Verifying Request & Upstream Latency

[`nginx/nginx.conf`](../nginx/nginx.conf) logs total request time (`rt`) and upstream durations (`uct`, `uht`, `urt`) for every request:

```bash
docker compose -f docker-compose.1gb.yml logs --tail=50 nginx
```

Compare `rt=` against `urt=` to distinguish backend/database processing delays from client or inter-continental network latency.
