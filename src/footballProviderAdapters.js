'use strict';

const axios = require('axios');

const HIGHLIGHTLY_KEY = process.env.HIGHLIGHTLY_API_KEY || '';
const HIGHLIGHTLY_BASE_URL = process.env.HIGHLIGHTLY_BASE_URL || 'https://soccer.highlightly.net';
const ALLSPORTS_KEY = process.env.ALLSPORTS_API_KEY || '';
const WORLD_CUP_TOKEN = process.env.WORLDCUP26_TOKEN || '';

const highlightly = axios.create({
  baseURL: HIGHLIGHTLY_BASE_URL.replace(/\/$/, ''),
  timeout: 9000,
  headers: { Accept: 'application/json', ...(HIGHLIGHTLY_KEY ? { 'x-rapidapi-key': HIGHLIGHTLY_KEY } : {}) },
});
const allSports = axios.create({
  baseURL: 'https://apiv2.allsportsapi.com/football/',
  timeout: 9000,
});
const worldCup = axios.create({
  baseURL: process.env.WORLDCUP26_BASE_URL || 'https://worldcup26.ir',
  timeout: 9000,
  headers: WORLD_CUP_TOKEN ? { Authorization: `Bearer ${WORLD_CUP_TOKEN}` } : {},
});

function asNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function parseScore(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}
function statusFlags(raw) {
  const s = String(raw || '').toLowerCase();
  const finished = /finished|final|completed|complete|full[ -]?time|after extra|after penalties|awarded|\\bft\\b/.test(s);
  const live = !finished &&
    /first half|second half|half[ -]?time|in progress|live|playing|extra time|penalt|break time|\\bperiod\\b/.test(s);
  const upcoming = !live && !finished && !/postponed|cancelled|abandoned|suspended/.test(s);
  return { live, finished, upcoming };
}
function toFixture(input, source) {
  const homeName = input.homeName;
  const awayName = input.awayName;
  const date = input.date;
  if (!homeName || !awayName || !date || !Number.isFinite(Date.parse(date))) return null;
  const flags = statusFlags(input.status);
  const id = input.id || `${homeName}-${awayName}-${date}`;
  const short = flags.finished ? 'FT' : flags.live ? 'LIVE' : 'NS';
  const elapsed = asNumber(input.elapsed);
  const homeScore = parseScore(input.homeScore);
  const awayScore = parseScore(input.awayScore);
  return {
    fixture: { id, date: new Date(date).toISOString(), timestamp: Math.floor(Date.parse(date) / 1000), timezone: 'UTC', referee: input.referee || '', status: { short, long: input.status || (flags.live ? 'In Play' : flags.finished ? 'Match Finished' : 'Not Started'), elapsed } },
    league: { id: asNumber(input.leagueId) || 0, name: input.league || '', country: input.country || '', logo: input.leagueLogo || '', flag: '', season: new Date(date).getUTCFullYear(), round: input.round || '' },
    name: `${homeName} vs ${awayName}`,
    teams: {
      home: { id: asNumber(input.homeId) || 0, name: homeName, logo: input.homeLogo || '', winner: flags.finished && homeScore !== null && awayScore !== null ? homeScore > awayScore : null },
      away: { id: asNumber(input.awayId) || 0, name: awayName, logo: input.awayLogo || '', winner: flags.finished && homeScore !== null && awayScore !== null ? awayScore > homeScore : null },
    },
    goals: { home: homeScore, away: awayScore },
    score: { halftime: { home: null, away: null }, fulltime: { home: flags.finished ? homeScore : null, away: flags.finished ? awayScore : null } },
    isLive: flags.live,
    isFinished: flags.finished,
    isUpcoming: flags.upcoming,
    source,
    sources: [source],
    providerIds: { [source]: String(id) },
  };
}
function normalizeHighlightly(m) {
  const state = m.state || {};
  const home = m.homeTeam || m.home || {};
  const away = m.awayTeam || m.away || {};
  const score = state.score || m.score || {};
  const currentScore = String(score.current || m.currentScore || '');
  const scoreParts = currentScore.match(/^(\d+)\s*[-:]\s*(\d+)$/);

  return toFixture({
    id: m.id,
    date: m.date || m.startDate || m.kickoff,
    status: state.description || state.name || m.status,
    elapsed: state.clock?.minute ?? state.clock ?? m.minute,
    homeName: home.name || home.displayName || m.homeTeamName,
    awayName: away.name || away.displayName || m.awayTeamName,
    homeId: home.id,
    awayId: away.id,
    homeLogo: home.logo || home.image || '',
    awayLogo: away.logo || away.image || '',
    homeScore: score.home ?? score.homeScore ?? scoreParts?.[1] ?? m.homeScore,
    awayScore: score.away ?? score.awayScore ?? scoreParts?.[2] ?? m.awayScore,
    leagueId: m.league?.id,
    league: m.league?.name || m.leagueName || '',
    country: m.league?.country?.name || m.country?.name || '',
    leagueLogo: m.league?.logo || '',
    round: m.round || '',
  }, 'highlightly');
}

