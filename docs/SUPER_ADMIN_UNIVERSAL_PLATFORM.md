# GoalVibe Super Admin & Universal Platform Extension Specification

**Status:** Architecture and implementation requirements  
**Repository:** https://github.com/slamarigtech-cmd/goalvibe  
**Public site:** https://goalvibe.com.ng  
**Admin site (proposed):** https://admin.goalvibe.com.ng  
**Initial owner identity:** info@slamari.com.ng

This specification expands GoalVibe from a sports-focused product into an extensible digital platform. It does not claim that every integration or control is already implemented. Features must be delivered in tested phases and enabled only when their backend capability is available.

## 1. Product objectives

1. Give the verified platform Owner comprehensive control over platform configuration, users, roles, modules, integrations, content, operations and deployment settings.
2. Allow the Owner to add and configure new features without rewriting unrelated modules.
3. Support multiple client types: Android/iOS apps, Flutter apps, web apps, websites, PWAs and third-party API clients.
4. Support multiple application domains through independent modules (sports, commerce, content, education, bookings, subscriptions, community and other future verticals).
5. Preserve existing GoalVibe Flutter clients and the existing Node.js/Express API while introducing versioned contracts and adapters.
6. Keep all privileged operations secure, reversible where possible and fully auditable.

“Support all types” means a plugin/module architecture with documented extension points. It does not mean every framework, third-party service or business workflow is automatically supported without an adapter, permissions, testing and configuration.

## 2. Super Admin control centre

### Platform overview
- System health, uptime, API latency, error rates and background-job status.
- Active users, sessions, clients, installations and API usage.
- Provider health, ingestion freshness, queue depth and failed jobs.
- Storage/database/cache usage and backup status.
- Security alerts, suspicious logins and recent privileged actions.

### Platform configuration
- Platform name, logo, branding, domains, locale, timezone and default language.
- Environment-aware settings (development, staging, production).
- Feature flags with staged rollout, percentage rollout and emergency disable.
- Maintenance mode with public status message and scheduled window.
- Navigation/menu management and module activation.
- Email, push, SMS and webhook provider configuration.
- API base URLs, version policy, CORS allowlist and rate-limit policies.
- Legal pages, privacy settings, terms, consent and retention policies.

### Application and website management
- Register a client application or website with name, type, environment and owner.
- Manage client IDs, allowed origins, callback URLs, platform versions and status.
- Issue, rotate, revoke and scope API credentials; display secrets only once at creation.
- Configure per-client modules, feature flags, branding, limits and notification channels.
- View app version adoption, platform distribution and integration health.
- Configure PWA metadata, app links/deep links and website SEO metadata.
- Provide SDK/API documentation and webhook event subscriptions.
- Support client-specific configuration without exposing server secrets.

### Module and feature management
- Module catalogue with name, version, description, dependencies and capability list.
- Enable/disable modules per environment and per client application.
- Validate dependencies before activation; prevent disabling required modules.
- Module settings schema with server-side validation.
- Lifecycle hooks: install, configure, enable, disable, upgrade and rollback.
- Feature registry showing planned, available, enabled, degraded and retired states.
- Never execute arbitrary uploaded code or plugins inside the production process. New modules require reviewed code, signed releases and deployment through CI/CD.

### Users, roles and access
- Owner: all platform controls, including role administration and emergency recovery.
- Administrator: operational platform management, excluding transfer of ownership and designated break-glass controls.
- Developer: application configuration, API clients, integrations and release diagnostics.
- Sports Editor: sports catalogue, events, teams, athletes and editorial data.
- Data Operator: approved data corrections and ingestion review.
- Support: user support and limited account actions.
- Analyst: read-only reports and metrics.
- User: standard end-user capabilities.
- Custom roles: Owner can compose permissions from a granular permission catalogue.

Authorization must be checked by the API on every request. Hiding a menu item in the frontend is not access control. Enforce deny-by-default permissions, resource scoping, session revocation and separation of duties for sensitive actions.

### Security and audit
- Mandatory MFA for Owner and privileged staff; require recent re-authentication for sensitive operations.
- Secure, HttpOnly, SameSite cookies for browser sessions; CSRF protection where cookie auth is used.
- Short-lived access credentials, refresh-token rotation and revocation.
- Password reset, account recovery, trusted device/session management and login notifications.
- IP/device/session history and configurable access policies.
- Immutable-style append-only audit records for actor, action, target, timestamp, source IP, reason and before/after changes.
- Redact credentials, tokens, personal data and secrets from logs and audit payloads.
- Require a reason and confirmation for destructive actions; support soft-delete and restore where practical.
- Protect owner recovery with a documented break-glass procedure. Do not hard-code an owner password or seed a production account with a public default password.

## 3. Extensible application and website support

Use a stable platform core with domain modules and client adapters.

### Client types
- Native Android and iOS applications.
- Flutter applications.
- React Native applications.
- Web applications (React, Next.js, Vue, Angular and similar).
- Standard websites and server-rendered websites.
- Progressive Web Apps.
- External services using REST APIs, webhooks or supported event streams.

Compatibility is provided through documented HTTP APIs, OAuth/OIDC or scoped API keys, SDKs, webhooks and client-specific configuration—not by assuming all clients share the same runtime.

### Domain modules
The module system should allow future verticals such as:
- Sports and live scores.
- News, publishing and media.
- E-commerce, products, orders and payments.
- Education, courses, lessons and assessments.
- Booking, appointments and reservations.
- Subscription and membership management.
- Community, messaging and user-generated content.
- Analytics, reporting and business intelligence.
- Customer support and notification automation.

