'use strict';

function normalizeScoreboardEvent(event, feed) {
  const competition = event?.competitions?.[0] || {};
  const competitors = competition.competitors || [];
  const home = competitors.find((item) => item.homeAway === 'home') || competitors[0] || {};
  const away = competitors.find((item) => item.homeAway === 'away') || competitors[1] || {};
  const homeName = home.team?.displayName || home.team?.name || home.athlete?.displayName || '';
  const awayName = away.team?.displayName || away.team?.name || away.athlete?.displayName || '';
  const id = event?.id;
  const date = event?.date || competition.date || null;

  // Do not publish ESPN placeholder participants as real fixtures.
  if (!id || !homeName.trim() || !awayName.trim() || !date || !Number.isFinite(Date.parse(date))) {
    return null;
  }

  const status = competition.status?.type || event.status?.type || {};
  const state = String(status.state || '').toLowerCase();
  const isLive = state === 'in';
  const isFinished = status.completed === true || state === 'post';
  const isUpcoming = state === 'pre' || state === 'scheduled';

  return {
    id: String(id),
    sport: feed.sport,
    league: feed.league,
    name: event.shortName || event.name || `${homeName} vs ${awayName}`,
    date,
    statusShort: status.shortDetail || status.detail || status.description || state.toUpperCase() || 'UNKNOWN',
    statusState: state,
    isLive,
    isFinished,
    isUpcoming,
    homeName,
    homeLogo: home.team?.logo || home.athlete?.headshot?.href || '',
    homeScore: home.score == null ? null : String(home.score),
    awayName,
    awayLogo: away.team?.logo || away.athlete?.headshot?.href || '',
    awayScore: away.score == null ? null : String(away.score),
    source: 'espn',
  };
}

function filterSportsEvents(events, mode, date) {
  return events.filter((event) => {
    if (date && String(event.date || '').slice(0, 10) !== date) return false;
    if (mode === 'live') return event.isLive === true;
    if (mode === 'upcoming') return event.isUpcoming === true;
    if (mode === 'results') return event.isFinished === true;
    return false;
  });
}

function normalizeSportsEventContract(event) {
  if (!event || typeof event !== 'object') return event;
  const homeName = event.homeName || event.teams?.home?.name || '';
  const awayName = event.awayName || event.teams?.away?.name || '';
  const status = String(event.statusShort || event.statusState || '').toLowerCase();
  const isFinished =
    event.isFinished === true ||
    /(^|\s)(ft|aet|pens|finished|completed|full time)(\s|$)/.test(status);
  const isLive =
    !isFinished &&
    (event.isLive === true ||
      /(^|\s)(live|1h|2h|ht|et|pen)(\s|$)/.test(status));
  const unavailable = ['postponed', 'cancelled', 'canceled', 'abandoned', 'suspended', 'pst', 'canc', 'susp'].includes(status);
  const isUpcoming =
    event.isUpcoming === true ||
    (event.isUpcoming !== false && !isLive && !isFinished && !unavailable);

  return {
    ...event,
    name: event.name || `${homeName} vs ${awayName}`,
    league: event.league,
    statusShort: event.statusShort,
    homeName,
    awayName,
    isLive,
    isFinished,
    isUpcoming,
  };
}

const { mergeSportsEvents } = require('./providerMerge');

module.exports = {
  normalizeScoreboardEvent,
  filterSportsEvents,
  normalizeSportsEventContract,
  mergeSportsEvents,
};
