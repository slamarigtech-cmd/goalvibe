'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {CAPABILITIES,capabilityCatalog,findSportScoreMatchReference}=require('../../src/providerDataService');

test('provider capability registry lists every configured provider',()=>{
  for(const id of ['sportscore','sportapi','espn','api-football','highlightly','allsportsapi','football-data','thesportsdb','free-football-api']) assert.ok(CAPABILITIES[id],id);
});

test('SportScore advertises its four supported sports and widget data',()=>{
  assert.deepEqual(CAPABILITIES.sportscore.sports,['football','basketball','cricket','tennis']);
  for(const resource of ['matches','match','team','standings','topscorers','player','bracket','tracker']) assert.ok(CAPABILITIES.sportscore.resources.includes(resource));
});

test('capability catalogue reports configuration without exposing credentials',()=>{
  const rows=capabilityCatalog();
  assert.ok(rows.some(row=>row.id==='sportapi'));
  for(const row of rows) assert.equal(Object.hasOwn(row,'key'),false);
});

test('SportScore synthetic GoalVibe fixture IDs resolve to stable provider IDs or slugs',()=>{
  const fixtures=[
    {id:12345,providerFixtureId:12345,providerMatchId:'match-abc',providerMatchSlug:'ue-tona-vs-ue-cornella'},
    {id:67890,providerFixtureId:67890,providerMatchSlug:'other-match'}
  ];
  assert.deepEqual(findSportScoreMatchReference(fixtures,12345),{id:'match-abc',slug:'ue-tona-vs-ue-cornella'});
  assert.deepEqual(findSportScoreMatchReference(fixtures,'other-match'),{id:null,slug:'other-match'});
  assert.equal(findSportScoreMatchReference(fixtures,99999),null);
});

test('SportScore match detail advertises statistics, lineups and events',()=>{
  for(const resource of ['events','lineups','statistics']) {
    assert.ok(CAPABILITIES.sportscore.resources.includes(resource),resource);
    assert.ok(CAPABILITIES.sportscore.resourcesBySport.football.includes(resource),resource);
  }
});


test('Free Football API advertises public football fixtures and leagues without credentials',()=>{
  const capability=CAPABILITIES['free-football-api'];
  assert.deepEqual(capability.sports,['football']);
  assert.ok(capability.resources.includes('matches'));
  assert.ok(capability.resources.includes('leagues'));
  assert.equal(capability.credentialRequired,false);
  assert.equal(capability.publicApi,true);
  assert.equal(capabilityCatalog().find(row=>row.id==='free-football-api').configured,true);
});
