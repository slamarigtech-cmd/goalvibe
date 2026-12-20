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
      home_team: { name: 'North FC', slug: 'north-fc', logo: 'https://img.example/north.png' },
      away_team: { name: 'South FC', slug: 'south-fc', logo: 'https://img.example/south.png' },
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
  assert.equal(event.homeSlug, 'north-fc');
  assert.equal(event.providerMatchId, 'match-123');
  assert.equal(event.providerMatchSlug, null);
  assert.equal(event.awaySlug, 'south-fc');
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

test('normalizes nested fixture endpoint records with teams, league and status', () => {
  const event = normalizeMatch({ id: 'fixture-456', fixture: { date: '2026-12-20T15:00:00Z', status: { short: 'NS', long: 'Not Started' } }, teams: { home: { name: 'Home United', logo: 'https://img.example/home.png' }, away: { name: 'Away City', logo: 'https://img.example/away.png' } }, league: { name: 'Premier Test League' }, goals: { home: null, away: null } });
  assert.equal(event.homeName, 'Home United');
  assert.equal(event.awayName, 'Away City');
  assert.equal(event.league, 'Premier Test League');
  assert.equal(event.isUpcoming, true);
  assert.equal(event.isLive, false);
});

test('normalizes nested fixture status and scores for a live match', () => {
  const event = normalizeMatch({ id: 'fixture-live', fixture: { date: '2026-12-20T15:00:00Z', status: { short: '2H', long: 'Second Half' } }, teams: { home: { name: 'Home FC' }, away: { name: 'Away FC' } }, goals: { home: 2, away: 1 } });
  assert.equal(event.isLive, true);
  assert.equal(event.homeScore, '2');
  assert.equal(event.awayScore, '1');
});
