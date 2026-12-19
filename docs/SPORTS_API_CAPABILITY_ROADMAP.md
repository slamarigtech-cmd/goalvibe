# GoalVibe Sports API Capability Roadmap

This roadmap uses the public SportAPI.ai documentation as a capability reference. It does not copy SportAPI code, branding, data or API responses. GoalVibe must expose its own versioned, provider-neutral contract and only advertise fields that a configured source actually supplies.

## Capability groups

### Football
- Fixtures by date, competition, season, team and status.
- Live scores, match clock, half-time/full-time and extra-time/penalty status.
- Results and historical fixtures.
- Match events: goals, assists, cards and substitutions.
- Starting lineups, benches and formations when supplied.
- Team match statistics and player match statistics when supplied.
- League standings, recent form and competition metadata.
- Teams, squads, player profiles, season statistics and transfers where licensed.
- Top scorers, assists and disciplinary leaderboards.
- Head-to-head history.
- Coverage metadata per competition and data field.

### Other sports
Use sport-specific schemas rather than forcing every sport into a football fixture shape.
- Basketball: fixtures, live scores, periods, box scores, team/player stats, standings and leaders.
- Ice hockey: fixtures, live scores, periods, standings, team/player stats and play-by-play where supported.
- Add tennis, rugby, cricket, baseball and other sports only after a provider adapter, normalized contract, tests and UI exist.

### Developer platform
- API keys with scopes, expiry, rotation and immediate revocation.
- Per-client daily/monthly quotas, usage history and rate-limit response headers.
- Versioned REST endpoints and OpenAPI 3.1 specification.
- Postman collection and generated TypeScript/Dart examples.
- ETag/If-None-Match support for cacheable GET endpoints.
- WebSocket live score channel with per-match and all-live subscriptions.
- Provider attribution, data freshness and coverage metadata.
- Webhook delivery with HMAC signatures, retries and idempotency (future phase).
- Usage dashboard, latency/error analytics and request logs with secrets redacted.

## Suggested normalized endpoint contract

Base path for the future versioned API: `/api/v1`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/sports` | Supported sports and capability list |
| GET | `/competitions` | Competitions, seasons and coverage metadata |
| GET | `/fixtures?date=YYYY-MM-DD` | Fixtures and results by date |
| GET | `/fixtures/live` | Live fixtures |
| GET | `/fixtures/:id` | Match details |
| GET | `/fixtures/:id/events` | Match timeline |
| GET | `/fixtures/:id/lineups` | Lineups and formations |
| GET | `/fixtures/:id/statistics` | Team and player statistics |
| GET | `/competitions/:id/standings` | League table |
| GET | `/competitions/:id/top-scorers` | Scoring leaderboard |
| GET | `/teams/:id` | Team profile and squad |
| GET | `/players/:id` | Player profile and season statistics |
| GET | `/teams/:home/head-to-head/:away` | Head-to-head history |
| GET | `/account/usage` | API client usage and quota |
| GET | `/account/keys` | Current client's key metadata (never return secret again) |

These are target contract paths, not a statement that all routes are already deployed.

## Real-time transport

Target WebSocket endpoint: `wss://<api-host>/api/v1/stream`.
- Authenticate using a short-lived stream token or secure handshake; do not put long-lived API secrets in URLs.
- Subscribe/unsubscribe to a fixture or all live fixtures.
- Send heartbeat/ping and reconnect with bounded exponential backoff.
- Include event ID, fixture ID, sequence/version, timestamp and provider source.
- Deduplicate repeated events and handle reconnect gaps by fetching the fixture REST resource.
- Publish freshness and delivery-lag metrics; do not promise a latency SLA without measurement.

## Provider and data-quality rules

- Keep SportScore as the configured primary football source where its terms and availability permit.
- Retain ESPN, football-data.org, TheSportsDB and SportAPI.ai as fallback/supplemental adapters according to each adapter's supported capabilities and licensing.
- Never assume a provider supports every endpoint or competition.
- Route by sport + capability + competition coverage, not simply by provider priority.
- Normalize provider IDs through stable internal IDs and preserve source IDs for traceability.
- Record `source`, `updated_at`, `data_status` and optional `coverage` metadata.
- Apply cache TTLs based on volatility; use conditional requests when providers support them.
- Handle 429 with provider-specific cooldowns and retry-after; do not retry aggressively.
- Do not fabricate possession, xG, odds, player photos, lineups or stats when the source does not supply them.
- Respect source licensing, attribution and redistribution restrictions.

## Delivery sequence

1. Publish and validate OpenAPI 3.1 contract for currently supported routes.
2. Implement competition coverage and data freshness metadata.
3. Add fixtures/date, fixture detail, events, standings and team/player endpoints.
4. Add per-client API keys, scopes, rate limits and usage accounting.
5. Add ETag caching and WebSocket streaming with reconnect tests.
6. Add basketball and hockey normalized adapters and pages.
7. Add leaderboards, head-to-head, squads and deeper statistics as provider coverage allows.
8. Add signed webhooks and generated SDKs.

## Release gates

A capability is complete only after backend adapter + normalized schema + route + permission + tests + documentation + UI + production monitoring are present. The web dashboard must distinguish live, read-only, unavailable and planned features. Do not mark roadmap items as active until they pass integration tests against the real provider and production deployment.
