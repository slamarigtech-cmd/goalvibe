# Deploy to Render - Step by Step

## Step 1: Push to GitHub

The backend lives in: `livescore/backend/`

You need to push ONLY the backend folder to GitHub (or push the whole repo, that is fine too).

```bash
# If you already have a GitHub repo for livescore:
git add backend/
git commit -m "Add Node.js caching proxy backend"
git push

# If starting fresh:
# 1. Go to github.com → New Repository → "livescore-backend"
# 2. Clone it, copy the backend/ folder contents into it, push
```

## Step 2: Deploy on Render

1. Go to https://render.com → Sign Up (use GitHub login)
2. Click **"New +"** → **"Web Service"**
3. Connect your GitHub repo
4. Fill in:
   - **Name**: `livescore-backend`
   - **Root Directory**: `backend` (if you pushed the whole livescore repo)
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Plan**: `Free`
5. Click **"Advanced"** → Add Environment Variables:
   | Key | Value |
   |---|---|
   | `FOOTBALL_DATA_API_KEY` | Set this in your deployment environment from your provider account |
   | `API_FOOTBALL_KEY` | Set this in your deployment environment from your provider account |
   | `YOUTUBE_API_KEY` | Optional; required for YouTube search |
   | `SPORTAPI_KEY` | Optional; required for SportAPI feeds |
   | `AUTH_SECRET` | Required in production; signs user/admin API tokens |
   | `ADMIN_EMAIL` | Admin login email |
   | `ADMIN_PASSWORD` | Admin login password (or set `ADMIN_PASSWORD_HASH`) |
   | `GROQ_API_KEY` | Optional; enables Groq prediction enrichment |
   | `GEMINI_API_KEY` | Optional; enables Gemini prediction enrichment |
   | `FIREBASE_SERVICE_ACCOUNT_JSON` | Optional; backend push notifications |
   | `SELF_PING_URL` | (leave blank for now, set after deploy) |
6. Click **"Create Web Service"**
7. Wait ~3 minutes for first deploy

## Secret handling

Store provider credentials and service-account data only in the deployment
platform's environment settings. Never commit them to source code, `.env` files,
or app assets. If a server credential was committed, revoke/rotate it with its
provider; deleting it from the latest revision does not remove it from history.

The Firebase API key in `android/app/google-services.json` is client
configuration shipped with the Android app, not a private server credential.
Review its Google Cloud API restrictions, Android package/SHA restrictions,
and Firebase security rules. Rotate it only if its usage indicates abuse or
it was configured with unintended access.

## Provider failover

Football endpoints prefer cached or alternate-provider data where available.
If API-Football returns a quota/rate-limit response, the backend pauses requests
to that provider with an increasing cooldown and uses ESPN for supported scorer,
bracket, and league-catalog requests. Other endpoints report the rate limit and
the fallbacks attempted when no verified substitute data is available. Provider
configuration and cooldown state are available at `/providers/status`.

User registration/login issues REST API tokens. App requests must send the token
in `Authorization: Bearer <token>` or `X-API-Key: <token>`. Admins can enable,
disable, and reorder providers through `/admin/providers` and
`/admin/providers/order`; provider configuration is durable when Upstash Redis
is configured.

## Step 3: Get Your Render URL

After deploy, Render gives you a URL like:
```
https://livescore-backend-xxxx.onrender.com
```

## Step 4: Update SELF_PING_URL

Go to Render → Your Service → Environment:
- Set `SELF_PING_URL` = `https://livescore-backend-xxxx.onrender.com`
- Click "Save Changes" → service auto-restarts

## Step 5: Set Up UptimeRobot

1. Go to https://uptimerobot.com → Sign Up (free)
2. **Add New Monitor**:
   - Monitor Type: `HTTP(s)`
   - Friendly Name: `LiveScore Backend`
   - URL: `https://livescore-backend-xxxx.onrender.com/health`
   - Monitoring Interval: `5 minutes`
3. Click **"Create Monitor"**

## Step 6: Set Up cron-job.org (Football-hours only)

1. Go to https://cron-job.org → Sign Up (free)
2. Create Job:
   - URL: `https://livescore-backend-xxxx.onrender.com/health`
   - Schedule: Custom cron → `*/5 10-23 * * *`
   - (Every 5 minutes, between 10am and 11:59pm UTC)
3. Save

## Step 7: Update Flutter App

In `lib/core/constants/api_constants.dart`, change:

```dart
// FROM (local/emulator):
static const String backendUrl = 'http://10.0.2.2:3000';

// TO (production Render URL):
static const String backendUrl = 'https://livescore-backend-xxxx.onrender.com';
```

Then rebuild the APK and done!

## Testing Your Deployment

Visit these URLs in a browser to verify:
- `https://your-url.onrender.com/health` → should show `{"status":"ok"}`
- `https://your-url.onrender.com/fixtures/live` → live matches
- `https://your-url.onrender.com/standings/39/2024` → Premier League table
