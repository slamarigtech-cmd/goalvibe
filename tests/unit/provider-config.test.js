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

test('legacy multi-provider config is normalized to one selected provider', () => {
  const config = normalizeConfig({ primary:'espn', backups:['sportapi'], providers:{ espn:{enabled:true,role:'primary'}, sportapi:{enabled:true,role:'backup'}, sportscore:{enabled:true} } });
  assert.equal(config.primary,'espn');
  assert.deepEqual(config.backups,[]);
  assert.deepEqual(Object.keys(config.providers).filter(id=>config.providers[id].enabled),['espn']);
});

test('enabling a provider disables every other provider', async () => {
  let stored;
  const store=createProviderConfigStore({load:async()=>null,save:async value=>(stored=value,true),appendAudit:async()=>true,persistent:()=>true});
  const config=await store.setProvider('espn',{enabled:true});
  assert.equal(config.primary,'espn');
  assert.deepEqual(Object.keys(config.providers).filter(id=>config.providers[id].enabled),['espn']);
  assert.deepEqual(config.backups,[]);
});

test('disabling selected provider leaves no active provider and no fallback', async () => {
  const store=createProviderConfigStore({load:async()=>null,save:async()=>true,appendAudit:async()=>true,persistent:()=>true});
  await store.setProvider('sportscore',{enabled:false});
  const config=await store.getConfig();
  assert.equal(config.primary,null);
  assert.deepEqual(Object.keys(config.providers).filter(id=>config.providers[id].enabled),[]);
});

test('backup ordering is rejected in single-provider mode', async () => {
  const store=createProviderConfigStore({load:async()=>null,save:async()=>true,appendAudit:async()=>true,persistent:()=>true});
  await assert.rejects(()=>store.setOrder({primary:'espn',backups:['sportapi']}),{code:'BACKUPS_NOT_SUPPORTED'});
});

test('disabling a different provider does not disable the selected provider', async () => {
  const store=createProviderConfigStore({load:async()=>({primary:'sportscore',providers:{sportscore:{enabled:true}}}),save:async()=>true,appendAudit:async()=>true,persistent:()=>true});
  const config=await store.setProvider('espn',{enabled:false});
  assert.equal(config.primary,'sportscore');
  assert.deepEqual(Object.keys(config.providers).filter(id=>config.providers[id].enabled),['sportscore']);
});
