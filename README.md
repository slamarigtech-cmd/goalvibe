# GoalVibe

GoalVibe is a Flutter live-sports companion with fixtures, live scores, match centre, player information, notifications, video playback and advertising integrations.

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

- The player directory currently aggregates players from followed clubs; it is not yet a universal global player database.
- Commentary is based on available match events, not a full editorial commentary feed.
- Streaming availability still depends on finding legally licensed streams in each country and competition. GoalVibe does not guarantee a live video feed for every fixture.
- HLS/MP4 playback requires a valid, reachable stream URL and compatible encoding; the app does not source or sublicense broadcast feeds.
- Background delivery of every match event alert depends on the configured push provider and server-side event coverage.

## Build

```bash
flutter pub get
flutter analyze
flutter build apk --release
```
