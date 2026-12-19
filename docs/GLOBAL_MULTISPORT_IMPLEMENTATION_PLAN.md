# GoalVibe Global Multi-Sport Website — Implementation Plan

**Repository:** https://github.com/slamarigtech-cmd/goalvibe  
**Target public website:** https://goalvibe.com.ng  
**Target admin hostname:** https://admin.goalvibe.com.ng (proposed)  
**Admin account email:** info@slamari.com.ng  
**Backend:** existing Node.js 22 / Express service  
**Delivery strategy:** extend this repository; preserve the Flutter application and existing working provider integrations.

> The admin email is an account identity, not a DNS hostname. This plan treats `info@slamari.com.ng` as the initial administrator login and proposes `admin.goalvibe.com.ng` as the admin website. Confirm that DNS hostname before production setup.

## 1. Audit baseline

The public `main` branch was inspected at source level. It contains a Node.js/Express backend, provider adapters and routing, custom authentication, Upstash cache support, static admin/user/API documentation pages, and Render configuration.

Notable existing files:
- `src/index.js`: Express application, API routes, middleware and provider orchestration.
- `src/authService.js`: custom JWT authentication and password hashing.
- `src/providerConfig.js`: provider enablement and priority configuration.
- `src/providerFailover.js`: API-Football rate-limit cooldown.
- `src/providerMerge.js`, `src/sportsFeed.js`: event normalization/merging.
- `src/sportScoreService.js`, `src/sportApiService.js`, `src/espnService.js`, `src/footballProviderAdapters.js`: current data adapters.
- `src/sharedCache.js`, `src/redis.js`: Upstash Redis and process-memory fallback.
- `src/fcmWatcher.js`: Firebase notification watcher.
- `public/admin.html`, `public/user.html`, `public/docs.html`: existing static pages.
- `render.yaml`: current Render Node service declaration.

Repository gaps observed:
1. No complete public sports website application was present in the inspected root.
2. No PostgreSQL/Prisma persistence layer was found in the inspected files.
3. Current canonical event normalization and adapter coverage are football-centric; ESPN has multi-sport scoreboard support but not a complete multi-sport domain model.
4. Auth and provider configuration can rely on cache-backed/process-memory storage; a durable database is needed.
5. Current `package.json` has no test/lint scripts and the repository has no declared licence.
6. README/project overview contain Flutter starter/older football-only wording and should be corrected.
7. Existing static admin page manages provider order/toggles and plans, but is not a complete operational CMS.

This is a source inspection, not a successful build, runtime test, live provider verification, security penetration test or production deployment. Those checks are required before release.

## 2. Product scope

### Public website
- Multi-sport home page with live, upcoming and completed events.
- Sport switcher, date navigation, country/competition filters.
- Match centre with score, status, timeline, statistics and available lineups.
- Competition pages: overview, fixtures, results, standings, top performers.
- Team and athlete profiles, recent results and schedules.
- Search across sports, competitions, teams, athletes and events.
- User accounts, favourites and notification preferences.
- News/editorial pages, SEO metadata, sitemap and structured data.
- Responsive desktop, tablet and mobile layouts; accessible keyboard navigation.

### Admin dashboard
- Overview: live event counts, ingestion freshness, API health, error rates.
- Provider registry: credentials status (never reveal secret values), sport/category capabilities, priority, enable/disable, quota and cooldown.
- Sport/competition/country catalogue management.
- Team/athlete mapping and duplicate resolution.
- Match/event data inspection and audited manual corrections.
- User, role and session management.
- Notification templates and delivery logs.
- News/content management and SEO fields.
- API key management, rate limits, usage and audit logs.
- Feature flags, maintenance mode and system settings.

Roles: Owner, Administrator, Sports Editor, Data Operator, Support and Read-only Analyst. Apply least privilege and record every privileged mutation.

## 3. Target architecture

Use a monorepo while retaining the existing backend as the first migration target:

- Public web: Next.js App Router, React, TypeScript, Tailwind CSS.
- Admin: Next.js protected route group in the same web app, separately hosted/routed at admin hostname.
- API: existing Node.js 22 / Express service, progressively modularized.
- Persistence: PostgreSQL with Prisma migrations.
- Cache and queues: Upstash Redis initially; BullMQ-compatible queue workers where supported.
- Real-time: Socket.IO rooms by sport, competition and event.
- Ingestion: independent worker process; provider polling/webhooks; idempotent upserts.
- Observability: structured logs, health/readiness endpoints, provider metrics and error tracking.
- Mobile: existing Flutter app continues to consume versioned API contracts.

Do not rewrite the current `src/index.js` in one pass. Extract modules behind existing routes, add regression tests, then migrate route groups incrementally.

## 4. Proposed repository structure

