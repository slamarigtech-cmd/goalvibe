'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {CAPABILITIES,capabilityCatalog}=require('../../src/providerDataService');

test('provider capability registry lists every configured provider',()=>{
  for(const id of ['sportscore','sportapi','espn','api-football','highlightly','allsportsapi','football-data','thesportsdb']) assert.ok(CAPABILITIES[id],id);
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
