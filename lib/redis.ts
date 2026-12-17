import { Redis } from "@upstash/redis";

/**
 * Shared Upstash Redis client for TypeScript modules.
 * Returns null when credentials are absent so local development can use fallbacks.
 */
const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

export const redis =
  url && token
    ? new Redis({
        url,
        token,
        retry: {
          retries: 1,
          backoff: (attempt) => Math.min(attempt * 100, 500),
        },
      })
    : null;
