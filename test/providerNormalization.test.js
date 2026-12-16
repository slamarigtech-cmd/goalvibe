'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeFixture } = require('../src/sportApiService');
const { normalizeMatch } = require('../src/sportScoreService');

test('normalizes SportAPI.ai live football fixtures to the GoalVibe event contract', () => {
  const event = normalizeFixture({
    id: 13596176,
    home_team: 'Arsenal',
    away_team: 'Leeds United',
    home_score: 2,
    away_score: 1,
    status: 'LIVE',
    minute: "67'",
    kickoff_utc: '2026-12-16T18:00:00Z',
    league_name: 'Premier League',
    home_logo: 'arsenal.png',
  });
  assert.equal(event.id, '13596176');
  assert.equal(event.isLive, true);
  assert.equal(event.homeScore, '2');
  assert.equal(event.awayScore, '1');
  assert.equal(event.homeName, 'Arsenal');
  assert.equal(event.source, 'sportapi.ai');
});

test('does not invent SportAPI.ai scores when unavailable', () => {
  const event = normalizeFixture({
    id: 13596177,
    home_team: 'Arsenal',
    away_team: 'Leeds United',
    status: 'Scheduled',
    date: '2026-12-17',
  });
  assert.equal(event.homeScore, null);
  assert.equal(event.awayScore, null);
  assert.equal(event.isUpcoming, true);
});

test('normalizes SportScore football match cards and preserves attribution URL', () => {
  const event = normalizeMatch({
    home: 'Arsenal',
    away: 'Chelsea',
    home_score: '1',
    away_score: '0',
    status: 'live',
    status_text: "72'",
    time: '2026-12-16T18:00:00Z',
    competition: 'Premier League',
    home_logo: 'https://example.com/arsenal.png',
    url: '/football/match/arsenal-vs-chelsea/abc123/',
  });
  assert.equal(event.isLive, true);
  assert.equal(event.homeScore, '1');
  assert.equal(event.matchUrl, 'https://sportscore.com/football/match/arsenal-vs-chelsea/abc123/');
  assert.equal(event.source, 'sportscore.com');
});

test('classifies SportScore completed and upcoming matches', () => {
  const finished = normalizeMatch({
    home: 'A', away: 'B', status: 'finished', time: '2026-12-16T18:00:00Z',
  });
  const upcoming = normalizeMatch({
    home: 'A', away: 'B', status: 'upcoming', time: '2026-12-17T18:00:00Z',
  });
  assert.equal(finished.isFinished, true);
  assert.equal(upcoming.isUpcoming, true);
});
