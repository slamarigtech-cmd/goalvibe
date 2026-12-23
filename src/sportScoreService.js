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

client.interceptors.response.use(undefined, async (error) => {
  const attempt = error.config?.__goalvibeRetryAttempt || 0;
  const status = error.response?.status;
  const retryable = !error.response ||
    status === 429 ||
    status === 502 ||
    status === 503 ||
    status === 504;
  if (!retryable || attempt >= 2 || !error.config) throw error;

  error.config.__goalvibeRetryAttempt = attempt + 1;
  await new Promise((resolve) =>
    setTimeout(resolve, 350 * (attempt + 1))
  );
  return client.request(error.config);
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

  const isLive = /(^|_)(live|inplay|in_play|in_progress|playing|1h|2h|1st|2nd|ht|et|pen|first_half|second_half|half_time|extra_time|break_time)(_|$)/.test(rawStatus) ||
    /live|in.?play|in.?progress|playing|first half|second half|half.?time|extra time|penalt|break time/.test(normalizedStatusText);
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
  let matchSlug = match.slug || match.match_slug || null;
  if (matchUrlRaw) {
    try {
      matchUrl = new URL(matchUrlRaw, SPORT_SCORE_BASE_URL).toString();
      const pathParts = new URL(matchUrl).pathname.split('/').filter(Boolean);
      matchSlug = matchSlug || pathParts[pathParts.length - 1] || null;
    } catch (_) { /* ignore invalid provider URL */ }
  }
  const slug = matchSlug || match.id || match.match_id || fixture.id || null;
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

  const rawElapsed = match.elapsed ?? match.minute ?? match.live_minute ??
    match.time_elapsed ??
    fixture.elapsed ?? statusObject.elapsed ?? statusObject.minute ??
    match.clock?.minute ?? match.clock?.displayValue ?? null;
  let elapsed = null;
  if (typeof rawElapsed === 'number' && Number.isFinite(rawElapsed)) {
    elapsed = Math.max(0, Math.floor(rawElapsed));
  } else if (typeof rawElapsed === 'string') {
    const m = rawElapsed.match(/(\d+)/);
    if (m) elapsed = parseInt(m[1], 10);
  }
  const displayClock = typeof rawElapsed === 'string' && rawElapsed.trim()
    ? rawElapsed.trim().replace(/'$/, '')
    : (elapsed != null ? String(elapsed) : null);

  return {
    id: providerFixtureId,
    providerMatchId: (match.id ?? match.match_id ?? fixture.id) == null ? null : String(match.id ?? match.match_id ?? fixture.id),
    providerMatchSlug: matchSlug ? String(matchSlug) : null,
    sport: 'Football',
    league: leagueName || 'Football',
    name: `${homeName} vs ${awayName}`,
    date: new Date(date).toISOString(),
    statusShort: statusText,
    statusState: rawStatus,
    elapsed,
    displayClock,
    isLive,
    isFinished,
    isUpcoming,
    homeName,
    homeLogo: match.home_logo || match.homeLogo || homeTeam.logo || homeTeam.image || '',
    homeSlug: homeTeam.slug || homeTeam.team_slug || match.home_slug || match.home_team_slug || '',
    homeScore: homeScore == null || homeScore === '' ? null : String(homeScore),
    awayName,
    awayLogo: match.away_logo || match.awayLogo || awayTeam.logo || awayTeam.image || '',
    awaySlug: awayTeam.slug || awayTeam.team_slug || match.away_slug || match.away_team_slug || '',
    competitionSlug: (competition && typeof competition === 'object' ? (competition.slug || competition.competition_slug || '') : (match.competition_slug || match.league_slug || '')),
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

const SPORT_SCORE_WIDGETS = Object.freeze({
  football: ['matches','match','team','standings','topscorers','player','bracket','tracker'],
  basketball: ['matches','match','team','standings','topscorers','player','leaders','team-leaders','bracket','tracker'],
  cricket: ['matches','match','team','standings','topscorers','player','bracket','tracker'],
  tennis: ['matches','match','team','standings','topscorers','player','bracket','tracker'],
});

async function getWidget(widget, params = {}) {
  const allowed = ['matches','match','team','standings','topscorers','player','leaders','team-leaders','bracket','tracker'];
  if (!allowed.includes(widget)) throw Object.assign(new Error('Unsupported SportScore widget.'), { code:'UNSUPPORTED_CAPABILITY' });
  const sport = String(params.sport || 'football').toLowerCase();
  if (!SPORT_SCORE_WIDGETS[sport]?.includes(widget)) {
    throw Object.assign(new Error('SportScore does not advertise this widget for the selected sport.'), { code:'UNSUPPORTED_CAPABILITY', provider:'sportscore', sport, capability:widget });
  }
  const query = { ...params, sport, src:'goalvibe' };
  delete query.sportPath;
  const response = await client.get(`/api/widget/${widget}/`, { params:query, validateStatus:() => true });
  if (response.status < 200 || response.status >= 300) {
    const error = Object.assign(new Error(`SportScore ${widget} endpoint returned HTTP ${response.status}.`), {
      code:response.status === 404 ? 'PROVIDER_RESOURCE_NOT_FOUND' : 'PROVIDER_HTTP_ERROR',
      status:response.status,
      provider:'sportscore',
      resource:widget
    });
    throw error;
  }
  let payload = response.data;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); }
    catch (_) { throw Object.assign(new Error('SportScore returned a non-JSON response for a successful request.'), { code:'INVALID_PROVIDER_RESPONSE', provider:'sportscore', resource:widget }); }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw Object.assign(new Error('SportScore returned an invalid JSON object.'), { code:'INVALID_PROVIDER_RESPONSE', provider:'sportscore', resource:widget });
  }
  return payload;
}

async function getMatches(sport = 'football', limit = 50) {
  return getWidget('matches', { sport, limit:Math.min(50,Math.max(1,Number(limit)||50)) });
}
async function getMatch(sport, idOrSlug, bySlug = false) {
  const value = String(idOrSlug || '').trim();
  if (!value) throw Object.assign(new Error('A match id or slug is required.'), { code:'INVALID_ARGUMENT' });
  return getWidget('match', { sport, ...(bySlug ? { slug:value } : { id:value }) });
}
async function getTeam(sport, slug, limit = 10) {
  if (!slug) throw Object.assign(new Error('A team slug is required.'), { code:'INVALID_ARGUMENT' });
  return getWidget('team', { sport, slug, limit:Math.min(30,Math.max(1,Number(limit)||10)) });
}
async function getStandings(sport, slug) {
  if (!slug) throw Object.assign(new Error('A competition slug is required.'), { code:'INVALID_ARGUMENT' });
  return getWidget('standings', { sport, slug });
}
async function getTopScorers(sport, slug, stat = 'goals', limit = 20) {
  if (!slug) throw Object.assign(new Error('A competition slug is required.'), { code:'INVALID_ARGUMENT' });
  if (!['goals','assists'].includes(stat)) throw Object.assign(new Error('stat must be goals or assists.'), { code:'INVALID_ARGUMENT' });
  return getWidget('topscorers', { sport, slug, stat, limit:Math.min(50,Math.max(1,Number(limit)||20)) });
}
async function getPlayer(sport, slug) {
  if (!slug) throw Object.assign(new Error('A player slug is required.'), { code:'INVALID_ARGUMENT' });
  return getWidget('player', { sport, slug });
}
async function getLeaders(sport, slug, limit = 20) {
  if (!slug) throw Object.assign(new Error('A competition slug is required.'), { code:'INVALID_ARGUMENT' });
  return getWidget('leaders', { sport, slug, limit:Math.min(30,Math.max(1,Number(limit)||20)) });
}
async function getTeamLeaders(sport, slug, limit = 20) {
  if (!slug) throw Object.assign(new Error('A competition slug is required.'), { code:'INVALID_ARGUMENT' });
  return getWidget('team-leaders', { sport, slug, limit:Math.min(40,Math.max(1,Number(limit)||20)) });
}
async function getBracket(sport, slug) {
  if (!slug) throw Object.assign(new Error('A competition slug is required.'), { code:'INVALID_ARGUMENT' });
  return getWidget('bracket', { sport, slug });
}
async function getTracker(sport, id) {
  if (!id) throw Object.assign(new Error('A match id is required.'), { code:'INVALID_ARGUMENT' });
  return getWidget('tracker', { sport, id });
}

async function getLiveFootballMatches() {
  try {
    const widgetMatches = await getFootballMatches(100);
    const liveWidget = widgetMatches.filter(m => m.isLive);
    if (liveWidget.length > 0) return liveWidget;
  } catch (e) {
    console.warn('[sportscore] getFootballMatches failed:', e.message);
  }
  try {
    const today = new Date().toISOString().slice(0, 10);
    const fixtureMatches = await getFootballFixtures(today, 'live', 100);
    const liveFixtures = fixtureMatches.filter(m => m.isLive);
    if (liveFixtures.length > 0) return liveFixtures;
  } catch (e) {
    console.warn('[sportscore] getFootballFixtures live failed:', e.message);
  }
  try {
    const today = new Date().toISOString().slice(0, 10);
    const allToday = await getFootballFixtures(today, undefined, 100);
    return allToday.filter(m => m.isLive);
  } catch (e) {
    console.warn('[sportscore] getFootballFixtures all failed:', e.message);
  }
  return [];
}

module.exports = { SPORT_SCORE_BASE_URL, SPORT_SCORE_WIDGETS, getWidget, getMatches, getMatch, getTeam, getStandings, getTopScorers, getPlayer, getLeaders, getTeamLeaders, getBracket, getTracker, getFootballMatches, getFootballFixtures, getLiveFootballMatches, normalizeMatch, extractMatches };