function normalizeAllSports(m) {
  const date = m.event_date && m.event_time ? `${m.event_date}T${m.event_time}:00Z` : m.event_date;
  const status = m.event_live === '1' ? `In progress ${m.event_status || ''}` : (m.event_status || '');
  const result = String(m.event_final_result || m.event_ft_result || '').match(/^(\d+)\s*[-:]\s*(\d+)$/);
  const half = String(m.event_halftime_result || '').match(/^(\d+)\s*[-:]\s*(\d+)$/);
  const fixture = toFixture({
    id: m.event_key, date, status,
    elapsed: m.event_status?.match(/\d+/)?.[0],
    homeName: m.event_home_team, awayName: m.event_away_team,
    homeId: m.home_team_key, awayId: m.away_team_key,
    homeLogo: m.home_team_logo, awayLogo: m.away_team_logo,
    homeScore: result?.[1] ?? null, awayScore: result?.[2] ?? null,
    leagueId: m.league_key, league: m.league_name, country: m.country_name,
    leagueLogo: m.league_logo, round: m.league_round, referee: m.event_referee,
  }, 'allsportsapi');
  if (fixture && half) {
    fixture.score.halftime = { home: Number(half[1]), away: Number(half[2]) };
  }
  return fixture;
}
function extractArray(payload, depth = 0) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object' || depth > 3) return [];
  const keys = ['events', 'matches', 'fixtures', 'games', 'items', 'results', 'data', 'response', 'result', 'payload'];
  for (const key of keys) {
    const value = payload[key];
    if (Array.isArray(value)) return value;
  }
  for (const key of keys) {
    const value = payload[key];
    if (value && typeof value === 'object') {
      const nested = extractArray(value, depth + 1);
      if (nested.length) return nested;
    }
  }
  return [];
}

function normalizeTheSportsDbEvent(event) {
  if (!event || typeof event !== 'object') return null;
  const date = event.strTimestamp || (event.dateEvent
    ? `${event.dateEvent}T${event.strTime || '12:00:00'}Z`
    : event.dateEventLocal);
  const homeScore = event.intHomeScore ?? event.intHomeScoreFT ?? event.intHomeScore90;
  const awayScore = event.intAwayScore ?? event.intAwayScoreFT ?? event.intAwayScore90;
  return toFixture({
    id: event.idEvent || event.idAPIfootball || event.id,
    date,
    status: event.strStatus || event.strProgress || event.strPostponed || '',
    elapsed: event.intProgress,
    homeName: event.strHomeTeam,
    awayName: event.strAwayTeam,
    homeId: event.idHomeTeam,
    awayId: event.idAwayTeam,
    homeLogo: event.strHomeTeamBadge || '',
    awayLogo: event.strAwayTeamBadge || '',
    homeScore,
    awayScore,
    leagueId: event.idLeague,
    league: event.strLeague || 'Football',
    country: event.strCountry || '',
    leagueLogo: event.strLeagueBadge || '',
    round: event.intRound || event.strRound || '',
    referee: event.strReferee || '',
  }, 'thesportsdb');
}
function normalizeWorldCupMatch(m) {
  if (!m || typeof m !== 'object') return null;
  const home = m.homeTeam || m.home || m.team1 || m.localteam || m.home_team || {};
  const away = m.awayTeam || m.away || m.team2 || m.visitorteam || m.away_team || {};
  const score = m.score || m.scores || m.result || {};
  const date = m.date || m.startDate || m.kickoff || m.start_time || m.match_date ||
    m.fixture?.date || m.time?.utc || m.scheduled;
  const homeName = home.name || home.displayName || m.homeTeamName || m.home_team_name ||
    m.event_home_team || m.localteam_name || m.team1_name;
  const awayName = away.name || away.displayName || m.awayTeamName || m.away_team_name ||
    m.event_away_team || m.visitorteam_name || m.team2_name;
  const current = String((typeof score === 'string' ? score : '') || score.current || score.fulltime || score.fullTime || m.currentScore ||
    m.score_string || m.event_final_result || m.event_ft_result || '');
  const parts = current.match(/(\d+)\s*[-:]\s*(\d+)/);
  return toFixture({
    id: m.id || m.matchId || m.match_id || m.fixture?.id || m.event_key,
    date,
    status: m.status?.long || m.status?.name || m.status || m.state?.description || m.match_status,
    elapsed: m.elapsed || m.minute || m.status?.elapsed,
    homeName, awayName,
    homeId: home.id || home.team_id || m.home_team_id,
    awayId: away.id || away.team_id || m.away_team_id,
    homeLogo: home.logo || home.image || m.home_logo || m.home_team_logo,
    awayLogo: away.logo || away.image || m.away_logo || m.away_team_logo,
    homeScore: score.home ?? score.homeScore ?? m.homeScore ?? m.home_score ?? parts?.[1],
    awayScore: score.away ?? score.awayScore ?? m.awayScore ?? m.away_score ?? parts?.[2],
    leagueId: m.league?.id || m.competition?.id || m.league_id,
    league: m.league?.name || m.competition?.name || m.league_name || 'FIFA World Cup',
    country: m.country || 'International',
    round: m.round || m.stage || m.group || '',
  }, 'worldcup26');
}

