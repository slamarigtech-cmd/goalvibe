'use strict';

const axios = require('axios');
const crypto = require('crypto');

const SPORT_SCORE_BASE_URL = 'https://sportscore.com';
const client = axios.create({
  baseURL: SPORT_SCORE_BASE_URL,
  timeout: 9000,
  headers: { Accept: 'application/json' },
});

function normalizeMatch(match) {
  const rawStatus = String(match.status || '').toLowerCase();
  const statusText = match.status_text || match.status || 'Unknown';
  const normalizedStatusText = String(statusText).toLowerCase();
  const isLive = ['live', 'inplay', 'in_play', '1h', '2h', 'ht', 'et'].includes(rawStatus);
  const isFinished = ['finished', 'complete', 'completed', 'ft', 'aet', 'pens'].includes(rawStatus);
  const isUpcoming = !isLive && !isFinished &&
    !['postponed', 'cancelled', 'canceled', 'abandoned'].some((value) =>
      rawStatus.includes(value) || normalizedStatusText.includes(value)
    );
  const date = match.time || match.date || null;
  const homeName = match.home || match.home_name || '';
  const awayName = match.away || match.away_name || '';
  if (!homeName || !awayName || !date || !Number.isFinite(Date.parse(date))) return null;

  const matchUrl = match.url ? new URL(match.url, SPORT_SCORE_BASE_URL).toString() : null;
  const providerKey = matchUrl || `${homeName}-${awayName}-${date}`;
  const hash = crypto.createHash('sha1').update(providerKey).digest();
  const providerFixtureId = 100000000 + (hash.readUInt32BE(0) % 900000000);
  return {
    id: providerFixtureId,
    sport: 'Football',
    league: match.competition || match.league || 'Football',
    name: `${homeName} vs ${awayName}`,
    date: new Date(date).toISOString(),
    statusShort: statusText,
    isLive,
    isFinished,
    isUpcoming,
    homeName,
    homeLogo: match.home_logo || '',
    homeScore: match.home_score == null ? null : String(match.home_score),
    awayName,
    awayLogo: match.away_logo || '',
    awayScore: match.away_score == null ? null : String(match.away_score),
    source: 'sportscore.com',
    matchUrl,
    providerFixtureId,
  };
}

async function getFootballMatches(limit = 50) {
  const response = await client.get('/api/widget/matches/', {
    params: { sport: 'football', limit: Math.min(Math.max(Number(limit) || 50, 1), 50), src: 'goalvibe' },
  });
  const matches = response.data?.matches || [];
  if (!Array.isArray(matches)) throw new Error('SportScore returned an invalid matches response.');
  return matches.map(normalizeMatch).filter(Boolean);
}

module.exports = { SPORT_SCORE_BASE_URL, getFootballMatches, normalizeMatch };
