-- Circuit breaker per carrier. One script so every decision is atomic.
-- KEYS[1] failure times (sorted set)   KEYS[2] open-until (ms)   KEYS[3] half-open probe marker
-- ARGV[1] op: allow | ok | fail        ARGV[2] now (ms)          ARGV[3] window (ms)
-- ARGV[4] failures that open it        ARGV[5] open time (ms)    ARGV[6] unique id of this call
local op, now = ARGV[1], tonumber(ARGV[2])
local window, threshold, open_ms = tonumber(ARGV[3]), tonumber(ARGV[4]), tonumber(ARGV[5])

if op == 'allow' then
  local open_until = tonumber(redis.call('GET', KEYS[2]) or '0')
  if open_until == 0 then return 'closed' end
  if now < open_until then return 'open' end
  -- Open time is over: let exactly one probe through.
  if redis.call('SET', KEYS[3], '1', 'NX', 'PX', open_ms) then return 'half_open' end
  return 'open'
end

if op == 'ok' then
  redis.call('DEL', KEYS[1], KEYS[2], KEYS[3])
  return 'closed'
end

local was_open = redis.call('EXISTS', KEYS[2]) == 1
redis.call('ZADD', KEYS[1], now, ARGV[6])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
redis.call('PEXPIRE', KEYS[1], window)
if was_open or redis.call('ZCARD', KEYS[1]) >= threshold then
  redis.call('SET', KEYS[2], now + open_ms, 'PX', open_ms * 10)
  redis.call('DEL', KEYS[3])
  return 'open'
end
return 'closed'