These are extension targets. Each module needs its own data model, API contract, permissions, tests and integration adapters before it can be advertised as supported.

### Integration adapter contract

Every external integration should declare:
- Unique provider ID and version.
- Supported module/domain and client types.
- Supported capabilities and operations.
- Authentication method and secret references.
- Configuration schema and validation.
- Health check, timeout, retry and rate-limit policy.
- Data mapping/normalization and error model.
- Webhook verification and idempotency behavior.
- Data retention, privacy and licensing constraints.

Use capability-based routing. Never route a request to an integration merely because it is configured; it must support the exact requested capability. Store secrets only in server-side secret management. Never return secret values to browser clients.

## 4. Admin information architecture

Suggested navigation:
1. Overview
2. Applications & Websites
3. Modules & Features
4. Users & Roles
5. API Clients & Keys
6. Integrations & Providers
7. Sports & Data (existing GoalVibe domain)
8. Content & Media
9. Notifications & Webhooks
10. Analytics & Reports
11. Billing & Subscriptions (only if enabled)
12. Security Centre
13. Audit Logs
14. Backups & Data
15. System Settings
16. Developer Tools & API Docs

Every page must show whether its controls are live, read-only, unavailable or awaiting implementation. Do not ship decorative controls that appear to perform actions but do nothing.

## 5. API and data architecture

- Keep the current Express API available during migration; introduce versioned routes under `/api/v1`.
- Use OpenAPI as the contract source and generate TypeScript and Dart clients from it.
- Use a persistent relational database for users, roles, client registrations, module configuration, provider metadata and audit logs.
- Keep the current Prisma schema aligned with the actual deployed database. The current schema declares PostgreSQL; do not point it at the existing production MySQL/MariaDB service without a deliberate migration and data-conversion plan.
- Use Redis for cache, rate-limit coordination and queue coordination where configured.
- Use background workers for ingestion, notifications, exports and scheduled tasks.
- Use tenant/client scoping on records where data is client-specific.
- Use object storage for media and export files; do not store large files in database rows.
- Maintain schema migrations, backups, restore tests and rollback procedures.

## 6. Suggested admin API surface

All endpoints require server-side authorization. Owner-only operations must explicitly require the Owner permission.

- `GET /api/v1/admin/overview`
- `GET/POST/PATCH /api/v1/admin/applications`
- `GET/POST/PATCH /api/v1/admin/modules`
- `POST /api/v1/admin/modules/:id/enable`
- `POST /api/v1/admin/modules/:id/disable`
- `GET/POST/PATCH /api/v1/admin/feature-flags`
- `GET/POST/PATCH /api/v1/admin/users`
- `GET/POST/PATCH /api/v1/admin/roles`
- `GET/POST/DELETE /api/v1/admin/api-clients`
- `POST /api/v1/admin/api-clients/:id/rotate-key`
- `GET/POST/PATCH /api/v1/admin/integrations`
- `GET /api/v1/admin/audit-logs`
- `GET /api/v1/admin/security/events`
- `GET/POST /api/v1/admin/webhooks`
- `GET/PATCH /api/v1/admin/settings`
- `POST /api/v1/admin/maintenance-mode`

Do not expose a generic unrestricted endpoint that lets the browser update arbitrary database tables or environment variables.

## 7. Delivery phases and acceptance criteria

### Phase A — Admin security foundation
- Implement persistent roles and granular permissions.
- Enforce authorization middleware on every admin endpoint.
- Add MFA, session revocation, audit logging and secure owner bootstrap.
- Tests prove non-owners cannot grant Owner permissions or alter protected settings.

### Phase B — Operational Super Admin UI
- Build responsive admin shell, overview and security centre.
- Add user/role management, audit log viewer and platform settings.
- Connect every control to a real API endpoint and show loading, success and failure states.
- Add confirmation and reason capture for destructive or privileged actions.

### Phase C — Application and website registry
- Register Android/iOS/Flutter/web/PWA/API clients.
- Manage per-client origins, keys, versions, module access and quotas.
- Add API documentation, webhook management and usage metrics.
- Test client isolation and credential rotation/revocation.

### Phase D — Module framework
- Define module manifest, capability registry, dependency checks and configuration schema.
- Add safe enable/disable and feature flags.
- Deliver sports as the first fully supported domain module.
- Add additional domains only with complete data model, routes, UI, permissions and tests.

### Phase E — Production readiness
- CI checks, security scanning, dependency review and integration tests.
- Staging environment and seeded non-production demo data.
- Backups, restore drill, monitoring, alerting and rollback plan.
- Verify custom domains and TLS before public launch.

## 8. Definition of done

A feature is complete only when:
- Its backend implementation and persistent storage exist.
- Permissions are enforced server-side and tested.
- The admin UI is connected to real API behavior.
- Audit events are written for privileged mutations.
- API/client contracts and documentation are updated.
- Unit/integration/e2e tests pass.
- Failure, retry, rollback and observability behavior are documented.
- It is enabled in production only after staging verification.

## 9. Explicit non-goals and safeguards

- No claim of universal third-party compatibility without a working adapter.
- No arbitrary code execution or plugin uploads from the admin browser.
- No plaintext passwords, provider secrets or API keys in UI responses, logs or Git.
- No automatic production database migration as part of a UI deployment.
- No deletion of the existing Flutter app or breaking changes to its current API without a versioned migration.
- No production Owner account with a committed/default password.
- No production feature marked active until its implementation and release checks pass.
