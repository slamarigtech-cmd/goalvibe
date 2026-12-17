'use strict';

const { Redis } = require('@upstash/redis');

// Normalize accidental surrounding quotes and whitespace in Render env values.
function cleanEnv(value) {
  return String(value || '').trim().replace(/^["']|["']$/g, '');
}

const url = cleanEnv(process.env.UPSTASH_REDIS_REST_URL).replace(/\/$/, '');
const token = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
const configured = Boolean(url && token);

const redis = configured
  ? new Redis({
      url,
      token,
      retry: { retries: 1, backoff: (attempt) => Math.min(attempt * 100, 500) },
    })
  : null;

if (!configured) {
  console.warn('[cache] Upstash credentials missing; process-memory cache fallback enabled.');
}

module.exports = { redis, isConfigured: () => configured };
