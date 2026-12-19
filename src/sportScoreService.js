'use strict';

const axios = require('axios');
const crypto = require('crypto');

const SPORT_SCORE_BASE_URL = 'https://sportscore.com';
const fixtureResponseCache = new Map();
const FIXTURE_CACHE_TTL_MS = 5 * 60 * 1000;
const client = axios.create({
  baseURL: SPORT_SCORE_BASE_URL,
  timeout: 12000,
  headers: {
    Accept: 'application/json',
    'User-Agent': 'GoalVibe/1.0 (+https://goalvibe.com.ng; sports data by SportScore)',
  },
});

function valueFrom(value, keys) {
  if (value && typeof value === 'object') {
    for (const key of keys) {
      const candidate = value[key];
      if (candidate !== undefined && candidate !== null && candidate !== '') return candidate;
    }
  }
  return value;
}

function teamName(value) {
  if (typeof value === 'string') return value.trim();
  const name = valueFrom(value, ['name', 'displayName', 'shortName', 'title', 'team_name']);
  return typeof name === 'string' ? name.trim() : '';
}

function scoreValue(value, side) {
  if (value && typeof value === 'object') {
    const direct = value[side] ?? value[`${side}Score`] ?? value[`${side}_score`];
    if (direct !== undefined && direct !== null && direct !== '') return String(direct);
  }
  if (typeof value === 'string') {
    const parts = value.trim().split(/[-:]/).map((part) => part.trim());
    if (parts.length === 2 && parts.every((part) => part !== '' && Number.isFinite(Number(part)))) {
      return side === 'home' ? parts[0] : parts[1];
    }
  }
  return null;
}

function normalizeMatch(match) {
  if (!match || typeof match !== 'object') return null;

  const fixture = match.fixture && typeof match.fixture === 'object' ? match.fixture : {};
  const statusValue = match.status ?? fixture.status;
  const statusObject = statusValue && typeof statusValue === 'object' ? statusValue : {};
  const rawStatus = String(
    statusObject.state || statusObject.short || statusObject.code ||
    statusObject.name || match.status_state || (typeof statusValue === 'string' ? statusValue : '') || ''
  ).toLowerCase().replace(/[ -]+/g, '_');
  const statusText = String(
    match.status_text || statusObject.description || statusObject.long ||
    statusObject.name || statusObject.short || (typeof match.status === 'string' ? match.status : '') || 'Unknown'
  );
  const normalizedStatusText = statusText.toLowerCase();

  const isLive = /(^|_)(live|inplay|in_play|1h|2h|ht|et|pen|first_half|second_half|half_time|extra_time|break_time)(_|$)/.test(rawStatus) ||
    /live|in.?play|first half|second half|half.?time|extra time|penalt|break time/.test(normalizedStatusText);
  const isFinished = !isLive && (
    /(^|_)(finished|complete|completed|ft|aet|pens|full_time|after_extra_time|after_penalties)(_|$)/.test(rawStatus) ||
    /finished|full time|after extra|after penalties|completed/.test(normalizedStatusText)
  );
  const unavailable = ['postponed', 'cancelled', 'canceled', 'abandoned', 'suspended'].some((value) =>
    rawStatus.includes(value) || normalizedStatusText.includes(value)
  );
  const isUpcoming = !isLive && !isFinished && !unavailable;

  const date = match.time || match.date || match.kickoff || match.kickoff_time ||
    match.start_time || match.startTime || match.datetime || match.startDate || fixture.date || null;
  const homeTeam = match.home_team || match.homeTeam || match.home || match.teams?.home || fixture.teams?.home || {};
  const awayTeam = match.away_team || match.awayTeam || match.away || match.teams?.away || fixture.teams?.away || {};
  const homeName = teamName(homeTeam) || String(match.home_name || match.homeName || fixture.homeName || '').trim();
  const awayName = teamName(awayTeam) || String(match.away_name || match.awayName || fixture.awayName || '').trim();
  if (!homeName || !awayName || !date || !Number.isFinite(Date.parse(date))) return null;

  const matchUrlRaw = match.url || match.match_url || match.matchUrl || null;
  let matchUrl = null;
  if (matchUrlRaw) {
    try { matchUrl = new URL(matchUrlRaw, SPORT_SCORE_BASE_URL).toString(); } catch (_) { /* ignore invalid provider URL */ }
  }
  const slug = match.slug || match.match_slug || match.id || match.match_id || fixture.id || null;
  const providerKey = matchUrl || String(slug || `${homeName}-${awayName}-${date}`);
  const hash = crypto.createHash('sha1').update(providerKey).digest();
  const providerFixtureId = 100000000 + (hash.readUInt32BE(0) % 900000000);

  const score = match.score || match.scores || match.goals || fixture.score || {};
  const homeScore = match.home_score ?? match.homeScore ?? scoreValue(score, 'home');
  const awayScore = match.away_score ?? match.awayScore ?? scoreValue(score, 'away');
  const competition = match.competition || match.league || match.tournament || fixture.league || '';
  const leagueName = typeof competition === 'string'
    ? competition
    : String(competition.name || competition.title || competition.shortName || '');

  return {
    id: providerFixtureId,
    providerMatchId: slug == null ? null : String(slug),
    sport: 'Football',
    league: leagueName || 'Football',
    name: `${homeName} vs ${awayName}`,
    date: new Date(date).toISOString(),
    statusShort: statusText,
    statusState: rawStatus,
    isLive,
    isFinished,
    isUpcoming,
    homeName,
    homeLogo: match.home_logo || match.homeLogo || homeTeam.logo || homeTeam.image || '',
    homeScore: homeScore == null || homeScore === '' ? null : String(homeScore),
    awayName,
    awayLogo: match.away_logo || match.awayLogo || awayTeam.logo || awayTeam.image || '',
    awayScore: awayScore == null || awayScore === '' ? null : String(awayScore),
    source: 'sportscore.com',
    matchUrl,
    providerFixtureId,
  };
}

