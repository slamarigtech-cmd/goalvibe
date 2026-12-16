'use strict';

// Merge records in provider-priority order: earlier providers own populated values;
// later providers fill only gaps. Empty strings, null and undefined are treated as gaps.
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
    else if (result[key] && value && typeof result[key] === 'object' && typeof value === 'object') {
      result[key] = mergeObjects(result[key], value);
    }
  }
  return result;
}

function normalizeTeamName(value) {
  return String(value || '').toLowerCase()
    .replace(/\\b(fc|afc|cf|sc|ac)\\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function eventKey(event) {
  const home = normalizeTeamName(event.homeName || event.teams?.home?.name);
  const away = normalizeTeamName(event.awayName || event.teams?.away?.name);
  const date = String(event.date || event.fixture?.date || '').slice(0, 10);
  return home && away && date ? [home, away, date].join('|') : null;
}

function mergeSportsEvents(providerResults) {
  const byKey = new Map();
  for (const providerEvents of providerResults) {
    for (const event of providerEvents || []) {
      const key = eventKey(event);
      if (!key) continue;
      const previous = byKey.get(key);
      if (!previous) {
        byKey.set(key, {
          ...event,
          sources: [event.source].filter(Boolean),
          fieldSources: Object.fromEntries(
            Object.keys(event).filter((field) => !isMissing(event[field])).map((field) => [field, event.source || 'unknown']),
          ),
        });
        continue;
      }
      const merged = mergeObjects(previous, event);
      merged.sources = [...new Set([...(previous.sources || []), event.source].filter(Boolean))];
      merged.fieldSources = { ...(previous.fieldSources || {}) };
      for (const [field, value] of Object.entries(event)) {
        if (isMissing(previous[field]) && !isMissing(value)) merged.fieldSources[field] = event.source || 'unknown';
      }
      byKey.set(key, merged);
    }
  }
  return [...byKey.values()];
}

function mergeDetailRecords(providerArrays, keyOf) {
  const records = new Map();
  for (const items of providerArrays) {
    for (const item of items || []) {
      const key = keyOf(item);
      if (!key) continue;
      const current = records.get(key);
      records.set(key, current ? mergeObjects(current, item) : { ...item });
    }
  }
  return [...records.values()];
}

module.exports = { mergeObjects, mergeSportsEvents, mergeDetailRecords, eventKey };
