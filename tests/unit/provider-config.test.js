'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { defaultConfig, normalizeConfig } = require('../../src/providerConfig');

test('SportScore is the only enabled provider by default', () => {
  const config = defaultConfig();
  assert.equal(config.primary, 'sportscore');
  assert.deepEqual(config.backups, []);
  assert.equal(config.providers.sportscore.enabled, true);
  for (const [id, provider] of Object.entries(config.providers)) {
    if (id !== 'sportscore') assert.equal(provider.enabled, false, id + ' should be disabled by default');
  }
});

test('new provider configuration defaults do not enable legacy providers', () => {
  const config = normalizeConfig(null);
  assert.deepEqual(Object.keys(config.providers).filter((id) => config.providers[id].enabled), ['sportscore']);
});