function extractMatches(payload) {
  if (Array.isArray(payload)) return payload;
  const candidates = [
    payload?.matches,
    payload?.fixtures,
    payload?.data,
    payload?.response,
    payload?.results,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
    if (candidate && typeof candidate === 'object') {
      for (const nested of [candidate.matches, candidate.fixtures, candidate.data, candidate.response, candidate.results]) {
        if (Array.isArray(nested)) return nested;
      }
    }
  }
  return [];
}

async function getFootballMatches(limit = 50) {
  const response = await client.get('/api/widget/matches/', {
    params: { sport: 'football', limit: Math.min(Math.max(Number(limit) || 50, 1), 50), src: 'goalvibe' },
  });
  const matches = extractMatches(response.data);
  if (!matches.length && response.data && typeof response.data === 'object' &&
      !['matches', 'fixtures', 'data', 'response', 'results'].some((key) => Array.isArray(response.data[key]))) {
    throw new Error('SportScore returned an unrecognised matches envelope.');
  }
  return matches.map(normalizeMatch).filter(Boolean);
}

async function getFootballFixtures(date, status, limit = 100) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new TypeError('SportScore fixture date must use YYYY-MM-DD.');
  if (status && !['live', 'finished', 'upcoming'].includes(status)) throw new TypeError('Invalid SportScore fixture status.');
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 100);
  const cacheKey = [date, status || 'all', safeLimit].join(':');
  const cached = fixtureResponseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.matches;
  const params = { sport: 'football', date, limit: safeLimit, src: 'goalvibe' };
  if (status) params.status = status;
  const response = await client.get('/api/v1/fixtures/', { params });
  const matches = extractMatches(response.data);
  if (!matches.length && response.data && typeof response.data === 'object' && !['matches', 'fixtures', 'data', 'response', 'results'].some((key) => Array.isArray(response.data[key]))) throw new Error('SportScore fixtures endpoint returned an unrecognised response envelope.');
  const normalized = matches.map(normalizeMatch).filter(Boolean);
  fixtureResponseCache.set(cacheKey, { matches: normalized, expiresAt: Date.now() + FIXTURE_CACHE_TTL_MS });
  return normalized;
}
module.exports = { SPORT_SCORE_BASE_URL, getFootballMatches, getFootballFixtures, normalizeMatch, extractMatches };
