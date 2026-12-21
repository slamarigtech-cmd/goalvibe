'use strict';

function isMissing(value) {
  return value === null || value === undefined || value === '';
}
function mergeObjects(primary, secondary) {
  if (Array.isArray(primary) || Array.isArray(secondary)) {
    return Array.isArray(primary) && primary.length ? primary : (Array.isArray(secondary) ? secondary : primary);
  }
  if (!primary || typeof primary !== 'object') return isMissing(primary) ? secondary : primary;
  const result = { ...primary };
  if (!secondary || typeof secondary !== 'object' || Array.isArray(secondary)) return result;
  for (const [key, value] of Object.entries(secondary)) {
    if (isMissing(result[key])) result[key] = value;
    else if (result[key] && value && typeof result[key] === 'object' && typeof value === 'object') result[key] = mergeObjects(result[key], value);
  }
  return result;
}
function normalizeTeamName(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\b(fc|afc|cf|sc|ac|club|football|soccer)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
function similarity(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const aa = new Set(a.split(' ')), bb = new Set(b.split(' '));
  const intersection = [...aa].filter(x => bb.has(x)).length;
  return (2 * intersection) / (aa.size + bb.size);
}
function teamPair(event) {
  const home = normalizeTeamName(event.homeName || event.teams?.home?.name || event.home?.name || event.home_team_name);
  const away = normalizeTeamName(event.awayName || event.teams?.away?.name || event.away?.name || event.away_team_name);
  return home && away ? [home, away].sort() : null;
}
function kickoff(event) {
  const value = event.date || event.fixture?.date || event.startTime || event.kickoff || event.start_date;
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? time : null;
}
function eventKey(event) {
  const pair = teamPair(event);
  const time = kickoff(event);
  return pair && time !== null ? [...pair, new Date(time).toISOString().slice(0, 10)].join('|') : null;
}
function isSameFixture(a, b) {
  const ap = teamPair(a), bp = teamPair(b), at = kickoff(a), bt = kickoff(b);
  if (!ap || !bp || at === null || bt === null || Math.abs(at - bt) > 6 * 60 * 60 * 1000) return false;
  return similarity(ap[0], bp[0]) >= 0.88 && similarity(ap[1], bp[1]) >= 0.88;
}
function mergeSportsEvents(providerResults) {
  const mergedEvents = [];
  for (const providerEvents of providerResults) {
    for (const event of providerEvents || []) {
      if (!event || typeof event !== 'object') continue;
      const index = mergedEvents.findIndex(previous => isSameFixture(previous, event));
      if (index < 0) {
        mergedEvents.push({
          ...event,
          sources: [...new Set([...(event.sources || []), event.source].filter(Boolean))],
          fieldSources: Object.fromEntries(Object.keys(event).filter(field => !isMissing(event[field])).map(field => [field, event.source || 'unknown'])),
        });
        continue;
      }
      const previous = mergedEvents[index];
      const merged = mergeObjects(previous, event);
      merged.sources = [...new Set([...(previous.sources || []), ...(event.sources || []), event.source].filter(Boolean))];
      merged.fieldSources = { ...(previous.fieldSources || {}) };
      for (const [field, value] of Object.entries(event)) {
        if (isMissing(previous[field]) && !isMissing(value)) merged.fieldSources[field] = event.source || 'unknown';
      }
      mergedEvents[index] = merged;
    }
  }
  return mergedEvents;
}
function mergeDetailRecords(providerArrays, keyOf) {
  const records = new Map();
  for (const items of providerArrays) for (const item of items || []) {
    const key = keyOf(item);
    if (!key) continue;
    const current = records.get(key);
    records.set(key, current ? mergeObjects(current, item) : { ...item });
  }
  return [...records.values()];
}
module.exports = { mergeObjects, mergeSportsEvents, mergeDetailRecords, eventKey, isSameFixture, normalizeTeamName };