```text
goalvibe/
├── apps/
│   ├── web/
│   │   ├── src/app/
│   │   │   ├── (public)/page.tsx
│   │   │   ├── live/page.tsx
│   │   │   ├── sports/[sport]/page.tsx
│   │   │   ├── event/[id]/page.tsx
│   │   │   ├── competitions/[slug]/page.tsx
│   │   │   ├── teams/[slug]/page.tsx
│   │   │   ├── athletes/[slug]/page.tsx
│   │   │   ├── search/page.tsx
│   │   │   └── admin/
│   │   │       ├── login/page.tsx
│   │   │       ├── layout.tsx
│   │   │       ├── page.tsx
│   │   │       ├── providers/page.tsx
│   │   │       ├── competitions/page.tsx
│   │   │       ├── events/page.tsx
│   │   │       ├── users/page.tsx
│   │   │       ├── content/page.tsx
│   │   │       └── settings/page.tsx
│   │   ├── src/components/
│   │   ├── src/lib/api/
│   │   └── public/
│   └── worker/
│       └── src/{jobs,processors,schedulers}/
├── src/
│   ├── app.js
│   ├── config/
│   ├── middleware/
│   ├── modules/
│   │   ├── auth/
│   │   ├── sports/
│   │   ├── competitions/
│   │   ├── events/
│   │   ├── teams/
│   │   ├── athletes/
│   │   ├── statistics/
│   │   ├── providers/
│   │   ├── users/
│   │   ├── notifications/
│   │   ├── content/
│   │   └── admin/
│   ├── providers/
│   │   ├── contracts/
│   │   ├── football/
│   │   ├── basketball/
│   │   ├── tennis/
│   │   ├── cricket/
│   │   ├── baseball/
│   │   ├── hockey/
│   │   └── other/
│   ├── realtime/
│   └── utils/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── packages/
│   ├── api-contracts/
│   ├── shared-types/
│   └── provider-sdk/
├── tests/
│   ├── unit/
│   ├── integration/
│   └── contract/
├── docs/
├── .github/workflows/
├── package.json
├── render.yaml
└── README.md
```

The proposed web app and worker folders are additions, not claims that these folders already exist.

## 5. Data model

Use provider-independent internal IDs and keep external IDs in mapping tables.

Core entities:
- Sport, Country, Competition, Season, Stage, Venue.
- Team/Club, Athlete/Player, TeamRoster, TeamCompetitionMembership.
- Event/Match, Participant, EventScore, Period/Set/Innings.
- EventStatus, EventIncident, Lineup, Formation.
- StatisticDefinition, EventStatistic, AthleteStatistic, TeamStatistic.
- Standing, Ranking, Bracket, FixtureRound.
- Provider, ProviderCapability, ProviderCredentialReference, ProviderEventMapping.
- IngestionRun, ProviderRequestMetric, DataCorrectionAudit.
- User, Role, Permission, ApiKey, Session, Favourite, NotificationSubscription.
- Article, MediaAsset, Advertisement, SiteSetting, AdminAuditLog.

Sport-specific tables/JSON schemas must model the scoring format correctly. Do not force tennis sets, cricket innings, basketball quarters, F1 laps and football goals into one generic score field. Use a shared event envelope plus sport-specific detail/period/statistic models.

Use unique constraints on (provider, external_id), idempotent ingestion, UTC timestamps, provider provenance and explicit data freshness timestamps.

## 6. Provider and multi-sport integration strategy

Preserve current football adapters:
- SportScore: current primary football integration; validate its permitted use, endpoint stability, attribution and data rights.
- ESPN: secondary/fallback where a specific sport/league feed is implemented; do not assume universal coverage.
- SportAPI.ai: retain as a configured fallback only for implemented and verified categories.
- API-Football / football-data.org: football-specific adapters with quota-aware failover.
- TheSportsDB: supplementary metadata and catalogue enrichment; not a guaranteed live feed.
- Highlightly and AllSportsAPI: retain only after credentials, coverage, response mappings and commercial terms are verified.

Add provider adapters by sport only after a real account response and terms review:
- Basketball: dedicated basketball data provider.
- Tennis: tennis fixtures, draw, live score and ranking provider.
- Cricket: cricket match, innings and player statistics provider.
- Baseball: league, inning, box-score and player-stat provider.
- Ice hockey: league, period and player-stat provider.
- F1/motorsport: sessions, timing, classification and standings provider.
- Rugby, volleyball, handball and other sports: separate capability adapters.

Provider contract:
```ts
interface SportsProvider {
  id: string;
  capabilities(): ProviderCapability[];
  healthCheck(): Promise<ProviderHealth>;
  getLiveEvents(query: LiveQuery): Promise<NormalizedEvent[]>;
  getFixtures(query: FixtureQuery): Promise<NormalizedEvent[]>;
  getEventDetails(id: string): Promise<NormalizedEventDetails | null>;
  getStandings?(query: StandingQuery): Promise<Standing[]>;
  getStatistics?(id: string): Promise<SportStatistics | null>;
}
```

