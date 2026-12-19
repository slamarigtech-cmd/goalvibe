# GoalVibe administrator security setup

The secure administration routes require persistent Redis, a stable JWT signing secret and administrator MFA. Do not deploy the new administrator login until these values are configured in Render.

## Required environment

- `AUTH_SECRET`: unique random secret, at least 32 characters. Keep it stable across deploys and instances. Rotating it invalidates all issued access tokens.
- `ADMIN_EMAIL`: the owner administrator email.
- `ADMIN_PASSWORD_HASH`: PBKDF2 password hash. Prefer this over `ADMIN_PASSWORD`.
- `ADMIN_TOTP_SECRET`: Base32 secret for the owner authenticator app.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`: required for persistent accounts, sessions, API clients, quotas and audit records.

Generate an AUTH_SECRET:

```bash
openssl rand -hex 48
```

Generate a Base32 TOTP secret with Node.js:

```bash
node -e "const c=require('crypto');const b='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';const x=c.randomBytes(20);let bits=[...x].map(v=>v.toString(2).padStart(8,'0')).join('');let out='';for(let i=0;i<bits.length;i+=5)out+=b[parseInt(bits.slice(i,i+5).padEnd(5,'0'),2)];console.log(out)"
```

Add the generated Base32 value to `ADMIN_TOTP_SECRET`, then add the same secret to an authenticator app using a TOTP entry. Do not put it in client-side code, a public repository, screenshots or chat.

Generate a password hash using the repository's password helper after installing dependencies:

```bash
node -e "const {hashPassword}=require('./src/authService');process.stdout.write(hashPassword(process.argv[1])+'\\n')" "Use-a-long-unique-password"
```

Put the resulting hash in Render as `ADMIN_PASSWORD_HASH`. Remove `ADMIN_PASSWORD` once the hash is set.

## Implemented controls

- 15-minute signed access tokens.
- Eight-hour server-side sessions stored in Redis.
- Logout revokes the current session.
- Administrator login requires password plus a six-digit TOTP.
- User and admin session records are checked by protected routes.
- API client secrets are stored as SHA-256 hashes and shown only at creation.
- API clients have server-enforced scopes and Redis-backed daily request quotas.
- Privileged registry changes require persistent Redis writes and audit writes.
- OWNER role assignment and modification are restricted to the OWNER account.

## Operational cautions

1. Back up Redis before enabling the new services.
2. Use a unique `AUTH_SECRET` and do not change it casually.
3. Keep Render environment variables private and never commit real values.
4. Test admin login, MFA, logout, revoked-session rejection, API client scope denial and quota exhaustion in staging.
5. The current registry uses Redis JSON documents. For high-concurrency account and billing workloads, migrate to a transactional relational database with unique constraints and atomic transactions before scaling.
6. Existing users created before this release may have shorter passwords or legacy lowercase roles. Review and migrate those records deliberately before requiring the new login flow.
