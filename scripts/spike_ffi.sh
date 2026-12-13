#!/usr/bin/env bash
# Spike for ADR 0002: does FFI preload work inside FrankenPHP worker threads?
# Binds libc's abs() through ffi.preload and calls it from 8 worker threads
# under concurrent load. Prints a verdict; never part of `make verify`.
set -uo pipefail
cd "$(dirname "$0")/spike_ffi"
name=tarifkern-ffi-spike
docker rm -f $name >/dev/null 2>&1
docker run -d --name $name -v "$PWD:/spike:ro" \
  -v "$PWD/zzz-spike.ini:/usr/local/etc/php/conf.d/zzz-spike.ini:ro" \
  tarifkern-backend:dev frankenphp run --config /spike/Caddyfile >/dev/null
trap 'docker rm -f $name >/dev/null 2>&1' EXIT
for _ in $(seq 1 20); do docker exec $name curl -fsS -o /dev/null http://localhost/ 2>/dev/null && break; sleep 0.5; done

total=2000
results=$(docker exec $name sh -c "seq $total | xargs -P 16 -I{} curl -s http://localhost/" 2>&1)
ok=$(printf '%s' "$results" | grep -o 'ok' | wc -l | tr -d ' ')
errors=$(printf '%s' "$results" | grep -o "error: [A-Za-z\\]*: [A-Za-z ']*" | sort | uniq -c | head -3)
echo "PHP $(docker exec $name php -r 'echo PHP_VERSION, PHP_ZTS ? " ZTS" : " NTS";'), $(docker exec $name frankenphp version | head -1)"
echo "requests: $total  ok: $ok"
[ -n "$errors" ] && echo "errors: $errors"
docker logs $name 2>&1 | grep -iE 'ffi|segfault|signal|panic' | head -5
if [ "$ok" -eq "$total" ]; then echo "VERDICT: FFI preload works under worker mode (8 threads, $total concurrent requests)."; else echo "VERDICT: FFI preload is NOT reliable under worker mode."; exit 1; fi