const FREE_FOOTBALL_BASE_URL = String(process.env.FREE_FOOTBALL_API_BASE_URL || 'https://worldcup26.ir').replace(/\/+$/, '');
const freeFootball = axios.create({ baseURL: FREE_FOOTBALL_BASE_URL, timeout: 12000, headers: { Accept: 'application/json' } });
let freeFootballLeaguesCache = { expiresAt: 0, rows: [] };
let freeFootballMetaCache = { expiresAt: 0, value: null };

function unwrapRecords(payload, keys) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    const value = payload?.[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') {
      for (const nested of keys) if (Array.isArray(value[nested])) return value[nested];
    }
  }
  return [];
}
async function getFreeFootballMeta() {
  if (freeFootballMetaCache.expiresAt > Date.now()) return freeFootballMetaCache.value;
  try {
    const response = await freeFootball.get('/get/soccer/meta');
    freeFootballMetaCache = { expiresAt: Date.now() + 60000, value: response.data };
    return response.data;
  } catch (error) {
    // Meta is diagnostic only; a transient metadata outage must not suppress fixtures.
    return null;
  }
}
async function getFreeFootballLeagues() {
  if (freeFootballLeaguesCache.expiresAt > Date.now()) return freeFootballLeaguesCache.rows;
  const response = await freeFootball.get('/get/soccer/leagues', { params: { kind: 'all', available: 'true' } });
  const rows = unwrapRecords(response.data, ['leagues', 'data', 'response', 'results']);
  freeFootballLeaguesCache = { expiresAt: Date.now() + 300000, rows };
  return rows;
}
function normalizeFreeFootballMatch(match, league) {
  if (!match || typeof match !== 'object') return null;
  const competition = match.competition || match.league || {};
  const competitors = match.competitors || match.teams || [];
  const home = match.homeTeam || match.home || competitors.find?.(x => /home|local/i.test(String(x.homeAway || x.position || x.side || ''))) || competitors[0] || {};
  const away = match.awayTeam || match.away || competitors.find?.(x => /away|visitor/i.test(String(x.homeAway || x.position || x.side || ''))) || competitors[1] || {};
  const statusValue = match.status?.type?.detail || match.status?.type?.name || match.status?.type?.state || match.status?.long || match.status?.description || match.status || match.state || match.event_status || '';
  const status = statusValue && typeof statusValue === 'object' ? (statusValue.detail || statusValue.long || statusValue.name || '') : statusValue;
  const date = match.date || match.startDate || match.kickoff || match.start_time || match.match_date || match.fixture?.date || match.event_date;
  const scoreText = String(match.score?.current || match.score?.display || match.result || match.event_final_result || '');
  const scoreParts = scoreText.match(/(\d+)\s*[-:]\s*(\d+)/);
  const homeScore = home.score ?? match.homeScore ?? match.home_score ?? match.score?.home ?? scoreParts?.[1];
  const awayScore = away.score ?? match.awayScore ?? match.away_score ?? match.score?.away ?? scoreParts?.[2];
  return toFixture({
    id: match.id || match.eventId || match.event_id || match.match_id || match.fixture?.id,
    date,
    status,
    elapsed: match.clock?.displayValue || match.elapsed || match.minute || match.status?.clock,
    homeName: home.name || home.displayName || match.homeTeamName || match.home_team_name || match.event_home_team,
    awayName: away.name || away.displayName || match.awayTeamName || match.away_team_name || match.event_away_team,
    homeId: home.id || home.team_id, awayId: away.id || away.team_id,
    homeLogo: home.logo || home.logoUrl || home.crest || '', awayLogo: away.logo || away.logoUrl || away.crest || '',
    homeScore, awayScore,
    leagueId: competition.id || league?.id || match.league_id,
    league: competition.name || league?.name || match.league_name || '',
    country: competition.country || league?.country || 'International',
    leagueLogo: competition.logo || league?.logo || '',
    round: match.round || match.stage || match.group || '',
  }, 'free-football-api');
}
async function getFreeFootballFixtures(date, options = {}) {
  const requestedDate = String(date || new Date().toISOString().slice(0, 10));
  const compactDate = requestedDate.replace(/-/g, '');
  if (compactDate.length !== 8 || [...compactDate].some(character => character < '0' || character > '9')) throw Object.assign(new Error('A valid fixture date is required.'), { code: 'INVALID_ARGUMENT' });
  const leagues = await getFreeFootballLeagues();
  const selected = options.league
    ? leagues.filter(row => String(row.slug || row.key || row.id || row.name) === String(options.league))
    : leagues.filter(row => row.available !== false && row.isAvailable !== false);
  // The upstream service allows 120 req/min. Cap each fan-out to avoid exhausting its public quota.
  const targets = selected.slice(0, options.league ? 1 : 8);
  const settled = await Promise.allSettled(targets.map(async league => {
    const slug = league.slug || league.key || league.id;
    if (!slug) return [];
    const response = await freeFootball.get('/get/soccer/' + encodeURIComponent(String(slug)) + '/scoreboard', { params: { dates: compactDate } });
    const rows = unwrapRecords(response.data, ['events', 'matches', 'fixtures', 'data', 'response', 'results']);
    return rows.map(row => normalizeFreeFootballMatch(row, league)).filter(Boolean);
  }));
  const fixtures = [];
  const failures = [];
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') fixtures.push(...result.value);
    else failures.push({ league: targets[index]?.slug || targets[index]?.name || 'unknown', error: result.reason?.code || 'LEAGUE_FEED_FAILED' });
  });
  if (!fixtures.length && failures.length) {
    const error = new Error('The free football API returned no usable scoreboard data.');
    error.code = 'FREE_FOOTBALL_API_UNAVAILABLE';
    error.failures = failures;
    throw error;
  }
  const meta = await getFreeFootballMeta();
  return { response: fixtures, meta: meta ? { lastSync: meta.lastSuccessfulSync || meta.last_successful_sync || meta.lastSync || meta.last_sync || meta.last_sync_at || null } : null, leaguesQueried: targets.length, leagueFailures: failures };
}

