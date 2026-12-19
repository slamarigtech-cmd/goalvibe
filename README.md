# Livescore backend

A new Flutter project.

## Getting Started

This project is a starting point for a Flutter application.

A few resources to get you started if this is your first Flutter project:

- [Lab: Write your first Flutter app](https://docs.flutter.dev/get-started/codelab)
- [Cookbook: Useful Flutter samples](https://docs.flutter.dev/cookbook)

For help getting started with Flutter development, view the
[online documentation](https://docs.flutter.dev/), which offers tutorials,
samples, guidance on mobile development, and a full API reference.
## Backend authentication

The backend uses API tokens for app access and separate admin credentials for provider management.

### User endpoints

- `POST /auth/register` with `{ "email": "...", "password": "..." }`
- `POST /auth/login` with `{ "email": "...", "password": "..." }`
- Send the returned token as `Authorization: Bearer <token>` or `X-API-Key: <token>`.

### Admin endpoints

- `POST /auth/admin/login` with the configured admin email/password.
- `GET /admin/providers`
- `POST /admin/providers` or `PUT /admin/providers/:providerId` with `{ "enabled": true, "role": "primary" }`
- `PUT /admin/providers/order` with `{ "primary": "sportapi", "backups": ["espn", "api-football"] }`

Provider IDs: `sportscore`, `sportapi`, `espn`, `api-football`, `highlightly`, `allsportsapi`, `football-data`, `thesportsdb`, `youtube`, `worldcup26`.

Set `AUTH_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in the deployment environment. For a pre-hashed admin password, set `ADMIN_PASSWORD_HASH` instead of `ADMIN_PASSWORD` (generate it with `hashPassword()` from `src/authService.js`). Use Upstash Redis variables for durable users/provider configuration; process-memory fallback is used locally.