Routing rules:
1. Select providers by sport + competition + requested data capability.
2. Check credentials/configuration and provider health before calling.
3. Respect provider quotas and Retry-After; use exponential backoff with jitter.
4. Use single-flight request coalescing and cache by canonical query.
5. Normalize responses, map IDs and reject malformed/placeholders.
6. Deduplicate events by provider mapping and corroborating event identity.
7. Persist source, fetched_at, updated_at and confidence/provenance.
8. Fail over only to a provider that supports that exact sport and endpoint.
9. Do not fabricate missing stats or mark stale data as live.
10. Show data-source/freshness status in admin monitoring.

Coverage must be represented honestly as supported / partial / unavailable per sport, country, competition and data type. "Worldwide all sports" is a product target, not a promise until feed rights and coverage are verified.

## 7. REST API contract

Version all endpoints under `/api/v1`. Public read endpoints should be read-only, cached and rate-limited; do not require a user JWT for ordinary public score pages. Admin and user mutations require authentication and authorization.

Public:
- `GET /sports`
- `GET /countries?sport=`
- `GET /competitions?sport=&country=&season=`
- `GET /events/live?sport=&competition=&date=`
- `GET /events/fixtures?sport=&from=&to=`
- `GET /events/results?sport=&from=&to=`
- `GET /events/:eventId`
- `GET /events/:eventId/statistics`
- `GET /events/:eventId/incidents`
- `GET /events/:eventId/lineups`
- `GET /competitions/:id/standings?season=`
- `GET /teams/:id`, `GET /teams/:id/events`
- `GET /athletes/:id`, `GET /athletes/:id/statistics`
- `GET /search?q=`
- `GET /health`, `GET /ready`

Authenticated user:
- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `POST /auth/refresh`
- `GET /me`
- `GET/POST/DELETE /me/favourites`
- `GET/PUT /me/notification-preferences`

Admin:
- `GET /admin/overview`
- `GET/POST/PATCH /admin/providers`
- `GET/POST/PATCH /admin/sports`
- `GET/POST/PATCH /admin/competitions`
- `GET/POST/PATCH /admin/events`
- `GET/POST/PATCH /admin/teams`
- `GET/POST/PATCH /admin/athletes`
- `GET /admin/ingestion-runs`
- `GET /admin/provider-metrics`
- `GET /admin/users`
- `GET /admin/audit-logs`
- `GET/POST/PATCH /admin/content`
- `GET/PATCH /admin/settings`

Publish OpenAPI 3 documentation at `/docs`; generate typed TypeScript and Dart client contracts from the same specification.

## 8. Admin dashboard implementation

Dashboard navigation:
- Overview
- Live data monitor
- Provider integrations
- Sports and countries
- Competitions and seasons
- Events and corrections
- Teams and athletes
- Users and access roles
- API keys and usage
- Notifications
- News and media
- Advertisements
- Audit logs
- System settings

Provider table fields: provider name, supported sports, supported capabilities, enabled state, priority, last success, last failure, latency, quota/cooldown, credential configured (boolean only). Secret values must never be returned to the browser.

Manual corrections must require a reason, operator identity and before/after audit record. Provider ingestion must not overwrite a manually locked correction without an explicit policy.

## 9. Security requirements

- Require strong `AUTH_SECRET` at startup; fail closed if missing.
- Store password hashes using Argon2id or a reviewed modern password-hashing implementation.
- Short-lived access tokens, rotating refresh tokens, revocation/session store.
- Admin MFA, secure HttpOnly/SameSite cookies for browser sessions and CSRF protection.
- RBAC on every admin route; least-privilege roles.
- Login and API rate limits, request validation and payload size limits.
- Restrictive CORS allowlist for goalvibe.com.ng and admin hostname.
- Helmet/security headers, HTTPS-only cookies, CSP and XSS protections.
- Provider credentials only in Render secret environment; redact all logs.
- Never commit .env files, Firebase service-account JSON, private keys or API tokens.
- Dependency scanning, secret scanning, backups and restore tests.
- Audit every provider change, user privilege change and manual data correction.

## 10. Deployment and DNS

Recommended services:
1. Render web service: existing API, custom domain `api.goalvibe.com.ng`.
2. Render web service: Next.js public website, custom domain `goalvibe.com.ng` and `www.goalvibe.com.ng`.
3. Render web service or protected route deployment: admin hostname `admin.goalvibe.com.ng` (can share the Next.js app with host-based routing).
4. Render PostgreSQL: persistent production data.
5. Upstash Redis: cache, queue coordination and realtime fan-out if compatible with selected queue setup.
6. Render background worker: provider ingestion and notification jobs.

