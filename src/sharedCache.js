'use strict';

// Shared Redis REST cache (Upstash-compatible) with process-memory fallback.
// Cache keys contain only public football data; provider credentials are never stored.
const { redis, isConfigured } = require('./redis');
const memory = new Map();
const staleMemory = new Map();
const inFlight = new Map();
const redisConfigured = isConfigured();

async function getHealth() {
  if (!redisConfigured || !redis) {
    return { configured: false, redisReachable: false, redisStatus: 'not_configured', memoryKeys: memory.size };
  }
  try {
    const result = await redis.ping();
    const reachable = String(result).toUpperCase() === 'PONG';
    return {
      configured: true,
      redisReachable: reachable,
      redisStatus: reachable ? 'connected' : 'unexpected_ping_response',
      memoryKeys: memory.size,
    };
  } catch (error) {
    console.warn('[cache] Redis health check failed:', error.message);
    return {
      configured: true,
      redisReachable: false,
      redisStatus: 'unreachable',
      memoryKeys: memory.size,
    };
  }
}

function validKey(key) { return /^[a-zA-Z0-9:_-]{1,180}$/.test(key); }
function decodeCached(raw) {
  if (raw == null) return null;
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return raw; }
}
async function redisCommand(parts) {
  if (!redis || !redisConfigured) return null;
  const [command, ...args] = parts;
  if (command === 'GET') return redis.get(args[0]);
  if (command === 'SET') {
    const ttlIndex = args.indexOf('EX');
    const options = ttlIndex >= 0 ? { ex: Number(args[ttlIndex + 1]) } : {};
    return redis.set(args[0], args[1], options);
  }
  throw new Error(`Unsupported Redis command: ${command}`);
}
async function get(key) {
  const local = memory.get(key);
  if (local && local.expiresAt > Date.now()) return local.value;
  if (local) memory.delete(key);
  if (!validKey(key) || !redisConfigured) return null;
  try {
    const raw = await redisCommand(['GET', key]);
    if (!raw) return null;
    const value = decodeCached(raw);
    memory.set(key, { value, expiresAt: Date.now() + 10000 });
    return value;
  } catch (error) {
    console.warn('[cache] Redis read failed; using process-memory cache:', error.message);
    return null;
  }
}
async function set(key, value, ttlSeconds = 30, staleSeconds = 0) {
  const serialized = JSON.stringify(value);
  memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  if (staleSeconds > 0) staleMemory.set(key, { value, expiresAt: Date.now() + staleSeconds * 1000 });
  if (!validKey(key) || !redisConfigured) return false;
  try {
    await redisCommand(['SET', key, serialized, 'EX', String(Math.max(1, ttlSeconds))]);
    if (staleSeconds > 0) {
      await redisCommand(['SET', `${key}:stale`, serialized, 'EX', String(Math.max(ttlSeconds, staleSeconds))]);
    }
    return true;
  } catch (error) {
    console.warn('[cache] Redis write failed; process-memory cache remains active:', error.message);
    return false;
  }
}
async function getStale(key) {
  if (!validKey(key)) return null;
  if (redisConfigured) {
    try {
      const raw = await redisCommand(['GET', `${key}:stale`]);
      if (raw) return decodeCached(raw);
    } catch (error) {
      console.warn('[cache] Redis stale read failed:', error.message);
    }
  }
  const local = staleMemory.get(key);
  if (local && local.expiresAt > Date.now()) return local.value;
  if (local) staleMemory.delete(key);
  return null;
}
async function increment(key, ttlSeconds = 86400) {\n  if (!validKey(key) || !redisConfigured || !redis) return null;\n  try {\n    const value = await redis.incr(key);\n    if (value === 1) await redis.expire(key, Math.max(1, ttlSeconds));\n    return Number(value);\n  } catch (error) {\n    console.warn('[cache] Redis increment failed:', error.message);\n    return null;\n  }\n}\nasync function singleFlight(key, loader) {
  if (inFlight.has(key)) return inFlight.get(key);
  const promise = Promise.resolve().then(loader).finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}
module.exports = { get, set, getStale, increment, singleFlight, getHealth, isSharedConfigured: () => redisConfigured };
