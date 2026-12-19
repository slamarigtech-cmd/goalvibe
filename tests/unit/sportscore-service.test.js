'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMatch, extractMatches } = require('../../src/sportScoreService');

test('extracts SportScore SDK data envelope', () => {
  const matches = extractMatches({
    data: [{ slug: 'home-vs-away', home_team: 'Home FC', away_team: 'Away FC', kickoff: '2026-12-19T18:00:00Z', score: '2-1', status: 'live' }],
  });
  assert.equal(matches.length, 1);
  const event = normalizeMatch(matches[0]);
  assert.equal(event.homeName, 'Home FC');
  assert.equal(event.awayName, 'Away FC');
  assert.equal(event.homeScore, '2');
  assert.equal(event.awayScore, '1');
  assert.equal(event.isLive, true);
  assert.equal(event.isFinished, false);
});

test('extracts documented matches envelope and nested team fields', () => {
  const matches = extractMatches({
    matches: [{
      id: 'match-123',
      home_team: { name: 'North FC', logo: 'https://img.example/north.png' },
      away_team: { name: 'South FC', logo: 'https://img.example/south.png' },
      date: '2026-12-19T19:00:00Z',
      status: { short: '1H', description: 'First Half' },
      score: { home: 0, away: 0 },
      competition: { name: 'Test League' },
    }],
  });
  const event = normalizeMatch(matches[0]);
  assert.equal(event.league, 'Test League');
  assert.equal(event.statusShort, 'First Half');
  assert.equal(event.isLive, true);
  assert.equal(event.homeScore, '0');
  assert.equal(event.awayScore, '0');
  assert.equal(event.homeLogo, 'https://img.example/north.png');
});

test('recognises completed and postponed matches without labelling them live', () => {
  const base = { home_team: 'A', away_team: 'B', date: '2026-12-19T19:00:00Z' };
  assert.equal(normalizeMatch({ ...base, status: 'finished' }).isFinished, true);
  const postponed = normalizeMatch({ ...base, status: 'postponed' });
  assert.equal(postponed.isLive, false);
  assert.equal(postponed.isUpcoming, false);
});

test('ignores malformed records and unknown envelopes', () => {
  assert.equal(normalizeMatch({ home_team: 'A', away_team: 'B', date: 'not-a-date' }), null);
  assert.deepEqual(extractMatches({ unexpected: [] }), []);
});
