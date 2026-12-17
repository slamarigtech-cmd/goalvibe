'use strict';

const { Redis } = require('@upstash/redis');

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

const redis = url && token
  ? new Redis({ url, token, retry: { retries: 1, backoff: (attempt) => Math.min(attempt * 100, 500) } })
  : null;

if (!redis) {
  console.warn('[cache] Upstash credentials missing; process-memory cache fallback enabled.');
}

module.exports = { redis };
