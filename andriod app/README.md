# GoalVibe

GoalVibe is a Flutter live-sports companion with fixtures, live scores, match centre, player information, notifications, video playback and advertising integrations.

## GoalVibe branding and backend dashboard

- The Flutter home header and splash screen use the shared scalable GoalVibe vector mark at `assets/images/goalvibe_logo.svg`.
- Android 8+ uses the GoalVibe adaptive launcher icon; the legacy launcher fallback and iOS asset catalogue still need their platform-specific raster icon sets refreshed before a complete cross-platform store release.
- The backend root route (`/`) is a responsive live sports dashboard with Live, Upcoming, Results and All filters, team/league search, score cards, provider/source labels and 60-second refresh.
- The dashboard reads the existing `/sports/live?mode=all` endpoint. It does not invent scores; if providers return no usable events, the page shows an empty/error state.
- The downloadable PNG master is supplied separately as `logo.png`; the app currently renders the vector asset for crisp scaling.

## Sports data providers

- SportScore football feed is integrated into the multi-sport live screen and requires visible “Powered by SportScore” attribution.
- SportAPI.ai football fixtures are integrated as an additional source when `SPORTAPI_KEY` is configured on the backend.
- Provider API keys remain server-side; the Flutter app calls the GoalVibe backend only.
- SportScore's free developer tier advertises approximately 10,000 requests per 24 hours per IP. SportAPI.ai's free tier currently advertises 1,000 requests per day and 7,000 per month. Limits and provider coverage can change; check each provider's current terms.

## Live sports data and REST API

The Android app uses the GoalVibe backend at `https://goalvibe.onrender.com` as its only sports-data gateway. It does not call SportScore, SportAPI.ai, ESPN, TheSportsDB or other sports providers directly, and it does not generate local fixture, score, standings, lineup, event or prediction data. Provider credentials and provider selection remain server-side.

The app's public read-only REST API is:

- `GET /app/sports/data/capabilities` — active provider, supported sports and sport catalogue.
- `GET /app/sports/data/{sportId}/{resource}` — read a provider-supported resource.
- Optional query parameters such as `date`, `mode`, `id`, `season`, `league`, `slug`, `homeId` and `awayId` are forwarded to the selected provider adapter.

Stable GoalVibe sport IDs:

| ID | Sport code |
|---:|---|
| 1 | football |
| 2 | basketball |
| 3 | tennis |
| 4 | cricket |
| 5 | baseball |
| 6 | hockey |
| 7 | rugby |
| 8 | volleyball |
| 9 | motorsport |

Example requests:

```http
GET https://goalvibe.onrender.com/app/sports/data/1/matches?mode=live
GET https://goalvibe.onrender.com/app/sports/data/2/matches?mode=live
GET https://goalvibe.onrender.com/app/sports/data/1/match?id=FIXTURE_ID
GET https://goalvibe.onrender.com/app/sports/data/1/standings?id=LEAGUE_ID&season=2026
```

The API returns the selected provider, sport ID, sport code and resource with the response. Unsupported sport/resource combinations return an explicit error; no second provider is queried. The public app route is read-only and rate-limited. Developer API keys remain separate under `/sports/data`.

Local app storage is reserved for user preferences (followed teams/leagues, notification choices and purchase entitlement), not sports results. Live match content is fetched from the backend. When the backend/provider is unavailable, the app shows an error/retry state rather than sample scores.

## Video streaming

- Native playback for directly supplied HLS (.m3u8) and MP4-compatible URLs.
- Multiple selectable channel/server entries per match or broadcast.
- Adaptive player aspect ratio based on the media stream.
- Portrait and landscape viewing modes.
- System share sheet plus WhatsApp and X quick-share links.
- YouTube and web-based broadcaster-guide fallback options remain available.

Only use streams that the provider or rights holder has authorized for the relevant territory. A channel slot or a player does not mean a match stream is available or licensed.

## Integrated monetization

- Google Mobile Ads SDK initialization.
- Banner ad widget for supported screens.
- Interstitial ads with a four-action threshold and a 150-second minimum cooldown.
- App Open ad loading and foreground-resume display.
- Existing rewarded and rewarded-interstitial integrations are retained.

Ad delivery depends on network availability, inventory, account approval, app configuration and Google's policies. Use test ad units during development and verify production ad units and consent/privacy requirements before release.

## Important remaining limitations

- Player directory aggregates players from followed clubs; it is not yet a universal global player database.
- Commentary uses available match events, not a full editorial commentary feed.
- Streaming availability depends on finding legally licensed streams in each country and competition.
- HLS/MP4 playback requires a valid, accessible stream URL and compatible encoding.
- Not every fixture will have a live video feed.
- GoalVibe does not source or sublicense broadcast feeds.
- Background delivery of every match event alert depends on the configured push provider and server-side event coverage.

These are product/data coverage limitations, not promises of future provider availability.

## Build

```bash
flutter pub get
flutter analyze
flutter build apk --release
```
