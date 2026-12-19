# GoalVibe

GoalVibe is a sports scores platform with an existing Node.js/Express API and Flutter client. This repository is being extended into a multi-sport platform with a public Next.js website, administration console, provider ingestion workers and versioned API contracts.

## Repository layout

- `src/`: existing Express API and new backend domain modules.
- `src/providers/`: provider adapter contracts and sport-specific adapter areas.
- `apps/web/`: Next.js public website and admin UI scaffold.
- `apps/worker/`: background ingestion worker bootstrap.
- `prisma/`: initial PostgreSQL schema.
- `packages/shared-types/`: shared normalized sport/event types.
- `packages/api-contracts/`: OpenAPI contract.
- `tests/`: backend unit-test foundation.
- `docs/GLOBAL_MULTISPORT_IMPLEMENTATION_PLAN.md`: architecture, security, provider and deployment plan.

## Development

Existing API:
```bash
npm install
npm run dev
```

Backend unit tests:
```bash
npm test
```

Website:
```bash
cd apps/web
npm install
npm run dev
```

Website production build:
```bash
cd apps/web
npm install
npm run build
```

## Environment

Copy `apps/web/.env.example` to the web service environment and set:
- `NEXT_PUBLIC_SITE_URL=https://goalvibe.com.ng`
- `NEXT_PUBLIC_API_BASE_URL=https://api.goalvibe.com.ng/api/v1`

Backend and provider secrets must be configured in the hosting secret manager. Never commit API keys, Firebase service-account files or signing secrets.

## Deployment status

The new web and worker areas are scaffolding, not a finished production service. The existing API has not yet been migrated to Prisma/PostgreSQL, all sport-specific providers have not been implemented, and the admin UI must not be exposed as a production control panel until authentication, MFA, RBAC and server-side audit enforcement are connected.

See the implementation plan for the staged rollout, provider capability requirements, data model and release gates.


## Developer API marketplace

See [API Marketplace](docs/API_MARKETPLACE.md) for user-generated API keys, subscription plans, the multi-sport playground, admin plan assignment and AI prediction entitlements.

## Provider data API

GoalVibe exposes selected-provider data endpoints under `/sports/data`. See [Provider Data Coverage](docs/PROVIDER_DATA_COVERAGE.md) for supported sports/resources, request examples, and explicit unsupported-capability behavior. Admin single-provider mode is enforced for these endpoints; they never combine data from a second provider.
