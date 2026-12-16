#!/bin/sh
# Stepped load against the production-shaped stack (make prod-up). One JSON line per step;
# README.md records the numbers and the hardware. Order matters: searches above capacity
# leave a queue behind, so the stream timing runs first and the overload step last.
set -eu
cd "$(dirname "$0")"
BASE=${BASE:-https://localhost}
# The local edge's certificate comes from its own CA.
case "$BASE" in https://localhost*) export NODE_TLS_REJECT_UNAUTHORIZED=0 ;; esac
# k6 joins the TLS edge's network namespace: https://localhost is the edge, as for a browser.
K6="docker run --rm -i --network container:tarifkern-prod-edge-1 -v $PWD:/scripts:ro grafana/k6:${K6_VERSION:-1.4.2}"
DURATION=${DURATION:-30}

for rate in ${STREAM_RATES:-5 10 20 30 40}; do
  node ../load/stream_timing.mjs RATE="$rate" DURATION="$DURATION" BASE="$BASE"
  sleep 5
done
for rate in ${BIND_RATES:-15 40 80}; do
  $K6 run -q -e RATE="$rate" -e DURATION="${DURATION}s" /scripts/bind.js
  sleep 5
done
for rate in ${ACCEPT_RATES:-250}; do
  $K6 run -q -e RATE="$rate" -e DURATION="${DURATION}s" /scripts/quote_search.js
done
