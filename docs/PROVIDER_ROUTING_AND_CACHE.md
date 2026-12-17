# GoalVibe provider routing and cache

## Automatic provider selection

The live football endpoint uses sequential failover. It tries the first enabled provider, accepts the first usable response, and stops so a free account is not charged/requested unnecessarily:

1. SportScore — primary live football feed.
2. ESPN — broad free scoreboard fallback.
3. SportAPI.ai — enabled when `SPORTAPI_KEY` is set.
4. API-Football — enabled when `API_FOOTBALL_KEY` is set.
5. Highlightly — enabled when `HIGHLIGHTLY_API_KEY` is set.
6. AllSportsAPI — enabled when `ALLSPORTS_API_KEY` is set.

WorldCup26 is intentionally not in automatic routing yet: it is tournament-specific, requires its own JWT, and its endpoint/response mapping still needs validation against a real account response. Do not treat it as a working fallback until that test passes. FreeFootballAPI remains excluded until it provides a public endpoint and credentials.

The `/providers/status` endpoint exposes provider configuration, category compatibility, and active cooldowns. Categories are capability hints: a provider is not called for a category unless the backend has an implemented adapter for that endpoint.

## Failover and quota protection

- 429 responses use the provider's `Retry-After` value when available; otherwise the provider is paused for 15 minutes.
- 401/403 responses pause that provider for one hour.
- 400/404 responses pause that provider for six hours to avoid repeating unsupported requests.
- Network and server errors pause that provider for 30 seconds.
- Requests arriving together share one live-feed refresh (single-flight).
- A provider with no usable data is skipped and the next compatible provider is tried.

Cooldowns are process-local and reset when the Render instance restarts. Persistent quota accounting would require a shared Redis counter; the shared response cache itself is persistent when Redis is configured.

## Cache policy

All GET endpoints except health and provider status use the shared cache. Suggested TTLs:

| Data category | Fresh TTL | Stale fallback |
|---|---:|---:|
| Live scores | 10 seconds | 120 seconds |
| Match events, lineups, statistics | 15 seconds | 180 seconds |
| Fixtures | 60 seconds | 12 minutes |
| Standings | 15 minutes | 3 hours |
| Team/player profiles | 6 hours | 6 hours |
| News/highlights | 10 minutes | 2 hours |

Stale responses are served only when an endpoint returns a server error. They are not treated as fresh data.

## Enable persistent cache on Render

The code supports Upstash Redis REST. Add these two secrets to the Render service environment:

- `UPSTASH_REDIS_REST_URL` — the database REST URL.
- `UPSTASH_REDIS_REST_TOKEN` — the REST token.

After adding both, redeploy the service. If they are absent, caching falls back to process memory and is lost when Render restarts or spins down the free service. Render Free web services have ephemeral filesystems, so local JSON/SQLite files are not a reliable persistent cache.

## Provider secrets

Configure only the providers you have valid credentials for:

- `HIGHLIGHTLY_API_KEY`
- `ALLSPORTS_API_KEY`
- `SPORTAPI_KEY`
- `API_FOOTBALL_KEY`
- `WORLDCUP26_TOKEN` (reserved for a future validated World Cup 2026 adapter; not used in automatic routing yet)

Never put provider keys in the Flutter app. Keep them in Render environment secrets.
