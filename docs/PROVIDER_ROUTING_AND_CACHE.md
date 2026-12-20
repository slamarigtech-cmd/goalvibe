# GoalVibe provider routing and cache

## Admin provider selection

The admin can select either:
- **Single provider:** one source is queried for every compatible request.
- **Multi-provider:** one primary source plus up to two ordered backups.

Only providers selected in the admin are eligible for requests. In multi-provider mode, GoalVibe tries the primary first, then backups in order when a provider is unsupported for the requested sport/resource, returns an empty response, or fails. It stops at the first usable response to protect free-tier quotas. Provider credentials remain on the server.

Available feed providers include SportScore, SportAPI.ai, ESPN, API-Football, Football-Data.org, TheSportsDB, Highlightly and AllSportsAPI. The catalogue reports supported sports/resources and whether required credentials are configured. Selecting a provider does not create or configure its credentials.

## SportScore match identifiers

GoalVibe assigns stable numeric fixture IDs for its own unified fixture model. SportScore's match-detail API expects the provider's original match ID or slug, not GoalVibe's synthetic ID. The backend resolves a GoalVibe fixture ID against the dated SportScore fixture feed before requesting match details. Match details expose events, lineups, statistics and tracker data when SportScore provides them.

SportScore's public REST endpoints are documented at https://sportscore.com/developers/. Football fixtures for a calendar day use /api/v1/fixtures/; match details use /api/widget/match/. Keep the visible Powered by SportScore dofollow attribution on pages using its data.

## Failover and quota protection

- Requests use only the primary and backups saved by the administrator.
- Unsupported provider capabilities are skipped without querying unselected providers.
- Empty or malformed data does not replace usable cached data.
- Requests for the same provider order, sport, resource and parameters share one in-flight refresh.
- Live data has a short freshness window; historical/reference data uses longer TTLs.
- Stale cache is returned only when all selected providers fail or return no usable data.
- Provider selection changes produce a different cache key, so old-source responses are not served as current-source data.

## Cache policy

| Data category | Fresh TTL | Stale fallback |
|---|---:|---:|
| Live scores / tracker | 8–20 seconds | 5 minutes |
| Match events and statistics | 12–20 seconds | 2 minutes |
| Lineups | 60 seconds | 6 minutes |
| Fixtures | 5 minutes | 30 minutes |
| Standings / top scorers | 15 minutes | 90 minutes |
| Team/player profiles | 6 hours | 36 hours |

## Persistent cache on Render

The code supports Upstash Redis REST. Add these two secrets to the Render service environment:

- UPSTASH_REDIS_REST_URL — the database REST URL.
- UPSTASH_REDIS_REST_TOKEN — the REST token.

After adding both, redeploy the service. Without Redis, the cache falls back to process memory and is lost when Render restarts or spins down. Render Free web services have ephemeral filesystems, so local JSON/SQLite files are not a reliable persistent cache.

## Provider secrets

Configure only the providers you intend to select and have valid credentials for:

- HIGHLIGHTLY_API_KEY
- ALLSPORTS_API_KEY
- SPORTAPI_KEY
- API_FOOTBALL_KEY
- FOOTBALL_DATA_API_KEY

Never put provider keys in the Flutter app or admin dashboard. Keep them in Render environment secrets.