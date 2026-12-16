'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeScoreboardEvent, filterSportsEvents } = require('../src/sportsFeed');

const feed = { sport: 'Football', league: 'Premier League' };
function makeEvent(state, completed = false) {
  return {
    id: 'fixture-1',
    date: '2026-12-16T18:00:00Z',
    competitions: [{
      status: { type: { state, completed, shortDetail: state.toUpperCase() } },
      competitors: [
        { homeAway: 'home', team: { displayName: 'Home FC' }, score: '2' },
        { homeAway: 'away', team: { displayName: 'Away FC' }, score: '1' },
      ],
    }],
  };
}

test('normalizes live events without inventing missing scores', () => {
  const event = makeEvent('in');
  event.competitions[0].competitors[0].score = null;
  const normalized = normalizeScoreboardEvent(event, feed);
  assert.equal(normalized.isLive, true);
  assert.equal(normalized.homeScore, null);
  assert.equal(normalized.awayScore, '1');
});

test('classifies upcoming and completed events separately', () => {
  const upcoming = normalizeScoreboardEvent(makeEvent('pre'), feed);
  const finished = normalizeScoreboardEvent(makeEvent('post', true), feed);
  assert.equal(filterSportsEvents([upcoming, finished], 'upcoming').length, 1);
  assert.equal(filterSportsEvents([upcoming, finished], 'results').length, 1);
  assert.equal(filterSportsEvents([upcoming, finished], 'live').length, 0);
});

test('rejects placeholder or incomplete participants', () => {
  const event = makeEvent('pre');
  event.competitions[0].competitors[0].team.displayName = '';
  assert.equal(normalizeScoreboardEvent(event, feed), null);
});

test('supports date filtering', () => {
  const event = normalizeScoreboardEvent(makeEvent('in'), feed);
  assert.equal(filterSportsEvents([event], 'live', '2026-12-16').length, 1);
  assert.equal(filterSportsEvents([event], 'live', '2026-12-17').length, 0);
});
