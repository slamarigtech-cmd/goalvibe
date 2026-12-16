const axios = require('axios');

const SPORTAPI_BASE_URL = 'https://api.sportapi.ai/v1';
const SPORTAPI_KEY = process.env.SPORTAPI_KEY;

const client = axios.create({
  baseURL: SPORTAPI_BASE_URL,
  timeout: 8000,
  headers: SPORTAPI_KEY ? {
    Authorization: `Bearer ${SPORTAPI_KEY}`,
    'x-api-key': SPORTAPI_KEY,
    Accept: 'application/json',
  } : { Accept: 'application/json' },
});

function requireProviderKey() {
  if (!SPORTAPI_KEY) throw new Error('SPORTAPI_KEY is not configured.');
}

async function getSportLiveEvents(sportSlug) {
  requireProviderKey();
  const resp = await client.get(`/sports/${encodeURIComponent(sportSlug)}/events/live`);
  const items = resp.data?.data || resp.data?.events || resp.data?.response || [];
  if (!Array.isArray(items)) throw new Error('SportAPI returned an invalid events response.');
  return items.map((ev) => {
    const homeName = ev.home?.name || ev.home_team || '';
    const awayName = ev.away?.name || ev.away_team || '';
    const homeScore = ev.home?.score ?? ev.home_score;
    const awayScore = ev.away?.score ?? ev.away_score;
    const id = ev.id ?? ev.event_id;
    if (!id || !homeName || !awayName) return null;
    return {
      id: String(id),
      sport: ev.sport || sportSlug,
      league: ev.league?.name || ev.competition || '',
      name: ev.name || `${homeName} vs ${awayName}`,
      statusShort: ev.status?.short || ev.status || '',
      isLive: true,
      homeName,
      homeLogo: ev.home?.logo || '',
      homeScore: homeScore == null ? null : String(homeScore),
      awayName,
      awayLogo: ev.away?.logo || '',
      awayScore: awayScore == null ? null : String(awayScore),
      source: 'sportapi.ai',
    };
  }).filter(Boolean);
}

async function getSportFixtures(sportSlug, date) {
  requireProviderKey();
  const resp = await client.get(`/sports/${encodeURIComponent(sportSlug)}/fixtures`, {
    params: date ? { date } : undefined,
  });
  return resp.data?.data || resp.data?.response || [];
}

async function getSportStandings(sportSlug, leagueId) {
  requireProviderKey();
  const resp = await client.get(
    `/sports/${encodeURIComponent(sportSlug)}/leagues/${encodeURIComponent(leagueId)}/standings`
  );
  return resp.data?.data || resp.data?.response || [];
}

module.exports = {
  SPORTAPI_BASE_URL,
  getSportLiveEvents,
  getSportFixtures,
  getSportStandings,
};