async function getHighlightlyFixtures(date) {
  if (!HIGHLIGHTLY_KEY) return [];
  const response = await highlightly.get('/matches', { params: { date, limit: 100, offset: 0 } });
  return extractArray(response.data).map(normalizeHighlightly).filter(Boolean);
}
async function getAllSportsLive() {
  if (!ALLSPORTS_KEY) return [];
  const response = await allSports.get('', { params: { met: 'Livescore', APIkey: ALLSPORTS_KEY, timezone: 'UTC' } });
  if (response.data?.success === 0) throw new Error(response.data?.error || 'AllSportsAPI rejected the request');
  return extractArray(response.data).map(normalizeAllSports).filter(Boolean);
}
async function getWorldCup26Fixtures() {
  if (!WORLD_CUP_TOKEN) throw Object.assign(new Error('WORLDCUP26_TOKEN is not configured; add the WorldCup26 account JWT in the backend environment.'), { code:'PROVIDER_NOT_CONFIGURED' });
  // This source is tournament-specific, not a worldwide league feed.
  const response = await worldCup.get('/get/matches');
  return extractArray(response.data).map(normalizeWorldCupMatch).filter(Boolean);
}
function getStatus() {
  return {
    highlightly: { configured: Boolean(HIGHLIGHTLY_KEY), role: 'football_backup', baseUrl: HIGHLIGHTLY_BASE_URL, scope: 'football fixtures and match data' },
    allSportsApi: { configured: Boolean(ALLSPORTS_KEY), role: 'football_backup', baseUrl: 'https://apiv2.allsportsapi.com/football/', scope: 'football livescores and fixtures' },
    worldCup26: { configured: Boolean(WORLD_CUP_TOKEN), role: 'tournament_only', scope: 'World Cup 2026 only; requires account JWT' },
    freeFootballApi: { configured: true, available: true, requiresApiKey: false, rateLimited: true, baseUrl: FREE_FOOTBALL_BASE_URL, scope: 'Public database-backed football scoreboards; freshness depends on upstream sync.' },
  };
}
module.exports = { getHighlightlyFixtures, getAllSportsLive, getWorldCup26Fixtures, getFreeFootballFixtures, getFreeFootballLeagues, getFreeFootballMeta, normalizeFreeFootballMatch, getStatus, normalizeHighlightly, normalizeAllSports, normalizeWorldCupMatch, normalizeTheSportsDbEvent, extractArray };
