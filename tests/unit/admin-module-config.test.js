const test = require('node:test');
const assert = require('node:assert/strict');
const { createModuleConfigStore, defaultConfig, normalizeConfig } = require('../../src/modules/admin/moduleConfig');

test('module registry provides a stable catalogue and defaults', async () => {
  const store = createModuleConfigStore({ load: async () => null, persistent: () => true });
  const config = await store.getConfig();
  assert.ok(store.CATALOG.some((item) => item.id === 'sports'));
  assert.equal(config.modules.sports.enabled, true);
  assert.equal(config.modules.billing.enabled, false);
});

test('module registry validates unknown modules and malformed settings', async () => {
  const store = createModuleConfigStore({ load: async () => null, persistent: () => true });
  await assert.rejects(store.updateModule('not-real', { enabled: true }), { code: 'UNKNOWN_MODULE' });
  await assert.rejects(store.updateModule('sports', { settings: [] }), { code: 'INVALID_MODULE_CONFIG' });
});

test('module changes persist config and append an audit record', async () => {
  let saved = defaultConfig();
  const audit = [];
  const store = createModuleConfigStore({
    load: async () => saved,
    save: async (value) => { saved = value; },
    appendAudit: async (entry) => { audit.unshift(entry); },
    persistent: () => true
  });
  const result = await store.updateModule('analytics', { enabled: true, settings: { retentionDays: 30 } }, { email: 'owner@example.test' });
  assert.equal(result.modules.analytics.enabled, true);
  assert.equal(saved.modules.analytics.settings.retentionDays, 30);
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actor, 'owner@example.test');
  assert.equal(audit[0].action, 'module.updated');
});

test('module updates are blocked when persistent storage is not configured', async () => {
  const store = createModuleConfigStore({ load: async () => null, persistent: () => false });
  await assert.rejects(store.updateModule('analytics', { enabled: true }), { code: 'PERSISTENT_STORAGE_REQUIRED' });
});

test('normalization ignores unknown module keys and unsafe settings shapes', () => {
  const config = normalizeConfig({ modules: { extra: { enabled: true }, sports: { enabled: true, settings: [] } } });
  assert.equal(config.modules.extra, undefined);
  assert.deepEqual(config.modules.sports.settings, {});
});


test('module registry fails closed if persistent writes fail', async () => {
  const store = createModuleConfigStore({
    load: async () => defaultConfig(),
    save: async () => false,
    appendAudit: async () => true,
    persistent: () => true
  });
  await assert.rejects(store.updateModule('analytics', { enabled: false }), { code: 'PERSISTENT_STORAGE_FAILED' });
});

test('module registry reports an audit write failure', async () => {
  let saved = defaultConfig();
  const store = createModuleConfigStore({
    load: async () => saved,
    save: async (value) => { saved = value; },
    appendAudit: async () => false,
    persistent: () => true
  });
  await assert.rejects(store.updateModule('analytics', { enabled: false }), { code: 'AUDIT_WRITE_FAILED' });
});
