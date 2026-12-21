'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { SPORT_CATALOG, getSport } = require('../../src/modules/sports/catalog');
const { extractMatchRows, hasUsableData } = require('../../src/appSportsRouter');

test('GoalVibe sport IDs are stable and unique', () => {
  assert.deepEqual(SPORT_CATALOG.map(item => item.id), [1,2,3,4,5,6,7,8,9]);
  assert.equal(new Set(SPORT_CATALOG.map(item => item.code)).size, SPORT_CATALOG.length);
  assert.equal(new Set(SPORT_CATALOG.map(item => item.id)).size, SPORT_CATALOG.length);
});

test('sport lookup accepts both stable numeric IDs and canonical codes', () => {
  assert.equal(getSport('1').code, 'football');
  assert.equal(getSport('football').id, 1);
  assert.equal(getSport('2').code, 'basketball');
  assert.equal(getSport('basketball').id, 2);
  assert.equal(getSport('999'), null);
});

test('sport catalog does not include fabricated fixture or score payloads', () => {
  for (const sport of SPORT_CATALOG) {
    assert.equal(Object.hasOwn(sport, 'fixtures'), false);
    assert.equal(Object.hasOwn(sport, 'scores'), false);
    assert.equal(Object.hasOwn(sport, 'events'), false);
  }
});

test('match extraction recognizes all supported provider response envelopes', () => {
  const fixture = { id: 1, teams: { home: { name: 'A' }, away: { name: 'B' } } };
  for (const payload of [
    { response: [fixture] },
    { matches: [fixture] },
    { events: [fixture] },
    { fixtures: [fixture] },
    { data: { matches: [fixture] } },
    { result: { response: [fixture] } },
  ]) {
    assert.deepEqual(extractMatchRows(payload), [fixture]);
  }
});

test('empty provider match envelopes are treated as unusable so fallback can continue', () => {
  for (const payload of [
    { response: [] },
    { matches: [] },
    { events: null },
    { data: { fixtures: [] } },
    { matches: null, count: 0 },
  ]) {
    assert.deepEqual(extractMatchRows(payload), []);
  }
  assert.equal(hasUsableData({ matches: [] }), false);
  assert.equal(hasUsableData({ events: null }), true);
});
