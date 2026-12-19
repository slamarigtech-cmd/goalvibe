const axios = require('axios');

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';

// Map of major league codes and their API-Football compatible IDs
const MAJOR_LEAGUES = [
  { code: 'eng.1', id: 39, name: 'Premier League', country: 'England', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png' },
  { code: 'esp.1', id: 140, name: 'La Liga', country: 'Spain', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/15.png' },
  { code: 'ita.1', id: 135, name: 'Serie A', country: 'Italy', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/12.png' },
  { code: 'ger.1', id: 78, name: 'Bundesliga', country: 'Germany', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/10.png' },
  { code: 'fra.1', id: 61, name: 'Ligue 1', country: 'France', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/9.png' },
  { code: 'uefa.champions', id: 2, name: 'UEFA Champions League', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2.png' },
  { code: 'uefa.europa', id: 3, name: 'UEFA Europa League', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2035.png' },
  { code: 'uefa.europa.conf', id: 848, name: 'UEFA Conference League', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/21021.png' },
  { code: 'uefa.nations', id: 5, name: 'UEFA Nations League', country: 'Europe', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/20963.png' },
  { code: 'eng.fa', id: 45, name: 'FA Cup', country: 'England', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/40.png' },
  { code: 'eng.league_cup', id: 48, name: 'Carabao Cup', country: 'England', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/24.png' },
  { code: 'esp.copa_del_rey', id: 143, name: 'Copa del Rey', country: 'Spain', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/80.png' },
  { code: 'ita.coppa_italia', id: 137, name: 'Coppa Italia', country: 'Italy', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/77.png' },
  { code: 'ger.dfb_pokal', id: 81, name: 'DFB Pokal', country: 'Germany', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/76.png' },
  { code: 'usa.1', id: 253, name: 'MLS', country: 'USA', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/19.png' },
  { code: 'sau.1', id: 307, name: 'Saudi Pro League', country: 'Saudi Arabia', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/2400.png' },
  { code: 'fifa.friendly', id: 10, name: 'International Friendlies', country: 'World', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/60.png' },
  { code: 'fifa.worldq.uefa', id: 32, name: 'World Cup Qualification', country: 'World', logo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/4.png' },
];

/**
 * Normalizes an ESPN Event object into the standard API-Football Fixture format
 */
function normalizeEspnEvent(event, leagueInfo = {}) {
  const comp = event.competitions?.[0] || {};
  const competitors = comp.competitors || [];
  const homeComp = competitors.find(c => c.homeAway === 'home') || {};
  const awayComp = competitors.find(c => c.homeAway === 'away') || {};
  const eventId = Number.parseInt(event.id, 10);
  const homeName = homeComp.team?.displayName || homeComp.team?.name;
  const awayName = awayComp.team?.displayName || awayComp.team?.name;
  if (!Number.isFinite(eventId) || !homeName || !awayName) return null;

  const statusType = event.status?.type || {};
  const isLive = statusType.state === 'in';
  const isFinished = statusType.completed === true || statusType.state === 'post';

  let statusShort = 'NS';
  let statusLong = statusType.description || 'Not Started';

  if (isLive) {
    if (statusType.name === 'STATUS_HALFTIME') {
      statusShort = 'HT';
      statusLong = 'Halftime';
    } else {
      statusShort = event.status?.period === 1
        ? '1H'
        : (event.status?.period === 2 ? '2H' : 'LIVE');
      statusLong = statusType.detail || 'In Play';
    }
  } else if (isFinished) {
    statusShort = 'FT';
    statusLong = 'Match Finished';
  }

  let elapsed = null;
  if (event.status?.displayClock) {
    elapsed = parseInt(event.status.displayClock.replace("'", ''));
  } else if (isLive && event.status?.clock != null) {
    elapsed = Math.floor(event.status.clock / 60);
  }

  const homeScore = homeComp.score != null ? parseInt(homeComp.score) : null;
  const awayScore = awayComp.score != null ? parseInt(awayComp.score) : null;

  const eventDate = event.date;
  if (!eventDate || !Number.isFinite(Date.parse(eventDate))) return null;
  const timestamp = Math.floor(new Date(eventDate).getTime() / 1000);

  const homeId = Number.parseInt(homeComp.team?.id, 10) || 0;
  const awayId = Number.parseInt(awayComp.team?.id, 10) || 0;
  const homeLogo = homeComp.team?.logo || '';
  const awayLogo = awayComp.team?.logo || '';

  return {
    fixture: {
      id: eventId,
      referee: comp.officials?.[0]?.displayName || '',
      timezone: 'UTC',
      date: eventDate,
      timestamp: timestamp,
      status: {
        long: statusLong,
        short: statusShort,
        elapsed: elapsed,
      },
    },
    league: {
      id: leagueInfo.id || Number.parseInt(comp.league?.id, 10) || 0,
      name: leagueInfo.name || comp.league?.name || '',
      country: leagueInfo.country || '',
      logo: leagueInfo.logo || comp.league?.logos?.[0]?.href || '',
      flag: '',
      season: event.season?.year || new Date(eventDate).getUTCFullYear(),
      round: comp.altGameNote || event.season?.slug || '',
    },
    teams: {
      home: {
        id: homeId,
        name: homeName,
        logo: homeLogo,
        winner: homeComp.winner ?? null,
      },
      away: {
        id: awayId,
        name: awayName,
        logo: awayLogo,
        winner: awayComp.winner ?? null,
      },
    },
    goals: {
      home: homeScore,
      away: awayScore,
    },
    score: {
      halftime: {
        home: homeComp.linescores?.[0]?.value != null ? parseInt(homeComp.linescores[0].value) : null,
        away: awayComp.linescores?.[0]?.value != null ? parseInt(awayComp.linescores[0].value) : null,
      },
      fulltime: {
        home: isFinished ? homeScore : null,
        away: isFinished ? awayScore : null,
      },
    },
    isLive: isLive,
  };
}

/**
 * Fetches all live fixtures from the open worldwide feed
 */
async function getLiveFixtures() {
  try {
    // Query worldwide all/scoreboard first
    const r = await axios.get(`${ESPN_BASE}/all/scoreboard`, { timeout: 8000 });
    const events = r.data?.events || [];
    
    // Filter live matches
    const live = events.filter(e => e.status?.type?.state === 'in');
    if (live.length > 0) {
      return live.map(e => normalizeEspnEvent(e)).filter(Boolean);
    }

    // Also check major league feeds in parallel if 'all' returned 0 live
    const majorResults = await Promise.all(
      MAJOR_LEAGUES.slice(0, 8).map(lg =>
        axios.get(`${ESPN_BASE}/${lg.code}/scoreboard`, { timeout: 6000 })
          .then(res => (res.data?.events || []).map(ev => ({ event: ev, league: lg })))
          .catch(() => [])
      )
    );

    const majorEvents = majorResults.flat();
    const majorLive = majorEvents
      .filter(item => item.event.status?.type?.state === 'in')
      .map(item => normalizeEspnEvent(item.event, item.league))
      .filter(Boolean);

    return majorLive;
  } catch (err) {
    const status = err.response?.status;
    if (![400, 404].includes(status)) console.warn('[espnService] getLiveFixtures unavailable:', status || 'network', err.message);
    return [];
  }
}

/**
 * Fetches fixtures for a specific date (YYYY-MM-DD)
 */
async function getFixturesByDate(dateStr) {
  try {
    const compactDate = dateStr.replace(/-/g, '');
    
    // 1. Try worldwide all/scoreboard with date parameter
    const r = await axios.get(`${ESPN_BASE}/all/scoreboard?dates=${compactDate}`, { timeout: 9000 });
    const events = r.data?.events || [];
    if (events.length > 0) {
      return events.map(e => normalizeEspnEvent(e)).filter(Boolean);
    }

    // 2. Fallback to major leagues in parallel
    const majorResults = await Promise.all(
      MAJOR_LEAGUES.map(lg =>
        axios.get(`${ESPN_BASE}/${lg.code}/scoreboard?dates=${compactDate}`, { timeout: 7000 })
          .then(res => (res.data?.events || []).map(ev => ({ event: ev, league: lg })))
          .catch(() => [])
      )
    );

    const flat = majorResults.flat();
    return flat.map(item => normalizeEspnEvent(item.event, item.league)).filter(Boolean);
  } catch (err) {
    const status = err.response?.status;
    if (![400, 404].includes(status)) console.warn(`[espnService] getFixturesByDate unavailable for ${dateStr}:`, status || 'network', err.message);
    return [];
  }
}

/**
 * Fetches match summary (lineups, events, statistics) by match event ID
 */
async function getMatchSummary(eventId) {
  try {
    const r = await axios.get(`${ESPN_BASE}/all/summary?event=${eventId}`, { timeout: 10000 });
    return r.data;
  } catch (err) {
    console.error(`[espnService] getMatchSummary error for ${eventId}:`, err.message);
    return null;
  }
}

async function getTeamRoster(teamId) {
  const id = Number.parseInt(teamId, 10);
  if (!Number.isFinite(id) || id <= 0) return [];

  for (const league of MAJOR_LEAGUES) {
    try {
      const response = await axios.get(
        `${ESPN_BASE}/${league.code}/teams/${id}/roster`,
        { timeout: 7000 },
      );
      const athletes = response.data?.athletes || [];
      if (!Array.isArray(athletes) || athletes.length === 0) continue;
      return athletes.map((athlete) => ({
        id: Number.parseInt(athlete.id, 10) || 0,
        name: athlete.displayName || athlete.fullName || '',
        photo: athlete.headshot?.href || '',
        position: athlete.position?.name || athlete.position?.abbreviation || '',
        nationality: athlete.birthPlace?.country || '',
        birthDate: athlete.dateOfBirth || '',
        number: athlete.jersey ? String(athlete.jersey) : '',
        height: athlete.displayHeight || '',
        weight: athlete.displayWeight || '',
        description: '',
      })).filter((player) => player.id > 0 && player.name);
    } catch (_) {
      // Try the next major league code; ESPN requires a league-specific roster route.
    }
  }
  return [];
}

/**
 * Extracts lineups from ESPN match summary into LineupModel format
 */
function extractLineups(summaryData) {
  if (!summaryData) return [];
  const rosters = summaryData.rosters || [];
  const competitors = summaryData.header?.competitions?.[0]?.competitors || [];

  return rosters.map((r, idx) => {
    const comp = competitors.find(c => c.homeAway === r.homeAway) || competitors[idx] || {};
    const teamObj = r.team || comp.team || {};
    const playerList = r.roster || [];

    const startersRaw = playerList.filter(p => p.starter && p.athlete?.id && p.athlete?.displayName);
    const colCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };
    const startXI = startersRaw.map(p => {
      const abbr = (p.position?.abbreviation || '').toUpperCase();
      let row = 3;
      if (abbr === 'G' || abbr === 'GK') row = 1;
      else if (abbr.startsWith('D') || ['CB', 'LB', 'RB', 'WB', 'CD'].includes(abbr)) row = 2;
      else if (abbr.startsWith('F') || ['ST', 'CF', 'LW', 'RW', 'A', 'FW'].includes(abbr)) row = 4;
      colCounts[row] = (colCounts[row] || 0) + 1;
      return {
        player: {
          id: parseInt(p.athlete.id, 10),
          name: p.athlete.displayName,
          number: parseInt(p.jersey) || 0,
          pos: abbr,
          grid: `${row}:${colCounts[row]}`,
        }
      };
    });

    const substitutes = playerList.filter(p => !p.starter && p.athlete?.id && p.athlete?.displayName).map(p => ({
      player: {
        id: parseInt(p.athlete.id, 10),
        name: p.athlete.displayName,
        number: parseInt(p.jersey) || 0,
        pos: p.position?.abbreviation || '',
      }
    }));

    return {
      team: {
        id: parseInt(teamObj.id, 10) || 0,
        name: teamObj.displayName || teamObj.name || '',
        logo: teamObj.logos?.[0]?.href || '',
      },
      formation: r.formation || '',
      startXI: startXI,
      substitutes: substitutes,
      coach: {
        id: parseInt(r.coach?.[0]?.id, 10) || 0,
        name: r.coach?.[0]?.displayName || '',
        photo: null,
      },
    };
  });
}

/**
 * Extracts match timeline events from ESPN summary into MatchEventModel format
 */
function extractEvents(summaryData) {
  if (!summaryData) return [];
  const details = summaryData.header?.competitions?.[0]?.details || summaryData.plays || [];
  const competitors = summaryData.header?.competitions?.[0]?.competitors || [];

  return details.filter((d) => {
    const elapsed = d.clock?.displayValue
      ? Number.parseInt(d.clock.displayValue.replace("'", ''), 10)
      : (d.clock?.value != null ? Math.floor(d.clock.value / 60) : null);
    return Number.isFinite(elapsed) && elapsed > 0 &&
      Number.isFinite(Number.parseInt(d.team?.id, 10)) &&
      Boolean(d.team?.displayName || d.team?.name);
  }).map(d => {
    const isGoal = d.scoringPlay === true;
    const isRedCard = d.redCard === true;
    const isYellowCard = d.yellowCard === true;
    const isPenalty = d.penaltyKick === true;
    const eventLabel = d.type?.text || d.type?.name || d.text || '';
    const isSub = /substitution/i.test(eventLabel);

    let type = 'Goal';
    let detail = 'Goal';

    if (isGoal) {
      type = 'Goal';
      detail = isPenalty ? 'Penalty' : (d.ownGoal ? 'Own Goal' : 'Goal');
    } else if (isRedCard) {
      type = 'Card';
      detail = 'Red Card';
    } else if (isYellowCard) {
      type = 'Card';
      detail = 'Yellow Card';
    } else if (isSub) {
      type = 'subst';
      detail = 'Substitution';
    } else {
      type = 'Event';
      detail = d.text || '';
    }

    const elapsed = d.clock?.displayValue
      ? Number.parseInt(d.clock.displayValue.replace("'", ''), 10)
      : Math.floor(d.clock.value / 60);
    const athlete1 = d.participants?.[0]?.athlete || {};
    const assistParticipant = (d.participants || []).find((participant) =>
      /assist/i.test(participant.type?.text || participant.type?.name || participant.role || '')
    );
    const assistAthlete = assistParticipant?.athlete || {};

    const teamComp = competitors.find(c => c.team?.id === d.team?.id) || {};

    return {
      time: {
        elapsed,
        extra: d.addedClock?.value ? Math.floor(d.addedClock.value / 60) : null,
      },
      team: {
        id: parseInt(d.team?.id) || 0,
        name: d.team?.displayName || d.team?.name || '',
        logo: teamComp.team?.logo || '',
      },
      player: {
        id: parseInt(athlete1.id) || 0,
        name: athlete1.displayName || '',
      },
      assist: {
        id: Number.parseInt(assistAthlete.id, 10) || null,
        name: assistAthlete.displayName || null,
      },
      type: type,
      detail: detail,
      comments: null,
    };
  });
}

/**
 * Extracts match statistics from ESPN summary into StatisticModel format
 */
function extractStatistics(summaryData) {
  if (!summaryData) return [];
  const teams = summaryData.boxscore?.teams || [];
  const competitors = summaryData.header?.competitions?.[0]?.competitors || [];

  const stats = [];

  teams.forEach((t, idx) => {
    const comp = competitors.find(c => c.team?.id === t.team?.id) || competitors[idx] || {};
    const teamObj = {
      id: parseInt(t.team?.id || comp.team?.id, 10) || 0,
      name: t.team?.displayName || comp.team?.displayName || '',
      logo: comp.team?.logo || '',
    };
    if (teamObj.id <= 0 || !teamObj.name) return;

    const statisticsList = t.statistics || [];
    statisticsList.forEach(s => {
      const type = s.label || s.name;
      const value = s.displayValue ?? s.value;
      if (type && value != null && teamObj.id > 0 && teamObj.name) {
        stats.push({ team: teamObj, type, value });
      }
    });
  });

  return stats;
}

async function getLeagueLeaders(leagueId) {
  const league = MAJOR_LEAGUES.find((item) => String(item.id) === String(leagueId));
  if (!league) throw new Error('ESPN does not support this competition.');
  const response = await axios.get(
    `${ESPN_BASE}/${league.code}/leaders`,
    { timeout: 8000 },
  );
  const scorers = [];
  const assists = [];

  for (const category of response.data?.leaders || []) {
    const name = (category.name || '').toLowerCase();
    const leaders = (category.leaders || []).slice(0, 15).map((leader, index) => ({
      rank: index + 1,
      playerId: leader.athlete?.id || '',
      name: leader.athlete?.displayName || '',
      photo: leader.athlete?.headshot?.href || '',
      team: leader.team?.displayName || '',
      teamLogo: leader.team?.logos?.[0]?.href || '',
      value: leader.value ?? null,
    })).filter((leader) => leader.playerId && leader.name && leader.value != null);
    if (name.includes('goal') || name.includes('score')) scorers.push(...leaders);
    if (name.includes('assist')) assists.push(...leaders);
  }
  return { scorers, assists };
}

async function getLeagueBracket(leagueId) {
  const league = MAJOR_LEAGUES.find((item) => String(item.id) === String(leagueId));
  if (!league) throw new Error('ESPN does not support this competition.');
  const response = await axios.get(
    `${ESPN_BASE}/${league.code}/scoreboard`,
    { timeout: 8000 },
  );
  const rounds = {};
  for (const event of response.data?.events || []) {
    const competition = event.competitions?.[0];
    const competitors = competition?.competitors || [];
    const home = competitors.find((item) => item.homeAway === 'home');
    const away = competitors.find((item) => item.homeAway === 'away');
    if (!home?.team?.displayName || !away?.team?.displayName) continue;

    const round = competition.notes?.[0]?.headline ||
      event.season?.type?.name || 'Tournament matches';
    (rounds[round] ||= []).push({
      id: event.id,
      home: home.team.displayName,
      homeScore: home.score == null ? null : Number(home.score),
      away: away.team.displayName,
      awayScore: away.score == null ? null : Number(away.score),
      status: competition.status?.type?.shortDetail || 'NS',
    });
  }
  return rounds;
}


/**
 * Generic ESPN scoreboard for a sport/league pair. ESPN's public site API
 * requires a league slug for most sport scoreboards.
 */
async function getSportScoreboard(sport, league, date) {
  const safeSport = String(sport || '').toLowerCase();
  const safeLeague = String(league || '').toLowerCase();
  if (!/^[a-z0-9-]+$/.test(safeSport) || !/^[a-z0-9.-]+$/.test(safeLeague)) {
    throw Object.assign(new Error('A valid ESPN sport and league slug are required.'), { code: 'INVALID_ARGUMENT' });
  }
  const params = {};
  if (date && /^\d{8}$/.test(String(date))) params.dates = String(date);
  const response = await axios.get(
    `https://site.api.espn.com/apis/site/v2/sports/${safeSport}/${safeLeague}/scoreboard`,
    { params, timeout: 12000 },
  );
  return response.data;
}

async function getSportMatchSummary(sport, league, eventId) {
  const safeSport = String(sport || '').toLowerCase();
  const safeLeague = String(league || '').toLowerCase();
  const safeEventId = String(eventId || '');
  if (!/^[a-z0-9-]+$/.test(safeSport) || !/^[a-z0-9.-]+$/.test(safeLeague) || !/^\d+$/.test(safeEventId)) {
    throw Object.assign(new Error('A valid ESPN sport, league slug and event ID are required.'), { code: 'INVALID_ARGUMENT' });
  }
  const response = await axios.get(
    `https://site.api.espn.com/apis/site/v2/sports/${safeSport}/${safeLeague}/summary`,
    { params: { event: safeEventId }, timeout: 12000 },
  );
  return response.data;
}

module.exports = {
  getSportScoreboard,
  getSportMatchSummary,
  MAJOR_LEAGUES,
  normalizeEspnEvent,
  getLiveFixtures,
  getFixturesByDate,
  getMatchSummary,
  getTeamRoster,
  extractLineups,
  extractEvents,
  extractStatistics,
  getLeagueLeaders,
  getLeagueBracket,
};
