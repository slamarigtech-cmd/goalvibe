# GoalVibe API Marketplace

## User developer dashboard

- Open `/developer` after signing in at `/app`.
- The Free Developer plan is the default and permits one API key, 250 requests/day and 10 requests/minute across provider-supported sports.
- API keys use the `gv_live_` prefix. Only a SHA-256 hash is stored; the full key is returned once at creation and cannot be retrieved later.
- Users can list and revoke only their own keys.
- API keys are sent as `x-api-key: gv_live_...` or as a Bearer token.
- API keys inherit the user's current subscription entitlements, so a plan upgrade or downgrade changes quotas/scopes for existing keys without exposing or rotating their secrets.

## Playground

The dashboard sends live test requests to the same selected-provider API used by integrations:

```http
GET /sports/data/{sport}/{resource}
x-api-key: gv_live_...
```

Optional resource IDs are appended as the third path segment. Supported query parameters depend on the selected provider, commonly `date`, `mode=live`, `slug`, `league`, `season`, and `limit`.

The playground reports provider errors and unsupported sport/resource combinations. It does not merge provider data or silently fail over to another provider. SportScore responses include attribution metadata.

## Admin dashboard

Open `/admin/marketplace` after signing in at `/admin`.

Admins can create, edit and remove plans with:
- Price and currency.
- Lifetime, monthly, yearly or custom interval and duration in days.
- Daily request quota and per-minute rate limit.
- Maximum active API keys.
- Allowed sports and API scopes.
- AI prediction access and prediction quota per plan period.

Admins can assign a plan to a user by account ID and set a duration override. The user account ID is available from the main admin Users registry. Users can submit upgrade requests from the developer dashboard; admins review and approve/reject them in the marketplace admin page. Approval assigns the requested plan. The subscription assignment is persistent and updates API key entitlements.

## AI predictions

Existing `GET /predictions/today` and `GET /predictions/:fixtureId` routes now require an active plan with AI predictions enabled. The configured plan quota is enforced for lifetime plans (total allowance), per month for monthly plans and per year for yearly plans. Owner/administrator accounts bypass this user entitlement check.

The developer dashboard shows whether AI predictions are enabled and the configured allowance. Plans are entitlement configuration only; this implementation does not process payments or create checkout sessions. Payment integration must be connected before self-service paid upgrades can be activated.

## Persistence and production requirements

The API marketplace requires shared Redis/Upstash persistence for key issuance, revocation, subscription state and atomic quota/rate counters. Without persistent storage, key creation and admin plan/subscription changes fail closed. Do not run a production API marketplace with process-memory-only storage.

API key secrets are not written to logs. Keep Redis credentials, provider API keys and JWT signing secrets in the Render secret environment.