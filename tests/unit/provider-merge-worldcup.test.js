'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeSportsEvents, isSameFixture } = require('../../src/providerMerge');
const { normalizeWorldCupMatch, normalizeTheSportsDbEvent, extractArray } = require('../../src/footballProviderAdapters');

test('deduplicates the same fixture across providers despite reversed team order and small kickoff differences', () => {
  const primary = { source:'sportscore', homeName:'Argentina', awayName:'France', date:'2026-07-19T18:00:00Z', goals:{home:2,away:1} };
  const backup = { source:'espn', homeName:'France', awayName:'Argentina', date:'2026-07-19T18:10:00Z', status:'completed', goals:{home:0,away:1} };
  const result = mergeSportsEvents([[primary],[backup]]);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].sources, ['sportscore','espn']);
  assert.equal(result[0].status, 'completed');
  assert.deepEqual(result[0].goals, {home:2,away:1});
});

test('does not deduplicate different match dates or unrelated teams', () => {
  const a = { homeName:'Argentina', awayName:'France', date:'2026-07-19T18:00:00Z' };
  const later = { homeName:'Argentina', awayName:'France', date:'2026-07-20T18:00:00Z' };
  const other = { homeName:'Brazil', awayName:'Germany', date:'2026-07-19T18:00:00Z' };
  assert.equal(isSameFixture(a,later), false);
  assert.equal(mergeSportsEvents([[a],[later,other]]).length, 3);
});

test('WorldCup26 normalizer maps common nested team and score payloads', () => {
  const match = normalizeWorldCupMatch({
    match_id: 42,
    match_date:'2026-06-11T19:00:00Z',
    home_team:{id:1,name:'Mexico',logo:'https://example.com/mexico.png'},
    away_team:{id:2,name:'South Africa'},
    score:{home:1,away:0},
    status:'First Half'
  });
  assert.equal(match.source, 'worldcup26');
  assert.equal(match.teams.home.name, 'Mexico');
  assert.equal(match.teams.away.name, 'South Africa');
  assert.equal(match.goals.home, 1);
  assert.equal(match.goals.away, 0);
});

test('WorldCup26 response extraction accepts nested fixtures arrays', () => {
  assert.equal(extractArray({data:{fixtures:[{id:1}]}}).length, 1);
});

test('aligns scores from a reversed provider perspective before filling missing values', () => {
  const primary = { homeName:'Argentina', awayName:'France', date:'2026-07-19T18:00:00Z', goals:{home:null,away:null} };
  const backup = { source:'espn', homeName:'France', awayName:'Argentina', date:'2026-07-19T18:10:00Z', goals:{home:0,away:1} };
  const [merged] = mergeSportsEvents([[primary],[backup]]);
  assert.deepEqual(merged.goals, {home:1,away:0});
});

test('Free Football API normalizer maps scoreboard competitors into GoalVibe fixtures', () => {
  const { normalizeFreeFootballMatch } = require('../../src/footballProviderAdapters');
  const fixture = normalizeFreeFootballMatch({
    id:'free-123',
    date:'2026-12-21T16:00:00Z',
    status:{long:'Second Half'},
    competitors:[
      {homeAway:'home',id:11,name:'Team Alpha',score:'2'},
      {homeAway:'away',id:22,name:'Team Beta',score:'1'}
    ],
    competition:{id:7,name:'Premier League'}
  }, {id:7,name:'Premier League'});
  assert.equal(fixture.source,'free-football-api');
  assert.equal(fixture.teams.home.name,'Team Alpha');
  assert.equal(fixture.teams.away.name,'Team Beta');
  assert.equal(fixture.goals.home,2);
  assert.equal(fixture.goals.away,1);
  assert.equal(fixture.isLive,true);
});

test('TheSportsDB events normalize into GoalVibe fixture schema', () => {
  const fixture = normalizeTheSportsDbEvent({
    idEvent:'987',
    dateEvent:'2026-12-21',
    strTime:'18:30:00',
    strStatus:'Match Finished',
    strHomeTeam:'Arsenal',
    strAwayTeam:'Chelsea',
    idHomeTeam:'42',
    idAwayTeam:'49',
    intHomeScore:'2',
    intAwayScore:'1',
    idLeague:'4328',
    strLeague:'English Premier League',
    strCountry:'England',
    strHomeTeamBadge:'https://example.com/arsenal.png',
  });
  assert.equal(fixture.source,'thesportsdb');
  assert.equal(fixture.fixture.id,'987');
  assert.equal(fixture.teams.home.name,'Arsenal');
  assert.equal(fixture.teams.away.name,'Chelsea');
  assert.deepEqual(fixture.goals,{home:2,away:1});
  assert.equal(fixture.isFinished,true);
});

test('extractArray handles deeply wrapped provider match collections', () => {
  assert.equal(extractArray({data:{payload:{results:[{id:1}]}}}).length,1);
});
