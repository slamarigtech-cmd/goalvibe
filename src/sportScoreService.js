'use strict';

const axios = require('axios');
const crypto = require('crypto');

const SPORT_SCORE_BASE_URL = 'https://sportscore.com';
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

  const statusObject = match.status && typeof match.status === 'object' ? match.status : {};
  const rawStatus = String(
    statusObject.state || statusObject.short || statusObject.code ||
    statusObject.name || match.status_state || match.status || ''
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
    match.start_time || match.startTime || match.datetime || match.startDate || null;
  const homeTeam = match.home_team || match.homeTeam || match.home || match.teams?.home || {};
  const awayTeam = match.away_team || match.awayTeam || match.away || match.teams?.away || {};
  const homeName = teamName(homeTeam) || String(match.home_name || match.homeName || '').trim();
  const awayName = teamName(awayTeam) || String(match.away_name || match.awayName || '').trim();
  if (!homeName || !awayName || !date || !Number.isFinite(Date.parse(date))) return null;

  const matchUrlRaw = match.url || match.match_url || match.matchUrl || null;
  let matchUrl = null;
  if (matchUrlRaw) {
    try { matchUrl = new URL(matchUrlRaw, SPORT_SCORE_BASE_URL).toString(); } catch (_) { /* ignore invalid provider URL */ }
  }
  const slug = match.slug || match.match_slug || match.id || match.match_id || null;
  const providerKey = matchUrl || String(slug || `${homeName}-${awayName}-${date}`);
  const hash = crypto.createHash('sha1').update(providerKey).digest();
  const providerFixtureId = 100000000 + (hash.readUInt32BE(0) % 900000000);

  const score = match.score || match.scores || {};
  const homeScore = match.home_score ?? match.homeScore ?? scoreValue(score, 'home');
  const awayScore = match.away_score ?? match.awayScore ?? scoreValue(score, 'away');
  const competition = match.competition || match.league || match.tournament || '';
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
    payload?.data,
    payload?.response,
    payload?.results,
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
    if (candidate && typeof candidate === 'object') {
      for (const nested of [candidate.matches, candidate.data, candidate.response, candidate.results]) {
        if (Array.isArray(nested)) return nested;
      }
    }
  }
  return [];
}

async function getFootballMatches(limit = 50, options = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 50);
  const date = options.date;
  const status = options.status;
  if (date) {
    // The widget endpoint mixes live and recent results. Use the day/status
    // fixtures endpoint for accurate live, upcoming and completed filters.
    const response = await client.get('/api/v1/fixtures/', {
      params: {
        sport: 'football',
        date,
        ...(status ? { status } : {}),
        limit: safeLimit,
        src: 'goalvibe',
      },
    });
    const matches = extractMatches(response.data);
    if (!matches.length && response.data && typeof response.data === 'object' &&
        !['matches', 'data', 'response', 'results'].some((key) => Array.isArray(response.data[key]))) {
      throw new Error('SportScore fixtures endpoint returned an unrecognised matches envelope.');
    }
    return matches.map(normalizeMatch).filter(Boolean);
  }

  const response = await client.get('/api/widget/matches/', {
    params: { sport: 'football', limit: safeLimit, src: 'goalvibe' },
  });
  const matches = extractMatches(response.data);
  if (!matches.length && response.data && typeof response.data === 'object' &&
      !['matches', 'data', 'response', 'results'].some((key) => Array.isArray(response.data[key]))) {
    throw new Error('SportScore returned an unrecognised matches envelope.');
  }
  return matches.map(normalizeMatch).filter(Boolean);
}

module.exports = { SPORT_SCORE_BASE_URL, getFootballMatches, normalizeMatch, extractMatches };
