'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { defaultConfig, normalizeConfig, createProviderConfigStore } = require('../../src/providerConfig');

test('default provider mode selects only SportScore', () => {
  const config = defaultConfig();
  assert.equal(config.mode, 'single');
  assert.equal(config.primary, 'sportscore');
  assert.deepEqual(config.backups, []);
  assert.deepEqual(Object.keys(config.providers).filter(id => config.providers[id].enabled), ['sportscore']);
});

test('normalizes primary plus ordered backups and caps selection at seven', () => {
  const config = normalizeConfig({ primary:'espn', backups:['sportapi','sportscore','api-football','highlightly','football-data','thesportsdb','free-football-api','worldcup26'], providers:{} });
  assert.equal(config.mode,'multi');
  assert.equal(config.primary,'espn');
  assert.deepEqual(config.backups,['sportapi','sportscore','api-football','highlightly','football-data','thesportsdb']);
  assert.deepEqual(Object.keys(config.providers).filter(id=>config.providers[id].enabled),['sportscore','sportapi','espn','api-football','highlightly','football-data','thesportsdb']);
});

test('legacy enabled providers are retained up to seven in provider catalogue order', () => {
  const config = normalizeConfig({ providers:{ espn:{enabled:true}, sportapi:{enabled:true}, sportscore:{enabled:true}, 'api-football':{enabled:true} } });
  assert.equal(config.primary,'sportscore');
  assert.equal(config.mode,'multi');
  assert.equal(config.backups.length,3);
});

test('provider order saves one primary and up to six backups', async () => {
  let stored;
  const store=createProviderConfigStore({load:async()=>null,save:async value=>(stored=value,true),appendAudit:async()=>true,persistent:()=>true});
  const config=await store.setOrder({primary:'espn',backups:['sportapi','sportscore','api-football','highlightly','football-data','thesportsdb']});
  assert.equal(config.primary,'espn');
  assert.deepEqual(config.backups,['sportapi','sportscore','api-football','highlightly','football-data','thesportsdb']);
  assert.equal(config.mode,'multi');
  assert.equal(stored.providers.espn.role,'primary');
  assert.equal(stored.providers.sportapi.role,'backup');
  assert.equal(stored.providers.sportscore.role,'backup');
  assert.equal(stored.providers['thesportsdb'].role,'backup');
});

test('provider order rejects more than six backups and duplicate providers', async () => {
  const store=createProviderConfigStore({load:async()=>null,save:async()=>true,appendAudit:async()=>true,persistent:()=>true});
  await assert.rejects(()=>store.setOrder({primary:'espn',backups:['sportapi','sportscore','api-football','highlightly','football-data','thesportsdb','free-football-api']}),{code:'INVALID_BACKUPS'});
  await assert.rejects(()=>store.setOrder({primary:'espn',backups:['sportapi','sportapi']}),{code:'INVALID_BACKUPS'});
});

test('enabling a provider adds it as an ordered backup without disabling primary', async () => {
  const store=createProviderConfigStore({load:async()=>({primary:'sportscore',backups:[],providers:{sportscore:{enabled:true}}}),save:async()=>true,appendAudit:async()=>true,persistent:()=>true});
  const config=await store.setProvider('espn',{enabled:true});
  assert.equal(config.primary,'sportscore');
  assert.deepEqual(config.backups,['espn']);
  assert.equal(config.providers.espn.role,'backup');
});

test('disabling the primary promotes the next backup', async () => {
  const store=createProviderConfigStore({load:async()=>({primary:'sportscore',backups:['espn'],providers:{}}),save:async()=>true,appendAudit:async()=>true,persistent:()=>true});
  const config=await store.setProvider('sportscore',{enabled:false});
  assert.equal(config.primary,'espn');
  assert.deepEqual(config.backups,[]);
});

test('selection is limited to seven providers', async () => {
  const store=createProviderConfigStore({load:async()=>({primary:'sportscore',backups:['espn','sportapi','api-football','highlightly','football-data','thesportsdb'],providers:{}}),save:async()=>true,appendAudit:async()=>true,persistent:()=>true});
  await assert.rejects(()=>store.setProvider('free-football-api',{enabled:true}),{code:'PROVIDER_SELECTION_LIMIT'});
});

test('disabling an unselected provider leaves routing unchanged', async () => {
  const store=createProviderConfigStore({load:async()=>({primary:'sportscore',providers:{}}),save:async()=>true,appendAudit:async()=>true,persistent:()=>true});
  const config=await store.setProvider('espn',{enabled:false});
  assert.equal(config.primary,'sportscore');
  assert.deepEqual(config.backups,[]);
});


test('WorldCup26 is selectable as a tournament-only data provider', () => {
  const config = normalizeConfig({ primary:'sportscore', backups:['worldcup26'], providers:{} });
  assert.deepEqual([config.primary, ...config.backups], ['sportscore','worldcup26']);
  assert.equal(config.providers.worldcup26.enabled, true);
});


test('Free Football API is selectable without credentials as an ordered backup', () => {
  const config = normalizeConfig({ primary:'sportscore', backups:['free-football-api'], providers:{} });
  assert.deepEqual([config.primary, ...config.backups], ['sportscore','free-football-api']);
  assert.equal(config.providers['free-football-api'].enabled, true);
});
