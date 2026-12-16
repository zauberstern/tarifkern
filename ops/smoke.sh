#!/usr/bin/env bash
# The live check after every deploy (ops/deploy.sh), also run by hand. Exit 0 only if:
# the API is alive over HTTPS within 90 s (a first deploy waits for its certificate; every
# later check has 10 s); the page carries its Content-Security-Policy; the house model loads;
# the Mercure hub opens a stream through the edge at once; and a quote search for
# 60311 (the README walkthrough's household) reaches quote_complete with at least one
# quote within 10 s.
#   ops/smoke.sh https://89-167-59-30.sslip.io
#   ops/smoke.sh https://localhost          (Caddy's internal CA: certificate not checked)
set -euo pipefail

origin=${1:?usage: ops/smoke.sh <origin>, e.g. https://localhost}
origin=${origin%/}
curl_opts=(--silent --show-error --max-time 10)
case "$origin" in
  https://localhost | https://localhost:*) curl_opts+=(--insecure) ;;
esac

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
jar="$work/cookies"

fail() { echo "smoke: FAIL $*" >&2; exit 1; }
ok() { echo "smoke: ok   $*"; }

# On a first deploy the edge asks Let's Encrypt for the certificate only once it has
# started: until it arrives, the TLS handshake fails. Ask again for up to 90 s.
tls_wait=${SMOKE_TLS_WAIT:-90}
deadline=$((SECONDS + tls_wait))
until status=$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "$origin/api/v1/health/live" 2>/dev/null) && [ "$status" = 200 ]; do
  [ "$SECONDS" -lt "$deadline" ] || fail "GET /api/v1/health/live answered ${status:-000} for ${tls_wait} s"
  sleep 3
done
ok "GET /api/v1/health/live 200"

status=$(curl "${curl_opts[@]}" -D "$work/home.headers" -o /dev/null -w '%{http_code}' "$origin/") || status=000
[ "$status" = 200 ] || fail "GET / answered $status"
grep -qi '^content-security-policy:' "$work/home.headers" || fail "GET / has no Content-Security-Policy"
ok "GET / 200 with Content-Security-Policy"

status=$(curl "${curl_opts[@]}" -o /dev/null -w '%{http_code}' "$origin/house/furniture.glb") || status=000
[ "$status" = 200 ] || fail "GET /house/furniture.glb answered $status"
ok "GET /house/furniture.glb 200"

risk='{"line":"hausrat","plz":"60311","area":60,"sum":3900000,"deductible":0,"claims":0,"elementar":false,"variant":""}'
status=$(curl "${curl_opts[@]}" -c "$jar" -o "$work/search.json" -w '%{http_code}' \
  -H 'Content-Type: application/json' --data "$risk" "$origin/api/v1/quotes/searches") || status=000
case "$status" in 200 | 202) ;; *) fail "POST /api/v1/quotes/searches answered $status" ;; esac
# A string field of the JSON answer, with JSON's escaped slashes undone.
field() { sed -n "s/.*\"$1\":\"\\([^\"]*\\)\".*/\\1/p" "$work/search.json" | sed 's#\\/#/#g'; }
events_url=$(field eventsUrl)
hub=$(field hub)
topic=$(field topic)
[ -n "$events_url" ] && [ -n "$hub" ] && [ -n "$topic" ] || fail "the search answer lacks eventsUrl, hub or topic"
ok "POST /api/v1/quotes/searches $status"

# The hub must answer a subscription with its headers at once (nothing buffered at the
# edge). The cookie from the search authorises exactly this topic.
encoded_topic=$(printf '%s' "$topic" | sed -e 's/%/%25/g' -e 's/:/%3A/g' -e 's#/#%2F#g' -e 's/?/%3F/g' -e 's/=/%3D/g' -e 's/&/%26/g')
curl "${curl_opts[@]}" --max-time 3 -b "$jar" -N -D "$work/hub.headers" -o /dev/null \
  "$origin$hub?match=$encoded_topic" 2>/dev/null || true
hub_status=$(head -n 1 "$work/hub.headers" 2>/dev/null | tr -d '\r' || true)
[[ "$hub_status" == *" 200"* ]] || fail "the Mercure hub did not open a stream (${hub_status:-no answer})"
grep -qi '^content-type: text/event-stream' "$work/hub.headers" || fail "the Mercure hub did not answer with text/event-stream"
ok "Mercure hub streams through the edge"

deadline=$((SECONDS + 10))
while :; do
  curl "${curl_opts[@]}" -o "$work/events.json" "$origin$events_url" || true
  if grep -q '"complete":true' "$work/events.json" 2>/dev/null; then break; fi
  [ "$SECONDS" -lt "$deadline" ] || fail "no quote_complete within 10 s"
  sleep 0.25
done
grep -q '"type":"quote_complete"' "$work/events.json" || fail "the event log is complete but has no quote_complete"
quotes=$(grep -o '"type":"quote"' "$work/events.json" | wc -l | tr -d ' ')
[ "$quotes" -ge 1 ] || fail "quote_complete without a single quote"
ok "search for 60311 complete with $quotes quotes"

echo "smoke: all checks passed for $origin"
