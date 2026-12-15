const axios = require('axios');

const SPORTAPI_BASE_URL = 'https://api.sportapi.ai/v1';
const SPORTAPI_KEY =
  process.env.SPORTAPI_KEY || 'sk_live_edc6ccdf60d683169f04b33a59021da8af46ce60';

const client = axios.create({
  baseURL: SPORTAPI_BASE_URL,
  timeout: 8000,
  headers: {
    Authorization: `Bearer ${SPORTAPI_KEY}`,
    'x-api-key': SPORTAPI_KEY,
    Accept: 'application/json',
  },
});

/**
 * Fetches live/today's events for a given sport from SportAPI.ai.
 * Falls back gracefully to [] if the endpoint or key quota is unavailable.
 */
async function getSportLiveEvents(sportSlug) {
  try {
    const resp = await client.get(`/sports/${encodeURIComponent(sportSlug)}/events/live`);
    const items = resp.data?.data || resp.data?.events || resp.data?.response || [];
    if (!Array.isArray(items)) return [];
    return items.map((ev) => ({
      id: String(ev.id ?? ev.event_id ?? ''),
      sport: ev.sport || sportSlug,
      league: ev.league?.name || ev.competition || sportSlug.toUpperCase(),
      name: ev.name || `${ev.home?.name ?? 'Home'} vs ${ev.away?.name ?? 'Away'}`,
      statusShort: ev.status?.short || ev.status || 'LIVE',
      isLive: true,
      homeName: ev.home?.name || ev.home_team || 'Home',
      homeLogo: ev.home?.logo || '',
      homeScore: String(ev.home?.score ?? ev.home_score ?? '0'),
      awayName: ev.away?.name || ev.away_team || 'Away',
      awayLogo: ev.away?.logo || '',
      awayScore: String(ev.away?.score ?? ev.away_score ?? '0'),
      source: 'sportapi.ai',
    }));
  } catch {
    return [];
  }
}

async function getSportFixtures(sportSlug, date) {
  try {
    const resp = await client.get(`/sports/${encodeURIComponent(sportSlug)}/fixtures`, {
      params: date ? { date } : undefined,
    });
    return resp.data?.data || resp.data?.response || [];
  } catch {
    return [];
  }
}

async function getSportStandings(sportSlug, leagueId) {
  try {
    const resp = await client.get(
      `/sports/${encodeURIComponent(sportSlug)}/leagues/${encodeURIComponent(leagueId)}/standings`
    );
    return resp.data?.data || resp.data?.response || [];
  } catch {
    return [];
  }
}

module.exports = {
  SPORTAPI_BASE_URL,
  getSportLiveEvents,
  getSportFixtures,
  getSportStandings,
};