Configure DNS using the exact CNAME/A/verification values shown by Render for each custom domain. Enable TLS and redirect HTTP to HTTPS. Configure environment-specific secrets separately for staging and production.

Do not assume a free Render instance is sufficient for reliable always-on live-score ingestion. Confirm service sleep, database limits, worker availability and current pricing before launch.

## 11. Environment variables

Backend:
- `NODE_ENV=production`
- `PORT`
- `AUTH_SECRET` (required, stable, high entropy)
- `DATABASE_URL`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `ADMIN_EMAIL=info@slamari.com.ng`
- `ADMIN_PASSWORD_HASH` (initial bootstrap only; rotate to managed account)
- Existing provider keys: `SPORTAPI_KEY`, `API_FOOTBALL_KEY`, `FOOTBALL_DATA_API_KEY`, `HIGHLIGHTLY_API_KEY`, `ALLSPORTS_API_KEY`, and other validated provider credentials.
- Firebase service credentials only if server notifications require them.

Web:
- `NEXT_PUBLIC_API_BASE_URL=https://api.goalvibe.com.ng/api/v1`
- `NEXT_PUBLIC_SITE_URL=https://goalvibe.com.ng`

Never store secrets in `NEXT_PUBLIC_*` variables.

## 12. Testing and release gates

- Unit tests for normalization, scoring formats, status transitions, ID mapping and failover.
- Provider contract tests using sanitized fixture payloads.
- Integration tests for API, PostgreSQL, Redis, auth, RBAC and admin mutations.
- End-to-end tests for live list, event detail, standings, search and admin workflows.
- Load tests for peak live match traffic and websocket fan-out.
- Security tests for authentication, authorization, rate limiting, CORS and secret leakage.
- Data-quality checks for duplicate events, stale feeds, impossible score regressions and timezone conversion.
- Staging sign-off before production DNS cutover.
- Backups and a tested rollback plan.

Release gates: no unresolved critical/high security findings; no leaked secrets; all required provider adapters pass contracts; health/readiness checks pass; admin actions are audited; restore test succeeds.

## 13. Phased delivery

**Phase 0 — Baseline and safety**
- Create staging branch and environment.
- Add test/lint/build scripts and CI.
- Replace starter README and correct project documentation.
- Add licence decision and dependency/security review.
- Capture current API contract and regression fixtures.

**Phase 1 — Backend foundation**
- PostgreSQL/Prisma schema and migrations.
- Durable users, roles, provider config and audit logs.
- Authentication hardening and public read API policy.
- OpenAPI specification and versioned route modules.

**Phase 2 — Multi-sport ingestion**
- Provider capability registry.
- Sport-specific adapters and normalized event contracts.
- Queue workers, retry/cooldown, deduplication and freshness monitoring.
- Implement sports incrementally, beginning with football, basketball, tennis and cricket.

**Phase 3 — Public website**
- Design system and responsive Next.js app.
- Homepage, live, fixtures, results, sports, competitions and match centre.
- Team/athlete pages, search, favourites and SEO.

**Phase 4 — Admin dashboard**
- Secure admin login, MFA/RBAC.
- Provider control room, catalogue management, data corrections, users, content and audit logs.

**Phase 5 — Realtime and notifications**
- Socket.IO channels, FCM notifications, user subscriptions.
- Load, resilience and reconnect tests.

**Phase 6 — Production release**
- Render services, PostgreSQL, Redis, custom domains, TLS, backups and monitoring.
- Staging UAT, Android API compatibility test and production rollout.

## 14. Immediate next engineering tasks

1. Create a baseline CI workflow and tests without changing current production routes.
2. Add Prisma/PostgreSQL in parallel with the current cache store.
3. Extract provider registry and route modules from `src/index.js`.
4. Implement a sport capability matrix and provider contract tests.
5. Scaffold `apps/web` with public routes and protected admin area.
6. Replace the existing static admin page only after the new admin workflows pass staging tests.
7. Update `render.yaml` with separate web and worker services after validating current Render configuration.

## 15. Acceptance criteria

The work is complete only when:
- `https://goalvibe.com.ng` serves the responsive public sports website.
- The admin hostname serves a secured dashboard; the admin login identity is `info@slamari.com.ng`.
- The API exposes versioned OpenAPI-documented endpoints.
- The database persists users, sports catalogue, event mappings, favourites and audit logs across restarts.
- Each advertised sport has a verified provider/capability matrix and tested live/fixture/result flows.
- Provider failures do not create false scores or false live statuses.
- The Flutter application continues to work against the maintained API contract.
- Automated CI, monitoring, backups and rollback procedures are in place.
