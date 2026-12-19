'use strict';

const axios = require('axios');

const SPORTAPI_BASE_URL = 'https://sportapi.ai/api';
const SPORTAPI_KEY = process.env.SPORTAPI_KEY;

const client = axios.create({
  baseURL: SPORTAPI_BASE_URL,
  timeout: 10000,
  headers: {
    Accept: 'application/json',
    ...(SPORTAPI_KEY ? { 'X-Api-Key': SPORTAPI_KEY } : {}),
  },
});

function requireProviderKey() {
  if (!SPORTAPI_KEY) {
    const error = new Error('SPORTAPI_KEY is not configured.');
    error.code = 'SPORTAPI_NOT_CONFIGURED';
    throw error;
  }
}

function normalizeFixture(item) {
  const status = String(item.status || 'Scheduled');
  const normalizedStatus = status.toUpperCase();
  const live = ['LIVE', '1H', '2H', 'HT', 'ET', 'PEN'].includes(normalizedStatus);
  const finished = ['FT', 'AET', 'PENS', 'FINISHED'].includes(normalizedStatus);
  const date = item.kickoff_utc || item.datetime || item.date;
  const home = item.home_team || item.home || '';
  const away = item.away_team || item.away || '';
  if (!item.id || !home || !away || !date || !Number.isFinite(Date.parse(date))) return null;

  const homeScore = item.home_score ?? null;
  const awayScore = item.away_score ?? null;
  const minute = item.minute == null ? null : String(item.minute);
  return {
    id: String(item.id),
    sport: 'Football',
    league: item.league_name || '',
    name: `${home} vs ${away}`,
    date: new Date(date).toISOString(),
    statusShort: live ? (minute || normalizedStatus) : (finished ? normalizedStatus : 'NS'),
    isLive: live,
    isFinished: finished,
    isUpcoming: !live && !finished && !['POSTPONED', 'CANCELLED'].includes(normalizedStatus),
    homeName: home,
    homeLogo: item.home_logo_url || item.home_logo || '',
    homeScore: homeScore == null ? null : String(homeScore),
    awayName: away,
    awayLogo: item.away_logo_url || item.away_logo || '',
    awayScore: awayScore == null ? null : String(awayScore),
    source: 'sportapi.ai',
    providerFixtureId: item.id,
  };
}

async function requestSportApi(path, params = {}) {
  requireProviderKey();
  const response = await client.get(path, { params });
  return response.data;
}

async function getFixturesByDate(date) {
  requireProviderKey();
  const response = await client.get(`/fixtures/date/${encodeURIComponent(date)}`);
  const items = response.data?.data || [];
  if (!Array.isArray(items)) throw new Error('SportAPI.ai returned an invalid fixtures response.');
  return items.map(normalizeFixture).filter(Boolean);
}

async function getSportLiveEvents(sportSlug = 'football') {
  if (String(sportSlug).toLowerCase() !== 'football') {
    throw new Error('SportAPI.ai currently supports football, basketball and hockey only.');
  }
  const date = new Date().toISOString().slice(0, 10);
  return (await getFixturesByDate(date)).filter((event) => event.isLive);
}

async function getSportFixtures(sportSlug = 'football', date) {
  if (String(sportSlug).toLowerCase() !== 'football') {
    throw new Error('SportAPI.ai fixtures integration currently supports football only.');
  }
  return getFixturesByDate(date || new Date().toISOString().slice(0, 10));
}

async function getSportStandings(sportSlug, leagueId) {
  requireProviderKey();
  if (String(sportSlug).toLowerCase() !== 'football') {
    throw new Error('SportAPI.ai standings integration currently supports football only.');
  }
  const response = await client.get(`/standings/${encodeURIComponent(leagueId)}`);
  return response.data?.data || response.data?.standings || [];
}

module.exports = {
  SPORTAPI_BASE_URL,
  getSportLiveEvents,
  getSportFixtures,
  getSportStandings,
  getFixturesByDate,
  normalizeFixture,
  requestSportApi,
};
