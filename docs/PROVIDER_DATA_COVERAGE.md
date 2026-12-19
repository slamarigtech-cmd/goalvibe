# Provider data coverage and selected-provider API

GoalVibe exposes provider-neutral data routes while preserving strict single-provider mode. Every request reads the current Admin selection and calls only that provider. It never fills missing fields from another source.

## Endpoints

- `GET /sports/data/capabilities` — provider and resource capability catalogue.
- `GET /sports/data/:sport/matches?date=YYYY-MM-DD&mode=live`
- `GET /sports/data/:sport/match/:id`
- `GET /sports/data/:sport/team/:slug`
- `GET /sports/data/:sport/standings/:slug`
- `GET /sports/data/:sport/topscorers/:slug?stat=goals|assists`
- `GET /sports/data/:sport/player/:slug`
- `GET /sports/data/:sport/leaders/:slug`
- `GET /sports/data/:sport/team-leaders/:slug`
- `GET /sports/data/:sport/bracket/:slug`
- `GET /sports/data/:sport/tracker/:id`

For provider resources that require an identifier, supply it in the final path segment. SportAPI basketball and hockey match data use their provider-specific game resources.

## Provider capability notes

| Provider | Sports currently represented in the adapter | Data available through this layer |
|---|---|---|
| SportScore | Football, basketball, cricket, tennis | Matches, match detail, team, standings, scorers, player, bracket, tracker; basketball leaders |
| SportAPI.ai | Football, basketball, hockey | Football fixtures/events/lineups/stats/standings/teams/players; basketball and hockey games and supported box-score resources |
| ESPN | Football and selected major US/global sports | Scoreboards, football match summaries, lineups, timeline, statistics, rosters and league leaders/brackets |
| API-Football | Football | Fixtures, events, lineups, statistics, standings, competitions, scorers, teams, players and H2H |
| Highlightly | Football | Fixtures currently implemented |
| AllSportsAPI | Football | Live scores currently implemented |
| Football-Data.org | Football | Matches, competition tables, teams and scorers |
| TheSportsDB | Multi-sport catalogue | Day events, teams, players and leagues |

The table describes implemented or provider-documented adapter scope, not guaranteed coverage for every league, season, fixture or field. Provider credentials, subscription tier, rate limits, competition coverage and licensing still apply.

## Error semantics

- `503 NO_PROVIDER_SELECTED`: no active provider selected.
- `503 PROVIDER_NOT_CONFIGURED`: selected provider requires a missing API credential.
- `422 UNSUPPORTED_CAPABILITY`: selected provider does not supply the requested sport/resource. No backup is attempted.
- `502 PROVIDER_FAILURE`: selected provider request failed or returned invalid data.

A response may contain null or absent optional fields when the source does not publish them. Do not synthesize odds, xG, lineups, player statistics, commentary or biographies.
