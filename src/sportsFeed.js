'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeSportsEventContract } = require('../src/sportsFeed');
const { normalizeHighlightly } = require('../src/footballProviderAdapters');

test('normalizes missing name and status flags in the sports feed contract', () => {
  const event = normalizeSportsEventContract({
    sport: 'Football',
    league: 'Taça de Portugal',
    homeName: 'Benfica',
    awayName: 'Tondela',
    statusShort: 'NS',
    isLive: null,
    isFinished: null,
    isUpcoming: null,
    name: null,
  });

  assert.equal(event.league, 'Taça de Portugal');
  assert.equal(event.name, 'Benfica vs Tondela');
  assert.equal(event.isLive, false);
  assert.equal(event.isFinished, false);
  assert.equal(event.isUpcoming, true);
});

test('football provider adapter exposes complete sports-event contract', () => {
  const event = normalizeHighlightly({
    id: 1,
    date: '2026-12-17T21:00:00Z',
    status: 'Not started',
    homeTeam: { name: 'Benfica' },
    awayTeam: { name: 'Tondela' },
    league: { name: 'Taça de Portugal' },
  });

  assert.equal(event.name, 'Benfica vs Tondela');
  assert.equal(event.isLive, false);
  assert.equal(event.isFinished, false);
  assert.equal(event.isUpcoming, true);
});
